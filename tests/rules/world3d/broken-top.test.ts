import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findStepTop, listWallSteps, LOWEST_STEP_MM } from "@/rules/world3d/broken-top";
import { listWallLoads } from "@/rules/world3d/edit/wall-load";
import { EMPTY_RUNTIME, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { BLOCKS_SIGHT, buildNodeSolids, splitWallByOpenings } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildTestWall } from "./edit/helpers";

const buildRuin = (id: string, patch: Partial<WallNode> = {}) => buildTestWall(id, { size: [9001, 3200, 400], material: "fieldstone", top: "broken", ...patch });
const IDS = Array.from({ length: 200 }, (_, index) => `ruin-${index}`);
const GATE = { id: "gate", kind: "arch" as const, at: 700, width: 1600, height: 2500, sill: 0 };

describe("зруйнований верх", () => {
  it("рівна стіна лишається одним щаблем своєї висоти", () => {
    for (const top of [undefined, "flat", "crenels", "rail"] as const) expect(listWallSteps(buildRuin("w", { top }))).toEqual([{ from: -4500.5, to: 4500.5, top: 3200 }]);
    expect(listWallSteps(buildRuin("w", { gable: 1000 }))).toHaveLength(1);
    expect(listWallSteps(buildRuin("w", { size: [6000, LOWEST_STEP_MM, 400] }))).toHaveLength(1);
  });

  it("щаблі вкривають усю довжину без щілин, цілими міліметрами, від півтора метра до повної висоти", () => {
    for (const id of IDS) {
      const steps = listWallSteps(buildRuin(id));
      expect(steps[0].from).toBe(-4500.5);
      expect(steps.at(-1)!.to).toBe(4500.5);
      steps.slice(1).forEach((step, index) => expect(step.from).toBe(steps[index].to));
      steps.slice(1).forEach(({ from }) => expect(Number.isInteger(from)).toBe(true));
      for (const { from, to, top } of steps) {
        expect(to - from).toBeGreaterThanOrEqual(399);
        expect(Number.isInteger(top)).toBe(true);
        expect(top).toBeGreaterThanOrEqual(LOWEST_STEP_MM);
      }
      expect(Math.max(...steps.map(({ top }) => top))).toBe(3200);
      expect(new Set(steps.map(({ top }) => top)).size).toBeGreaterThan(1);
    }
  });

  it("форму тримає id: переїзд її не міняє, інша стіна ламається інакше", () => {
    expect(listWallSteps(buildRuin("w", { at: [9000, 40, -7000], yaw: 90 }))).toEqual(listWallSteps(buildRuin("w")));
    expect(new Set(IDS.map((id) => JSON.stringify(listWallSteps(buildRuin(id))))).size).toBeGreaterThan(190);
  });

  it("над отвором лишається перемичка", () => {
    for (const id of IDS) {
      const pieces = splitWallByOpenings(buildRuin(id, { openings: [GATE] }));
      const over = pieces.filter(({ bottom }) => bottom === GATE.height);
      expect(over.reduce((sum, { width }) => sum + width, 0)).toBeCloseTo(GATE.width);
      over.forEach(({ top }) => expect(top).toBeGreaterThanOrEqual(2800));
    }
  });

  it("огляд і укриття беруть ті самі щаблі: над нижчим видно, крізь нього — ні, і пройти не можна", () => {
    const ruin = buildRuin("ruin-3");
    const [steps, space] = [listWallSteps(ruin), buildWorldSpace([ruin])];
    expect(buildNodeSolids(ruin, EMPTY_RUNTIME)).toHaveLength(steps.length);
    for (const { from, to, top } of steps) {
      const x = (from + to) / 2;
      const isHidden = (y: number) => space.findRayHit([x, y, -2000], [x, y, 2000], undefined, BLOCKS_SIGHT) !== null;
      expect(isHidden(top - 40)).toBe(true);
      expect(isHidden(top + 40)).toBe(false);
      expect(space.isBodyClear([x, 0, 0], findActorBody("MEDIUM"))).toBe(false);
      expect(findStepTop(steps, x)).toBe(top);
    }
  });

  it("потаємних дверей у руїні не буває: їх видала б форма верху", () => {
    expect(parseWorldNode(buildRuin("w", { openings: [{ ...GATE, kind: "door" }] }))).not.toBeNull();
    expect(parseWorldNode(buildRuin("w", { openings: [{ ...GATE, kind: "door", isSecret: true }] }))).toBeNull();
    expect(parseWorldNode(buildRuin("w", { top: "flat", openings: [{ ...GATE, kind: "door", isSecret: true }] }))).not.toBeNull();
  });
});

describe("що спирається на стіну", () => {
  const wall = buildRuin("w", { yaw: 90 });
  const place = { yaw: 0, material: "timber" as const };
  const roof: WorldNode = { ...place, id: "roof", kind: "roof", at: [3000, 2900, 0], size: [7000, 2000, 10_000], shape: "gable" };
  const floor: WorldNode = { ...place, id: "floor", kind: "slab", at: [3000, 3200, 0], size: [6000, 200, 9000], holes: [] };
  it("дах, перекриття й стіна згори — опора; сусідні й нижчі — ні", () => {
    const upper = buildRuin("upper", { at: [0, 3200, 0], yaw: 90 });
    const others: WorldNode[] = [{ ...roof, id: "far", at: [30_000, 2900, 0] }, { ...floor, id: "low", at: [3000, 0, 0] }, buildRuin("side", { at: [0, 0, 4000] }), { id: "light", kind: "light", at: [0, 3200, 0], yaw: 0, style: "torch", color: 0, power: 1, reach: 500 }];
    expect(listWallLoads(wall, [wall, roof, floor, upper, ...others]).map(({ id }) => id)).toEqual(["roof", "floor", "upper"]);
  });
});
