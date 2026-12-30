import { describe, expect, it } from "vitest";
import { listClusterSpots, listRunSpots, RUN_STOPS_METERS } from "@/rules/world3d/spells/crystal-course";

function listRolls(seed: number) {
  let state = seed;
  return () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
}

describe("хід брил до цілі", () => {
  it.each([3, 9, 18])("%s м: росте вперед і вгору та не доходить до цілі", (meters) => {
    const spots = listRunSpots(meters, 40, listRolls(3));
    expect(spots.length).toBeGreaterThan(3);
    spots.slice(1).forEach((spot, index) => {
      expect(spot.share).toBeGreaterThan(spots[index].share);
      expect(spot.height).toBeGreaterThan(spots[index].height);
    });
    expect(spots.at(-1)!.share * meters).toBeLessThanOrEqual(meters - RUN_STOPS_METERS);
    spots.forEach(({ aside }) => expect(Math.abs(aside)).toBeLessThan(0.4));
  });

  it("упритул ходу немає", () => {
    expect(listRunSpots(0.9, 40, listRolls(3))).toEqual([]);
  });

  it("найбільша брила гроно веде й не стає між заклиначем і ціллю", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const [lead, ...others] = listClusterSpots(6, 0.6, 0, listRolls(seed * 977));
      expect(lead.height).toBe(1);
      expect(Math.max(...others.map(({ height }) => height))).toBeLessThan(0.6);
      expect(lead.x < 0 && Math.abs(lead.z) < 0.25).toBe(false);
    }
  });
});
