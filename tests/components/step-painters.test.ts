import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { steerAround } from "@/components/games/cast-effects/paint-body";
import { listShelteredAllies } from "@/components/games/cast-effects/paint-growth";
import { measureStrokes } from "@/components/games/cast-effects/paint-signs";
import { spillFromBodies } from "@/components/games/cast-effects/paint-spill";
import { paintShow, STEP_PAINTERS } from "@/components/games/cast-effects/step-painters";
import { buildCastShow, measure, type ShownToken } from "@/rules/cast-show";
import type { Beat } from "@/rules/world3d/combat/beats";
import { PLATE_SETS } from "@/rules/world3d/spells/plate-sets";
import { build, double, fly, flyBack, fume, inscribe, lick, limb, overgrow, plate, pour, prop, react, rift, shine, summon, swarm, thread, whirl, wind } from "@/rules/world3d/spells/presentation-parts";
import { PROP_FORMS, PROP_MATTERS } from "@/rules/world3d/spells/prop-forms";
import { SIGN_FORMS } from "@/rules/world3d/spells/sign-forms";
import { findSpellPresentation, PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import type { AreaShape } from "@/rules/game-areas";

const RULESETS = ["RULES_2014", "RULES_2024"] as const;
const FLAT_SHAPES: Record<string, AreaShape> = { sphere: "circle", cylinder: "circle", cone: "cone", line: "line", cube: "square" };
const CASTER: ShownToken = { key: "hero-1", x: 0, y: 0, radius: 0.75 };
const TARGET: ShownToken = { key: "creature-1", x: 6, y: 2, radius: 0.75 };

/// Полотно, що не малює, а перевіряє: жодна координата не сміє бути NaN.
function createCheckedContext(): CanvasRenderingContext2D {
  const state: Record<string, unknown> = { globalAlpha: 1, getTransform: () => ({ a: 40, b: 0, c: 0, d: 40, e: 0, f: 0 }), createRadialGradient: () => ({ addColorStop: () => {} }), createLinearGradient: () => ({ addColorStop: () => {} }) };
  state.createImageData = state.getImageData = (width: number, height: number) => ({ data: new Uint8ClampedArray(4 * (typeof height === "number" ? width * height : 1)) });
  return new Proxy(state, {
    get: (own, key: string) => own[key] ?? ((...values: unknown[]) => {
      for (const value of values) if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`${key}(${values.join(", ")})`);
    }),
    set: (own, key: string, value: unknown) => {
      if (typeof value === "number" && !Number.isFinite(value)) throw new Error(`${key} = ${value}`);
      own[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

function buildShow(ruleset: (typeof RULESETS)[number], spell: string) {
  const shape = findSpatialProfile(ruleset, spell)?.shape, flat = shape && FLAT_SHAPES[shape.shape];
  const area = shape && flat ? { shape: flat, sizeFeet: shape.sizeFeet, angle: 20, origin: { x: 2, y: 1 } } : undefined;
  const beat = { seq: 5, kind: "cast", dice: 2, damageType: "FIRE", isCritical: false, targets: [{ key: { creatureId: 1 }, outcome: "hit" }], cue: { spell, isSpell: true, area } } as unknown as Beat;
  return buildCastShow(beat, { ruleset, source: CASTER, findToken: () => TARGET, toMeters: (spot) => spot })!;
}

describe("малювання кроків постановки на пласкій мапі", () => {
  beforeAll(() => {
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: createCheckedContext }) });
    vi.stubGlobal("Path2D", createCheckedContext);
  });
  afterAll(() => { vi.unstubAllGlobals(); });

  it("кожен вид кроку, крім піктограм, має свій малюнок", () => {
    const kinds = new Set(RULESETS.flatMap((ruleset) => PRESENTED_SPELLS.flatMap((key) => findSpellPresentation(ruleset, key)?.steps.map(({ kind }) => kind) ?? [])));
    kinds.delete("figure");
    expect([...kinds].filter((kind) => !Object.hasOwn(STEP_PAINTERS, kind))).toEqual([]);
  });

  it.each(RULESETS)("усі закляття %s малюються від початку до кінця без хибних координат", (ruleset) => {
    const ctx = createCheckedContext(), broken: string[] = [];
    const spells = PRESENTED_SPELLS.filter((spell) => ruleset === "RULES_2014" || findSpellPresentation(ruleset, spell) !== findSpellPresentation("RULES_2014", spell));
    for (const spell of spells) {
      try {
        const paintings = paintShow(buildShow(ruleset, spell));
        if (!paintings.length) broken.push(`${spell}: порожньо`);
        for (const { paint, lasts } of paintings) for (const share of [0.05, 0.6]) paint(ctx, lasts * share);
      } catch (error) {
        broken.push(`${spell}: ${String(error)}`);
      }
    }
    expect(broken).toEqual([]);
  }, 180_000);

  it("кожна форма ниток, двійників, рідин, знаків, речей, роїв, вітру, розломів, споруд і тіл малюється від початку до кінця", () => {
    const fireball = buildShow("RULES_2014", "fireball"), ctx = createCheckedContext(), show = { ...fireball, marks: [...fireball.marks, { ...fireball.marks[0], key: "creature-2", x: 9 }] };
    const steps = [
      ...(["hand", "links", "ground", "rise", "coil", "rings", "net", "knot", "spokes", "brow"] as const).flatMap((way) => (["grow", "pull", "tighten"] as const).map((motion) => thread(way, "targets", 3, 0.01, 1500, { motion, pulse: 1, snaps: true }))),
      ...(["split", "join", "slice", "loom", "stand", "lie"] as const).flatMap((motion) => (["solid", "shadow", "ghost"] as const).map((look) => double(look, "source", motion, [0.8, 0.2, 0], 1500, { count: 3 }))),
      ...(["crown", "stream", "jets", "runs", "bubble", "pool", "globe", "whirlpool", "breaker", "roller"] as const).map((form) => pour(form, "targets", 3, 0.3, 2600, { foam: 0.5, radius: 2 })),
      ...(["heap", "bank", "curl", "steam", "boil", "shroud", "draft"] as const).map((form) => fume("center", 3, 1.9, 1500, { form })),
      ...(["line", "ring"] as const).map((shape) => lick("bright", "center", 20, 1.5, 0.3, 2600, { row: { shape, meters: 6 } })),
      ...(["blindfold", "scales"] as const).map((pattern) => overgrow(pattern, "body", 0.6, 1500)),
      ...(["up", "down"] as const).map((course) => react("vanish", 1, 2400, { course })),
      ...SIGN_FORMS.map((form) => inscribe(form, "burnt", "center", 2, 3000, { lightsMs: 600 })),
      fly("straight", "drops", 0.07, 100, 12),
      ...PROP_FORMS.map((form, index) => prop(form, PROP_MATTERS[index % PROP_MATTERS.length], "targets", "overhead", 0.6, 1500, { count: 1 + index % 3, radius: 0.4, ends: index % 2 ? "break" : "melt", glow: 0.4 })),
      ...(["hang", "fall", "open", "close", "spin", "swing", "spread", "tremble"] as const).flatMap((motion) => (["up", "down", "out", "in", "along"] as const).map((points) => prop("dagger", "metal", "center", "body", 0.6, 1500, { motion, points }))),
      ...PLATE_SETS.map((set) => plate(set, "stone", "source", 1800)),
      ...(["insect", "leaf", "debris"] as const).flatMap((form) => (["whirl", "pass", "funnel"] as const).map((course) => swarm(form, "center", 80, 0.1, 1500, { course, whirls: 2 }))),
      ...(["rings", "spiral", "front"] as const).map((course) => wind(course, "source", 2, 0.8, 0.2, 1500)),
      ...(["flinch", "freeze", "shake", "lift"] as const).map((motion) => react(motion, 1, 900)),
      flyBack("arc", "dart", 0.08, 300, 7, 3),
      ...(["dust", "fire"] as const).flatMap((matter) => (["center", "targets"] as const).flatMap((place) => whirl(matter, place, 1.7, 5, 1500))),
      ...(["center", "targets"] as const).flatMap((place) => [fume(place, null, 1.9, 1500, { glow: 0.4 }), ...shine(place, 1.8, 11, 1500)]),
      ...(["soul", "echo", "ancestor"] as const).flatMap((spirit) => (["split", "loom"] as const).map((motion) => double("ghost", "source", motion, [0.8, 0.2, 0], 1500, { spirit }))),
      ...(["skin", "stone", "bark", "metal"] as const).map((matter) => overgrow("whole", "body", 0.8, 1500, { matter, course: "up" })), overgrow("veins", "body", 0.4, 1500, { course: "hand" }),
      rift("arch", "passage", "center", 1.4, 2.4, 2400, { onWall: 0.3 }),
      ...(["slit", "round", "arch"] as const).flatMap((shape) => (["passage", "void", "light"] as const).map((inside) => rift(shape, inside, "center", 1.4, 2.4, 2400, { turn: 0.6 }))),
      ...(["wall", "tower", "fort", "dome", "door", "cage", "temple", "keep"] as const).flatMap((form) => (["stone", "ice", "marble", "force"] as const).map((matter) => build(form, "center", 4, 2.4, 2600, { matter }))),
      ...(["bear", "wolf", "rat", "spider", "snake", "ooze", "drake", "imp", "ogre", "myconid", "beholder"] as const).flatMap((form) => (["hide", "smoke"] as const).map((matter) => summon(form, matter, "center", 1.6, 2600))),
      ...(["palm", "fist", "grasp", "wings", "jaw", "eye", "tentacles", "horse", "sword", "skeleton", "golem", "flame", "shade", "dryad"] as const).flatMap((form) => (["stone", "spirit", "plates", "fire", "veil"] as const).flatMap((matter) => (["center", "targets", "source"] as const).map((place) => limb(form, matter, place, 1.6, 2400)))),
    ];
    for (const step of steps) {
      const paintings = paintShow({ ...show, presentation: { ...show.presentation, steps: [step] } });
      expect(paintings.length, JSON.stringify(step)).toBeGreaterThan(0);
      for (const { paint, lasts } of paintings) for (const share of [0, 0.02, 0.1, 0.3, 0.5, 0.7, 0.95, 1]) paint(ctx, lasts * share);
    }
  }, 180_000);

  it.each(["prismatic-wall", "wall-of-force"])("стіна %s світиться вздовж усієї своєї лінії й з обох кінців", (spell) => {
    const show = buildShow("RULES_2014", spell), xs: number[] = [], ctx = new Proxy(createCheckedContext(), {
      get: (own, key: string) => (key === "lineTo" ? (x: number) => xs.push(x) : Reflect.get(own, key)),
    });
    const field = { shape: "line", meters: 12, width: 0.03, origin: { x: 0, y: 0 }, centre: { x: 6, y: 0 }, angle: 0 } as const;
    for (const { paint, lasts } of paintShow({ ...show, field, isWall: true })) paint(ctx, lasts * 0.5);
    expect(xs).toContain(12);
  });

  it.each(["tower", "wall"] as const)("камʼяна споруда %s падає вниз, а не розлітається вище, ніж стояла", (form) => {
    const show = buildShow("RULES_2014", "fireball"), [{ paint, lasts }] = paintShow({ ...show, presentation: { ...show.presentation, steps: [build(form, "center", 2, 2.4, 5000)] } }).filter(({ lasts }) => lasts === 5000);
    const findTop = (ms: number) => { let top = Infinity; paint(new Proxy(createCheckedContext(), { get: (own, key: string) => (key === "lineTo" ? (_: number, y: number) => { top = Math.min(top, y); } : Reflect.get(own, key)) }), ms); return top; };
    const standing = findTop(lasts * 0.6);
    for (const ms of [4300, 4500, 4700, 4900]) expect(findTop(ms)).toBeGreaterThan(standing - 0.35);
    expect(findTop(4950)).toBeGreaterThan(standing + 0.8);
  });

  it("знак пишеться штрих за штрихом без пропусків у часі", () => {
    const strokes = measureStrokes({ form: "circle", meters: 2 }, { x: 5, y: 5 });
    expect([strokes[0].from, strokes.at(-1)!.to]).toEqual([0, 1]);
    strokes.slice(1).forEach(({ from }, index) => expect(from).toBeCloseTo(strokes[index].to));
  });

  it("аура ховає союзників у своєму колі, але не ворогів і не далеких", () => {
    const show = buildShow("RULES_2014", "aura-of-life"), ally = { ...TARGET, key: "hero-2", x: 3, y: 0 };
    const figures = [CASTER, ally, { ...ally, key: "hero-3", x: 90 }, { ...TARGET, x: 2 }];
    expect(listShelteredAllies({ place: "targets", from: "impact", at: 0 }, { ...show, isCarried: true, marks: [], figures }).map(({ key }) => key)).toEqual(["hero-2"]);
  });

  it("незнайомий вид кроку нічого не малює й не ламає решту закляття", () => {
    const show = buildShow("RULES_2014", "fireball"), unknown = { ...show.presentation.steps[0], kind: "not-drawn-yet" } as never;
    const mixed = { ...show, presentation: { ...show.presentation, steps: [...show.presentation.steps, unknown] } };
    expect(paintShow(mixed)).toHaveLength(paintShow(show).length);
  });

  it("влучання на мить засвічує саму ціль, а не лише землю під нею", () => {
    const flash = { kind: "flash", place: "targets", from: "impact", at: 0, strength: 3, meters: 5, lasts: 400 } as const;
    const [ground, blink] = STEP_PAINTERS.flash!(flash, buildShow("RULES_2014", "fire-bolt"), 1);
    expect([ground.layer, blink.layer]).toEqual(["ground", "top"]);
    expect(blink.startsAt).toBe(ground.startsAt);
    expect(blink.lasts).toBeLessThan(ground.lasts);
  });

  it("чари на тілі витікають на землю з-під фігури, а промах і зона — ні", () => {
    const cursed = buildShow("RULES_2014", "bane"), [spill] = spillFromBodies(cursed);
    expect(spill).toMatchObject({ layer: "ground", startsAt: cursed.marks[0].impactAt });
    expect(spillFromBodies({ ...cursed, marks: cursed.marks.map((mark) => ({ ...mark, outcome: "miss" as const })) })).toEqual([]);
    expect(spillFromBodies(buildShow("RULES_2014", "fireball"))).toEqual([]);
  });

  it("вартові обходять фігуру на своєму колі, а вільне коло лишають рівним", () => {
    const figures = [{ angle: 0, far: 3, clear: 1 }, { angle: Math.PI, far: 0, clear: 1 }];
    for (let angle = 0; angle < Math.PI * 2; angle += 0.05) {
      const reach = steerAround(3.2, angle, figures);
      expect(measure({ x: Math.cos(angle) * reach, y: Math.sin(angle) * reach }, { x: 3, y: 0 })).toBeGreaterThanOrEqual(0.999);
    }
    expect(steerAround(3.2, Math.PI, figures)).toBe(3.2);
  });
});
