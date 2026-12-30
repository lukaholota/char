import { describe, expect, it } from "vitest";
import { findPitVolume } from "@/components/games/world3d/lawn-clearings";
import type { WorldNode } from "@/rules/world3d/nodes";
import { isInsideVolume } from "@/rules/world3d/space";

const pit: WorldNode = { id: "pit", kind: "cut", at: [0, -3000, 0], yaw: 0, size: [2000, 3300, 2000] };
const isBare = (x: number, y: number, z: number) => findPitVolume(pit).some((volume) => isInsideVolume(volume, [x, y, z]));

describe("findPitVolume", () => {
  it("keeps plants off the pit and its rim, but not off the land around", () => {
    expect(isBare(0, 0, 0)).toBe(true);
    expect(isBare(1200, 0, 0)).toBe(true);
    expect(isBare(1600, 0, 0)).toBe(false);
    expect(isBare(0, 1000, 0)).toBe(false);
  });
});
