import { CubicBezierCurve3, Color, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import type { Ribbon } from "@/components/games/world3d/effects/effect-ribbons";
import type { EffectShow, EffectStage } from "@/components/games/world3d/effects/effect-stage";
import { turnVortex } from "@/components/games/world3d/effects/stage-bodies";
import { drawCircles, growStrands } from "@/components/games/world3d/effects/stage-circles";
import type { CirclesStep, StrandsStep } from "@/rules/world3d/spells/effect-steps";
import { isPointInVolume, type SpellVolume } from "@/rules/world3d/volumes";

const CUBE: SpellVolume = { shape: "cube", sizeFeet: 20, origin: [0, 0, 0], yaw: 0, pitch: 90 };
const WALL_METERS = 1.5;

function show(draw: (stage: EffectStage, show: EffectShow) => void, more: Partial<EffectShow> = {}) {
  const drawn = vi.fn((_: Ribbon) => undefined);
  const floor = (point: Vector3) => point.clone().setY(0);
  const stage = { ribbons: { draw: drawn }, findFloor: floor, findHead: (point: Vector3) => point.clone().setY(1.6), base: { stage: { space: { listSurfaces: () => [{ y: 0 }] } } } } as unknown as EffectStage;
  let seed = 7;
  const roll = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const colors = { core: new Color(), body: new Color(), edge: new Color(), dark: new Color() };
  const mark = (outcome: "hit" | "miss", x: number) => ({ target: { outcome }, point: new Vector3(x, 1.1, 0), impactAt: 0.3 });
  draw(stage, { startAt: 0, schedule: { impact: 200, flightAt: 100 }, center: new Vector3(), origin: new Vector3(), from: new Vector3(), volume: CUBE, reach: null, marks: [mark("hit", 0), mark("miss", 3)], roll, colors, isCalm: false, ...more } as unknown as EffectShow);
  return drawn.mock.calls.map(([ribbon]) => ribbon);
}

const circles = (form: CirclesStep["form"], more: Partial<CirclesStep> = {}): CirclesStep => ({ kind: "circles", from: "impact", at: 0, lasts: 1500, place: "targets", form, radius: 0.5, corners: 0, count: 3, ...more });
const strands = (form: StrandsStep["form"], amount = 24): StrandsStep => ({ kind: "strands", from: "impact", at: 0, lasts: 5000, place: "center", form, amount, width: 0.03 });

describe("кола на тілі", () => {
  it("обіймають тіло від ніг до голови, а вінець тримається чола й плечей", () => {
    const heights = show((stage, facts) => drawCircles(stage, facts, circles("wrap", { when: "hit" }))).map(({ points }) => points[0].y);
    expect(heights).toHaveLength(3);
    expect(Math.min(...heights)).toBeGreaterThan(0);
    expect(Math.max(...heights)).toBeLessThan(1.6);
    const crowns = show((stage, facts) => drawCircles(stage, facts, circles("crown"))).map(({ points }) => points[0].y);
    crowns.forEach((height) => expect(height).toBeGreaterThan(1.2));
    crowns.forEach((height) => expect(height).toBeLessThan(1.6));
  });

  it("спокійний показ не обертає їх", () => {
    const spins = (isCalm: boolean) => show((stage, facts) => drawCircles(stage, facts, circles("sigil", { place: "center", corners: 3 })), { isCalm }).map(({ points }) => points[3].y);
    expect(spins(true).every((spin) => spin === 0)).toBe(true);
    expect(spins(false).every((spin) => spin > 0)).toBe(true);
  });
});

describe("вихор", () => {
  const findSpots = (place: "center" | "targets") => new Set(show((stage, facts) => turnVortex(stage, facts, { kind: "vortex", from: "impact", at: 0, lasts: 700, place, turn: 1 }), { center: new Vector3(9, 0, 0) }).map(({ points }) => points[0].x));

  it("на цілях закручується довкола кожної, а не посередині", () => {
    expect(findSpots("targets")).toEqual(new Set([0, 3]));
    expect(findSpots("center")).toEqual(new Set([9]));
  });
});

describe("нитки зони", () => {
  it.each(["vines", "thorns"] as const)("%s вкорінюються лише в межах зони", (form) => {
    const roots = show((stage, facts) => growStrands(stage, facts, strands(form))).map(({ points }) => points[0]);
    expect(roots).toHaveLength(24);
    roots.forEach(({ x, z }) => expect(isPointInVolume(CUBE, [x * 1000, 0, z * 1000])).toBe(true));
  });

  it.each(["web", "vines", "thorns"] as const)("%s не проходять крізь стіну", (form) => {
    const drawn = show((stage, facts) => growStrands(stage, facts, strands(form)), { reach: { read: () => WALL_METERS } as unknown as EffectShow["reach"] });
    expect(drawn.length).toBeGreaterThan(0);
    const findRooted = (points: Ribbon["points"]) => (form === "web" ? [points[0], points[3]] : [points[0]]);
    drawn.forEach(({ points }) => findRooted(points).forEach((point) => expect(point.length()).toBeLessThanOrEqual(WALL_METERS + 0.3)));
  });

  it("колючки стіни сягають її висоти, а на землі лишаються низькими", () => {
    const wall = { shape: "wall", sizeFeet: 60, heightFeet: 10, widthFeet: 5, origin: [0, 0, 0], yaw: 0, pitch: 0, points: [[-9000, 0, 0], [9000, 0, 0]] } as SpellVolume;
    const findTop = (volume: SpellVolume) => Math.max(...show((stage, facts) => growStrands(stage, facts, strands("thorns")), { volume }).flatMap(({ points }) => new CubicBezierCurve3(...points).getPoints(16).map(({ y }) => y)));
    expect(findTop(CUBE)).toBeLessThan(0.6);
    expect(findTop(wall)).toBeGreaterThan(2);
    expect(findTop(wall)).toBeLessThanOrEqual(3.05);
  });

  it("без зони правила не малюються", () => {
    expect(show((stage, facts) => growStrands(stage, facts, strands("web")), { volume: null })).toEqual([]);
  });
});
