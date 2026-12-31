import { describe, expect, it } from "vitest";
import { buildCastShow, METERS_PER_FOOT, findFieldShare, measure, outlineField, placeField, scatterField, type CastScene, type ShownToken } from "@/rules/cast-show";
import { findSpatialProfile, PROFILED_SPELLS } from "@/rules/world3d/spells/spatial-profile";
import type { AreaPlacement } from "@/rules/game-areas";
import { createRandom } from "@/rules/map-effects";
import type { Beat, BeatOutcome } from "@/rules/world3d/combat/beats";

const TOKENS: Record<number, ShownToken> = {
  1: { key: "creature-1", x: 10, y: 0, radius: 0.75 },
  2: { key: "creature-2", x: 0, y: 6, radius: 0.75 },
};
const CASTER: ShownToken = { key: "hero-1", x: 0, y: 0, radius: 0.75 };
const SCENE: CastScene = {
  ruleset: "RULES_2014", source: CASTER, toMeters: ({ x, y }) => ({ x: x * 100, y: y * 100 }),
  findToken: (key) => ("creatureId" in key ? (TOKENS[key.creatureId] ?? null) : CASTER),
};
const circle = (sizeFeet: number, x: number, y: number): AreaPlacement => ({ shape: "circle", sizeFeet, angle: 0, origin: { x, y } });

function castSpell(spell: string | null, targets: [number, BeatOutcome][] = [], more: Partial<Beat> & { area?: AreaPlacement } = {}): Beat {
  const { area, ...beat } = more;
  return {
    seq: 7, kind: "cast", dice: 1, damageType: null, isCritical: false,
    targets: targets.map(([creatureId, outcome]) => ({ key: { creatureId }, outcome })),
    cue: spell ? { spell, isSpell: true, area } : null, ...beat,
  } as unknown as Beat;
}

describe("показ закляття на пласкій мапі", () => {
  it("без назви закляття чи без жодного місця показувати нічого", () => {
    expect(buildCastShow(castSpell(null, [[1, "hit"]]), SCENE)).toBeNull();
    expect(buildCastShow(castSpell("magic-missile", [[9, "hit"]]), { ...SCENE, source: null })).toBeNull();
  });

  it("летить від заклинача до цілі, а промах — повз неї", () => {
    const hit = buildCastShow(castSpell("Eldritch Blast", [[1, "hit"]]), SCENE)!;
    expect(hit.towards).toBe(0);
    expect(hit.marks[0]).toMatchObject({ x: 10, y: 0 });
    expect(hit.schedule.impact).toBeGreaterThan(hit.schedule.flightAt);
    const miss = buildCastShow(castSpell("eldritch-blast", [[1, "miss"], [2, "miss"]]), SCENE)!;
    expect(measure(miss.marks[0], TOKENS[1])).toBeGreaterThan(TOKENS[1].radius);
  });

  it("кожна кістка магічного дротика — окремий дротик", () => {
    expect(buildCastShow(castSpell("Magic Missile", [[1, "hit"]], { dice: 3 }), SCENE)!.marks).toHaveLength(3);
  });

  it("вогнекуля накриває поставлене коло, і дальша ціль спалахує пізніше", () => {
    const show = buildCastShow(castSpell("fireball", [[1, "hit"], [2, "saved"]], { area: circle(20, 0.1, 0) }), SCENE)!;
    expect(show.field).toMatchObject({ shape: "circle", origin: { x: 10, y: 0 } });
    expect(show.isCarried).toBe(false);
    expect(show.marks[1].impactAt).toBeGreaterThan(show.marks[0].impactAt);
  });

  it("закляття прихованого заклинача не видає його місця", () => {
    const placed = buildCastShow(castSpell("fireball", [], { area: circle(20, 0.1, 0) }), { ...SCENE, source: null })!;
    expect(placed.source).toBeNull();
    expect(placed.schedule.impact).toBe(buildCastShow(castSpell("fireball", [], { area: circle(20, 0.9, 0.9) }), { ...SCENE, source: null })!.schedule.impact);
    const cone = castSpell("cone-of-cold", [[1, "hit"], [2, "hit"]], { area: { shape: "cone", sizeFeet: 60, angle: 0, origin: { x: 0, y: 0 } } });
    const hidden = buildCastShow(cone, { ...SCENE, source: null })!;
    expect(hidden.field).toBeNull();
    expect(hidden.marks).toHaveLength(1);
  });

  it("аура стоїть довкола заклинача й ходить разом із ним", () => {
    expect(buildCastShow(castSpell("Spirit Guardians"), SCENE)).toMatchObject({ isCarried: true, field: { shape: "circle", origin: { x: 0, y: 0 } } });
  });

  it("кожна зона від заклинача починається біля нього, хоч поставлена, хоч ні", () => {
    const flat = { cone: "cone", line: "line", cube: "square", sphere: "circle", cylinder: "circle" } as const;
    for (const ruleset of ["RULES_2014", "RULES_2024"] as const) {
      const own = PROFILED_SPELLS.map((spell) => findSpatialProfile(ruleset, spell)!).filter(({ shape, center, aims }) => shape && center === "caster" && aims !== "nothing");
      expect(own.map(({ key }) => key)).toEqual(expect.arrayContaining(["thunderwave", "burning-hands", "lightning-bolt", "gust-of-wind"]));
      for (const { key, shape } of own) {
        const { sizeFeet, widthFeet = sizeFeet } = shape!, area = { shape: flat[shape!.shape], sizeFeet, angle: 0, origin: { x: 0, y: 0 } };
        for (const more of [{}, { area }]) {
          const { field } = buildCastShow(castSpell(key, [[1, "hit"]], more), { ...SCENE, ruleset })!;
          expect(field, key).toMatchObject({ shape: area.shape, origin: { x: 0, y: 0 }, angle: 0 });
          expect(field!.meters, key).toBeCloseTo(sizeFeet * METERS_PER_FOOT);
          expect(field!.width, key).toBeCloseTo((area.shape === "line" ? widthFeet : sizeFeet) * METERS_PER_FOOT);
        }
      }
    }
  });

  it("закляття на непозначене місце показує власне явище на вільному боці біля заклинача", () => {
    const beside: ShownToken = { key: "hero-2", x: 3.5, y: 0, radius: 0.75 };
    const show = buildCastShow(castSpell("fire-storm"), { ...SCENE, figures: [CASTER, beside] })!;
    expect(show.presentation.steps.some((step) => step.kind === "cloud" && step.look === "blaze")).toBe(true);
    expect(measure(show.aim, CASTER)).toBeGreaterThan(CASTER.radius);
    expect(measure(show.aim, beside)).toBeGreaterThan(3);
    expect(buildCastShow(castSpell("find-familiar"), SCENE)!.aim).toMatchObject({ y: 0 });
    expect(buildCastShow(castSpell("find-familiar"), SCENE)!.aim.x).toBeGreaterThan(CASTER.radius);
    expect(buildCastShow(castSpell("misty-step"), SCENE)!.aim).toEqual({ x: 0, y: 0 });
    expect(buildCastShow(castSpell("fire-storm", [[1, "hit"]]), SCENE)!.aim).toEqual({ x: 10, y: 0 });
  });

  it("стіна стає смугою впоперек погляду, а не купою в точці", () => {
    const faced = buildCastShow(castSpell("wall-of-fire", [[1, "hit"]]), SCENE)!;
    expect(faced).toMatchObject({ isWall: true, isCarried: false, field: { shape: "line" } });
    expect(faced.field!.centre.x).toBeCloseTo(10);
    expect(Math.abs(Math.cos(faced.field!.angle))).toBeLessThan(0.01);
    expect(measure(buildCastShow(castSpell("blade-barrier"), SCENE)!.aim, CASTER)).toBeGreaterThan(CASTER.radius);
    const drawn: AreaPlacement = { shape: "line", sizeFeet: 60, angle: 0, origin: { x: 0, y: 0 } };
    expect(buildCastShow(castSpell("wind-wall", [], { area: drawn }), { ...SCENE, source: null })).toMatchObject({ isWall: true });
    expect(buildCastShow(castSpell("passwall"), SCENE)!.isWall).toBe(false);
  });

  it("закляття без цілі грає на самому заклиначі, але не тоді, коли ціль прихована або є місце", () => {
    const own = buildCastShow(castSpell("jump"), SCENE)!;
    expect(own.marks).toHaveLength(1);
    expect(own.marks[0]).toMatchObject({ key: CASTER.key, outcome: null });
    expect(buildCastShow(castSpell("bane", [[9, "hit"]]), SCENE)?.marks ?? []).toEqual([]);
    expect(buildCastShow(castSpell("fire-storm"), SCENE)!.marks).toEqual([]);
  });

  it("щит повертається до того, хто щойно вдарив", () => {
    expect(buildCastShow(castSpell("shield"), { ...SCENE, threat: { x: 0, y: -5 } })!.towards).toBeCloseTo(-Math.PI / 2);
    expect(buildCastShow(castSpell("shield"), SCENE)!.towards).toBe(0);
  });
});

describe("зона показу", () => {
  const FIELDS = (["circle", "cone", "line", "square"] as const).map((shape) => placeField({ shape, sizeFeet: 30, angle: 90 }, { x: 2, y: 3 }));

  it("розсипані точки не виходять за зону, а частка шляху росте до краю", () => {
    for (const field of FIELDS) {
      const spots = scatterField(field, 60, createRandom(3), 0.3);
      expect(spots).toHaveLength(60);
      for (const spot of spots) {
        expect(measure(field.origin, spot)).toBeLessThanOrEqual(field.meters * 1.12);
        expect(spot.share).toBe(findFieldShare(field, spot));
      }
      expect(findFieldShare(field, field.origin)).toBe(0);
    }
  });

  it("межа повертається разом із зоною", () => {
    const [round, cone, line] = FIELDS;
    expect(outlineField(round)).toHaveLength(48);
    expect(outlineField(cone)).toHaveLength(3);
    expect(outlineField(line)[1].y).toBeCloseTo(3 + line.meters);
  });
});
