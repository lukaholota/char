import { BIOME_CODES, BIOMES, DENSITY_CODES, findBiomeCode, findHazard, findPaint, findPaintCode, NATURAL_DENSITY, type Biome, type TerrainGrowth, type TerrainNode, type TerrainPaint, type WaterNode, type WorldNode } from "../nodes";
import { rotateFlat, type Vec3Mm } from "../units";
import { findNoise } from "../templates/terrain";
import { listCellsUnder } from "./terrain-brush";

/// keep — лише густота, paint — рослини за покриттям землі, relief — вода, круча й рівнина самі обирають біом.
export type GrowthChoice = Biome | "keep" | "paint" | "relief";
export type GrowthMask = "all" | "flat" | "steep" | TerrainPaint;
/// Без area змінюється вся земля. hasGround — біом кладе й своє покриття.
export type GrowthPlan = { biome: GrowthChoice; density: number; mask: GrowthMask; waters: readonly WaterNode[]; hasGround?: boolean; area?: { center: Vec3Mm; radius: number } };

/// Основне покриття біому й плями другого; share — частка плям.
export const BIOME_GROUNDS: Record<Biome, { main: TerrainPaint; patch: TerrainPaint; share: number }> = {
  meadow: { main: "meadow", patch: "meadow", share: 0 },
  forest: { main: "autumn", patch: "moss", share: 0.5 },
  shore: { main: "sand", patch: "gravel", share: 0.3 },
  marsh: { main: "moss", patch: "mud", share: 0.45 },
  autumn: { main: "autumn", patch: "autumn", share: 0 },
  rocky: { main: "gravel", patch: "rock", share: 0.45 },
};
const PATCH_SIZE_MM = 3600;
/// Покладене навмисно: земля, бруківка, сніг чи попіл лишаються й під новим біомом.
const KEPT_PAINTS: readonly TerrainPaint[] = ["earth", "cobble", "snow", "ice", "salt", "ash"];

export function findBiomePaint(biome: Biome, x: number, z: number): TerrainPaint {
  const { main, patch, share } = BIOME_GROUNDS[biome];
  return findNoise(x, z, PATCH_SIZE_MM) * 0.5 + 0.5 < share ? patch : main;
}

export const isBiome = (choice: GrowthChoice): choice is Biome => BIOMES.some((biome) => biome === choice);

const STEEP_SLOPE = 0.55;
const SHORE_REACH_MM = 3500;
const SHORE_RISE_MM = 1500;

export const listWaters = (nodes: readonly WorldNode[]) => nodes.filter((node): node is WaterNode => node.kind === "water" && node.style !== "fall" && !findHazard(node.style));
export const readGrowthSeed = (tiles: readonly TerrainNode[]) => tiles.find(({ growth }) => growth)?.growth?.seed ?? 0;

/// Повертає лише змінені плитки. Клітинка памʼятає вибір, а не рослини, тож сусідні ділянки не пересіваються.
export function growTerrain(tiles: readonly TerrainNode[], { biome, density, mask, waters, hasGround, area }: GrowthPlan): TerrainNode[] {
  const seed = readGrowthSeed(tiles);
  return tiles.flatMap((tile) => {
    const growth = tile.growth ?? { seed, ...buildWildCells(tile) };
    const [biomes, densities] = [[...growth.biomes], [...growth.density]];
    const paint = [...tile.paint];
    const cells = area ? listCellsUnder(tile, area.center, area.radius) : biomes.keys();
    for (const index of cells) {
      if (!isUnderMask(tile, index, mask)) continue;
      const next = biome === "relief" ? findReliefBiome(tile, index, waters) : isBiome(biome) ? biome : null;
      if (hasGround && next && density > 0) paint[index] = findPaintCode(findGroundUnder(tile, index, next));
      if (biome !== "keep") biomes[index] = findBiomeCode(next);
      densities[index] = DENSITY_CODES[density];
    }
    const codes = paint.join("");
    const ground = codes === tile.paint ? tile : { ...tile, paint: codes };
    const grown = replaceGrowth(ground, { seed: growth.seed, biomes: biomes.join(""), density: densities.join("") });
    return grown.length || ground === tile ? grown : [ground];
  });
}

function findGroundUnder(tile: TerrainNode, index: number, biome: Biome): TerrainPaint {
  const known = findPaint(tile.paint[index]);
  return KEPT_PAINTS.includes(known) ? known : findBiomePaint(biome, ...findCellCenter(tile, index));
}

const findCellCenter = ({ at, cell, columns }: TerrainNode, index: number) => [at[0] + ((index % columns) + 0.5) * cell, at[2] + (Math.floor(index / columns) + 0.5) * cell] as const;

export const reseedTerrain = (tiles: readonly TerrainNode[], seed: number) => tiles.flatMap((tile) => replaceGrowth(tile, { ...(tile.growth ?? buildWildCells(tile)), seed }));

export const buildWildCells = ({ columns, rows }: TerrainNode) => ({ biomes: BIOME_CODES[0].repeat(columns * rows), density: DENSITY_CODES[NATURAL_DENSITY].repeat(columns * rows) });

export function replaceGrowth({ growth: known, ...tile }: TerrainNode, growth: TerrainGrowth): TerrainNode[] {
  const wild = buildWildCells(tile);
  const isWild = growth.seed === 0 && growth.biomes === wild.biomes && growth.density === wild.density;
  if (isWild ? !known : known && known.seed === growth.seed && known.biomes === growth.biomes && known.density === growth.density) return [];
  return [isWild ? tile : { ...tile, growth }];
}

function isUnderMask(tile: TerrainNode, index: number, mask: GrowthMask): boolean {
  if (mask === "all") return true;
  if (mask === "flat" || mask === "steep") return isSteep(tile, index) === (mask === "steep");
  return findPaint(tile.paint[index]) === mask;
}

function listCornerHeights({ heights, columns }: TerrainNode, index: number): number[] {
  const corner = index + Math.floor(index / columns);
  return [corner, corner + 1, corner + columns + 1, corner + columns + 2].map((at) => heights[at]);
}

function isSteep(tile: TerrainNode, index: number): boolean {
  const heights = listCornerHeights(tile, index);
  return (Math.max(...heights) - Math.min(...heights)) / tile.cell > STEEP_SLOPE;
}

function findReliefBiome(tile: TerrainNode, index: number, waters: readonly WaterNode[]): Biome | null {
  const height = tile.at[1] + Math.min(...listCornerHeights(tile, index));
  const [x, z] = findCellCenter(tile, index);
  const water = waters.find((candidate) => height - candidate.at[1] < SHORE_RISE_MM && candidate.at[1] - candidate.size[1] - height < SHORE_RISE_MM && findAwayFromWater(candidate, x, z) < SHORE_REACH_MM);
  if (water) return water.style === "marsh" ? "marsh" : "shore";
  return isSteep(tile, index) ? "rocky" : null;
}

function findAwayFromWater({ at, yaw, size }: WaterNode, x: number, z: number): number {
  const local = rotateFlat(x - at[0], z - at[2], -yaw);
  return Math.hypot(Math.max(0, Math.abs(local.x) - size[0] / 2), Math.max(0, Math.abs(local.z) - size[2] / 2));
}
