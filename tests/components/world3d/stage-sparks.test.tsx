import { Color, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { Spark } from "@/components/games/world3d/effects/effect-sparks";
import type { EffectShow, EffectStage } from "@/components/games/world3d/effects/effect-stage";
import { stageStep } from "@/components/games/world3d/effects/stage-steps";
import type { FlightStep, SparksStep } from "@/rules/world3d/spells/effect-steps";
import { findPresentation } from "@/rules/world3d/spells/find-presentation";
import { findSpatialProfile, PROFILED_SPELLS } from "@/rules/world3d/spells/spatial-profile";
import { PRESENTED_DAMAGE } from "@/rules/world3d/spells/strike-presentations";
import { isPointInVolume, type SpellVolume } from "@/rules/world3d/volumes";

const CENTER = new Vector3(4, 1, -3);
const FOOT = 0.3048;
const DRAG = 1.9;
const MOMENTS = [0, 0.1, 0.25, 0.5, 0.75, 1];

const placeCube = (sizeFeet: number): SpellVolume => ({ shape: "cube", sizeFeet, origin: [4000, 1000, -3000], yaw: 30, pitch: 90 });
const throwCube = (sizeFeet: number): SpellVolume => ({ ...placeCube(sizeFeet), yaw: 90, pitch: 0 });
const placeRound = (shape: "sphere" | "cylinder", sizeFeet: number, heightFeet?: number): SpellVolume => ({ shape, sizeFeet, heightFeet, origin: [4000, 1000, -3000] });

function throwSparks(volume: SpellVolume, steps: readonly (SparksStep | FlightStep)[], reach: EffectShow["reach"] = { read: () => 99 } as unknown as EffectShow["reach"], isCalm = false): Spark[] {
  const thrown = vi.fn((_: Spark) => undefined);
  let seed = 7;
  const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const colors = { core: new Color(), body: new Color(), edge: new Color(), dark: new Color() };
  const show = { startAt: 0, schedule: { impact: 200, flightAt: 100 }, center: CENTER.clone(), origin: CENTER.clone(), from: CENTER.clone().setX(0), volume, reach, marks: [{ target: null, point: CENTER.clone(), impactAt: 0.2 }], roll, colors, isCalm, cue: {} } as unknown as EffectShow;
  steps.forEach((step) => stageStep({ sparks: { throw: thrown }, ribbons: { draw: () => 0 } } as unknown as EffectStage, show, step));
  return thrown.mock.calls.map(([spark]) => spark);
}

/// Той самий рух, що й у шейдері іскри, без дрібного тремтіння й без падіння: згаслий жар падає крізь межу, як справжній.
function findSparkSpot({ at, way, lasts, pull, limit, seed, move }: Spark, life: number): Vector3 {
  const [vector, age] = [new Vector3(...way), life * lasts];
  if (move === 1) return at.clone().add(new Vector3(Math.cos(seed * Math.PI * 2 + age * way[2]) * way[0], way[1] + Math.max(0, -pull) * age, Math.sin(seed * Math.PI * 2 + age * way[2]) * way[0]));
  if (move === 2) {
    const left = 1 - life * life * (3 - 2 * life);
    return at.clone().add(vector.applyAxisAngle(new Vector3(0, 1, 0), -(1 - left) * pull).multiplyScalar(left));
  }
  if (move === 3) return at.clone().add(vector.multiplyScalar(life).clampLength(0, limit));
  const gone = (1 - Math.exp(-DRAG * age)) / DRAG;
  return at.clone().add(vector.multiplyScalar(gone).clampLength(0, limit)).add(new Vector3(0, Math.max(0, -pull) * (age - gone) / DRAG, 0));
}

const isInside = (volume: SpellVolume, { x, y, z }: Vector3) => isPointInVolume(volume, [x * 1000, y * 1000, z * 1000]);
const listEscaped = (volume: SpellVolume, sparks: readonly Spark[]) => sparks.filter((spark) => MOMENTS.some((life) => !isInside(volume, findSparkSpot(spark, life))));
const sparks = (form: SparksStep["form"], more: Partial<SparksStep> = {}): SparksStep => ({ kind: "sparks", from: "impact", at: 0, lasts: 1500, place: "center", form, amount: 200, speed: 12, pull: 0, size: 0.03, tint: "body", ...more });

describe("іскри зони", () => {
  const volumes = { "покладений куб": placeCube(20), "найменший куб": placeCube(5), "куб від заклинача": throwCube(15), "низький циліндр": placeRound("cylinder", 20, 5), "куля": placeRound("sphere", 10) };
  const steps = { "вибух": sparks("ball"), "жар": sparks("rise", { speed: 3, pull: -0.8 }), "віяло": sparks("fan"), "стягування": sparks("inward"), "хвиля": sparks("ball", { opensMs: 240 }) };
  const cases = Object.entries(volumes).flatMap(([name, volume]) => Object.entries(steps).map(([title, step]) => ({ title: `${title}, ${name}`, volume, step })));

  it.each(cases)("$title: жодна не вилітає за межу", ({ volume, step }) => {
    const thrown = throwSparks(volume, [step]);
    expect(thrown).toHaveLength(200);
    expect(listEscaped(volume, thrown)).toEqual([]);
  });

  it("кружляють у межах куба", () => {
    [placeCube(5), placeCube(20), throwCube(5), throwCube(20)].forEach((cube) => expect(listEscaped(cube, throwSparks(cube, [sparks("swirl", { pull: -0.4 })]))).toEqual([]));
  });

  it("вибух заповнює весь куб, а не лишається біля грані, на якій стоїть", () => {
    const ends = throwSparks(placeCube(20), [sparks("ball", { speed: 19 })]).map((spark) => findSparkSpot(spark, 1).sub(CENTER));
    expect(Math.max(...ends.map(({ y }) => y))).toBeGreaterThan(17 * FOOT);
    expect(Math.max(...ends.map(({ x, z }) => Math.hypot(x, z)))).toBeGreaterThan(9 * FOOT);
    expect(ends.filter((end) => end.length() < 1)).toHaveLength(0);
  });

  it("на цілі всередині зони тримаються тіла", () => {
    const thrown = (["rise", "swirl"] as const).flatMap((form) => throwSparks(placeCube(20), [sparks(form, { place: "targets", speed: 1 })]));
    expect(thrown).toHaveLength(400);
    thrown.forEach((spark) => expect(findSparkSpot(spark, 0).setY(CENTER.y).distanceTo(CENTER)).toBeLessThan(1.2));
  });

  it("стіна світу спиняє їх раніше за межу зони", () => {
    const thrown = throwSparks(placeCube(20), [sparks("ball")], { read: () => 1.5 } as unknown as EffectShow["reach"]);
    thrown.forEach((spark) => expect(findSparkSpot(spark, 1).distanceTo(CENTER)).toBeLessThanOrEqual(1.5));
  });
});

describe("жарини снаряда", () => {
  const bolt: FlightStep = { kind: "flight", from: "flight", at: 0, path: "straight", head: "flame", width: 0.1, tailMs: 300, metersPerSecond: 20, minMs: 100, maxMs: 700, gapMs: 0 };
  const shed = (step: FlightStep, isCalm = false) => throwSparks(placeCube(5), [step], undefined, isCalm);

  it("відриваються лише там, де снаряд уже пролетів", () => {
    const embers = shed(bolt);
    expect(embers.length).toBeGreaterThan(0);
    embers.forEach(({ at, bornAt }, index) => {
      expect(bornAt).toBeGreaterThan(0.1);
      expect(bornAt).toBeLessThanOrEqual(0.2);
      if (index) expect(at.x).toBeGreaterThan(embers[index - 1].at.x);
    });
  });

  it("спокійний режим і стріла з держаком їх не гублять", () => {
    expect(shed(bolt, true)).toEqual([]);
    expect(shed({ ...bolt, head: "shaft" })).toEqual([]);
  });
});

describe("покази всіх заклять і видів шкоди", () => {
  const isSpark = (step: { kind: string; place?: string }): step is SparksStep => step.kind === "sparks" && step.place === "center";
  const findSparks = (facts: Pick<Parameters<typeof findPresentation>[0], "ruleset" | "spell" | "damageType">) =>
    findPresentation({ ...facts, hasVolume: true } as Parameters<typeof findPresentation>[0]).steps.filter(isSpark);

  it.each(["RULES_2014", "RULES_2024"] as const)("%s: іскри лишаються в зоні свого закляття", (ruleset) => {
    const escaped = PROFILED_SPELLS.flatMap((spell) => {
      const shape = findSpatialProfile(ruleset, spell)?.shape;
      if (!shape || !["cube", "cylinder", "sphere"].includes(shape.shape)) return [];
      const volumes = shape.shape === "cube" ? [placeCube(shape.sizeFeet), throwCube(shape.sizeFeet)] : [{ ...shape, origin: placeCube(5).origin } as SpellVolume];
      const steps = findSparks({ ruleset, spell, damageType: null });
      return volumes.flatMap((volume) => (listEscaped(volume, throwSparks(volume, steps)).length ? [`${spell} ${volume.shape} ${volume.sizeFeet}`] : []));
    });
    expect(escaped).toEqual([]);
  });

  it("зона без закляття — так само для кожного виду шкоди", () => {
    const volumes = [placeCube(10), throwCube(10), placeRound("cylinder", 10, 10), placeRound("sphere", 10)];
    const escaped = PRESENTED_DAMAGE.flatMap((damageType) => volumes.filter((volume) => listEscaped(volume, throwSparks(volume, findSparks({ ruleset: "RULES_2014", spell: null, damageType }))).length).map(({ shape }) => `${damageType} ${shape}`));
    expect(escaped).toEqual([]);
  });
});
