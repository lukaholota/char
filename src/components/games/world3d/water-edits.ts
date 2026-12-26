import type { TerrainNode, WaterNode } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";
import type { Ground } from "./build-terrain";

export type Poured = { nodes: readonly WaterNode[]; ground: Ground };

/// Далі від води правка нічого в ній не міняє: каміння, коріння й плівка водоспаду ближче. Доведено звіркою геометрії в тесті.
const SHORE_REACH_MM = 3000;
const FALL_REACH_MM = 7000;

/// Та сама вода: ні вузли, ні колеса, ні берег не змінились, хоч сам рельєф деінде вже інший.
export function isSameWater(before: Poured, after: Poured): boolean {
  const [old, now] = [before.ground.terrains, after.ground.terrains];
  return isSameValue(before.nodes, after.nodes) && isSameValue(before.ground.wheels, after.ground.wheels)
    && old.length === now.length && now.every((tile, at) => tile === old[at] || isSameByWater(old[at], tile, after.nodes));
}

function isSameByWater(old: TerrainNode, tile: TerrainNode, waters: readonly WaterNode[]): boolean {
  const { at: [atX, , atZ], cell, columns, rows } = tile;
  if (old.id !== tile.id || old.cell !== cell || old.columns !== columns || old.rows !== rows || !isSameValue(old.at, tile.at)) return false;
  const isFar = (column: number, row: number) => !waters.some((water) => isByWater(water, atX + column * cell, atZ + row * cell));
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column <= columns; column += 1) {
      const [corner, square] = [row * (columns + 1) + column, row * columns + column];
      const isSame = old.heights[corner] === tile.heights[corner] && (row === rows || column === columns || old.paint[square] === tile.paint[square]);
      if (!isSame && !isFar(column, row)) return false;
    }
  return true;
}

function isByWater({ at, size, yaw, style }: WaterNode, x: number, z: number): boolean {
  const local = rotateFlat(x - at[0], z - at[2], -yaw);
  const reach = style === "fall" ? FALL_REACH_MM : SHORE_REACH_MM;
  return Math.abs(local.x) < size[0] / 2 + reach && Math.abs(local.z) < size[2] / 2 + reach;
}

const isSameValue = (left: unknown, right: unknown) => left === right || JSON.stringify(left) === JSON.stringify(right);
