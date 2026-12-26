import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import type { StairsNode, WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildSpiral, findSpiralStep } from "@/rules/world3d/spiral";
import { placeLocal, rotateFlat, roundVec } from "@/rules/world3d/units";

const buildHelix = (turn: StairsNode["turn"], rise: number, diameter: number, yaw = 0): StairsNode => ({ id: "stairs", kind: "stairs", at: [0, 0, 0], yaw, size: [diameter, rise, diameter], material: "timber", turn });

it.each([["spiralRight", 1], ["spiralLeft", -1]] as const)("%s: перша сходинка попереду, центр — з названого боку", (turn, expected) => {
  const stairs = buildHelix(turn, 3000, 1500, 90);
  const { steps, lane, side } = buildSpiral(stairs);
  const [first, second] = steps.map(({ yaw }) => placeLocal(stairs.at, stairs.yaw + yaw, [0, 0, lane]));
  const ahead = rotateFlat(0, 1, 90);
  expect((second[0] - first[0]) * ahead.x + (second[2] - first[2]) * ahead.z).toBeGreaterThan(100);
  const right = rotateFlat(-1, 0, 90);
  expect(Math.sign((stairs.at[0] - first[0]) * right.x + (stairs.at[2] - first[2]) * right.z)).toBe(expected);
  expect(side).toBe(expected);
});

it.each([["spiralRight", -1], ["spiralLeft", 1]] as const)("знайдений шлях угору %s закручується в названий бік", (turn, expected) => {
  const stairs = buildHelix(turn, 3600, 1900);
  const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [9000, 300, 9000], material: "planks", holes: [] };
  const { side, landing } = buildSpiral(stairs);
  const path = findWorldPath(buildWorldSpace([floor, stairs]), { from: [side * 3000, 0, -2500], goal: roundVec(landing.center), body: findActorBody("MEDIUM"), mode: "walk" });
  if (!path.ok) throw new Error(path.reason);
  const angles = path.path.points.filter(([, y]) => y > 200 && y < 3400).map(([x, , z]) => Math.atan2(x - stairs.at[0], z - stairs.at[2]));
  const turned = angles.slice(1).reduce((sum, angle, index) => sum + Math.atan2(Math.sin(angle - angles[index]), Math.cos(angle - angles[index])), 0);
  expect(Math.sign(turned)).toBe(expected);
  expect(Math.abs(turned)).toBeGreaterThan(1.5 * Math.PI);
});

describe("погляд", () => {
  const space = buildWorldSpace([buildHelix("spiralRight", 5400, 2000)]);
  it("крізь сходинку й стовп не видно, понад сходинкою видно", () => {
    expect(space.isRayClear([700, 100, 150], [700, 5000, 150], BLOCKS_SIGHT)).toBe(false);
    expect(space.isRayClear([-300, 1500, 0], [300, 1500, 0], BLOCKS_SIGHT)).toBe(false);
    expect(space.isRayClear([800, 1500, 500], [1500, 1500, 900], BLOCKS_SIGHT)).toBe(true);
  });

  it("під сходинкою до наступної за нею щілини немає", () => {
    const { steps } = buildSpiral(buildHelix("spiralRight", 5400, 2000));
    const open = steps.slice(0, -2).filter(({ yaw, top }, index) => {
      const [from, to] = [yaw, steps[index + 2].yaw].map((turn) => placeLocal([0, 0, 0], turn, [0, top + 5, 700]));
      return space.isRayClear(from, to, BLOCKS_SIGHT);
    });
    expect(open).toEqual([]);
  });
});

it("сходинка під точкою — та, що найближча до ніг", () => {
  const spiral = buildSpiral(buildHelix("spiralLeft", 7200, 2000));
  const [low, high] = [spiral.steps[2], spiral.steps[18]];
  expect(high.yaw - low.yaw).toBe(360);
  const spot = placeLocal([0, 0, 0], low.yaw, [0, 0, 700]);
  expect(findSpiralStep(spiral, [spot[0], low.top + 90, spot[2]])).toMatchObject({ index: 2, top: low.top });
  expect(findSpiralStep(spiral, [spot[0], high.top - 90, spot[2]])).toMatchObject({ index: 18, top: high.top });
  expect(findSpiralStep(spiral, [1500, 0, 0])).toBeNull();
});
