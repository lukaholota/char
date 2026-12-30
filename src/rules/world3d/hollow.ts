import { TERRAIN_THICKNESS, WORLD_LIMITS, type HollowNode, type TerrainNode, type WorldNode } from "./nodes";
import { findTerrainHeight } from "./solids";
import type { Vec3Mm } from "./units";

/// Порожнина під горою: земля зверху лишається цілою, а підлогу й стіни печери тримає окремий шар тієї самої сітки.
const HEADROOM_MM = 2200;
/// Стільки землі над підлогою треба, щоб під нею стояти; де її менше — це відкритий прохід у схилі.
export const ROOF_MM = HEADROOM_MM + TERRAIN_THICKNESS;
const CARVED_MM = 100;
const NEAR_FLOOR_MM = 3000;

export const COVER = { solid: 0, roofed: 1, open: 2 } as const;

export const isHollow = (node: WorldNode): node is HollowNode => node.kind === "hollow";

export const isSameGrid = (left: TerrainNode | HollowNode, right: TerrainNode | HollowNode) =>
  left.cell === right.cell && left.columns === right.columns && left.rows === right.rows && left.at[0] === right.at[0] && left.at[2] === right.at[2];

/// Там, де порожнину не прорізали, її висота вища за будь-яку землю: тоді підйом гори пензлем не «копає» по всій мапі.
export const UNCARVED_MM = WORLD_LIMITS.heightMm;

/// Порожнина, якою вона є під цією землею: вище за гору вона не підіймається.
export type OpenHollow = Pick<HollowNode, "id" | "at" | "cell" | "columns" | "rows" | "heights" | "paint">;

const known = new WeakMap<HollowNode, { terrain: TerrainNode; open: OpenHollow; cover: Uint8Array }>();

export function readHollow(terrain: TerrainNode, hollow: HollowNode): { open: OpenHollow; cover: Uint8Array } {
  const seen = known.get(hollow);
  if (seen?.terrain === terrain) return seen;
  const lift = terrain.at[1] - hollow.at[1];
  const open = { ...hollow, heights: hollow.heights.map((height, corner) => Math.min(height, terrain.heights[corner] + lift)) };
  const read = { terrain, open, cover: coverCells(terrain, open) };
  known.set(hollow, read);
  return read;
}

const isCarvedAt = (terrain: TerrainNode, open: OpenHollow, corner: number) => terrain.at[1] + terrain.heights[corner] - (open.at[1] + open.heights[corner]) > CARVED_MM;

/// Про кожну клітинку землі: ціла, накриває печеру чи відкрита в прохід.
function coverCells(terrain: TerrainNode, open: OpenHollow): Uint8Array {
  const { columns, rows } = terrain;
  return Uint8Array.from({ length: columns * rows }, (_, cell) => {
    const [column, row] = [cell % columns, Math.floor(cell / columns)];
    const first = row * (columns + 1) + column;
    const corners = [first, first + 1, first + columns + 1, first + columns + 2];
    if (!corners.some((corner) => isCarvedAt(terrain, open, corner))) return COVER.solid;
    const lowestTop = terrain.at[1] + Math.min(...corners.map((corner) => terrain.heights[corner]));
    return lowestTop - findNearFloor(terrain, open, column, row) < ROOF_MM ? COVER.open : COVER.roofed;
  });
}

/// Найнижча прорізана підлога поруч: верх стіни сам по собі високий, а вирішує, скільки землі над підлогою під ним.
export function findNearFloor(terrain: TerrainNode, open: OpenHollow, column: number, row: number): number {
  const reach = Math.ceil(NEAR_FLOOR_MM / terrain.cell);
  let floor = Infinity;
  for (let z = Math.max(0, row - reach); z <= Math.min(terrain.rows, row + 1 + reach); z += 1)
    for (let x = Math.max(0, column - reach); x <= Math.min(terrain.columns, column + 1 + reach); x += 1) {
      const corner = z * (terrain.columns + 1) + x;
      if (isCarvedAt(terrain, open, corner)) floor = Math.min(floor, open.at[1] + open.heights[corner]);
    }
  return floor;
}

export type HollowTile = { terrain: TerrainNode; hollow: HollowNode };

export const listHollowTiles = (nodes: readonly WorldNode[]): HollowTile[] =>
  nodes.filter(isHollow).flatMap((hollow) => {
    const terrain = nodes.find((node): node is TerrainNode => node.kind === "terrain" && isSameGrid(node, hollow));
    return terrain ? [{ terrain, hollow }] : [];
  });

export type HollowSpot = { cover: number; height: number; hollow: OpenHollow };

/// Підлога печери під точкою; null — тут гора суцільна.
export function findHollowSpot(tiles: readonly HollowTile[], x: number, z: number): HollowSpot | null {
  for (const { terrain, hollow } of tiles) {
    const { open, cover } = readHollow(terrain, hollow);
    const height = findTerrainHeight(open, x, z);
    if (height === null) continue;
    const column = Math.min(terrain.columns - 1, Math.floor((x - terrain.at[0]) / terrain.cell));
    const row = Math.min(terrain.rows - 1, Math.floor((z - terrain.at[2]) / terrain.cell));
    const found = cover[row * terrain.columns + column];
    return found === COVER.solid ? null : { cover: found, height, hollow: open };
  }
  return null;
}

const RAY_STEP_MM = 150;

/// Куди влучає погляд, коли верх гори над печерою знято: перша прорізана підлога на промені. null — спершу трапилась суцільна земля.
export function findCaveFloorOnRay(tiles: readonly HollowTile[], from: Vec3Mm, to: Vec3Mm): Vec3Mm | null {
  if (!tiles.length) return null;
  const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / RAY_STEP_MM);
  for (let step = 0; step <= steps; step += 1) {
    const [x, y, z] = from.map((start, axis) => start + ((to[axis] - start) * step) / steps);
    const spot = findHollowSpot(tiles, x, z);
    if (spot) {
      if (y <= spot.height) return [Math.round(x), Math.round(spot.height), Math.round(z)];
    } else if (tiles.some(({ terrain }) => y <= (findTerrainHeight(terrain, x, z) ?? -Infinity))) return null;
  }
  return null;
}
