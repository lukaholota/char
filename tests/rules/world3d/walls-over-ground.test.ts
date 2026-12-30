import { describe, expect, it } from "vitest";
import { buildWallChain, layWallsOnGround } from "@/rules/world3d/edit/walls";
import type { TerrainNode } from "@/rules/world3d/nodes";

/// Рівно до x = 6 м, далі схил угору на метр на кожен метр.
const hill: TerrainNode = {
  id: "land", kind: "terrain", at: [0, 0, 0], yaw: 0, cell: 3000, columns: 4, rows: 4,
  heights: Array.from({ length: 25 }, (_, index) => Math.max(0, (index % 5) - 2) * 3000), paint: "g".repeat(16),
};

let next = 0;
const makeId = () => `wall-${next++}`;
const draw = (toX: number, y = 0) => buildWallChain([[0, 3000], [toX, 3000]], false, y, { height: 3000, thickness: 300, material: "brick" }, makeId);

describe("layWallsOnGround", () => {
  it("keeps one piece on level land and sets it on the ground", () => {
    const walls = layWallsOnGround([hill], draw(5000, 2000), makeId);
    expect(walls).toHaveLength(1);
    expect([walls[0].at[1], walls[0].size[1]]).toEqual([0, 3000]);
  });

  it("climbs a slope in steps that leave no gap under or between them", () => {
    const walls = layWallsOnGround([hill], draw(12_000), makeId);
    expect(walls.length).toBe(4);
    expect(walls.map(({ at }) => at[1])).toEqual([0, 0, 0, 3000]);
    expect(walls.map(({ at, size }) => at[1] + size[1])).toEqual([3000, 3000, 6000, 9000]);
    expect(walls.reduce((sum, { size }) => sum + size[0], 0)).toBe(12_000);
  });

  it("leaves walls off the land as drawn", () => {
    expect(layWallsOnGround([], draw(12_000, 500), makeId)[0].at[1]).toBe(500);
  });
});
