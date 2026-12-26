import { describe, expect, it } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { buildFarWoods } from "@/components/games/world3d/build-outskirts";
import { buildGroundMap } from "@/components/games/world3d/ground-map";
import { COVER_SPECIES, type CoverName } from "@/components/games/world3d/cover-species";
import { findSize } from "@/components/games/world3d/foliage";
import { plantUndergrowth } from "@/components/games/world3d/undergrowth";
import { BIOMES, type PropNode, type TerrainPaint, type WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const putTree = (model: PropNode["model"], x: number, z: number): PropNode => ({ id: `${model}${x}:${z}`, kind: "prop", model, at: [x, 0, z], yaw: 0, scale: 1, level: 0 }) as PropNode;
const layWoods = (trees: readonly PropNode[], paint: TerrainPaint = "grass", biome?: "forest") => {
  const nodes: WorldNode[] = [...buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => paint }).map((tile) => (biome ? { ...tile, growth: { seed: 0, biomes: String.fromCharCode(97 + BIOMES.indexOf(biome)).repeat(1024), density: "4".repeat(1024) } } : tile)), ...trees];
  const ground = readGround(nodes);
  ground.map = buildGroundMap(ground, nodes);
  return ground;
};

describe("підлісок", () => {
  const [oak, pine] = [putTree("oak", -8000, 0), putTree("pine", 8000, 2000)];

  it("збирає папороть і підріст біля дерева, а не посеред луки", () => {
    const plants = plantUndergrowth(layWoods([oak, pine]), 1);
    expect(plants.length).toBeGreaterThan(12);
    for (const { x, z } of plants) expect(Math.min(Math.hypot(x + 8, z), Math.hypot(x - 8, z - 2))).toBeLessThan(4.7);
    expect(plantUndergrowth(layWoods([]), 1)).toEqual([]);
  });

  it("не пересаджується від правки сусіднього дерева", () => {
    const alone = plantUndergrowth(layWoods([oak]), 1);
    expect(plantUndergrowth(layWoods([oak, pine]), 1).slice(0, alone.length)).toEqual(alone);
  });

  it("рідшає в легкому профілі й не росте на бруківці", () => {
    const full = plantUndergrowth(layWoods([oak, pine]), 1).length;
    const sparse = plantUndergrowth(layWoods([oak, pine]), 0.45).length;
    expect(sparse).toBeGreaterThan(0);
    expect(sparse).toBeLessThan(full);
    expect(plantUndergrowth(layWoods([oak, pine], "cobble"), 1)).toEqual([]);
  });

  it("обсипає валун каменями трьох розмірів і травою", () => {
    const skirt = plantUndergrowth(layWoods([putTree("boulder", 0, 0)]), 1);
    const count = (names: string[]) => skirt.filter(({ name }) => names.includes(name)).length;
    expect(count(["rubble", "stones"])).toBeGreaterThanOrEqual(5);
    expect(count(["short", "lush", "fern", "clover"])).toBeGreaterThanOrEqual(4);
    for (const { x, z } of skirt) expect(Math.hypot(x, z)).toBeLessThan(2.3);
  });

  it("молоді ялинки стоять купками, а між купками порожньо", () => {
    const saplings = plantUndergrowth(layWoods([], "grass", "forest"), 1).filter(({ name }) => name === "sapling");
    expect(saplings.length).toBeGreaterThan(12);
    /// Біля краю карти купку обрізає сам край.
    for (const one of saplings.filter(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) < 11)) expect(saplings.filter(({ x, z }) => Math.hypot(x - one.x, z - one.z) < 4.7).length).toBeGreaterThanOrEqual(3);
    const spots = Array.from({ length: 256 }, (_, index) => [(index % 16) * 2 - 15, Math.floor(index / 16) * 2 - 15]);
    expect(spots.filter(([x, z]) => saplings.every((one) => Math.hypot(one.x - x, one.z - z) > 2)).length).toBeGreaterThan(128);
  });

  it.each([["tallFern", 0.9], ["bracken", 0.9], ["sapling", 2.5]] as [CoverName, number][])("%s не вищий за %s м", (name, tallest) => {
    const rise = (size: number, squeeze: number) => findSize({ name, size, squeeze }) * COVER_SPECIES[name].height * squeeze;
    expect(rise(1.9, 1.2)).toBeCloseTo(tallest);
    expect(rise(0.3, 1)).toBeCloseTo(0.3 * COVER_SPECIES[name].height);
  });
});

it("ліс на обрії має рваний верх", () => {
  const spots = buildFarWoods(layWoods([]))!.getAttribute("position");
  const tops: number[] = [];
  for (let index = 2; index < spots.count; index += 6) if (Math.abs(Math.hypot(spots.getX(index), spots.getZ(index)) - 160) < 25) tops.push(spots.getY(index));
  const middle = tops.reduce((sum, top) => sum + top, 0) / tops.length;
  expect(tops.length).toBeGreaterThan(100);
  expect(Math.sqrt(tops.reduce((sum, top) => sum + (top - middle) ** 2, 0) / tops.length)).toBeGreaterThan(3);
});
