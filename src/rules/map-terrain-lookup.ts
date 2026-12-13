import { MAP_VIEW_WIDTH, measureGridCells, toViewPoint, type MapFrame } from "./game-grid";
import type { TokenPosition } from "./game-map";
import type { SceneWallView } from "./game-walls";
import type { TerrainItem, TerrainStroke, TileLook } from "./map-terrain";
import { buildTerrainWalls, findEdgeDistance, findItemOutline, findPlaceOnChain, isErasing, isInsideOutline, listChainEdges, mix, type ViewPoint } from "./map-terrain-geometry";
import { createStrokeBounds, type StrokeBounds } from "./map-terrain-rooms";

const SOFT_BRUSH_SHARE = 0.7;

/// Плитка, на якій стоїть точка: верхня підлога або мазок, з урахуванням обох гумок.
export function findTileAt(items: readonly TerrainItem[], point: TokenPosition, aspect: number): TileLook | null {
  const at = toViewPoint(point, aspect);
  const findBounds = createStrokeBounds(items, aspect);
  let isPaintErased = false;
  for (const item of items.toReversed()) {
    if (item.kind === "stroke") {
      if (isPaintErased || !isOnStroke(at, item, findBounds, aspect)) continue;
      if (item.look) return item.look;
      isPaintErased = true;
    } else if (isErasing(item, "floor")) {
      if (isInsideOutline(at, findItemOutline(item, aspect))) return null;
    } else if (item.kind === "room" && item.floor && isInsideOutline(at, findItemOutline(item, aspect))) {
      return item.floor;
    }
  }
  return null;
}

function isOnStroke(at: ViewPoint, stroke: TerrainStroke, findBounds: StrokeBounds, aspect: number): boolean {
  const reach = (stroke.size / 2) * MAP_VIEW_WIDTH * (stroke.tip === "hard" ? 1 : SOFT_BRUSH_SHARE);
  const view = stroke.points.map((point) => toViewPoint(point, aspect));
  if (!view.some((from, index) => findEdgeDistance(at, { from, to: view[index + 1] ?? from }) <= reach)) return false;
  return findBounds(stroke)?.some((outline) => isInsideOutline(at, outline)) ?? true;
}

/// Плитка, яку видно в цій точці: стіна лежить поверх підлоги й мазків.
export function findLookAt(items: readonly TerrainItem[], openings: readonly SceneWallView[], point: TokenPosition, aspect: number): TileLook | null {
  const at = toViewPoint(point, aspect);
  const wall = buildTerrainWalls(items, openings, aspect).chains.findLast((chain) => chain.wall.look && findPlaceOnChain(at, chain).distance <= (chain.wall.thickness / 2) * MAP_VIEW_WIDTH);
  return wall?.wall.look ?? findTileAt(items, point, aspect);
}

/// Важка місцевість коштує ще однієї клітинки руху за кожну; рахуємо вхід у клітинки вздовж прямої.
export function countDifficultCells(items: readonly TerrainItem[], from: TokenPosition, to: TokenPosition, frame: MapFrame): number {
  if (!items.length) return 0;
  const steps = measureGridCells(from, to, frame);
  return Array.from({ length: steps }, (_, index) => mix(from, to, (index + 1) / steps)).filter((at) => {
    const look = findTileAt(items, at, frame.aspect);
    return look !== null && (look.isDifficult || look.isWater);
  }).length;
}

const ITEM_TAP_REACH = 1;

/// Верхній елемент під дотиком: у кімнати без підлоги вибирається стіна, у решти — вся площа.
export function findTerrainItemAt(items: readonly TerrainItem[], point: TokenPosition, aspect: number): TerrainItem | null {
  const at = toViewPoint(point, aspect);
  const findBounds = createStrokeBounds(items, aspect);
  return items.findLast((item) => {
    if (item.kind === "stroke") return isOnStroke(at, { ...item, tip: "hard" }, findBounds, aspect);
    const outline = findItemOutline(item, aspect);
    const reach = Math.max(ITEM_TAP_REACH, item.kind === "room" || item.kind === "wall" ? ((item.wall?.thickness ?? 0) / 2) * MAP_VIEW_WIDTH : 0);
    const isOnLine = listChainEdges({ points: outline, isClosed: item.kind !== "wall" }).some((edge) => findEdgeDistance(at, edge) <= reach);
    return isOnLine || (item.kind !== "wall" && (item.kind === "erase" || item.floor !== null) && isInsideOutline(at, outline));
  }) ?? null;
}
