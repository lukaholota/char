import { describe, expect, it } from "vitest";
import { listBlades, listPlantSpots, PLANT_FORMS } from "@/rules/world3d/spells/plant-forms";

const createRoll = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

describe("plants grown by spells", () => {
  it.each(PLANT_FORMS)("%s opens every part in time and keeps it on the stem", (form) => {
    const blades = listBlades(form);
    const stems = blades.filter(({ part }) => part === "stem");
    blades.forEach((blade) => {
      const stem = stems[blade.on ?? 0];
      expect(blade.opensAt + blade.open).toBeLessThanOrEqual(1.01);
      expect(blade.root).toBeLessThanOrEqual(stem.length + 0.02);
    });
  });

  it("unfolds a flower in the order seed, stem, leaves, petals", () => {
    const starts = (["seed", "stem", "leaf", "petal"] as const).map((part) => Math.min(...listBlades("flower").filter((blade) => blade.part === part).map(({ opensAt }) => opensAt)));
    expect(starts).toEqual([...starts].sort((left, right) => left - right));
  });

  it("puts a single plant exactly on the spot when there is no ring", () => {
    expect(listPlantSpots(5, 0, createRoll())).toEqual([{ x: 0, z: 0, height: 1, wait: 0 }]);
  });

  it("sows a patch over the whole circle and not only along its edge", () => {
    const reaches = listPlantSpots(40, 3, createRoll(), "patch").map(({ x, z }) => Math.hypot(x, z));
    expect(Math.min(...reaches)).toBeLessThan(1.2);
    expect(Math.max(...reaches)).toBeLessThanOrEqual(3);
  });

  it("surrounds the figure without big gaps and never steps under it", () => {
    const spots = listPlantSpots(14, 0.55, createRoll());
    const turns = spots.map(({ x, z }) => Math.atan2(z, x)).sort((left, right) => left - right);
    const gaps = turns.map((turn, index) => (index ? turn - turns[index - 1] : turn + Math.PI * 2 - turns[turns.length - 1]));
    expect(Math.max(...gaps)).toBeLessThan(0.95);
    spots.forEach(({ x, z, height }) => {
      expect(Math.hypot(x, z)).toBeGreaterThan(0.39);
      expect(Math.hypot(x, z)).toBeLessThan(0.7);
      expect(height).toBeGreaterThan(0.4);
      expect(height).toBeLessThanOrEqual(1);
    });
  });
});
