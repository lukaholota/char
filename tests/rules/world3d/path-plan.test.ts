import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import { findWorldPath, type WorldPath } from "@/rules/world3d/path";
import { countPassedPoints, listSlowdowns, planPath } from "@/rules/world3d/path-plan";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld, MILL_GALLERY_MM } from "@/rules/world3d/templates/mill";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";

const body = findActorBody("MEDIUM");
/// Рівна підлога, де від x = 10 футів починається важка місцевість.
const floor = {
  findSurfaceNear: (point: Vec3Mm) => ({ y: 0, supportId: "floor", isDifficult: point[0] > toMm(10), slope: 0 }),
  isBodyClear: () => true,
  findWaterTop: () => null as number | null,
};
const walk = (feet: number, costFeet: number): WorldPath => ({ points: [[0, 0, 0], [toMm(feet), 0, 0]], costMm: toMm(costFeet), lengthMm: toMm(feet), supportId: "floor" });

describe("план шляху", () => {
  it("10 футів звичайної й 5 футів важкої місцевості коштують 20 футів", () => {
    const plan = planPath(floor, walk(15, 20), body, null);
    expect(plan.steps.at(-1)!.costMm).toBeCloseTo(toMm(20), 0);
    const atTen = plan.steps.filter((step) => !step.slowdown).at(-1)!;
    expect(Math.abs(atTen.costMm - toMm(10))).toBeLessThan(200);
    expect(plan.stop).toBeNull();
    expect(plan.turns).toBe(1);
  });

  it("зупиняє там, де закінчується рух, і рахує ходи", () => {
    const plan = planPath(floor, walk(50, 50), body, { leftMm: toMm(20), wholeMm: toMm(30) });
    expect(plan.stop!.costMm).toBeLessThanOrEqual(toMm(20));
    expect(plan.stop!.costMm).toBeGreaterThan(toMm(18.5));
    expect(plan.turns).toBe(2);
    expect(planPath(floor, walk(81, 81), body, { leftMm: toMm(20), wholeMm: toMm(30) }).turns).toBe(4);
  });

  it("не пропонує зупинку, коли рух вичерпано або стати ніде", () => {
    expect(planPath(floor, walk(20, 20), body, { leftMm: 0, wholeMm: toMm(30) }).stop).toBeNull();
    expect(planPath({ ...floor, isBodyClear: () => false }, walk(50, 50), body, { leftMm: toMm(20), wholeMm: toMm(30) }).stop).toBeNull();
    expect(planPath(floor, walk(20, 20), body, { leftMm: 0, wholeMm: 0 }).turns).toBe(Infinity);
  });

  it("дугу стрибка не притягує до землі й не зупиняє в повітрі", () => {
    const leap: WorldPath = { points: [[0, 0, 0], [3000, 1000, 0], [6000, 0, 0]], costMm: 6400, lengthMm: 6325, supportId: "floor" };
    const nearGround = { ...floor, findSurfaceNear: (point: Vec3Mm) => (point[1] < 60 ? floor.findSurfaceNear(point) : null) };
    const plan = planPath(nearGround, leap, body, { leftMm: 3200, wholeMm: 9000 }, "jump");
    expect(plan.isOffGround).toBe(true);
    expect(Math.max(...plan.steps.map((step) => step.at[1]))).toBeCloseTo(1000, 0);
    expect(plan.steps.at(-1)!.costMm).toBeCloseTo(6400, 0);
    expect(plan.stop === null || plan.stop.at[1] < 60).toBe(true);
    expect(planPath(nearGround, leap, body, { leftMm: 3200, wholeMm: 9000 }, "fly").stop!.at[1]).toBeGreaterThan(900);
    expect(planPath(floor, { points: [[0, 0, 0]], costMm: 0, lengthMm: 0, supportId: null }, body, null, "fly").costMm).toBe(0);
  });

  it("орел, що пролетів 30 футів із 80, спиняється в повітрі за 50 футів", () => {
    const high: WorldPath = { points: [[0, 9000, 0], [toMm(70), 9000, 0]], costMm: toMm(70), lengthMm: toMm(70), supportId: null };
    const { stop, turns } = planPath({ ...floor, findSurfaceNear: () => null }, high, body, { leftMm: toMm(50), wholeMm: toMm(80) }, "fly");
    expect(stop!.at[1]).toBe(9000);
    expect(Math.abs(stop!.costMm - toMm(50))).toBeLessThan(250);
    expect(turns).toBe(2);
  });

  it("пливе за власною межею, а сушею — за ходьбою: хід закінчується на березі раніше, ніж плавання", () => {
    const shore = { ...floor, findSurfaceNear: () => ({ y: 0, supportId: "floor", isDifficult: false, slope: 0 }) };
    const budget = { leftMm: toMm(60), wholeMm: toMm(60), walk: { leftMm: toMm(30), wholeMm: toMm(30) } };
    const plan = planPath(shore, walk(50, 50), body, budget, "swim", { ownSpeeds: ["swim"] });
    expect(plan.turns).toBe(2);
    expect(Math.abs(plan.stop!.costMm - toMm(30))).toBeLessThan(250);
    const sea = planPath({ ...shore, findSurfaceNear: () => null, findWaterTop: () => 3000 }, walk(50, 50), body, budget, "swim", { ownSpeeds: ["swim"] });
    expect([sea.turns, sea.stop]).toEqual([1, null]);
  });

  it("не ставить у чужий простір і рахує повзання та натовп", () => {
    const ally = { at: [toMm(8), 0, 0] as Vec3Mm, body, isHostile: false };
    const plan = planPath({ ...floor, findSurfaceNear: () => ({ y: 0, supportId: "floor", isDifficult: false, slope: 0 }) }, walk(30, 35), body, { leftMm: toMm(9), wholeMm: toMm(30) }, "walk", { occupants: [ally] });
    expect(listSlowdowns(plan.steps)).toEqual([{ reason: "terrain", factor: 2 }]);
    expect(plan.stop!.at[0]).toBeLessThan(toMm(8) - 700);
    const crawl = planPath(floor, walk(10, 20), body, { leftMm: toMm(30), wholeMm: toMm(30) }, "walk", { isCrawling: true });
    expect(crawl.steps.at(-1)!.costMm).toBeCloseTo(toMm(20), 0);
  });

  it("називає причину сповільнення й справжній множник", () => {
    const land = { ...floor, findSurfaceNear: () => ({ y: 0, supportId: "floor", isDifficult: false, slope: 0 }) };
    const sea = { ...land, findSurfaceNear: () => null, findWaterTop: () => 3000 };
    const buildZone = (factor: number) => ({ zones: [{ factor, isSolid: false, isIn: ([x]: Vec3Mm) => x > toMm(5) }] });
    const list = (space: typeof land | typeof sea, ...[mode, terms]: [mode: "walk" | "swim" | "climb" | "fly", terms?: Parameters<typeof planPath>[5]]) => {
      const path = mode === "climb" ? { ...walk(20, 20), climbs: [1] } : walk(20, 20);
      return listSlowdowns(planPath(space, path, body, null, mode, terms).steps);
    };
    expect(list(land, "walk")).toEqual([]);
    expect(list(floor, "walk")).toEqual([{ reason: "terrain", factor: 2 }]);
    expect(list(land, "walk", buildZone(3))).toEqual([{ reason: "terrain", factor: 3 }]);
    expect(list(land, "fly", buildZone(2))).toEqual([{ reason: "terrain", factor: 2 }]);
    expect(list(sea, "swim")).toEqual([{ reason: "swim", factor: 2 }]);
    expect(list(sea, "swim", buildZone(2))).toEqual([{ reason: "swim", factor: 3 }]);
    expect(list(land, "climb")).toEqual([{ reason: "climb", factor: 2 }]);
    expect(list(sea, "swim", { ownSpeeds: ["swim"] })).toEqual([]);
    expect(list(sea, "swim", { ownSpeeds: ["swim"], ...buildZone(2) })).toEqual([{ reason: "terrain", factor: 2 }]);
    expect(list(land, "climb", { ownSpeeds: ["climb"] })).toEqual([]);
    expect(list(land, "walk", { isCrawling: true })).toEqual([]);
    expect(list(floor, "walk", { isCrawling: true })).toEqual([{ reason: "terrain", factor: 3 }]);
  });

  it("сповільнення рахує в порядку шляху, а місце старту — ні", () => {
    const [swim, terrain, deeper] = [{ reason: "swim", factor: 2 }, { reason: "terrain", factor: 2 }, { reason: "swim", factor: 3 }] as const;
    expect(listSlowdowns([null, swim, terrain, deeper, swim].map((slowdown) => ({ slowdown })))).toEqual([deeper, terrain]);
    expect(listSlowdowns([{ slowdown: terrain }, { slowdown: null }])).toEqual([]);
  });

  it("на справжніх сходах млина місце зупинки проходить повторний розрахунок у межах руху", () => {
    const space = buildWorldSpace(buildMillWorld().nodes, EMPTY_RUNTIME);
    const from: Vec3Mm = [-6000, 0, -4000];
    const found = findWorldPath(space, { from, goal: [-5900, MILL_GALLERY_MM, -500], body, mode: "walk" });
    if (!found.ok) throw new Error(found.reason);
    for (const feet of [15, 30, 40]) {
      const { stop } = planPath(space, found.path, body, { leftMm: toMm(feet), wholeMm: toMm(30) });
      const again = findWorldPath(space, { from, goal: stop!.at, body, mode: "walk", maxCostMm: toMm(feet) });
      expect(again.ok, `${feet} футів`).toBe(true);
    }
  });

  it("лічить лише точки, пройдені строго до зупинки, і в тому порядку, як їх ставили", () => {
    const plan = planPath(floor, walk(50, 50), body, { leftMm: toMm(20), wholeMm: toMm(30) });
    const atStep = (index: number) => plan.steps[index].at;
    const [early, later, beyond] = [atStep(4), atStep(9), atStep(plan.steps.length - 2)];
    expect(countPassedPoints(plan, plan.stop!, [early, later, beyond])).toBe(2);
    expect(countPassedPoints(plan, plan.stop!, [later, early])).toBe(1);
    expect(countPassedPoints(plan, plan.stop!, [plan.stop!.at])).toBe(0);
    expect(countPassedPoints(plan, plan.stop!, [[early[0], 3000, early[2]]])).toBe(0);
  });
});
