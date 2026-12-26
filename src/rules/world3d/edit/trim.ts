import { DENSITY_CODES, findPaint, findPaintCode, NATURAL_DENSITY, type TerrainNode, type TerrainPaint, type WallNode, type WallOpening } from "../nodes";
import { findNoise } from "../templates/terrain";
import { placeLocal } from "../units";
import { buildWildCells, readGrowthSeed, replaceGrowth } from "./growth";
import type { FlatPoint } from "./outline";
import { findAwayFromOutline, findGroundHeight } from "./terrain-brush";

/// Лише це покриття облямівка міняє сама; покладене навмисно лишається.
export const SOFT_PAINTS: readonly TerrainPaint[] = ["grass", "meadow", "moss", "autumn"];
export const PATH_PAINTS: readonly TerrainPaint[] = ["earth", "cobble"];
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
export const WILD_DENSITY = DENSITY_CODES.length - 1;
const WALL_BAND_MM = 1300;
const BESIDE_PATH_MM = 1000;
const DOORSTEP = { away: 1100, reach: 1500, rise: 500 };

type Cell = { x: number; z: number; cell: number; paint: TerrainPaint };
type Dress = { paint?: TerrainPaint; density?: number };
export type FlatArea = { from: FlatPoint; to: FlatPoint };

export function findArea(points: readonly FlatPoint[], margin: number): FlatArea {
  const [xs, zs] = [points.map(([x]) => x), points.map(([, z]) => z)];
  return { from: [Math.min(...xs) - margin, Math.min(...zs) - margin], to: [Math.max(...xs) + margin, Math.max(...zs) + margin] };
}

const isTileIn = ({ at, cell, columns, rows }: TerrainNode, { from, to }: FlatArea) =>
  at[0] < to[0] && at[0] + columns * cell > from[0] && at[2] < to[1] && at[2] + rows * cell > from[1];

/// Поза area нічого не рахуємо: на великій землі облямівка однієї хати не має перебирати всі плитки. Замкнену землю не чіпаємо.
export function dressCells(tiles: readonly TerrainNode[], area: FlatArea, findDress: (cell: Cell) => Dress | null): TerrainNode[] {
  const seed = readGrowthSeed(tiles);
  return tiles.map((tile) => {
    if (tile.isLocked || !isTileIn(tile, area)) return tile;
    const growth = tile.growth ?? { seed, ...buildWildCells(tile) };
    const [paint, density] = [[...tile.paint], [...growth.density]];
    paint.forEach((code, index) => {
      const [x, z] = [tile.at[0] + ((index % tile.columns) + 0.5) * tile.cell, tile.at[2] + (Math.floor(index / tile.columns) + 0.5) * tile.cell];
      const dress = findDress({ x, z, cell: tile.cell, paint: findPaint(code) });
      if (dress?.paint) paint[index] = findPaintCode(dress.paint);
      if (dress?.density !== undefined) density[index] = DENSITY_CODES[dress.density];
    });
    const codes = paint.join("");
    const painted = codes === tile.paint ? tile : { ...tile, paint: codes };
    return replaceGrowth(painted, { ...growth, density: density.join("") })[0] ?? painted;
  });
}

/// isTrodden — гола земля чи бруківка, якою ходять, а не латка під травою.
export function readCell(tiles: readonly TerrainNode[], x: number, z: number): { paint: TerrainPaint; height: number; slope: number; isTrodden: boolean } | null {
  for (const { at, cell, columns, rows, heights, paint, growth } of tiles) {
    const [column, row] = [Math.floor((Math.round(x) - at[0]) / cell), Math.floor((Math.round(z) - at[2]) / cell)];
    if (column < 0 || row < 0 || column >= columns || row >= rows) continue;
    const corner = row * (columns + 1) + column;
    const corners = [corner, corner + 1, corner + columns + 1, corner + columns + 2].map((index) => heights[index]);
    const own = findPaint(paint[row * columns + column]);
    return { paint: own, isTrodden: PATH_PAINTS.includes(own) && (!growth || growth.density[row * columns + column] === DENSITY_CODES[0]), height: at[1] + corners.reduce((sum, height) => sum + height, 0) / 4, slope: (Math.max(...corners) - Math.min(...corners)) / cell };
  }
  return null;
}

export function findChangedArea(before: readonly TerrainNode[], after: readonly TerrainNode[], margin: number): FlatArea {
  const changed = after.filter((tile) => !before.includes(tile));
  return findArea(changed.flatMap(({ at, cell, columns, rows }): FlatPoint[] => [[at[0], at[2]], [at[0] + columns * cell, at[2] + rows * cell]]), margin);
}

/// Стежка протоптана нерівно, а вздовж неї стоїть вища трава.
export function trimPath(before: readonly TerrainNode[], after: readonly TerrainNode[], paint: TerrainPaint): TerrainNode[] {
  if (!PATH_PAINTS.includes(paint)) return [...after];
  const isFresh = (x: number, z: number) => readCell(after, x, z)?.paint === paint && readCell(before, x, z)?.paint !== paint;
  const countAround = (x: number, z: number, cell: number) => SIDES.filter(([dx, dz]) => readCell(after, x + dx * cell, z + dz * cell)?.paint === paint).length;
  return dressCells(after, findChangedArea(before, after, BESIDE_PATH_MM), ({ x, z, cell, paint: own }) => {
    const [around, chance] = [countAround(x, z, cell), findNoise(x, z, 900)];
    const old = readCell(before, x, z)?.paint;
    if (isFresh(x, z)) return around === 3 && chance < -0.2 && old && SOFT_PAINTS.includes(old) ? { paint: old, density: WILD_DENSITY } : { density: 0 };
    const isBeside = SOFT_PAINTS.includes(own) && SIDES.some(([dx, dz]) => isFresh(x + dx * cell, z + dz * cell));
    return isBeside && chance > -0.35 ? { density: WILD_DENSITY - 2 } : null;
  });
}

/// Під стінами бурʼян, вибита земля й камінці: рівна лінія стіни не впирається в чистий газон.
export function trimBuilding(tiles: readonly TerrainNode[], outline: readonly FlatPoint[]): TerrainNode[] {
  return dressCells(tiles, findArea(outline, WALL_BAND_MM), ({ x, z, paint }) => {
    const away = findAwayFromOutline(outline, x, z);
    if (away === 0 || away > WALL_BAND_MM || !SOFT_PAINTS.includes(paint)) return null;
    const kind = findNoise(x, z, 800);
    return kind < -0.45 ? { paint: "gravel" } : kind > 0.45 ? { paint: "earth", density: NATURAL_DENSITY } : { density: WILD_DENSITY };
  });
}

/// Біля порога землю витоптано з обох боків: під підлогою цього не видно.
export function trampleDoorstep(tiles: readonly TerrainNode[], wall: WallNode, opening: WallOpening): TerrainNode[] {
  if (opening.kind === "window" || opening.sill > DOORSTEP.rise) return [];
  const steps = [-1, 1].map((side) => placeLocal(wall.at, wall.yaw, [opening.at, 0, side * DOORSTEP.away]));
  if (!steps.some(([x, , z]) => Math.abs((findGroundHeight(tiles, x, z) ?? Infinity) - wall.at[1]) < DOORSTEP.rise)) return [];
  const dressed = dressCells(tiles, findArea(steps.map(([x, , z]) => [x, z]), DOORSTEP.reach + opening.width), ({ x, z, paint }) => {
    const away = Math.min(...steps.map((step) => Math.hypot(x - step[0], z - step[2])));
    return away < DOORSTEP.reach + opening.width / 4 + findNoise(x, z, 700) * 400 && SOFT_PAINTS.includes(paint) ? { paint: "earth", density: 0 } : null;
  });
  return dressed.filter((tile, index) => tile !== tiles[index]);
}
