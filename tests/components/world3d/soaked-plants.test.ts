import { describe, expect, it } from "vitest";
import type { Ground } from "@/components/games/world3d/build-terrain";
import { isSoaked, type Plant } from "@/components/games/world3d/foliage";

const ground = { waters: [{ id: "pond", kind: "water", at: [0, 1000, 0], yaw: 0, size: [4000, 1000, 4000], style: "pond" }] } as unknown as Ground;
const plant = (name: Plant["name"], x: number, y: number) => ({ name, x, y, z: 0, size: 1.2 }) as Plant;

describe("isSoaked", () => {
  it("removes land plants rooted under the surface, however shallow", () => {
    expect(isSoaked(ground, plant("fern", 0, 0.9))).toBe(true);
  });

  it("keeps water plants and everything on the shore", () => {
    expect(isSoaked(ground, plant("reed", 0, 0.9))).toBe(false);
    expect(isSoaked(ground, plant("fern", 0, 1))).toBe(false);
    expect(isSoaked(ground, plant("fern", 3, 0.5))).toBe(false);
  });
});
