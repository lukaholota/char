import { FEET_PER_CELL, findRowsPerColumn, measureGridCells, type MapFrame } from "./game-grid";
import { parseTokenPosition, type TokenPosition } from "./game-map";
import { parseElevationFeet } from "./token-elevation";

/// Ламана від першої точки через вузли до стрілки; прилипла рахує клітинками, вільна — по прямій.
/// heights — висота кожної точки у футах, коли лінійка рахує й підйом.
export type MapRuler = { points: TokenPosition[]; isSnapped: boolean; heights?: number[] };

export const MAX_RULER_POINTS = 24;

export function parseMapRuler(raw: unknown): MapRuler | null {
  const { points, isSnapped, heights } = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(points) || points.length < 2 || points.length > MAX_RULER_POINTS) return null;
  const parsed = points.map(parseTokenPosition);
  if (!parsed.every((point) => point !== null)) return null;
  const parsedHeights = Array.isArray(heights) && heights.length === points.length ? heights.map(parseElevationFeet) : [];
  return { points: parsed, isSnapped: isSnapped === true, ...(parsedHeights.length && parsedHeights.every((height) => height !== null) ? { heights: parsedHeights } : {}) };
}

/// Відстань від початку до кожної наступної точки, у клітинках.
export function measureRulerCells({ points, isSnapped, heights }: MapRuler, frame: MapFrame): number[] {
  const measure = isSnapped ? measureGridCells : measureStraightCells;
  let total = 0;
  return points.slice(1).map((point, index) => (total += Math.hypot(measure(points[index], point, frame), heights ? (heights[index + 1] - heights[index]) / FEET_PER_CELL : 0)));
}

function measureStraightCells(from: TokenPosition, to: TokenPosition, frame: MapFrame): number {
  return Math.hypot((to.x - from.x) * frame.grid.columns, (to.y - from.y) * findRowsPerColumn(frame));
}

type TokenAtHeight = { position: TokenPosition; cells: number; elevationFeet: number };
/// aspect — ширина обʼєкта до його висоти на мапі, rotation — у градусах.
type ObjectAtHeight = { at: TokenPosition; widthShare: number; aspect: number; rotation: number; heightFeet: number };

/// Висота точки: токен під нею, інакше верхній обʼєкт, інакше земля.
export function findHeightAt(at: TokenPosition, tokens: TokenAtHeight[], objects: ObjectAtHeight[], frame: MapFrame): number {
  const token = tokens
    .filter(({ position, cells }) => measureStraightCells(at, position, frame) <= cells / 2)
    .toSorted((left, right) => right.elevationFeet - left.elevationFeet)[0];
  return token?.elevationFeet ?? objects.findLast((object) => isOnObject(at, object, frame.aspect))?.heightFeet ?? 0;
}

function isOnObject(point: TokenPosition, { at, widthShare, aspect, rotation }: ObjectAtHeight, mapAspect: number): boolean {
  const [dx, dy] = [point.x - at.x, (point.y - at.y) / mapAspect];
  const angle = (-rotation * Math.PI) / 180;
  const [x, y] = [dx * Math.cos(angle) - dy * Math.sin(angle), dx * Math.sin(angle) + dy * Math.cos(angle)];
  return Math.abs(x) <= widthShare / 2 && Math.abs(y) <= widthShare / aspect / 2;
}
