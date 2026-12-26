import type { FlatPoint } from "../edit/outline";
import { MAP_SIDE } from "./map-size";

export type Segment = readonly [FlatPoint, FlatPoint];
export type CellGrid = { cell: number; columns: number; rows: number; findCenter: (index: number) => FlatPoint; findCell: (point: FlatPoint) => [column: number, row: number] };

const AROUND = [-1, 0, 1].flatMap((row) => [-1, 0, 1].map((column) => [column, row] as const));

/// Для кожної клітинки — відрізки, до яких від її середини не далі за пів діагоналі. Кроку в пів клітинки й сусідів досить, щоб жодного не проминути.
export function listNearSegments({ cell, columns, rows, findCell }: CellGrid, segments: readonly Segment[]): number[][] {
  const near = Array.from({ length: columns * rows }, (): number[] => []);
  segments.forEach(([from, to], segment) => {
    const steps = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / (cell / 2)) || 1;
    for (let step = 0; step <= steps; step += 1) {
      const [column, row] = findCell([from[0] + ((to[0] - from[0]) * step) / steps, from[1] + ((to[1] - from[1]) * step) / steps]);
      for (const [across, along] of AROUND) {
        const [x, z] = [column + across, row + along];
        if (x < 0 || z < 0 || x >= columns || z >= rows) continue;
        const list = near[z * columns + x];
        if (list[list.length - 1] !== segment) list.push(segment);
      }
    }
  });
  return near;
}

/// Відстань від середини клітинки до найближчої стіни. Біля стін точна; далі клітинка міряє лише до тих стін, що найближчі сусідам.
export function measureClearance({ columns, findCenter }: CellGrid, segments: readonly Segment[], near: readonly number[][]): number[] {
  const centers = near.map((_, index) => findCenter(index));
  const nearest = near.map(() => -1);
  const clearance = near.map(() => MAP_SIDE.max * MAP_SIDE.max);
  const offer = (index: number, segment: number) => {
    const distance = measureSquare(centers[index], segments[segment]);
    if (distance < clearance[index]) [clearance[index], nearest[index]] = [distance, segment];
  };
  near.forEach((list, index) => list.forEach((segment) => offer(index, segment)));
  for (const isForward of [true, false, true, false]) {
    for (let step = 0; step < near.length; step += 1) {
      const index = isForward ? step : near.length - 1 - step;
      const column = index % columns;
      for (const [across, along] of AROUND) {
        const next = index + along * columns + across;
        if (column + across < 0 || column + across >= columns || next < 0 || next >= near.length) continue;
        if (nearest[next] >= 0 && nearest[next] !== nearest[index]) offer(index, nearest[next]);
      }
    }
  }
  return clearance.map(Math.sqrt);
}

function measureSquare([x, z]: FlatPoint, [[ax, az], [bx, bz]]: Segment): number {
  const [dx, dz, px, pz] = [bx - ax, bz - az, x - ax, z - az];
  const share = Math.max(0, Math.min(1, (px * dx + pz * dz) / (dx * dx + dz * dz || 1)));
  return (px - dx * share) ** 2 + (pz - dz * share) ** 2;
}
