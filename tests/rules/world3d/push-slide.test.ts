import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { isTaken } from "@/rules/world3d/movement/crowd";
import { findCrash, findFall, findPushEnd, stayAtEdge } from "@/rules/world3d/movement/place";
import { findPaintCode, type WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { findLostFlight } from "@/rules/world3d/combat/footing";
import { buildWorldSpace, isSteep, SWIM_DEPTH_MM, type WorldSpace } from "@/rules/world3d/space";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";

const HERO = findActorBody("MEDIUM");
const SIDE = 24;
const paint = findPaintCode("grass").repeat(SIDE * SIDE);
/// Ділянка 24×24 м із висотою в метрах у кожному метрі.
const ground = (findHeight: (x: number, z: number) => number): WorldNode => ({
  id: "ground", kind: "terrain", at: [0, 0, 0], yaw: 0, cell: 1000, columns: SIDE, rows: SIDE, paint,
  heights: Array.from({ length: (SIDE + 1) ** 2 }, (_, index) => Math.round(findHeight(index % (SIDE + 1), Math.floor(index / (SIDE + 1))) * 1000)),
});
const clamp = (value: number, most: number) => Math.min(most, Math.max(0, value));
const slab = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
const wall = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "wall", at, yaw: 0, size, material: "fieldstone", openings: [] });
const other = (at: Vec3Mm) => ({ at, body: HERO, isHostile: true });

describe("поштовх там, де ґрунт тримає", () => {
  /// Рівне плато 4 м заввишки, пологий спуск, рівнина й поміст над нею.
  const space = buildWorldSpace([ground((x) => 4 - clamp(x - 6, 5) * 0.8), slab("deck", [18_000, 3000, 12_000], [4000, 200, 4000]), wall("wall", [23_000, 0, 12_000], [300, 3000, 8000])]);

  it("кінець, падіння й причина зупинки", () => {
    const listEnds = (from: Vec3Mm, way: [number, number], feet: number, people: Vec3Mm[] = []) => {
      const push = findPushEnd(space, from, way, toMm(feet), HERO, people.map(other));
      return push && [push.at, push.supportId, push.movedMm, push.fallMm, push.dice, push.stoppedBy];
    };
    expect(listEnds([3000, 4000, 5000], [0, 1], 10)).toEqual([[3000, 4000, 8048], "ground", 3048, 0, 0, null]);
    expect(listEnds([5000, 4000, 5000], [1, 0], 15)).toEqual([[9572, 1142, 5000], "ground", 4572, 0, 0, null]);
    expect(listEnds([10_000, 800, 5000], [-1, 0.5], 10)).toEqual([[7274, 2981, 6363], "ground", 3048, 0, 0, null]);
    expect(listEnds([19_000, 3000, 12_000], [1, 0], 5)).toEqual([[20_524, 0, 12_000], "ground", 1524, 3000, 1, null]);
    expect(listEnds([21_000, 0, 12_000], [1, 0], 10)).toEqual([[22_375, 0, 12_000], "ground", 1375, 0, 0, "wall"]);
    expect(listEnds([14_000, 0, 5000], [1, 0], 10, [[16_000, 0, 5000]])).toEqual([[15_250, 0, 5000], "ground", 1250, 0, 0, "actor"]);
    expect(listEnds([1000, 4000, 5000], [-1, 0], 10)).toBeNull();
  });
});

/// Плато 9 м заввишки до x = 6 м, далі крутий схил 1:1,5 на шість метрів і рівнина.
const cliff = ground((x) => 9 - clamp(x - 6, 6) * 1.5);
const EDGE: Vec3Mm = [5500, 9000, 12_000];
const push = (nodes: WorldNode[], people: Vec3Mm[] = [], feet = 5) => findPushEnd(buildWorldSpace(nodes), EDGE, [1, 0], toMm(feet), HERO, people.map(other))!;
const findSurface = (space: WorldSpace, [x, y, z]: Vec3Mm) => space.listAllSurfaces(x, z).find((surface) => Math.abs(surface.y - y) <= 1)!;

describe("поштовх над крутим схилом", () => {
  it("тіло торкається схилу й зʼїжджає до рівного, шкода — лише за висоту до дотику", () => {
    const end = push([cliff]);
    expect(end).toMatchObject({ edge: [7024, 9000, 12_000], movedMm: 1524, fallMm: 1536, dice: 0, stoppedBy: null, supportId: "ground" });
    expect(isSteep(findSurface(buildWorldSpace([cliff]), end.at))).toBe(false);
    expect(end.at[0]).toBeGreaterThan(11_500);
    expect(end.at[2]).toBe(12_000);
    expect(Math.abs(end.slideMm - Math.hypot(end.at[0] - 7024, end.at[1] - 7464))).toBeLessThan(150);
    expect(end.points.slice(0, 2)).toEqual([end.edge, [7024, 7464, 12_000]]);
    expect(end.points[end.points.length - 1]).toEqual(end.at);
    expect(push([cliff])).toEqual(end);
    expect(push([cliff], [], 15)).toMatchObject({ fallMm: 6108, dice: 2 });
  });

  it("під стрімким схилом тіло стає вже на рівному, з якої точки краю не штовхни", () => {
    const space = buildWorldSpace([ground((x) => 27 - clamp(x - 6, 6) * 4.5)]);
    for (let x = 5200; x < 5700; x += 26) {
      const end = findPushEnd(space, [x, 27_000, 12_000], [1, 0], toMm(5), HERO)!;
      expect(isSteep(findSurface(space, end.at)), `${x}`).toBe(false);
    }
  });

  it("косий схил веде навскіс, а не туди, куди штовхнули", () => {
    const end = push([ground((x, z) => 9 - clamp(x - 6 + (z - 12), 8) * 1.2)], [], 10);
    expect(end.at[2]).toBeGreaterThan(13_500);
  });

  it("стіна, істота чи суцільна зона спиняють вище, а з крутого місця можна зійти", () => {
    const space = buildWorldSpace([cliff, wall("wall", [10_000, 0, 12_000], [300, 9000, 24_000])]);
    const solid = { factor: 1, isSolid: true, isIn: ([x]: Vec3Mm) => x > 9000 };
    for (const [end, least, most] of [
      [push([cliff, wall("wall", [10_000, 0, 12_000], [300, 9000, 24_000])]), 9000, 9450],
      [push([cliff], [[9500, 3750, 12_000]]), 8500, 8760],
      [findPushEnd(buildWorldSpace([cliff]), EDGE, [1, 0], toMm(5), HERO, [solid])!, 8800, 9000],
    ] as const) {
      expect(end.at[0]).toBeGreaterThanOrEqual(least);
      expect(end.at[0]).toBeLessThanOrEqual(most);
      expect(isSteep(findSurface(space, end.at))).toBe(true);
      expect(space.isBodyClear(end.at, HERO)).toBe(true);
      expect(findWorldPath(space, { from: end.at, goal: EDGE, body: HERO, mode: "walk" })).toEqual({ ok: false, reason: "blocked" });
      expect(findWorldPath(space, { from: end.at, goal: EDGE, body: HERO, mode: "climb" }).ok).toBe(true);
    }
  });

  it("край світу спиняє на останньому місці схилу, а за краєм поштовху немає", () => {
    const toEdge = ground((x) => 36 - clamp(x - 6, 18) * 1.5);
    const end = findPushEnd(buildWorldSpace([toEdge]), [5500, 36_000, 12_000], [1, 0], toMm(5), HERO)!;
    expect(end.at[0]).toBeGreaterThan(23_800);
    expect(end.at[0]).toBeLessThanOrEqual(24_000);
    expect(findPushEnd(buildWorldSpace([toEdge]), [5500, 36_000, 12_000], [1, 0], 20_000, HERO)).toBeNull();
  });

  it("поштовху немає лише за справжнім краєм світу: ні крутий схил, ні дах, ні натовп унизу його не відхиляють", () => {
    const steep = (x: number, z: number) => 9 + 4 * Math.sin(x * 0.9) + 4 * Math.cos(z * 0.8) - clamp(x - 6, 6) * 1.5;
    const roof: WorldNode = { id: "roof", kind: "roof", at: [12_000, 14_000, 12_000], yaw: 30, size: [6000, 4000, 6000], material: "thatch", shape: "gable" };
    const space = buildWorldSpace([ground((x, z) => Math.max(0, steep(x, z))), roof]);
    const people = [[8000, 8000], [14_000, 9000], [12_000, 16_000]].map(([x, z]) => other([x, space.findLowestFloor(x, z), z]));
    const spots = [2000, 7000, 12_000, 17_000, 22_000].flatMap((x) => [2000, 7000, 12_000, 17_000, 22_000].map((z) => [x, z]));
    const wrong = spots.flatMap(([x, z]) => space.listAllSurfaces(x, z).flatMap(({ y }) => Array.from({ length: 16 }, (_, turn) => (turn * Math.PI) / 8).flatMap((angle) => {
      const end = findPushEnd(space, [x, y, z], [Math.sin(angle), Math.cos(angle)], toMm(15), HERO, people);
      const isInside = [x + Math.sin(angle) * toMm(15), z + Math.cos(angle) * toMm(15)].every((value) => value >= 0 && value <= SIDE * 1000);
      return isInside && !end ? [[x, y, z, angle]] : [];
    })));
    expect(wrong).toEqual([]);
  });

  it("хто впав на зайняте місце, зсувається далі, а крізь стіну поруч — ні", () => {
    expect(push([cliff], [[10_072, 2892, 12_000]], 15)).toMatchObject({ stoppedBy: null, fallMm: 6108 });
    expect(push([cliff], [[10_072, 2892, 12_000]], 15).at[0]).toBeGreaterThan(11_500);
    const low = [cliff, wall("low", [7324, 0, 12_000], [200, 8500, 24_000])];
    const end = push(low);
    expect(end.at[0]).toBeLessThan(7224);
    expect(findWorldPath(buildWorldSpace(low), { from: end.at, goal: EDGE, body: HERO, mode: "climb" }).ok).toBe(true);
    /// На брилі не встояти: хто впав просто в неї, зсувається з неї донизу.
    const rock: WorldNode = { id: "rock", kind: "block", at: [7024, 0, 12_000], yaw: 0, size: [600, 8300, 600], material: "fieldstone", shape: "rock" };
    expect(push([cliff, rock]).at[0]).toBeGreaterThan(11_500);
    /// Брила завбільшки зі схил: велетень і внизу ще всередині неї, тож його виносить убік.
    const boulder: WorldNode = { ...rock, at: [8000, 0, 12_000], size: [9000, 7600, 9000] };
    const giant = findActorBody("HUGE");
    const space = buildWorldSpace([cliff, boulder]);
    const out = findPushEnd(space, EDGE, [1, 0], toMm(5), giant)!;
    expect(space.isBodyClear(out.at, giant)).toBe(true);
    expect(out).toMatchObject({ supportId: "ground", fallMm: 1536 });
    expect(out.points[out.points.length - 1]).toEqual(out.at);
  });

  it("на крутий дах падають, а не крізь нього, і з карниза вдруге не зриваються", () => {
    const roof: WorldNode = { id: "roof", kind: "roof", at: [12_000, 3000, 12_000], yaw: 0, size: [6000, 6000, 6000], material: "thatch", shape: "gable" };
    const space = buildWorldSpace([ground(() => 0), roof, slab("tower", [6500, 10_000, 12_000], [4000, 200, 4000])]);
    expect(findCrash(space, [13_000, 9500, 12_000])).toMatchObject({ supportId: "roof" });
    /// Редактор шукає не де впасти, а де стати, тож крутий дах йому не опора.
    expect(findFall(space, [13_000, 9500, 12_000])).toMatchObject({ supportId: "ground", at: [13_000, 0, 12_000] });
    const end = findPushEnd(space, [8000, 10_000, 12_000], [1, 0], toMm(10), HERO)!;
    expect(end).toMatchObject({ supportId: "roof", stoppedBy: null });
    expect(end.slideMm).toBeGreaterThan(500);
    expect(end.at[1]).toBeGreaterThan(2500);
  });

  it("втрачений політ над схилом скінчується на схилі, і звідти лізуть", () => {
    const space = buildWorldSpace([cliff]);
    const fall = findLostFlight(space, [9000, 9000, 12_000], "fly", 0)!;
    expect(fall).toMatchObject({ at: [9000, 4500, 12_000], fallMm: 4500, dice: 1 });
    expect(findWorldPath(space, { from: fall.at, goal: EDGE, body: HERO, mode: "climb" }).ok).toBe(true);
  });
});

describe("унизу зайнято або тісно", () => {
  const LEDGE: Vec3Mm = [10_000, 3000, 12_000];
  const deck = slab("deck", [8000, 3000, 12_000], [6000, 200, 6000]);
  const yard = buildWorldSpace([ground(() => 0), deck]);
  const fallOff = (space: WorldSpace, people: Vec3Mm[] = [], feet = 5, body = HERO) => findPushEnd(space, LEDGE, [1, 0], toMm(feet), body, people.map(other))!;

  it("на того, хто стоїть унизу, не стають: тіло поруч, шкода за ту саму висоту", () => {
    const below: Vec3Mm = [11_524, 0, 12_000];
    const end = fallOff(yard, [below]);
    expect(end).toMatchObject({ edge: [11_524, 3000, 12_000], supportId: "ground", movedMm: 1524, fallMm: 3000, dice: 1, slideMm: 0, stoppedBy: null });
    expect([isTaken(below, HERO, [other(below)]), isTaken(end.at, HERO, [other(below)])]).toEqual([true, false]);
    expect(end.points).toEqual([end.edge, below, end.at]);
    expect(fallOff(yard, [below])).toEqual(end);
  });

  it("у надто вузьку щілину тіло не провалюється: його тримає край", () => {
    const space = buildWorldSpace([ground(() => 0), slab("deck", [8000, 3000, 12_000], [6000, 3000, 20_000]), slab("far", [14_500, 3000, 12_000], [6000, 3000, 20_000])]);
    const end = fallOff(space, [], 4);
    expect(space.isBodyClear([11_219, 0, 12_000], HERO)).toBe(false);
    expect(end).toMatchObject({ supportId: "deck", fallMm: 0, dice: 0, slideMm: 0, stoppedBy: "wall", points: [end.at] });
    expect([end.at[0] > 10_800, end.at[0] <= 11_000, end.at[1], end.movedMm]).toEqual([true, true, 3000, end.at[0] - LEDGE[0]]);
    expect(stayAtEdge(end, LEDGE)).toMatchObject({ at: [11_219, 3000, 12_000], supportId: null, movedMm: 1219 });
  });

  it("хто не падав, лишається впритул до того, з ким уже стояв", () => {
    expect(findPushEnd(yard, [2000, 0, 12_000], [-1, 0], 300, HERO, [other([2300, 0, 12_000])])).toMatchObject({ at: [1700, 0, 12_000], movedMm: 300 });
  });
});

describe("падіння у воду", () => {
  const TOP = -500;
  const water: WorldNode = { id: "lake", kind: "water", at: [12_000, TOP, 12_000], yaw: 0, size: [23_000, 3500, 23_000] };
  const lake = buildWorldSpace([ground(() => -4), water, slab("pier", [12_000, 3000, 12_000], [4000, 200, 4000])]);
  const drop = (mm: number) => findFall(lake, [20_000, TOP + mm, 12_000])!;

  it("висоту міряє до поверхні: на межі десяти футів кубик зʼявляється саме там", () => {
    expect(drop(toMm(9.4))).toMatchObject({ at: [20_000, TOP - SWIM_DEPTH_MM, 12_000], supportId: "lake", dice: 0 });
    expect(drop(toMm(10))).toMatchObject({ fallMm: toMm(10), dice: 1 });
    expect(drop(toMm(19.4)).dice).toBe(1);
    expect(drop(-200)).toMatchObject({ fallMm: 0, dice: 0 });
  });

  it("плавця, якого зіштовхнули з водоспаду, міряє від поверхні його плеса, а не від глибини, на якій тримається", () => {
    const pool: WorldNode = { ...water, at: [6000, 8000, 12_000], size: [6000, 3000, 8000] };
    const end = findPushEnd(buildWorldSpace([ground((x) => (x < 10 ? 5 : 0)), pool]), [7000, 8000 - SWIM_DEPTH_MM, 12_000], [1, 0], toMm(15), HERO);
    expect(end).toMatchObject({ at: [11_572, 0, 12_000], supportId: "ground", fallMm: 8000, dice: 2 });
  });

  it("зʼїзд у воду скінчується плаванням", () => {
    const end = push([ground((x) => 9 - clamp(x - 6, 9) * 1.5), { ...water, at: [18_000, 1000, 12_000], size: [12_000, 5500, 23_000] }]);
    expect(end.supportId).toBe("lake");
    expect(end.at[1]).toBe(1000 - SWIM_DEPTH_MM);
  });

  it("хто летить, лишається над водою, а хто літати вже не може — і за пів метра над нею падає", () => {
    const over = findPushEnd(lake, [15_000, TOP + 300, 18_000], [1, 0], toMm(5), HERO)!;
    expect(stayAtEdge(over, [15_000, TOP + 300, 18_000])).toMatchObject({ at: [16_524, TOP + 300, 18_000], supportId: null, fallMm: 0, slideMm: 0 });
    expect(findLostFlight(lake, [15_000, TOP + 300, 18_000], "fly", 0)).toMatchObject({ supportId: "lake", fallMm: 300 });
  });
});
