import { describe, expect, it } from "vitest";
import { keepApart, type Wall } from "@/components/games/world3d/draw-cliffs";
import { createDice } from "@/components/games/world3d/mesh-writer";
import { finishSteps } from "@/rules/world3d/movement/steps";

const listWalls = (count: number): Wall[] => {
  const dice = createDice(7);
  return Array.from({ length: count }, (_, rank) => ({ x: dice.between(-14, 14), y: dice.between(0, 5), z: dice.between(-14, 14), out: [1, 0] as const, top: 5, foot: 0, sod: 0, rank, seed: rank }));
};

describe("місця брил на урвищі", () => {
  it.each([0.8, 1.15, 2.1])("пошук серед сусідніх клітинок дає те саме, що повний перебір: відступ %s м", (apart) => {
    const walls = listWalls(1500);
    const expected = walls.reduce<Wall[]>((kept, wall) => (kept.every((other) => Math.hypot(wall.x - other.x, (wall.y - other.y) * 1.45, wall.z - other.z) > apart) ? [...kept, wall] : kept), []);
    const found = finishSteps(keepApart(walls, { apart, wide: [0, 0], high: [1, 1], out: [0, 0], chips: 0, split: 0 }));
    expect(expected.length).toBeGreaterThan(80);
    expect(found).toEqual(expected);
  });
});
