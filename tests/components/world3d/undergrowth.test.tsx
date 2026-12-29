import { describe, expect, it } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { isStubble, listGroves, listHedgeSpots } from "@/components/games/world3d/far-fields";
import { buildFarWoods } from "@/components/games/world3d/build-outskirts";
import { buildGroundMap } from "@/components/games/world3d/ground-map";
import { COVER_SPECIES, type CoverName } from "@/components/games/world3d/cover-species";
import { findSize } from "@/components/games/world3d/foliage";
import { plantUndergrowth } from "@/components/games/world3d/undergrowth";
import { BIOMES, type PropNode, type RoofNode, type TerrainPaint, type WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const putTree = (model: PropNode["model"], x: number, z: number): PropNode => ({ id: `${model}${x}:${z}`, kind: "prop", model, at: [x, 0, z], yaw: 0, scale: 1, level: 0 }) as PropNode;
const layWoods = (trees: readonly WorldNode[], paint: TerrainPaint = "grass", biome?: "forest") => {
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

  it.each([["tallFern", 0.55], ["bracken", 0.55], ["reed", 1.3], ["sapling", 2.5]] as [CoverName, number][])("%s не вищий за %s м", (name, tallest) => {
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

describe("далина за краєм карти", () => {
  const roof = (shape: RoofNode["shape"]): RoofNode => ({ id: shape, kind: "roof", shape, at: [0, 3000, 0], yaw: 0, size: [4000, 2000, 4000], pitch: 0, material: "straw" });
  const listFar = (paint: TerrainPaint, ...things: WorldNode[]) => {
    const spots = buildFarWoods(layWoods(things, paint))!.getAttribute("position");
    return Array.from({ length: spots.count / 12 }, (_, plant) => {
      const [x, z] = [(spots.getX(plant * 12) + spots.getX(plant * 12 + 1)) / 2, (spots.getZ(plant * 12) + spots.getZ(plant * 12 + 1)) / 2];
      return { x, z, far: Math.max(Math.abs(x), Math.abs(z)) - 16, rise: spots.getY(plant * 12 + 2) - spots.getY(plant * 12) };
    }).filter(({ far }) => far < 58);
  };
  type Far = ReturnType<typeof listFar>[number];
  const isDeepIn = ({ x, z }: Far) => [[5, 0], [-5, 0], [0, 5], [0, -5]].every(([dx, dz]) => isStubble(x + dx, z + dz));
  const isOnEdge = ({ x, z }: Far) => new Set([[3, 0], [-3, 0], [0, 3], [0, -3]].map(([dx, dz]) => isStubble(x + dx, z + dz))).size > 1;
  const listBushes = (plants: readonly Far[]) => plants.filter((plant) => plant.rise < 7 && isOnEdge(plant));
  const [farmed, wild] = [listFar("grass", roof("gable")), listFar("grass")];

  it("за селом живопліт різного зросту йде вздовж стерні з прогалинами, а посеред стерні порожньо", () => {
    const bushes = listBushes(farmed);
    expect(bushes.length).toBeGreaterThan(100);
    expect(bushes.filter(({ rise }) => rise < 3.5).length).toBeGreaterThan(20);
    expect(bushes.filter(({ rise }) => rise > 4.8).length).toBeGreaterThan(10);
    expect(farmed.filter(isDeepIn)).toEqual([]);
    const spots = listHedgeSpots({ minX: -16, minZ: -16, maxX: 16, maxZ: 16 }, 1.5).filter(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) > 34 && Math.max(Math.abs(x), Math.abs(z)) < 70);
    const bare = spots.filter(([x, z]) => farmed.every((plant) => Math.hypot(plant.x - x, plant.z - z) > 2.5)).length / spots.length;
    expect(bare).toBeGreaterThan(0.1);
    expect(bare).toBeLessThan(0.5);
  });

  it("без даху карта дика: ліс і кущі ростуть і там, де була б стерня, а склепіння печери — не дах", () => {
    expect(listBushes(wild).length).toBeLessThan(listBushes(farmed).length / 3);
    expect(wild.some(isDeepIn)).toBe(true);
    expect(listFar("grass", roof("vault"))).toEqual(wild);
    expect(listFar("moss", roof("gable")).some(isDeepIn)).toBe(true);
  });

  it("перший дах не пересаджує дерев: зникають лише ті, що стояли на стерні", () => {
    const kept = new Set(farmed.map(({ x, z }) => `${x}:${z}`));
    expect(wild.filter(({ x, z }) => !kept.has(`${x}:${z}`) && !isStubble(x, z))).toEqual([]);
  });

  it("гайок стоїть посеред луки і в селі, і в дикому краї", () => {
    const [grove] = listGroves({ minX: -16, minZ: -16, maxX: 16, maxZ: 16 }).filter(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) < 16 + 48 && Math.max(Math.abs(x), Math.abs(z)) > 16 + 28);
    for (const plants of [farmed, wild]) expect(plants.filter(({ x, z, rise }) => rise > 4 && Math.hypot(x - grove[0], z - grove[1]) < 15).length).toBeGreaterThan(12);
  });
});
