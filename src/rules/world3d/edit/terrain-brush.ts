import { findPaintCode, type TerrainNode, type TerrainPaint, type WorldNode } from "../nodes";
import { findTerrainHeight } from "../solids";
import { findNoise } from "../templates/terrain";
import type { Vec3Mm } from "../units";

export const SCULPT_MODES = ["raise", "lower", "mountain", "smooth", "flatten", "terrace"] as const;
export type SculptMode = (typeof SCULPT_MODES)[number];
/// strength — міліметри за один дотик пензля, а в «mountain» висота гори; hardness — частка радіуса, де сила ще повна.
export type TerrainBrush = { center: Vec3Mm; radius: number; hardness: number; strength: number };

export const HEIGHT_LIMIT_MM = 60_000;
const TERRACE_MM = 1524;
const keepHeight = (value: number) => Math.round(Math.max(-HEIGHT_LIMIT_MM, Math.min(HEIGHT_LIMIT_MM, value))) + 0;

export function findBrushWeight(away: number, radius: number, hardness: number): number {
  if (away >= radius) return 0;
  const core = radius * Math.min(0.99, Math.max(0, hardness));
  if (away <= core) return 1;
  const share = 1 - (away - core) / (radius - core);
  return share * share * (3 - 2 * share);
}

type SampleHeight = (x: number, z: number) => number | null;

/// Кожна вершина рахується від світових координат і від висот до дотику, тому спільний край плиток не розходиться.
export function sculptTerrain(tiles: readonly TerrainNode[], mode: SculptMode, brush: TerrainBrush, targetMm = brush.center[1]): TerrainNode[] {
  const readHeight = buildVertexReader(tiles);
  const share = Math.min(1, brush.strength / 1000);
  return changeHeights(tiles, brush.center, brush.radius, (height, x, z, away) => {
    if (mode === "raise" || mode === "lower") {
      const lift = brush.strength * findBrushWeight(away + breakEdge(x, z, brush.radius), brush.radius, brush.hardness);
      return mode === "raise" ? height + lift : height - lift;
    }
    if (mode === "mountain") return Math.max(height, targetMm + findPeakLift(brush, x, z, away));
    const weight = findBrushWeight(away, brush.radius, brush.hardness);
    const wanted = mode === "flatten" ? targetMm : mode === "terrace" ? Math.round(height / TERRACE_MM) * TERRACE_MM : findMeanAround(readHeight, x, z, height);
    return height + (wanted - height) * share * weight;
  });
}

/// Край пагорба чи обриву ламається виступами до 2,5 м, але не виходить за коло пензля.
const breakEdge = (x: number, z: number, radius: number) => (0.5 + findNoise(x, z, 1900) * 0.33 + findNoise(z, x, 780) * 0.17) * Math.min(2500, radius * 0.4);

/// Гора росте від землі, з якої почали, і вдруге на тому самому місці не виростає: протягнутий мазок дає хребет.
function findPeakLift({ radius, hardness, strength }: TerrainBrush, x: number, z: number, away: number): number {
  const weight = findBrushWeight(away + breakEdge(x, z, radius), radius, hardness);
  return Math.round(strength * weight * (1 + findNoise(x, z, 2600) * 0.1));
}

type VertexChange = (height: number, x: number, z: number, away: number, step: number) => number;

export function changeHeights(tiles: readonly TerrainNode[], center: Vec3Mm, radius: number, change: VertexChange): TerrainNode[] {
  return tiles.flatMap((tile) => {
    const stride = tile.columns + 1;
    const [fromColumn, toColumn] = findSpan(center[0] - tile.at[0], radius, tile.cell, tile.columns);
    const [fromRow, toRow] = findSpan(center[2] - tile.at[2], radius, tile.cell, tile.rows);
    const heights = [...tile.heights];
    let isChanged = false;
    for (let row = fromRow; row <= toRow; row += 1) {
      for (let column = fromColumn; column <= toColumn; column += 1) {
        const [x, z] = [tile.at[0] + column * tile.cell, tile.at[2] + row * tile.cell];
        const away = Math.hypot(x - center[0], z - center[2]);
        if (away >= radius) continue;
        const index = row * stride + column;
        const next = keepHeight(change(tile.at[1] + heights[index], x, z, away, tile.cell) - tile.at[1]);
        isChanged ||= next !== heights[index];
        heights[index] = next;
      }
    }
    return isChanged ? [{ ...tile, heights }] : [];
  });
}

const findSpan = (center: number, radius: number, cell: number, most: number) => [Math.max(0, Math.ceil((center - radius) / cell)), Math.min(most, Math.floor((center + radius) / cell))];

export function buildVertexReader(tiles: readonly TerrainNode[]): SampleHeight {
  return (x, z) => {
    for (const tile of tiles) {
      const [column, row] = [(x - tile.at[0]) / tile.cell, (z - tile.at[2]) / tile.cell];
      if (column < 0 || row < 0 || column > tile.columns || row > tile.rows) continue;
      return tile.at[1] + tile.heights[Math.round(row) * (tile.columns + 1) + Math.round(column)];
    }
    return null;
  };
}

const AROUND = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const SMOOTH_REACH_MM = 1000;

function findMeanAround(readHeight: SampleHeight, x: number, z: number, own: number): number {
  const known = AROUND.map(([dx, dz]) => readHeight(x + dx * SMOOTH_REACH_MM, z + dz * SMOOTH_REACH_MM)).filter((height) => height !== null);
  return known.length ? (own + known.reduce((sum, height) => sum + height, 0)) / (known.length + 1) : own;
}

/// Рівний схил від точки до точки: пандус, насип дороги, берег.
export function slopeTerrain(tiles: readonly TerrainNode[], from: Vec3Mm, to: Vec3Mm, width: number, hardness: number): TerrainNode[] {
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  const length = Math.hypot(dx, dz);
  if (length < 1) return [];
  const center: Vec3Mm = [(from[0] + to[0]) / 2, 0, (from[2] + to[2]) / 2];
  return changeHeights(tiles, center, length / 2 + width, (height, x, z) => {
    const share = Math.min(1, Math.max(0, ((x - from[0]) * dx + (z - from[2]) * dz) / length ** 2));
    const away = Math.hypot(x - from[0] - dx * share, z - from[2] - dz * share);
    const weight = findBrushWeight(away, width / 2, hardness);
    return height + (from[1] + (to[1] - from[1]) * share - height) * weight;
  });
}

/// Клітинки, середина яких під пензлем.
export function listCellsUnder(tile: TerrainNode, center: Vec3Mm, radius: number): number[] {
  const [fromColumn, toColumn] = findSpan(center[0] - tile.at[0] - tile.cell / 2, radius, tile.cell, tile.columns - 1);
  const [fromRow, toRow] = findSpan(center[2] - tile.at[2] - tile.cell / 2, radius, tile.cell, tile.rows - 1);
  const cells: number[] = [];
  for (let row = fromRow; row <= toRow; row += 1) {
    for (let column = fromColumn; column <= toColumn; column += 1) {
      const away = Math.hypot(tile.at[0] + (column + 0.5) * tile.cell - center[0], tile.at[2] + (row + 0.5) * tile.cell - center[2]);
      if (away <= radius) cells.push(row * tile.columns + column);
    }
  }
  return cells;
}

export function paintTerrain(tiles: readonly TerrainNode[], center: Vec3Mm, radius: number, paint: TerrainPaint): TerrainNode[] {
  const code = findPaintCode(paint);
  return tiles.flatMap((tile) => {
    const codes = [...tile.paint];
    for (const index of listCellsUnder(tile, center, radius)) codes[index] = code;
    const next = codes.join("");
    return next === tile.paint ? [] : [{ ...tile, paint: next }];
  });
}

export const LAND_SIDES = { north: "Північ", east: "Схід", south: "Південь", west: "Захід" } as const;
export type LandSide = keyof typeof LAND_SIDES;

/// Новий ряд плиток повторює крайні висоти, тож земля продовжується без сходинки.
export function extendTerrain(tiles: readonly TerrainNode[], side: LandSide, makeTileId: () => string): TerrainNode[] {
  if (!tiles.length) return [];
  const axis = side === "north" || side === "south" ? 2 : 0;
  const isFar = side === "south" || side === "east";
  const reach = (tile: TerrainNode) => (axis === 2 ? tile.rows : tile.columns) * tile.cell;
  const edgeOf = (tile: TerrainNode) => (isFar ? tile.at[axis] + reach(tile) : -tile.at[axis]);
  const edge = Math.max(...tiles.map(edgeOf));
  return tiles.filter((tile) => edgeOf(tile) === edge).map((tile) => {
    const at: [number, number, number] = [...tile.at];
    at[axis] += isFar ? reach(tile) : -reach(tile);
    return { ...copyEdge(tile, side), id: makeTileId(), at };
  });
}

function copyEdge(tile: TerrainNode, side: LandSide): TerrainNode {
  const pick = (column: number, row: number, columns: number, rows: number): [number, number] =>
    side === "north" ? [column, 0] : side === "south" ? [column, rows] : side === "west" ? [0, row] : [columns, row];
  const read = <T,>(values: ArrayLike<T>, columns: number, rows: number) =>
    Array.from({ length: columns * rows }, (_, index) => {
      const [column, row] = pick(index % columns, Math.floor(index / columns), columns - 1, rows - 1);
      return values[row * columns + column];
    });
  const readCells = (codes: string) => read(codes, tile.columns, tile.rows).join("");
  const growth = tile.growth && { ...tile.growth, biomes: readCells(tile.growth.biomes), density: readCells(tile.growth.density) };
  return { ...tile, heights: read(tile.heights, tile.columns + 1, tile.rows + 1), paint: readCells(tile.paint), ...(growth && { growth }) };
}

/// Рівний майданчик під будівлею: усередині контуру висота точна, назовні сходить нанівець.
export function levelTerrain(tiles: readonly TerrainNode[], outline: readonly (readonly [number, number])[], heightMm: number, margin = 1000, fade = 3000): TerrainNode[] {
  const xs = outline.map(([x]) => x);
  const zs = outline.map(([, z]) => z);
  const center: Vec3Mm = [(Math.min(...xs) + Math.max(...xs)) / 2, heightMm, (Math.min(...zs) + Math.max(...zs)) / 2];
  const radius = Math.max(...outline.map(([x, z]) => Math.hypot(x - center[0], z - center[2]))) + margin + fade;
  return changeHeights(tiles, center, radius, (height, x, z) => height + (heightMm - height) * findBrushWeight(findAwayFromOutline(outline, x, z), margin + fade, margin / (margin + fade)));
}

export function findAwayFromOutline(outline: readonly (readonly [number, number])[], x: number, z: number): number {
  const { isInside, away } = measureOutline(outline, x, z);
  return isInside ? 0 : away;
}

/// away — до найближчого боку, байдуже з середини чи ззовні.
export function measureOutline(outline: readonly (readonly [number, number])[], x: number, z: number): { isInside: boolean; away: number } {
  let isInside = false;
  let away = Infinity;
  outline.forEach(([fromX, fromZ], index) => {
    const [toX, toZ] = outline[(index + 1) % outline.length];
    if (fromZ > z !== toZ > z && x < fromX + ((toX - fromX) * (z - fromZ)) / (toZ - fromZ)) isInside = !isInside;
    const length = (toX - fromX) ** 2 + (toZ - fromZ) ** 2;
    const share = Math.min(1, Math.max(0, ((x - fromX) * (toX - fromX) + (z - fromZ) * (toZ - fromZ)) / (length || 1)));
    away = Math.min(away, Math.hypot(x - fromX - (toX - fromX) * share, z - fromZ - (toZ - fromZ) * share));
  });
  return { isInside, away };
}

export function findGroundHeight(tiles: readonly TerrainNode[], x: number, z: number): number | null {
  for (const tile of tiles) {
    const height = findTerrainHeight(tile, x, z);
    if (height !== null) return height;
  }
  return null;
}

const PROBE_MM = 500;

/// Найвища земля під прямокутником, але не нижче за висоту, з якої його тягнули.
export function findTopGround(tiles: readonly TerrainNode[], [x, y, z]: Vec3Mm, width: number, depth: number): number {
  const [columns, rows] = [Math.ceil(width / PROBE_MM), Math.ceil(depth / PROBE_MM)];
  let top = y;
  for (let row = 0; row <= rows; row += 1)
    for (let column = 0; column <= columns; column += 1)
      top = Math.max(top, findGroundHeight(tiles, x + width * (column / columns - 0.5), z + depth * (row / rows - 0.5)) ?? top);
  return Math.ceil(top);
}

const STANDING = new Set<WorldNode["kind"]>(["prop", "light", "zone", "block", "asset"]);
const REST_MM = 30;
const ZONE_REST_MM = 400;

/// Сітка зсуває точку вздовж схилу, тож земля під нею вже на іншій висоті. Точка на підлозі чи в печері своєї висоти не міняє.
export function keepOnGround(tiles: readonly TerrainNode[], from: Vec3Mm, [x, y, z]: Vec3Mm): Vec3Mm {
  const [before, after] = [findGroundHeight(tiles, from[0], from[2]), findGroundHeight(tiles, x, z)];
  return before === null || after === null || Math.abs(from[1] - before) > REST_MM ? [x, y, z] : [x, Math.round(after), z];
}

/// Дерева й бочки їдуть разом із землею, а не тонуть у пагорбі; те, що стоїть на підлозі, лишається.
export function followTerrain(nodes: readonly WorldNode[], before: readonly TerrainNode[], after: readonly TerrainNode[]): WorldNode[] {
  const changed = new Set(after.map(({ id }) => id));
  const old = before.filter(({ id }) => changed.has(id));
  return nodes.flatMap((node): WorldNode[] => {
    if (!STANDING.has(node.kind) || node.isLocked || (node.kind === "zone" && node.use === "interior")) return [];
    const [from, to] = [findGroundHeight(old, node.at[0], node.at[2]), findGroundHeight(after, node.at[0], node.at[2])];
    const reach = node.kind === "zone" ? ZONE_REST_MM : REST_MM;
    if (from === null || to === null || Math.abs(node.at[1] - from) > reach || Math.round(to - from) === 0) return [];
    return [{ ...node, at: [node.at[0], Math.round(node.at[1] + to - from), node.at[2]] }];
  });
}
