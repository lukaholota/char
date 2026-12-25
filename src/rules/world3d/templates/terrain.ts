import { findPaintCode, type TerrainNode, type TerrainPaint } from "../nodes";
import type { Vec3Mm } from "../units";

export type TerrainPlan = {
  /// Кут ділянки й кількість плиток; одна плитка — side × side клітинок.
  corner: Vec3Mm;
  tiles: [number, number];
  side: number;
  cell: number;
  findHeight: (x: number, z: number) => number;
  findPaint: (x: number, z: number, height: number, slope: number) => TerrainPaint;
};

/// Висоти сусідніх плиток рахуються від світових координат, тому на межах немає щілин.
export function buildTerrainTiles({ corner, tiles, side, cell, findHeight, findPaint }: TerrainPlan): TerrainNode[] {
  return Array.from({ length: tiles[0] * tiles[1] }, (_, index) => {
    const [column, row] = [index % tiles[0], Math.floor(index / tiles[0])];
    const at: Vec3Mm = [corner[0] + column * side * cell, corner[1], corner[2] + row * side * cell];
    const read = (i: number, j: number) => Math.round(findHeight(at[0] + i * cell, at[2] + j * cell)) + 0;
    const heights = Array.from({ length: (side + 1) ** 2 }, (_, point) => read(point % (side + 1), Math.floor(point / (side + 1))));
    const paint = Array.from({ length: side ** 2 }, (_, square) => {
      const [i, j] = [square % side, Math.floor(square / side)];
      const corners = [read(i, j), read(i + 1, j), read(i, j + 1), read(i + 1, j + 1)];
      const slope = (Math.max(...corners) - Math.min(...corners)) / cell;
      return findPaintCode(findPaint(at[0] + (i + 0.5) * cell, at[2] + (j + 0.5) * cell, corners.reduce((sum, value) => sum + value, 0) / 4, slope));
    }).join("");
    return { id: `ground-${column}-${row}`, kind: "terrain", at, yaw: 0, name: "Земля", cell, columns: side, rows: side, heights, paint };
  });
}

export const smooth = (from: number, to: number, value: number) => {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};

/// Плавний детермінований шум без таблиць: той самий рельєф на сервері, у клієнті й у тесті.
export function findNoise(x: number, z: number, scale: number): number {
  const [u, v] = [x / scale, z / scale];
  return (Math.sin(u * 1.7 + Math.sin(v * 1.3) * 1.1) + Math.sin(v * 2.1 + Math.sin(u * 0.9) * 1.4) + Math.sin((u + v) * 0.7)) / 3;
}
