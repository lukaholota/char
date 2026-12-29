import type { Steps } from "../movement/steps";
import type { WorldUnderlay } from "../nodes";
import { listExploredCells, packExplored } from "./exploration";
import type { WorldSightView } from "./sight";

/// Яку частину картинки мапи бачили герої. Клітинки йдуть рядами від меншої z, у кожному ряді — від меншої x.
export type FloorPlace = Pick<WorldUnderlay, "size" | "center">;
export type SeenFloor = FloorPlace & { grid: [number, number]; bits: string };
export const FLOOR_SIDES = [1024, 2048] as const;
export type FloorSide = (typeof FLOOR_SIDES)[number];
export const FLOOR_TILE_PX = 256;
/// Перелік шматків для браузера. hash міняється разом із побаченим у шматку; frame — розмір цілої картинки, з якої шматки нарізано.
export type FloorTile = { id: string; hash: string };
export type FloorView = { frame: [number, number]; tiles: FloorTile[] };

const CELL_MM = 500;
/// shortcut: до 256 клітинок уздовж довшої сторони, на мапі понад 128 м клітинка грубішає; дрібнити, коли межа побаченого впаде в око.
const MAX_CELLS = 256;
/// Дивимось трохи вище підлоги: сама вона собі не заважає.
const ABOVE_FLOOR_MM = 100;
const CELLS_PER_REST = 16;

export function findFloorGrid({ size }: Pick<FloorPlace, "size">): [number, number] {
  const cellMm = Math.max(CELL_MM, Math.max(...size) / MAX_CELLS);
  return [Math.ceil(size[0] / cellMm), Math.ceil(size[1] / cellMm)];
}

/// Картинку зсунули чи розтягнули — під тими самими клітинками вже інші кімнати, тож бачене забувається.
export function readSeenFloor(raw: unknown, place: FloorPlace): Uint8Array {
  const [columns, rows] = findFloorGrid(place);
  const cells = new Uint8Array(columns * rows);
  const stored = raw as SeenFloor | null | undefined;
  if (!stored || !isSamePair(stored.size, place.size) || !isSamePair(stored.center, place.center) || !isSamePair(stored.grid, [columns, rows])) return cells;
  for (const cell of listExploredCells({ size: [columns, 1, rows], bits: stored.bits })) cells[cell] = 1;
  return cells;
}

export function packSeenFloor({ size, center }: FloorPlace, cells: Uint8Array): SeenFloor {
  const grid = findFloorGrid({ size });
  return { size: [...size], center: [...center], grid, bits: packExplored([grid[0], 1, grid[1]], cells).bits };
}

const isSamePair = (one: unknown, other: readonly number[]) => Array.isArray(one) && one.length === 2 && one.every((value, at) => value === other[at]);

/// Додає до cells те, що видно зараз. Клітинку вирішує її середина: краєчок таємної кімнати за тонкою стіною не рахується.
export function* spotFloorSteps({ size, center, y }: Pick<WorldUnderlay, "size" | "center" | "y">, sight: Pick<WorldSightView, "findPointSight">, cells: Uint8Array): Steps<void> {
  const [columns, rows] = findFloorGrid({ size });
  const findMiddle = (axis: 0 | 1, index: number, count: number) => Math.round(center[axis] + ((index + 0.5) / count - 0.5) * size[axis]);
  let looked = 0;
  for (let cell = 0; cell < cells.length; cell += 1) {
    if (cells[cell]) continue;
    if (sight.findPointSight([findMiddle(0, cell % columns, columns), y + ABOVE_FLOOR_MM, findMiddle(1, Math.floor(cell / columns), rows)]) !== "hidden") cells[cell] = 1;
    if (++looked % CELLS_PER_REST === 0) yield;
  }
}

export function findFloorFrame({ size }: Pick<FloorPlace, "size">, side: FloorSide): [number, number] {
  const share = side / Math.max(...size);
  return [Math.max(1, Math.round(size[0] * share)), Math.max(1, Math.round(size[1] * share))];
}

/// Клітинки шматка разом зі смугою в одну клітинку довкола нього: з неї різак бере колір для щілин під стінами.
export type FloorTileCells = { id: string; tile: [number, number]; columns: [number, number]; rows: [number, number]; isSeen: boolean[] };

export function listFloorTiles(place: Pick<FloorPlace, "size">, side: FloorSide, cells: Uint8Array): FloorTileCells[] {
  const [width, height] = findFloorFrame(place, side).map((length) => Math.ceil(length / FLOOR_TILE_PX));
  return Array.from({ length: width * height }, (_, at) => findFloorTile(place, side, cells, [at % width, Math.floor(at / width)])).filter(hasSeenCells);
}

export function findFloorTile(place: Pick<FloorPlace, "size">, side: FloorSide, cells: Uint8Array, tile: [number, number]): FloorTileCells {
  const [frame, grid] = [findFloorFrame(place, side), findFloorGrid(place)];
  const [columns, rows] = [findCellRange(tile[0], frame[0], grid[0]), findCellRange(tile[1], frame[1], grid[1])];
  const isSeen: boolean[] = [];
  for (let row = rows[0]; row < rows[1]; row += 1) for (let column = columns[0]; column < columns[1]; column += 1) isSeen.push(cells[row * grid[0] + column] === 1);
  return { id: `${tile[0]}-${tile[1]}`, tile, columns, rows, isSeen };
}

const hasSeenCells = ({ isSeen }: FloorTileCells) => isSeen.includes(true);

/// З якої по яку (не включно) клітинку зачіпає шматок.
function findCellRange(tile: number, length: number, count: number): [number, number] {
  const first = Math.floor((tile * FLOOR_TILE_PX * count) / length);
  const last = Math.ceil((Math.min(length, (tile + 1) * FLOOR_TILE_PX) * count) / length);
  return [Math.max(0, first - 1), Math.min(count, last + 1)];
}

/// Перший піксель клітинки; кінець — початок наступної.
export const findCellPixel = (cell: number, length: number, count: number) => Math.round((cell * length) / count);

export function parseFloorTile(raw: string, place: Pick<FloorPlace, "size">, side: FloorSide): [number, number] | null {
  const match = /^(\d)-(\d)$/.exec(raw);
  const [width, height] = findFloorFrame(place, side);
  const tile: [number, number] | null = match && [Number(match[1]), Number(match[2])];
  return tile && tile[0] * FLOOR_TILE_PX < width && tile[1] * FLOOR_TILE_PX < height ? tile : null;
}
export const parseFloorSide = (raw: string | null): FloorSide | null => FLOOR_SIDES.find((side) => String(side) === raw) ?? null;
