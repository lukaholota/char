import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findPaintCode, type WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath, type PathRequest, type PathResult, type WorldPath } from "@/rules/world3d/path";
import { planPath } from "@/rules/world3d/path-plan";
import { findTerrainHeight } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { findDistanceMm, type Vec3Mm } from "@/rules/world3d/units";

const HERO = findActorBody("MEDIUM");
const SIDE = 12;
const paint = findPaintCode("grass").repeat(SIDE * SIDE);
/// Ділянка 12×12 м із заданою висотою в кожному метрі.
const ground = (findHeight: (x: number, z: number) => number, at: Vec3Mm = [0, 0, 0]) => ({
  id: `ground-${at}`, kind: "terrain" as const, at, yaw: 0, cell: 1000, columns: SIDE, rows: SIDE, paint,
  heights: Array.from({ length: (SIDE + 1) ** 2 }, (_, index) => Math.round(findHeight(index % (SIDE + 1), Math.floor(index / (SIDE + 1))) * 1000)),
});
const clamp = (value: number, most: number) => Math.min(most, Math.max(0, value));
/// Рівно до 3 м, далі чотири метри схилу, зверху знову рівно.
const hill = (tilt: number) => ground((x) => clamp(x - 3, 4) * tilt);
const slab = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });

const FOOT: Vec3Mm = [1000, 0, 6000];
const top = (tilt: number): Vec3Mm => [10_000, tilt * 4000, 6000];
const go = (nodes: WorldNode[], request: Partial<PathRequest> & Pick<PathRequest, "from" | "goal">) => findWorldPath(buildWorldSpace(nodes), { body: HERO, mode: "climb", ...request });
const open = (result: PathResult): WorldPath => {
  if (!result.ok) throw new Error(result.reason);
  return result.path;
};
const isNear = (value: number, expected: number, gap: number) => expect(Math.abs(value - expected), `${value} замість ${expected}`).toBeLessThanOrEqual(gap);

describe("лазіння крутим схилом", () => {
  const route = { from: FOOT, goal: top(1.5) };
  /// 4 м убік і 6 м угору — 7,2 м уздовж схилу; решта 5 м — рівним.
  const slopeMm = Math.hypot(4000, 6000);

  it("коштує вдвічі від довжини вздовж схилу, а власною швидкістю — рівно", () => {
    expect(go([hill(1.5)], { ...route, mode: "walk" })).toEqual({ ok: false, reason: "blocked" });
    const slow = open(go([hill(1.5)], route));
    const quick = open(go([hill(1.5)], { ...route, ownSpeeds: ["climb"] }));
    isNear(quick.costMm, 5000 + slopeMm, 60);
    /// На краях схилу по клітинці сітки (250 мм) теж іде за лазіння.
    isNear(slow.costMm - quick.costMm, slopeMm + 250, 260);
    isNear(open(go([hill(1.5)], { from: route.goal, goal: route.from })).costMm, slow.costMm, 60);
  });

  it("навскоси теж міряється прямою, а не сходинками сітки", () => {
    const from: Vec3Mm = [2600, 0, 4000];
    const goal: Vec3Mm = [7400, 6000, 6000];
    const [foot, brow]: Vec3Mm[] = [[3000, 0, 4000 + 2000 / 12], [7000, 6000, 6000 - 2000 / 12]];
    isNear(open(go([hill(1.5)], { from, goal, ownSpeeds: ["climb"] })).costMm, findDistanceMm(from, foot) + findDistanceMm(foot, brow) + findDistanceMm(brow, goal), 60);
  });

  it("шлях лежить на схилі, і план називає підйомом саме його", () => {
    const node = hill(1.5);
    const path = open(go([node], route));
    for (const [x, y, z] of path.points) isNear(y, findTerrainHeight(node, x, z)!, 60);
    expect(path.climbs?.length).toBeGreaterThan(0);
    for (const index of path.climbs!) expect(path.points[index][0]).toBeGreaterThan(2500);
    for (const index of path.climbs!) expect(path.points[index][0]).toBeLessThan(7500);
  });

  /// Під самою межею ходять, над нею лізуть: між ними немає схилу, яким не можна ніяк.
  it.each([0.8, 1, 1.04, 1.05, 1.06, 1.1, 1.3, 1.8, 2.5, 4])("нахил %f долають угору, вниз і навскоси", (tilt) => {
    const ways = [
      { nodes: [hill(tilt)], ends: [FOOT, top(tilt)] },
      { nodes: [ground((x, z) => clamp((x + z) / Math.SQRT2 - 5, 4) * tilt)], ends: [[2000, 0, 2000], [9000, tilt * 4000, 9000]] as Vec3Mm[] },
    ];
    for (const { nodes, ends: [low, high] } of ways)
      for (const [from, goal] of [[low, high], [high, low]]) {
        expect(go(nodes, { from, goal }).ok).toBe(true);
        /// На самій межі округлення висот до міліметра вирішує по-різному, тож там певне лише лазіння.
        if (tilt !== 1.05) expect(go(nodes, { from, goal, mode: "walk" }).ok).toBe(tilt < 1.05);
      }
  });

  it("схил, що поволі крутішає повз межу, долають від низу до верху", () => {
    const bowl = ground((x) => (clamp(x - 1, 9) ** 2) / 8);
    for (const size of ["TINY", "MEDIUM", "LARGE", "HUGE"] as const) {
      const [low, high]: Vec3Mm[] = [[1000, 0, 6000], [11_500, 81 / 8 * 1000, 6000]];
      expect(go([bowl], { from: low, goal: high, body: findActorBody(size) }).ok, size).toBe(true);
      expect(go([bowl], { from: high, goal: low, body: findActorBody(size) }).ok, size).toBe(true);
    }
  });

  it("стояти посеред схилу не можна так само, як на прямовисному уступі", () => {
    const space = buildWorldSpace([hill(1.5)]);
    expect(space.findSurfaceNear([5000, 3000, 6000])).toBeNull();
    expect(space.listAllSurfaces(5000, 6000)).toMatchObject([{ y: 3000 }]);
    expect(go([hill(1.5)], { from: FOOT, goal: [5000, 3000, 6000] })).toEqual({ ok: false, reason: "invalid" });
    const cliff = [ground(() => 0), slab("cliff", [9000, 6000, 6000], [6000, 6000, 12_000])];
    for (const nodes of [[hill(1.5)], cliff]) {
      const [world, budget] = [buildWorldSpace(nodes), { leftMm: 9000, wholeMm: 9000 }];
      const plan = planPath(world, open(go(nodes, route)), HERO, budget, "climb");
      expect(plan.turns).toBeGreaterThan(1);
      expect(plan.stop!.at[1]).toBeLessThan(500);
    }
  });

  it("лежачи не лізуть", () => {
    expect(go([hill(1.5)], { ...route, isCrawling: true, mode: "walk" }).ok).toBe(false);
    expect(go([hill(1.5)], { ...route, isCrawling: true }).ok).toBe(false);
  });

  it("з води вилазять на крутий берег", () => {
    const shore = ground((x) => clamp(x - 3, 5) * 1.6 - 5);
    const lake: WorldNode = { id: "lake", kind: "water", at: [6000, 0, 6000], yaw: 0, size: [12_000, 5000, 12_000], style: "still" };
    const [afloat, bank]: Vec3Mm[] = [[1500, -1300, 6000], [10_000, 3000, 6000]];
    expect(go([shore, lake], { from: afloat, goal: bank, mode: "walk" }).ok).toBe(false);
    const swum = open(go([shore, lake], { from: afloat, goal: bank }));
    expect(swum.costMm).toBeGreaterThan(findDistanceMm(afloat, bank));
    expect(go([shore, lake], { from: bank, goal: afloat }).ok).toBe(true);
  });

  it("чужий простір на схилі сповільнює, а ворог не пускає", () => {
    const crowd = Array.from({ length: 9 }, (_, index) => ({ at: [5000, 3000, index * 1500] as Vec3Mm, body: findActorBody("LARGE") }));
    const free = open(go([hill(1.5)], route)).costMm;
    expect(open(go([hill(1.5)], { ...route, occupants: crowd.map((one) => ({ ...one, isHostile: false })) })).costMm).toBeGreaterThan(free + 1000);
    expect(go([hill(1.5)], { ...route, occupants: crowd.map((one) => ({ ...one, isHostile: true })) }).ok).toBe(false);
    const web = { factor: 2, isSolid: false, isIn: ([x]: Vec3Mm) => x >= 4000 && x <= 6000 };
    isNear(open(go([hill(1.5)], { ...route, zones: [web] })).costMm - free, slopeMm / 2, 400);
  });

  it("на підлогу, що нависла над схилом, повітрям не злізе й найменший", () => {
    const [space, tiny] = [buildWorldSpace([hill(1.5), slab("deck", [2250, 5000, 6000], [4500, 100, 12_000])]), findActorBody("TINY")];
    for (const from of [FOOT, top(1.5)]) expect(findWorldPath(space, { from, goal: [2000, 5000, 6000], body: tiny, mode: "climb" }).ok).toBe(false);
  });

  it("зі схилу лізуть далі на уступ і назад, а рівна полиця посередині дає спинитися", () => {
    const cliff = [ground((x) => clamp(x - 3, 9) * 1.5), ground(() => 16, [12_000, 0, 0])];
    const [low, high]: Vec3Mm[] = [FOOT, [15_000, 16_000, 6000]];
    for (const [from, goal] of [[low, high], [high, low]]) expect(go(cliff, { from, goal }).ok).toBe(true);
    const shelf = [ground((x) => clamp(x - 3, 2) * 1.5 + clamp(x - 6, 2) * 1.5)];
    const path = open(go(shelf, { from: FOOT, goal: [10_000, 6000, 6000] }));
    const plan = planPath(buildWorldSpace(shelf), path, HERO, { leftMm: 10_500, wholeMm: 10_500 }, "climb");
    isNear(plan.stop!.at[1], 3000, 60);
  });

  it("крутий дах — такий самий схил", () => {
    const roof: WorldNode = { id: "roof", kind: "roof", at: [6000, 0, 6000], yaw: 0, size: [12_000, 6000, 6000], material: "slate", shape: "gable" };
    const [from, goal]: Vec3Mm[] = [[6000, 0, 1500], [6000, 0, 10_500]];
    const yard = [ground(() => 0), roof];
    expect(go(yard, { from, goal, mode: "walk" }).ok).toBe(false);
    const path = open(go(yard, { from, goal, ownSpeeds: ["climb"] }));
    expect(Math.max(...path.points.map(([, y]) => y))).toBeGreaterThan(5500);
    isNear(path.costMm, 3000 + 2 * Math.hypot(3000, 6000), 400);
  });
});
