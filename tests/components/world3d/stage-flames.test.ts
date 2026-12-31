import { Color, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { FireWall } from "@/components/games/world3d/effects/effect-flames";
import type { EffectShow, EffectStage } from "@/components/games/world3d/effects/effect-stage";
import { blowStream, burnTongues } from "@/components/games/world3d/effects/stage-flames";
import type { TonguesStep } from "@/rules/world3d/spells/effect-steps";
import { lick, stream } from "@/rules/world3d/spells/presentation-parts";
import { toMm } from "@/rules/world3d/units";
import type { SpellVolume } from "@/rules/world3d/volumes";

const BURN: TonguesStep = { kind: "tongues", place: "source", burns: "bright", amount: 12, size: 0.3, spread: 0.2, from: "start", at: 0, lasts: 2000 };

const burn = (step: TonguesStep, isCalm = false, volume: SpellVolume | null = null) => {
  const stage = { base: { stage: { rig: { now: { yaw: 0 } } } }, findFloor: (at: Vector3) => at.clone(), findActor: () => ({ spot: new Vector3(1, 0, 2), figure: { height: 1.8 } }), flames: { light: vi.fn(), wrap: vi.fn(), raise: vi.fn() }, sparks: { throw: vi.fn() } };
  const color = new Color("#ffffff");
  const show = { volume, center: new Vector3(4, 0, 0), origin: new Vector3(1, 0, 2), startAt: 0, schedule: { impact: 0 }, roll: () => 0.5, colors: { core: color, body: color, dark: color }, isCalm };
  burnTongues(stage as unknown as EffectStage, show as unknown as EffectShow, step);
  return { bodies: stage.flames.wrap.mock.calls.length, tongues: stage.flames.light.mock.calls.length, embers: stage.sparks.throw.mock.calls.length, walls: stage.flames.raise.mock.calls.map(([wall]) => wall as FireWall) };
};

describe("вогонь на тілі", () => {
  it("ясний огортає тіло одним обʼємом із жаринками, а в спокійному режимі жаринок нема", () => {
    expect(burn(BURN)).toMatchObject({ bodies: 1, tongues: 0, embers: 12 });
    expect(burn(BURN, true)).toMatchObject({ bodies: 1, tongues: 0, embers: 0 });
  });

  it("чорний лишається окремими язиками", () => {
    expect(burn({ ...BURN, burns: "black" })).toMatchObject({ bodies: 0, tongues: 12, embers: 0 });
  });
});

describe("стіна вогню", () => {
  const WALL = lick("bright", "center", 24, 2.4, 0.25, 4200, { row: { shape: "line", meters: 5 } });
  const RING = { ...WALL, row: { shape: "ring", meters: 3 } } as const;
  const roundFlat = ({ x, z }: Vector3) => [x, z].map((meters) => Math.round(meters * 100) / 100 + 0);

  it("горить одним обʼємом: смуга лягає впоперек камери, кільце — довкола осередку", () => {
    const { walls: [line], tongues, bodies } = burn(WALL);
    expect({ tongues, bodies, shape: line.shape, tall: line.tall, depth: line.depth }).toEqual({ tongues: 0, bodies: 0, shape: "line", tall: 2.4, depth: 0.5 });
    expect([roundFlat(line.from), roundFlat(line.to)]).toEqual([[1.5, 0], [6.5, 0]]);
    const [ring] = burn(RING).walls;
    expect([ring.shape, roundFlat(ring.from), ring.to.distanceTo(ring.from)]).toEqual(["ring", [4, 0], 3]);
  });

  it("у грі стоїть на своїй ламаній чи колі й сягає своєї висоти", () => {
    const wall = { shape: "wall", origin: [0, 0, 0], sizeFeet: 60, heightFeet: 20, widthFeet: 1 } as const;
    const bent = burn(WALL, false, { ...wall, points: [[0, 0, 0], [6000, 0, 0], [6000, 0, 3000]] }).walls;
    expect(bent.map(({ from, to }) => [roundFlat(from), roundFlat(to)])).toEqual([[[0, 0], [6, 0]], [[6, 0], [6, 3]]]);
    expect(bent[0].tall).toBeCloseTo(toMm(20) / 1000);
    const [ring] = burn(WALL, false, { ...wall, sizeFeet: 20, bend: "ring" }).walls;
    expect([ring.shape, ring.to.distanceTo(ring.from)]).toEqual(["ring", toMm(10) / 1000]);
  });

  it("у спокійному режимі горить без жаринок", () => {
    expect(burn(WALL).embers).toBeGreaterThan(0);
    const calm = burn(WALL, true);
    expect([calm.embers, calm.walls[0].isCalm]).toEqual([0, true]);
  });
});

describe("струмінь вогню", () => {
  const blow = (course?: "fall") => {
    const palm = new Vector3(1, 1.2, 2), target = new Vector3(6, 1.1, 0), color = new Color("#ffffff");
    const stage = { base: { stage: { rig: { now: { yaw: 0.7 } } } }, flames: { light: vi.fn(), hold: vi.fn() }, follow: vi.fn() };
    const show = { from: palm, findPalm: () => palm, origin: palm, roll: () => 0.5, colors: { core: color, body: color, dark: color }, isCalm: true };
    blowStream(stage as unknown as EffectStage, show as unknown as EffectShow, stream("bright", 0.1, 900, 26, { course }), target, 0, 0.3);
    const [{ from, to }] = stage.flames.light.mock.calls[0] as [{ from: Vector3; to: Vector3 }];
    return { from, to, target, palm, follows: stage.follow.mock.calls.length };
  };

  it("з руки летить від долоні й тримається її", () => {
    const { from, palm, follows } = blow();
    expect([from.distanceTo(palm), follows]).toEqual([0, 1]);
  });

  it("падає на ціль згори й не тягнеться за долонею", () => {
    const { from, to, target, follows } = blow("fall");
    expect(from.y - target.y).toBeGreaterThan(3);
    expect(Math.hypot(from.x - target.x, from.z - target.z)).toBeLessThan(1);
    expect([to.distanceTo(target) < 0.2, follows]).toEqual([true, 0]);
  });
});
