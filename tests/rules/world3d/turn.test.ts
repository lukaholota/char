import { describe, expect, it } from "vitest";
import { buildStairs } from "@/rules/world3d/edit/stairs";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { buildSpiral } from "@/rules/world3d/spiral";
import { addDashes, buildTurnKey, canAct, findDragMm, findFacing, findGroupGapMs, findLegDrags, findMoveBudgetMm, findMoveDurationMs, findSpendAfterChange, FRESH_TURN, slowByExhaustion } from "@/rules/world3d/turn";
import { findDistanceMm, placeLocal, type Vec3Mm } from "@/rules/world3d/units";

const measure = (points: readonly Vec3Mm[]) => points.slice(1).reduce((sum, point, index) => sum + findDistanceMm(points[index], point), 0);
function buildTower(turn: "spiralLeft" | "spiralRight") {
  const stairs = buildStairs({ at: [4000, 500, -2000], yaw: 30, width: 1200, rise: 4500, turn, material: "timber", hasRail: false }, "stairs");
  const { steps, lane } = buildSpiral(stairs);
  const climb = steps.map(({ yaw, top }) => placeLocal(stairs.at, stairs.yaw, placeLocal([0, 0, 0], yaw, [0, top, lane])));
  return { nodes: [stairs] as WorldNode[], climb };
}

const speeds = { walk: 30, fly: 0, climb: 40, swim: 20 };

describe("хід і рух", () => {
  it("власна швидкість має власну межу, навіть меншу за ходьбу, а без неї — межа ходьби", () => {
    expect(findMoveBudgetMm(speeds, "walk", [])).toBe(9144);
    expect(findMoveBudgetMm(speeds, "climb", ["prone"])).toBe(12192);
    expect(findMoveBudgetMm(speeds, "swim", [])).toBe(6096);
    expect(findMoveBudgetMm({ ...speeds, swim: 0 }, "swim", [])).toBe(9144);
    expect(findMoveBudgetMm(speeds, "jump", [])).toBe(9144);
    expect(findMoveBudgetMm(speeds, "fly", [])).toBe(0);
    expect(findMoveBudgetMm(speeds, "walk", ["grappled"])).toBe(0);
  });

  it("скутий чи схоплений діє, а недієздатний, приголомшений і непритомний — ні", () => {
    for (const conditions of [[], ["grappled", "restrained", "prone"]]) expect(canAct(conditions)).toBe(true);
    for (const condition of ["incapacitated", "paralyzed", "petrified", "stunned", "unconscious"]) expect(canAct(["prone", condition])).toBe(false);
  });

  it("«Ривок» рахує рази, а підвестися коштує половину ходьби без ривка", () => {
    const mover = { speeds: { ...speeds, walk: 30 }, conditions: [], spend: { spentMm: 3000, dashes: 0 }, isInTurn: true };
    expect(findSpendAfterChange("dash", mover)).toEqual({ spentMm: 3000, dashes: 1 });
    expect(findSpendAfterChange("dash", { ...mover, spend: { spentMm: 3000, dashes: 1 } })).toEqual({ spentMm: 3000, dashes: 2 });
    expect(findSpendAfterChange("stand", mover)).toEqual({ spentMm: 3000 + 4572, dashes: 0 });
    expect(findSpendAfterChange("stand", { ...mover, spend: { spentMm: 4573, dashes: 0 } })).toBeNull();
    expect(findSpendAfterChange("stand", { ...mover, spend: { spentMm: 4573, dashes: 1 } })).toEqual({ spentMm: 4573 + 4572, dashes: 1 });
    expect(findSpendAfterChange("stand", { ...mover, spend: FRESH_TURN, isInTurn: false })).toEqual(FRESH_TURN);
  });

  it("без жодної швидкості ривка немає, а хто лише літає — ривок має", () => {
    const mover = { conditions: [], spend: FRESH_TURN, isInTurn: true };
    expect(findSpendAfterChange("dash", { ...mover, speeds, conditions: ["grappled"] })).toBeNull();
    expect(findSpendAfterChange("dash", { ...mover, speeds: { walk: 0, fly: 40, climb: 0, swim: 0 } })).toEqual({ spentMm: 0, dashes: 1 });
    expect(findSpendAfterChange("dash", { ...mover, speeds: { walk: 0, fly: 0, climb: 0, swim: 40 } })).toEqual({ spentMm: 0, dashes: 1 });
    expect(findSpendAfterChange("dash", { ...mover, speeds: { walk: 0, fly: 0, climb: 40, swim: 0 } })).toEqual({ spentMm: 0, dashes: 1 });
    expect(findSpendAfterChange("stand", { ...mover, speeds: { walk: 0, fly: 40, climb: 0, swim: 0 } })).toBeNull();
    expect(addDashes(24384, 1)).toBe(48768);
  });

  it("виснаження сповільнює кожну швидкість за своєю редакцією", () => {
    const all = { walk: 30, fly: 60, climb: 25, swim: 5 };
    const slow = (ruleset: "RULES_2014" | "RULES_2024") => [0, 1, 2, 5].map((level) => slowByExhaustion(all, level, ruleset));
    expect(slow("RULES_2014")).toEqual([all, all, { walk: 15, fly: 30, climb: 12, swim: 2 }, { walk: 0, fly: 0, climb: 0, swim: 0 }]);
    expect(slow("RULES_2024")).toEqual([all, { walk: 25, fly: 55, climb: 20, swim: 0 }, { walk: 20, fly: 50, climb: 15, swim: 0 }, { walk: 5, fly: 35, climb: 0, swim: 0 }]);
  });

  it("новий раунд того самого учасника — новий хід", () => {
    expect(buildTurnKey(1, 5)).not.toBe(buildTurnKey(2, 5));
  });

  it.each(["spiralLeft", "spiralRight"] as const)("гвинтом %s ідуть утричі довше, а рівним — як завжди", (turn) => {
    const { nodes, climb } = buildTower(turn);
    const straight: Vec3Mm[] = [[0, 500, 0], [0, 500, 3000], [2000, 500, 3000]];
    expect(findDragMm({ points: straight, mode: "walk" }, nodes)).toBe(0);
    for (const points of [climb, [...climb].reverse()]) {
      expect(findLegDrags({ points, mode: "walk" }, nodes)).toEqual(points.slice(1).map(() => 3));
      expect(findDragMm({ points, mode: "walk" }, nodes)).toBeCloseTo(2 * measure(points));
    }
    expect(findLegDrags({ points: [...straight, ...climb.slice(0, 3)], mode: "walk" }, nodes)).toEqual([1, 1, 1, 3, 3]);
  });

  it("повз гвинт, над ним і в повітрі — без затримки", () => {
    const { nodes, climb } = buildTower("spiralLeft");
    expect(findDragMm({ points: climb, mode: "fly" }, nodes)).toBe(0);
    expect(findDragMm({ points: climb.map(([x, y, z]): Vec3Mm => [x, y + 6000, z]), mode: "walk" }, nodes)).toBe(0);
    expect(findDragMm({ points: climb.map(([x, y, z]): Vec3Mm => [x + 3000, y, z]), mode: "walk" }, nodes)).toBe(0);
  });

  it("загін: хоч один шлях гвинтом — проміжок утричі довший, жодного — як завжди", () => {
    const { nodes, climb } = buildTower("spiralLeft");
    const straight: Vec3Mm[] = [[0, 500, 0], [0, 500, 3000]];
    expect(findGroupGapMs([{ points: straight }, { points: [straight[0]] }], nodes)).toBe(350);
    expect(findGroupGapMs([{ points: climb }, { points: climb }], [])).toBe(350);
    expect(findGroupGapMs([{ points: straight }, { points: climb }], nodes)).toBe(1050);
  });

  it("схований гвинт тривалістю себе не видає: гравцеві шлях крізь нього — рівний", () => {
    const { nodes: [stairs], climb } = buildTower("spiralLeft");
    const whole = { settings: DEFAULT_WORLD_SETTINGS, nodes: [{ ...stairs, isSecret: true }] as WorldNode[] };
    const [x, , z] = climb[0];
    const trail = { points: [[x - 100, 500, z], [x + 100, 500, z]] as Vec3Mm[], mode: "walk" as const };
    const shown = projectWorldForPlayer(whole, EMPTY_RUNTIME).document;
    expect(findDragMm(trail, whole.nodes)).toBeGreaterThan(0);
    expect(findDragMm(trail, shown.nodes)).toBe(0);
    expect(findGroupGapMs([trail], shown.nodes)).toBe(350);
    const opened = projectWorldForPlayer(whole, { ...EMPTY_RUNTIME, revealed: [stairs.id] }).document;
    expect(findDragMm(trail, opened.nodes)).toBeGreaterThan(0);
  });

  it("тривалість має межі, обличчя дивиться туди, куди йдуть", () => {
    expect(findMoveDurationMs(1, "walk")).toBe(250);
    expect(findMoveDurationMs(3600, "walk")).toBe(1000);
    expect(findMoveDurationMs(1e9, "climb")).toBe(9000);
    expect(findMoveDurationMs(3900, "walk", ["prone"])).toBe(3000);
    expect(findMoveDurationMs(3600, "fly", ["prone"])).toBe(findMoveDurationMs(3600, "fly"));
    expect(findFacing([0, 0, 0], [1000, 0, 0], 12)).toBe(90);
    expect(findFacing([0, 0, 0], [-1000, 0, 0], 12)).toBe(270);
    expect(findFacing([0, 0, 0], [0, 3000, 0], 12)).toBe(12);
  });
});
