import type { TerrainNode } from "../nodes";
import { findNoise, smooth } from "../templates/terrain";
import { opensNewWay } from "./climb";
import { buildVertexReader, changeHeights, findGroundHeight } from "./terrain-brush";
import { dressCells, findArea, readCell, SOFT_PAINTS } from "./trim";

/// Крутіше за це істота вже не йде, а лізе, тож уступи не закривають жодного прохідного схилу.
const WALL_SLOPE = { from: 1.05, full: 1.3 };
/// Стрімка стіна на одну-дві клітинки полиці не вміщає: їй досить зламаного краю.
const SHEER_SLOPE = { from: 3.2, full: 4.2 };
const PAIRED_SLOPE = 1.8;
const LEAST_DROP_MM = 3000;
const DROP_REACH_MM = 5000;
const LEVEL_MM = 2600;
const LEVEL_SHIFT_MM = 550;
const LEVEL_SWAY_MM = 400;
const SHELF_RISE = 0.18;
const ROCK_RISE = 1.05;
const SCREE_REACH_MM = 4000;
const COVE = { share: 0.5, deepest: 4500, wave: 9000, reach: 4500, ramp: 1.5, foot: 0.15, stride: 1000, shift: 7919 };
/// Затоки, крізь які став би можливим підйом пішки, пробуємо інакше, а наостанок лишаємо край рівним.
const COVE_TRIES = [[1, 0], [1, 1], [0.7, 2], [0.5, 3]] as const;

type ReadHeight = (x: number, z: number) => number | null;
type ReadChange = (x: number, z: number) => number;
type FlatPoint = [x: number, z: number];
const AROUND = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]] as const;

/// Кручі, які щойно змінив мазок, стають стінками й полицями; решта землі лишається як була.
export function carveLedges(before: readonly TerrainNode[], drawn: readonly TerrainNode[], radius = 0): TerrainNode[] {
  const depth = Math.min(COVE.deepest, radius * COVE.share);
  const carved = carveWinding(before, drawn, depth, carveShelves(before, drawn));
  const [readOld, readNew] = [buildVertexReader(before), buildVertexReader(carved)];
  return dressCliffs(carved, carved.filter((tile, index) => tile !== before[index]), (x, z) => readOld(x, z) !== readNew(x, z));
}

function carveWinding(before: readonly TerrainNode[], drawn: readonly TerrainNode[], depth: number, straight: TerrainNode[]): TerrainNode[] {
  if (depth === 0) return straight;
  for (const [share, turn] of COVE_TRIES) {
    const winding = carveShelves(before, windEdges(before, drawn, depth * share, turn * COVE.shift));
    if (!opensNewWay(straight, winding)) return winding;
  }
  return straight;
}

function carveShelves(before: readonly TerrainNode[], after: readonly TerrainNode[]): TerrainNode[] {
  const [readOld, readNew] = [buildVertexReader(before), buildVertexReader(after)];
  return after.map((tile, index) => {
    if (tile === before[index]) return tile;
    const reach = Math.hypot(tile.columns, tile.rows) * tile.cell;
    const [next] = changeHeights([tile], tile.at, reach, (height, x, z, _away, step) => {
      const old = readOld(x, z);
      if (old === readNew(x, z)) return height;
      const shaped = shapeLedge(readNew, x, z, height, step);
      return height > (old ?? height) ? Math.max(old ?? height, shaped) : Math.min(old ?? height, shaped);
    });
    return next ?? tile;
  });
}

/// Підошва заходить у затоки, а верх мазка стоїть на місці, тож круча стає звивистою, але не пологішою.
function windEdges(before: readonly TerrainNode[], drawn: readonly TerrainNode[], depth: number, shift: number): readonly TerrainNode[] {
  const readChange: ReadChange = (x, z) => (findGroundHeight(drawn, x, z) ?? 0) - (findGroundHeight(before, x, z) ?? 0);
  return drawn.map((tile, index) => {
    if (tile === before[index]) return tile;
    const reach = Math.hypot(tile.columns, tile.rows) * tile.cell;
    const [next] = changeHeights([tile], tile.at, reach, (height, x, z) => {
      const change = readChange(x, z);
      if (change === 0) return height;
      const { out: [outX, outZ], foot } = findWayOut(readChange, x, z, change);
      const cove = smooth(-0.45, 0.45, findNoise(foot[0] + shift, foot[1] - shift, COVE.wave)) * depth;
      const moved = readChange(x + outX * cove, z + outZ * cove);
      return Math.abs(moved) < Math.abs(change) ? height - change + moved : height;
    });
    return next ?? tile;
  });
}

/// Куди від точки мазок слабшає: що ближче до підошви, то довший крок; посеред мазка він нульовий.
function findWayOut(readChange: ReadChange, x: number, z: number, change: number): { out: FlatPoint; foot: FlatPoint } {
  const around = AROUND.map(([dx, dz]) => ({ dx, dz, change: Math.abs(readChange(x + dx * COVE.reach, z + dz * COVE.reach)) }));
  const [downX, downZ] = [-around.reduce((sum, way) => sum + way.dx * way.change, 0), -around.reduce((sum, way) => sum + way.dz * way.change, 0)];
  const length = Math.hypot(downX, downZ) || 1;
  const [outX, outZ] = [downX / length, downZ / length];
  const highest = Math.max(Math.abs(change), ...around.map((way) => way.change));
  const step = Math.min(1, (1 - Math.abs(change) / highest) * COVE.ramp);
  const away = findFoot((far) => Math.abs(readChange(x + outX * far, z + outZ * far)), highest * COVE.foot);
  return { out: [outX * step, outZ * step], foot: [x + outX * away, z + outZ * away] };
}

/// Затоку міряють біля підошви: якби глибина мінялася вздовж схилу, він місцями розтягся б до прохідного.
function findFoot(readChange: (away: number) => number, low: number): number {
  let last = readChange(0);
  for (let away = COVE.stride; away <= COVE.reach * 2; away += COVE.stride) {
    const next = readChange(away);
    if (next <= low) return last <= low ? 0 : away - (COVE.stride * (low - next)) / (last - next);
    last = next;
  }
  return COVE.reach * 2;
}

function shapeLedge(readHeight: ReadHeight, x: number, z: number, height: number, step: number): number {
  const slope = findSlope(readHeight, x, z, height, step);
  const weight = smooth(WALL_SLOPE.from, WALL_SLOPE.full, slope) * (1 - smooth(SHEER_SLOPE.from, SHEER_SLOPE.full, slope));
  if (weight === 0 || findDrop(readHeight, x, z, height) < LEAST_DROP_MM) return height;
  const level = height + findNoise(x, z, 3000) * LEVEL_SWAY_MM;
  const [index, low, high] = findStorey(level, slope > PAIRED_SLOPE ? 2 : 1);
  const isShelfAt = smooth(-0.55, -0.15, findNoise(x + index * 7919, z - index * 3571, 2300));
  const share = (level - low) / (high - low);
  const edge = 0.6 + findNoise(z, x, 1300) * 0.1;
  const shaped = share < edge ? (share / edge) * SHELF_RISE : SHELF_RISE + ((share - edge) / (1 - edge)) * (1 - SHELF_RISE);
  return height + (shaped - share) * (high - low) * weight * isShelfAt;
}

const findSlope = (readHeight: ReadHeight, x: number, z: number, own: number, step: number) => {
  const read = (dx: number, dz: number) => readHeight(x + dx * step, z + dz * step) ?? own;
  return Math.hypot(read(1, 0) - read(-1, 0), read(0, 1) - read(0, -1)) / (2 * step);
};

function findDrop(readHeight: ReadHeight, x: number, z: number, own: number): number {
  const heights = AROUND.flatMap(([dx, dz]) => [0.5, 1].map((share) => readHeight(x + dx * DROP_REACH_MM * share, z + dz * DROP_REACH_MM * share) ?? own));
  return Math.max(own, ...heights) - Math.min(own, ...heights);
}

const findLevel = (index: number) => index * LEVEL_MM + Math.sin(index * 12.9898) * LEVEL_SHIFT_MM;

/// На дуже крутому ярус удвічі вищий: полиця, вужча за клітинку, читалася б як борозна.
function findStorey(level: number, every: number): [index: number, low: number, high: number] {
  let index = Math.floor(level / LEVEL_MM) + 1;
  while (findLevel(index) > level) index -= 1;
  const under = Math.floor(index / every) * every;
  return [under, findLevel(under), findLevel(under + every)];
}

/// Камінь лягає лише на стінки, осип — смугою змінної ширини під ними; полиці лишаються з травою.
function dressCliffs(tiles: readonly TerrainNode[], changed: readonly TerrainNode[], isTouched: (x: number, z: number) => boolean): TerrainNode[] {
  const walls = listWalls(changed, isTouched);
  if (!walls.length) return [...tiles];
  return dressCells(tiles, findArea(walls.map(({ x, z }) => [x, z]), SCREE_REACH_MM), ({ x, z, cell, paint }) => {
    if (!SOFT_PAINTS.includes(paint)) return null;
    const own = readCell(tiles, x, z);
    if (!own) return null;
    if (own.slope >= ROCK_RISE) return walls.some((wall) => wall.x === x && wall.z === z) ? { paint: "rock" } : null;
    const reach = cell * (2 + findNoise(x, z, 1900) * 1.4);
    return walls.some((wall) => wall.height > own.height + cell / 2 && Math.hypot(wall.x - x, wall.z - z) <= reach) ? { paint: "gravel" } : null;
  });
}

function listWalls(tiles: readonly TerrainNode[], isTouched: (x: number, z: number) => boolean) {
  return tiles.flatMap(({ at, cell, columns, rows }) => Array.from({ length: columns * rows }, (_, index) => [at[0] + (index % columns) * cell, at[2] + Math.floor(index / columns) * cell] as const)
    .filter(([x, z]) => isTouched(x, z) || isTouched(x + cell, z) || isTouched(x, z + cell) || isTouched(x + cell, z + cell))
    .map(([x, z]) => ({ x: x + cell / 2, z: z + cell / 2 }))
    .flatMap(({ x, z }) => {
      const known = readCell(tiles, x, z);
      return known && known.slope >= ROCK_RISE ? [{ x, z, height: known.height }] : [];
    }));
}
