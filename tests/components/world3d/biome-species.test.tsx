// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { plantCover } from "@/components/games/world3d/foliage";
import { buildGroundMap } from "@/components/games/world3d/ground-map";
import { BIOMES, findBiomeCode, type Biome, type TerrainPaint, type WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

/// Ґрунти, на які пензель справді кладе цей біом.
const GROUNDS: Record<Biome, TerrainPaint[]> = { meadow: ["meadow"], forest: ["autumn", "moss"], shore: ["sand", "gravel"], marsh: ["moss", "mud"], autumn: ["autumn"], rocky: ["gravel", "rock"] };
const NATURAL_DENSITY = "4";

function listPlants(biome: Biome, paint: TerrainPaint, seed: number) {
  const nodes: WorldNode[] = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => paint })
    .map((node) => ({ ...node, growth: { seed, biomes: findBiomeCode(biome).repeat(node.paint.length), density: NATURAL_DENSITY.repeat(node.paint.length) } }));
  const ground = readGround(nodes);
  ground.map = buildGroundMap(ground, nodes);
  return plantCover(ground, 24_000, () => false);
}

const CORNERS = [-15, -5, 5].flatMap((x) => [-15, -5, 5].map((z) => [x, z] as const));

describe.each(BIOMES)("біом «%s»", (biome) => {
  it.each(GROUNDS[biome])("на ґрунті «%s» кожен квадрат 10 × 10 м має щонайменше чотири види рослин", (paint) => {
    const poor = [1, 2, 3].flatMap((seed) => {
      const plants = listPlants(biome, paint, seed);
      return CORNERS.flatMap(([x, z]) => {
        const kinds = new Set(plants.filter((plant) => plant.x >= x && plant.x < x + 10 && plant.z >= z && plant.z < z + 10).map(({ name }) => name));
        return kinds.size < 4 ? [`зерно ${seed}, ${x}:${z}: ${[...kinds].join(", ")}`] : [];
      });
    });
    expect(poor).toEqual([]);
  }, 60_000);
});
