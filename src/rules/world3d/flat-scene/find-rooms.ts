import type { FlatPoint } from "../edit/outline";
import type { MapSize } from "./map-size";
import { listNearSegments, measureClearance, type CellGrid, type Segment } from "./measure-clearance";

/// Клітинки мапи: чи це кімната, куди знадвору не дійти, і скільки від неї до найближчої стіни.
export type RoomGrid = CellGrid & { clearance: number[]; isInside: boolean[] };

const CELLS_PER_SIDE = 128;
const LEAST_CELL = 500;

export function buildRoomGrid(size: MapSize, segments: readonly Segment[]): RoomGrid {
  const grid = buildCellGrid(size);
  const clearance = measureClearance(grid, segments, listNearSegments(grid, segments));
  return { ...grid, clearance, isInside: findInside(clearance.map((distance) => distance <= grid.cell * Math.SQRT1_2), grid.columns) };
}

function buildCellGrid({ width, depth }: MapSize): CellGrid {
  const cell = Math.max(LEAST_CELL, Math.ceil(Math.max(width, depth) / CELLS_PER_SIDE));
  /// По клітинці запасу довкола: вода «надворі» має обтекти мапу.
  const [columns, rows] = [Math.ceil(width / cell) + 2, Math.ceil(depth / cell) + 2];
  return {
    cell, columns, rows,
    findCenter: (index): FlatPoint => [Math.round((index % columns) * cell - width / 2 - cell / 2), Math.round(Math.floor(index / columns) * cell - depth / 2 - cell / 2)],
    findCell: ([x, z]) => [Math.round((x + width / 2 + cell / 2) / cell), Math.round((z + depth / 2 + cell / 2) / cell)],
  };
}

function findInside(isBlocked: readonly boolean[], columns: number): boolean[] {
  const isOutside = isBlocked.map(() => false);
  const queue = [0];
  isOutside[0] = true;
  for (const index of queue) {
    const column = index % columns;
    const neighbours = [index - columns, index + columns, ...(column ? [index - 1] : []), ...(column < columns - 1 ? [index + 1] : [])];
    for (const next of neighbours) {
      if (next < 0 || next >= isBlocked.length || isBlocked[next] || isOutside[next]) continue;
      isOutside[next] = true;
      queue.push(next);
    }
  }
  return isBlocked.map((blocked, index) => !blocked && !isOutside[index]);
}
