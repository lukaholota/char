import { describe, expect, it } from "vitest";
import { findTopGround } from "@/rules/world3d/edit/terrain-brush";
import type { TerrainNode } from "@/rules/world3d/nodes";

const slope: TerrainNode = {
  id: "land", kind: "terrain", at: [0, 0, 0], yaw: 0, cell: 1000, columns: 4, rows: 4,
  heights: Array.from({ length: 25 }, (_, index) => (index % 5) * 500), paint: "g".repeat(16),
};

describe("findTopGround", () => {
  it("reaches the highest ground under the dragged rectangle", () => {
    expect(findTopGround([slope], [2000, 1000, 2000], 2000, 2000)).toBe(1500);
  });

  it("never goes below the dragged height, even off the land", () => {
    expect(findTopGround([slope], [1000, 3000, 1000], 1000, 1000)).toBe(3000);
    expect(findTopGround([], [0, 200, 0], 1000, 1000)).toBe(200);
  });
});
