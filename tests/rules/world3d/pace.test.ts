import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findCrowdFactor, rateCrowd } from "@/rules/world3d/movement/crowd";
import { AIR, buildPace, DEEP, findReachMm, spendMove, WALL, widenLimits } from "@/rules/world3d/movement/pace";
import { findPaintCode, type WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath, findWorldRoute, type Occupant, type PathRequest, type PathResult, type WorldMoveMode } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { toFeet, toMm, type Vec3Mm } from "@/rules/world3d/units";

const HERO = findActorBody("MEDIUM");
const FLOOR: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [60_000, 300, 60_000], material: "planks", holes: [] };
const DRY = buildWorldSpace([FLOOR]);
const LAND = { isDifficult: false };
const feet = (result: PathResult) => (result.ok ? Math.round(toFeet(result.path.costMm)) : result.reason);
const go = (feetFar: number, request: Partial<PathRequest>, via: Vec3Mm[] = []) => findWorldRoute(DRY, { from: [0, 0, 0], goal: [toMm(feetFar), 0, 0], body: HERO, mode: "walk", ...request }, via);

describe("ціна руху", () => {
  it("власна швидкість діє лише у своєму середовищі, надбавки складаються", () => {
    const human = buildPace({ mode: "swim" });
    expect([human.hasOwnSpeed, human.findFactors(DEEP, 1), human.findFactors(LAND, 1), human.findFactors({ isDifficult: true }, 2)]).toEqual([false, { own: Infinity, foot: 2 }, { own: Infinity, foot: 1 }, { own: Infinity, foot: 2 }]);
    const fish = buildPace({ mode: "swim", ownSpeeds: ["swim"] });
    expect([fish.findFactors(DEEP, 1).own, fish.findFactors({ isDifficult: false, isWading: true }, 1).own, fish.findFactors(DEEP, 2).own, fish.findFactors(LAND, 1).own]).toEqual([1, 1, 2, Infinity]);
    expect(buildPace({ mode: "climb", ownSpeeds: ["climb"] }).findFactors(WALL, 1)).toEqual({ own: 1, foot: 2 });
    expect(buildPace({ mode: "fly" }).findFactors(AIR, 1)).toEqual({ own: 1, foot: Infinity });
    expect(buildPace({ mode: "walk", isCrawling: true }).findFactors({ isDifficult: true }, 1).foot).toBe(3);
    expect(buildPace({ mode: "swim", isCrawling: true }).findFactors(DEEP, 1).foot).toBe(2);
  });

  it("дві межі над однією витратою: спершу власна, далі залишок ходьби", () => {
    const [limits, water] = [{ ownMm: 20, footMm: 30 }, { own: 1, foot: 2 }];
    expect(findReachMm(0, water, limits)).toBe(25);
    expect(spendMove(0, 25, water, limits)).toBe(30);
    expect(spendMove(0, 26, water, limits)).toBe(Infinity);
    expect(spendMove(25, 2, water, limits)).toBe(29);
    expect(findReachMm(0, { own: 1, foot: Infinity }, { ownMm: Infinity, footMm: 0 })).toBe(Infinity);
    expect(widenLimits(limits, 2, 1)).toEqual({ ownMm: 41, footMm: 61 });
  });
});

describe("плавання й лазіння сушею", () => {
  it("сухою підлогою плавець і скелелаз ідуть за швидкістю ходьби, і проміжні точки цього не обходять", () => {
    for (const [mode, own] of [["swim", "swim"], ["climb", "climb"]] as const) {
      const request = { mode, ownSpeeds: [own], maxCostMm: toMm(60), walkLimitMm: toMm(30) };
      expect(feet(go(55, request)), mode).toBe("out_of_range");
      expect(feet(go(29, request)), mode).toBe(29);
      expect(feet(go(55, request, [[toMm(20), 0, 0], [toMm(40), 0, 0]])), mode).toBe("out_of_range");
    }
  });

  it("риба без ходьби сушею не йде", () => {
    expect(feet(go(5, { mode: "swim", ownSpeeds: ["swim"], maxCostMm: toMm(40), walkLimitMm: 0 }))).toBe("out_of_range");
  });

  it("витрачене у воді не повертається на березі", () => {
    const bed: WorldNode = { id: "bed", kind: "terrain", at: [-10_000, 0, -10_000], yaw: 0, cell: 2000, columns: 10, rows: 10, heights: Array.from({ length: 121 }, (_, index) => (index % 11 < 6 ? -1300 : 0)), paint: findPaintCode("grass").repeat(100) };
    const lake: WorldNode = { id: "lake", kind: "water", at: [-4000, 0, 0], yaw: 0, size: [8000, 1300, 20_000], style: "still" };
    const space = buildWorldSpace([bed, lake]);
    const swim = (walkFeet: number) => findWorldPath(space, { from: [-8000, -1300, 0], goal: [6000, 0, 0], body: HERO, mode: "swim", ownSpeeds: ["swim"], maxCostMm: toMm(60), walkLimitMm: toMm(walkFeet) });
    expect(swim(60).ok).toBe(true);
    expect(feet(swim(30))).toBe("out_of_range");
  });
});

it("лежачий повзе вдвічі дорожче, важкою місцевістю — втричі", () => {
  expect(feet(go(30, { isCrawling: true, maxCostMm: toMm(30) }))).toBe("out_of_range");
  expect(feet(go(15, { isCrawling: true, maxCostMm: toMm(30.1) }))).toBe(30);
  const mud: WorldNode = { id: "mud", kind: "zone", use: "difficult", at: [0, 0, 0], yaw: 0, size: [60_000, 1000, 60_000] };
  expect(feet(findWorldPath(buildWorldSpace([FLOOR, mud]), { from: [0, 0, 0], goal: [toMm(10), 0, 0], body: HERO, mode: "walk", isCrawling: true }))).toBe(30);
});

describe("крізь чужий простір", () => {
  const corridor = buildWorldSpace([{ ...FLOOR, size: [300, 300, 10_000] } as WorldNode]);
  const pass = (ruleset: "RULES_2014" | "RULES_2024", size: string, other: Partial<Occupant> = {}, moverSize = "MEDIUM") => {
    const occupants = [{ at: [0, 0, 0] as Vec3Mm, body: findActorBody(size), isHostile: true, ...other }];
    const result = findWorldPath(corridor, { from: [0, 0, -4000], goal: [0, 0, 4000], body: findActorBody(moverSize), mode: "walk", occupants, ruleset });
    return !result.ok ? "ні" : result.path.costMm > 8100 ? "важко" : "вільно";
  };
  it("ворога минають за різниці у два розміри, в обох редакціях", () => {
    for (const ruleset of ["RULES_2014", "RULES_2024"] as const) {
      expect([pass(ruleset, "MEDIUM"), pass(ruleset, "LARGE"), pass(ruleset, "HUGE"), pass(ruleset, "LARGE", {}, "SMALL")], ruleset).toEqual(["ні", "ні", "важко", "важко"]);
    }
  });

  it("союзник сповільнює лише у 2014, крихітний і недієздатний — винятки 2024", () => {
    const ally = { isHostile: false };
    expect([pass("RULES_2014", "MEDIUM", ally), pass("RULES_2014", "MEDIUM", { isIncapacitated: true }), pass("RULES_2014", "TINY")]).toEqual(["важко", "ні", "важко"]);
    expect([pass("RULES_2024", "MEDIUM", ally), pass("RULES_2024", "MEDIUM", { isIncapacitated: true }), pass("RULES_2024", "TINY")]).toEqual(["вільно", "важко", "вільно"]);
  });

  it("хто вже стоїть у чужому просторі, виходить із нього", () => {
    const foe: Occupant = { at: [0, 0, 0], body: HERO, isHostile: true };
    const rate = (from: Vec3Mm) => findCrowdFactor([0, 0, 0], HERO, rateCrowd(from, HERO, [foe], "RULES_2014"));
    expect([rate([0, 0, 200]), rate([0, 0, 5000])]).toEqual([2, Infinity]);
  });
});

it("літун будь-якого розміру не проходить крізь стіну будь-якої товщини й кута", () => {
  const leaks: string[] = [];
  for (const size of ["TINY", "SMALL", "MEDIUM"]) for (const thick of [80, 150, 300]) for (const yaw of [0, 45]) {
    const space = buildWorldSpace([FLOOR, { id: "w", kind: "wall", at: [0, 0, 0], yaw, size: [40_000, 12_000, thick], material: "fieldstone", openings: [] }]);
    const slant = yaw ? Math.SQRT1_2 : 1;
    const goal: Vec3Mm = [yaw ? 2121 : 0, 1500, Math.round(3000 * slant)];
    for (const start of [3000, 700]) for (const dx of [0, 180, 360]) {
      const from: Vec3Mm = [yaw ? -Math.round(start * slant) : dx, 1500, -Math.round(start * slant) - (yaw ? 0 : dx)];
      if (findWorldPath(space, { from, goal, body: findActorBody(size), mode: "fly", maxCostMm: toMm(30) }).ok) leaks.push(`${size} ${thick} ${yaw} ${start} ${dx}`);
    }
  }
  expect(leaks).toEqual([]);
}, 60_000);

/// Міряємо працю, а не секунди: машина буває зайнята.
describe("спільна праця маршруту", () => {
  const countChecks = (mode: WorldMoveMode, height: number) => {
    const space = buildWorldSpace(buildMillWorld().nodes);
    let checks = 0;
    const counted = { ...space, isBodyClear: (...args: Parameters<typeof space.isBodyClear>) => (checks++, space.isBodyClear(...args)) };
    const via = Array.from({ length: 12 }, (_, index): Vec3Mm => (index % 2 ? [-15_000, height, -15_000] : [15_000, height, 15_000]));
    findWorldRoute(counted, { from: [-6000, 0, -4000], goal: [0, 40_000, 0], body: HERO, mode, maxCostMm: 500_000 }, via);
    return checks;
  };
  it("дванадцять точок у повітрі не коштують дванадцяти пошуків", () => {
    expect(countChecks("fly", 4000)).toBeLessThan(80_000);
  }, 60_000);
});
