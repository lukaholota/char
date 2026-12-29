import type { FlatPoint } from "../edit/outline";
import type { MapSize } from "./map-size";
import { listNearSegments, measureClearance, type CellGrid, type Segment } from "./measure-clearance";
import { measure } from "./wall-paths";

/// Клітинки мапи. isRoom — довкола стіни, room — номер кімнати від одиниці, 0 — не кімната чи вужчий за прохід проміжок; key — додатний для замкненої ділянки, відʼємний для закутка, відкритого назовні; isLived — у такому місці є двері, світло, фігура чи річ. measureFree — скільки вільного місця до наступної стіни; 0 — попереду стіни немає.
export type RoomGrid = CellGrid & {
  findIndex: (point: FlatPoint) => number;
  clearance: number[]; room: number[]; key: number[]; isRoom: boolean[]; isLived: boolean[];
  measureFree: (from: FlatPoint, to: FlatPoint) => number;
};

const CELLS_PER_SIDE = 128;
const LEAST_CELL = 500;
const LEAST_ROOM_MM = 600;
/// Мапа часто обриває печеру краєм: досить стін із шести боків з восьми.
const SIDES_WITH_WALL = 6;
const WAYS = [[1, 0], [0, 1], [1, 1], [-1, 1]] as const;

/// marks — де на мапі є світло, фігури, речі чи двері.
export function buildRoomGrid(size: MapSize, segments: readonly Segment[], marks: readonly FlatPoint[]): RoomGrid {
  const grid = buildCellGrid(size);
  const near = listNearSegments(grid, segments);
  const clearance = measureClearance(grid, segments, near);
  const centers = clearance.map((_, index) => grid.findCenter(index));
  const isWalled = (from: number, to: number) => near[from].some((segment) => isCrossed([centers[from], centers[to]], segments[segment]));
  const area = labelAreas(centers.length, grid.columns, isWalled);
  const isRoom = findSurrounded(clearance.map((distance) => distance <= grid.cell * Math.SQRT1_2), grid.columns);
  const room = numberRooms(area, isRoom, clearance, grid.columns);
  /// Замкнена ділянка — одна кімната; у ділянці, що обтікає мапу, кімната — закуток між стінами.
  const key = area.map((id, index) => id || -room[index]);
  const lived = new Set(marks.map((mark) => key[grid.findIndex(mark)]));
  return { ...grid, clearance, room, key, isRoom, isLived: key.map((id) => id !== 0 && lived.has(id)), measureFree: (from, to) => measureFree([from, to], grid, segments, near) };
}

function buildCellGrid({ width, depth }: MapSize): CellGrid & Pick<RoomGrid, "findIndex"> {
  const cell = Math.max(LEAST_CELL, Math.ceil(Math.max(width, depth) / CELLS_PER_SIDE));
  /// По клітинці запасу довкола: «надворі» має обтекти мапу.
  const [columns, rows] = [Math.ceil(width / cell) + 2, Math.ceil(depth / cell) + 2];
  const findCell = ([x, z]: FlatPoint): [number, number] => [Math.round((x + width / 2 + cell / 2) / cell), Math.round((z + depth / 2 + cell / 2) / cell)];
  const clamp = (value: number, count: number) => Math.min(count - 1, Math.max(0, value));
  return {
    cell, columns, rows, findCell,
    findCenter: (index) => [Math.round((index % columns) * cell - width / 2 - cell / 2), Math.round(Math.floor(index / columns) * cell - depth / 2 - cell / 2)],
    findIndex: (point) => {
      const [column, row] = findCell(point);
      return clamp(row, rows) * columns + clamp(column, columns);
    },
  };
}

/// Кожна клітинка дістає номер своєї ділянки. Для стін нульова — та, що обтікає мапу.
function labelAreas(cells: number, columns: number, isApart: (from: number, to: number) => boolean): number[] {
  const area = new Array<number>(cells).fill(-1);
  let count = 0;
  for (let start = 0; start < area.length; start += 1) {
    if (area[start] >= 0) continue;
    const queue = [start];
    area[start] = count;
    for (const index of queue) {
      const column = index % columns;
      for (const next of [index - columns, index + columns, ...(column ? [index - 1] : []), ...(column < columns - 1 ? [index + 1] : [])]) {
        if (next < 0 || next >= area.length || area[next] >= 0 || isApart(index, next)) continue;
        area[next] = count;
        queue.push(next);
      }
    }
    count += 1;
  }
  return area;
}

/// Замкнена стінами ділянка — одна кімната; у ділянці, що обтікає мапу, кімнати — окремі закутки між стінами.
function numberRooms(area: readonly number[], isRoom: readonly boolean[], clearance: readonly number[], columns: number): number[] {
  const nook = labelAreas(area.length, columns, (from, to) => area[from] !== area[to] || isRoom[from] !== isRoom[to]);
  const keys = area.map((id, index) => (isRoom[index] ? (id ? `area-${id}` : `nook-${nook[index]}`) : ""));
  const wide = new Set(keys.filter((key, index) => key && clearance[index] >= LEAST_ROOM_MM));
  const numbers = new Map([...wide].map((key, index) => [key, index + 1]));
  return keys.map((key) => numbers.get(key) ?? 0);
}

function isCrossed([a, b]: Segment, [c, d]: Segment): boolean {
  const turn = (from: FlatPoint, to: FlatPoint, at: FlatPoint) => Math.sign((to[0] - from[0]) * (at[1] - from[1]) - (to[1] - from[1]) * (at[0] - from[0]));
  return turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) <= 0;
}

/// Промінь від from крізь to до найближчої стіни: іде клітинками й питає лише стіни поруч.
function measureFree(ray: Segment, { cell, columns, rows, findCell }: CellGrid, segments: readonly Segment[], near: readonly number[][]): number {
  const [from, to] = ray;
  const long = measure(from, to);
  let least = Infinity;
  for (let way = 0; way < least; way += cell / 2) {
    const [column, row] = findCell([from[0] + ((to[0] - from[0]) * way) / long, from[1] + ((to[1] - from[1]) * way) / long]);
    if (column < 0 || row < 0 || column >= columns || row >= rows) break;
    for (const segment of near[row * columns + column]) least = Math.min(least, measureHit(ray, segments[segment]) * long);
  }
  return least === Infinity ? 0 : least;
}

/// Скільки разів промінь відкладає себе до відрізка; Infinity — повз нього.
function measureHit([from, to]: Segment, [a, b]: Segment): number {
  const [dx, dz, ex, ez, px, pz] = [to[0] - from[0], to[1] - from[1], b[0] - a[0], b[1] - a[1], a[0] - from[0], a[1] - from[1]];
  const cross = dx * ez - dz * ex;
  const [ahead, along] = [(px * ez - pz * ex) / cross, (px * dz - pz * dx) / cross];
  return cross && ahead > 0 && along >= 0 && along <= 1 ? ahead : Infinity;
}

function findSurrounded(isBlocked: readonly boolean[], columns: number): boolean[] {
  const walls = isBlocked.map(() => 0);
  for (const [dx, dz] of WAYS) for (const way of [1, -1]) {
    const isHit = isBlocked.map(() => false);
    for (let step = 0; step < isBlocked.length; step += 1) {
      const index = way > 0 ? step : isBlocked.length - 1 - step;
      const column = (index % columns) - dx * way;
      isHit[index] = isBlocked[index] || (column >= 0 && column < columns && (isHit[index - way * (dz * columns + dx)] ?? false));
      if (isHit[index]) walls[index] += 1;
    }
  }
  return walls.map((count, index) => !isBlocked[index] && count >= SIDES_WITH_WALL);
}
