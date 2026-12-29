import type { TerrainNode, WaterNode } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";
import type { Ground } from "./build-terrain";
import { FARTHEST } from "./water-horizon";

export type Poured = { nodes: readonly WaterNode[]; ground: Ground };

/// Далі від води правка нічого в ній не міняє: каміння, коріння й плівка водоспаду ближче. Доведено звіркою геометрії в тесті.
const SHORE_REACH_MM = 3000;
const FALL_REACH_MM = 7000;
/// Далека земля міняє лише відбиття, і то коли здіймається над водою вище за цей нахил: нижче край відбиття однаково розмитий.
const LEAST_RISE = 0.035;

/// Та сама вода: ні вузли, ні колеса, ні берег не змінились, хоч сам рельєф деінде вже інший.
export function isSameWater(before: Poured, after: Poured): boolean {
  const [old, now] = [before.ground.terrains, after.ground.terrains];
  return isSameValue(before.nodes, after.nodes) && isSameValue(before.ground.wheels, after.ground.wheels)
    && old.length === now.length && now.every((tile, at) => tile === old[at] || isSameByWater(old[at], tile, after.nodes));
}

function isSameByWater(old: TerrainNode, tile: TerrainNode, waters: readonly WaterNode[]): boolean {
  const { at: [atX, , atZ], cell, columns, rows } = tile;
  if (old.id !== tile.id || old.cell !== cell || old.columns !== columns || old.rows !== rows || !isSameValue(old.at, tile.at)) return false;
  const isSeen = (column: number, row: number, top: number) => waters.some((water) => isByWater(water, atX + column * cell, atZ + row * cell) || isMirrored(water, atX + column * cell, atZ + row * cell, top));
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column <= columns; column += 1) {
      const [corner, square] = [row * (columns + 1) + column, row * columns + column];
      const isLevel = old.heights[corner] === tile.heights[corner];
      const isSame = isLevel && (row === rows || column === columns || old.paint[square] === tile.paint[square]);
      if (!isSame && isSeen(column, row, isLevel ? -Infinity : tile.at[1] + Math.max(old.heights[corner], tile.heights[corner]))) return false;
    }
  return true;
}

function isByWater({ at, size, yaw, style }: WaterNode, x: number, z: number): boolean {
  const local = rotateFlat(x - at[0], z - at[2], -yaw);
  const reach = style === "fall" ? FALL_REACH_MM : SHORE_REACH_MM;
  return Math.abs(local.x) < size[0] / 2 + reach && Math.abs(local.z) < size[2] / 2 + reach;
}

function isMirrored({ at, size, yaw, style }: WaterNode, x: number, z: number, top: number): boolean {
  if (style === "fall" || top <= at[1]) return false;
  const local = rotateFlat(x - at[0], z - at[2], -yaw);
  const far = Math.hypot(Math.max(0, Math.abs(local.x) - size[0] / 2), Math.max(0, Math.abs(local.z) - size[2] / 2));
  return far < FARTHEST * 1000 && top - at[1] > far * LEAST_RISE;
}

const isSameValue = (left: unknown, right: unknown) => left === right || JSON.stringify(left) === JSON.stringify(right);
