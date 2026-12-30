import { COVER, findHollowSpot, findNearFloor, readHollow, type HollowTile, type OpenHollow } from "@/rules/world3d/hollow";
import { findPaint, TERRAIN_THICKNESS, type CutNode, type TerrainNode } from "@/rules/world3d/nodes";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { findTerrainHeight } from "@/rules/world3d/solids";
import type { BufferGeometry } from "three";
import type { Ground } from "./build-terrain";
import { MeshWriter } from "./mesh-writer";

const M = 0.001;
const CEILING_METERS = 4.2;
const CRAG_METERS = 1.1;
/// Крутіша клітинка — стіна: її малює матеріал землі зі скельною шкірою, а не настил підлоги.
const WALL_RISE = 0.8;
/// Мілкий поріг перед входом лишається тією самою землею, що й довкола: кам’яні квадрати на луці видно як латку.
const THRESHOLD_METERS = 1;
const BOX_REACH_MM = 100_000;

export type Cave = { terrain: TerrainNode; open: OpenHollow; cover: Uint8Array };

export const readCave = ({ terrain, hollow }: HollowTile): Cave => ({ terrain, ...readHollow(terrain, hollow) });

/// Земля, якою її бачать ізсередини гори: над печерою це підлога, а не схил.
export function readInsideGround(ground: Ground, tiles: readonly HollowTile[]): Ground {
  if (!tiles.length) return ground;
  const find = (x: number, z: number) => findHollowSpot(tiles, x / M, z / M);
  return {
    ...ground,
    findHeight: (x, z) => {
      const spot = find(x, z);
      return spot ? spot.height * M : ground.findHeight(x, z);
    },
    findPaint: (x, z) => {
      const spot = find(x, z);
      if (!spot) return ground.findPaint(x, z);
      const { at, cell, columns, rows, paint } = spot.hollow;
      const [column, row] = [Math.min(columns - 1, Math.floor((x / M - at[0]) / cell)), Math.min(rows - 1, Math.floor((z / M - at[2]) / cell))];
      return findPaint(paint[row * columns + column]);
    },
  };
}

/// Клітинки над печерою смугами: під ними не росте трава й не стоять кручі, а скельну шкіру отримують лише їхні стіни.
export function listCaveCells({ terrain: { id, at, cell, columns, rows }, cover }: Cave, isListed = (found: number) => found !== COVER.solid): CutNode[] {
  const boxes: CutNode[] = [];
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      if (!isListed(cover[row * columns + column])) continue;
      let end = column;
      while (end + 1 < columns && isListed(cover[row * columns + end + 1])) end += 1;
      const width = (end - column + 1) * cell;
      boxes.push({ id: `${id}:hill:${row}:${column}`, kind: "cut", at: [at[0] + column * cell + width / 2, at[1] - BOX_REACH_MM, at[2] + row * cell + cell / 2], yaw: 0, size: [width, 2 * BOX_REACH_MM, cell] });
      column = end;
    }
  return boxes;
}

const listCellCorners = ({ columns }: TerrainNode, column: number, row: number) => {
  const first = row * (columns + 1) + column;
  return [first, first + 1, first + columns + 1, first + columns + 2] as const;
};

function isWallCell({ terrain, open }: Cave, column: number, row: number): boolean {
  const heights = listCellCorners(terrain, column, row).map((corner) => open.heights[corner]);
  return Math.max(...heights) - Math.min(...heights) >= terrain.cell * WALL_RISE;
}

const readSpot = ({ terrain: { at, cell, columns } }: Cave, corner: number) => [(at[0] + (corner % (columns + 1)) * cell) * M, (at[2] + Math.floor(corner / (columns + 1)) * cell) * M] as const;
const readFloor = ({ open }: Cave, corner: number) => (open.at[1] + open.heights[corner]) * M;
const readTop = ({ terrain }: Cave, corner: number) => (terrain.at[1] + terrain.heights[corner]) * M;

/// Клітинки, які малює матеріал землі: стіни печери й мілкий поріг надворі. Решта прорізаного — кам’яна підлога.
export function isGroundCell(cave: Cave, column: number, row: number): boolean {
  const found = cave.cover[row * cave.terrain.columns + column];
  if (found === COVER.solid) return false;
  if (isWallCell(cave, column, row)) return true;
  return found === COVER.open && listCellCorners(cave.terrain, column, row).every((corner) => readTop(cave, corner) - readFloor(cave, corner) < THRESHOLD_METERS);
}

/// Стеля тримається трохи нижче за схил, а де гору не прорізано — збігається з ним і закриває шов.
function findCeiling(cave: Cave, corner: number): number {
  const [floor, top] = [readFloor(cave, corner), readTop(cave, corner)];
  if (top - floor < 0.1) return top;
  const line = cave.terrain.columns + 1;
  const near = findNearFloor(cave.terrain, cave.open, corner % line, Math.floor(corner / line)) * M;
  const [x, z] = readSpot(cave, corner);
  return Math.max(floor, Math.min(top - TERRAIN_THICKNESS * M * 0.75, near + CEILING_METERS + findNoise(x, z, 2.4) * CRAG_METERS));
}

type Point = [number, number, number];

export function layCaveFloor(cave: Cave): BufferGeometry | null {
  const { terrain: { columns, rows }, cover, open } = cave;
  const writer = new MeshWriter();
  let count = 0;
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      const cell = row * columns + column;
      if (cover[cell] === COVER.solid || isGroundCell(cave, column, row)) continue;
      const [a, b, c, d] = listCellCorners(cave.terrain, column, row).map((corner): Point => {
        const [x, z] = readSpot(cave, corner);
        return [x, readFloor(cave, corner), z];
      });
      writer.use({ layer: findPaint(open.paint[cell]), tint: [0.62, 0.6, 0.57] });
      writer.quad(b, a, c, d);
      count += 1;
    }
  return count ? writer.build() : null;
}

/// Стеля й перемичка над входом: без них крізь гору з печери видно небо.
export function layCaveCeiling(cave: Cave): BufferGeometry | null {
  const { terrain: { columns, rows }, cover } = cave;
  const writer = new MeshWriter();
  writer.use({ layer: "rock", tint: [0.4, 0.37, 0.34] });
  let count = 0;
  for (let row = 0; row < rows; row += 1)
    for (let column = 0; column < columns; column += 1) {
      if (cover[row * columns + column] !== COVER.roofed) continue;
      const corners = listCellCorners(cave.terrain, column, row);
      const lift = (corner: number, height: number): Point => {
        const [x, z] = readSpot(cave, corner);
        return [x, height, z];
      };
      const [a, b, c, d] = corners.map((corner) => lift(corner, findCeiling(cave, corner)));
      writer.quad(b, d, c, a);
      const edges = [[1, 0, column, row - 1], [0, 2, column - 1, row], [2, 3, column, row + 1], [3, 1, column + 1, row]] as const;
      for (const [from, to, nextColumn, nextRow] of edges) {
        if (nextColumn < 0 || nextRow < 0 || nextColumn >= columns || nextRow >= rows || cover[nextRow * columns + nextColumn] !== COVER.open) continue;
        const bottom = (index: number) => lift(corners[index], findCeiling(cave, corners[index]));
        const top = (index: number) => lift(corners[index], readTop(cave, corners[index]));
        writer.quad(bottom(from), bottom(to), top(to), top(from));
      }
      count += 1;
    }
  return count ? writer.build() : null;
}

export const isRoofedCell = (cave: Cave, column: number, row: number) => cave.cover[row * cave.terrain.columns + column] === COVER.roofed;

/// x і z тут у метрах, як у брил.
export function isCoveredSpot(cave: Cave, x: number, z: number, cover: number): boolean {
  const { at, cell, columns, rows } = cave.terrain;
  const [column, row] = [Math.floor((x / M - at[0]) / cell), Math.floor((z / M - at[2]) / cell)];
  return column >= 0 && row >= 0 && column < columns && row < rows && cave.cover[row * columns + column] === cover;
}

const UNDER_HILL_MM = 1800;
const HALL_AIR_MM = (CEILING_METERS + CRAG_METERS) / M;

/// Чи стоїть точка в печері під горою: тоді верх гори ховається, щоб її було видно. Рахуємо все повітря зали, а не лише біля
/// підлоги: камера, наведена на світильник під склепінням, теж усередині.
export function isUnderHill(tiles: readonly HollowTile[], [x, y, z]: readonly [number, number, number]): boolean {
  const spot = findHollowSpot(tiles, x, z);
  if (!spot || spot.cover !== COVER.roofed || y < spot.height - UNDER_HILL_MM || y > spot.height + HALL_AIR_MM) return false;
  return tiles.some(({ terrain }) => {
    const top = findTerrainHeight(terrain, x, z) ?? -Infinity;
    return top - spot.height > UNDER_HILL_MM && top - y > TERRAIN_THICKNESS;
  });
}
