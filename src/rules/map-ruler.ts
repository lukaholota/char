import { findRowsPerColumn, measureGridCells, type MapFrame } from "./game-grid";
import { parseTokenPosition, type TokenPosition } from "./game-map";

/// Ламана від першої точки через вузли до стрілки; прилипла рахує клітинками, вільна — по прямій.
export type MapRuler = { points: TokenPosition[]; isSnapped: boolean };

export const MAX_RULER_POINTS = 24;

export function parseMapRuler(raw: unknown): MapRuler | null {
  const { points, isSnapped } = (raw ?? {}) as Record<string, unknown>;
  if (!Array.isArray(points) || points.length < 2 || points.length > MAX_RULER_POINTS) return null;
  const parsed = points.map(parseTokenPosition);
  return parsed.every((point) => point !== null) ? { points: parsed, isSnapped: isSnapped === true } : null;
}

/// Відстань від початку до кожної наступної точки, у клітинках.
export function measureRulerCells({ points, isSnapped }: MapRuler, frame: MapFrame): number[] {
  const measure = isSnapped ? measureGridCells : measureStraightCells;
  let total = 0;
  return points.slice(1).map((point, index) => (total += measure(points[index], point, frame)));
}

function measureStraightCells(from: TokenPosition, to: TokenPosition, frame: MapFrame): number {
  return Math.hypot((to.x - from.x) * frame.grid.columns, (to.y - from.y) * findRowsPerColumn(frame));
}
