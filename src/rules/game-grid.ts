import type { TokenPosition } from "./game-map";

export const FEET_PER_CELL = 5;
export const GRID_COLUMN_RANGE = { min: 2, max: 300 } as const;
export const GRID_OPACITY_RANGE = { min: 0.1, max: 1, step: 0.05, initial: 0.35 } as const;
/// Ширина мапи в одиницях SVG-шару; висота — MAP_VIEW_WIDTH / aspect, тож коло лишається колом.
export const MAP_VIEW_WIDTH = 100;

/// Сітка — накладна координатна система: скільки клітинок завширшки мапа й зсув першої лінії в частках клітинки.
/// Без scale клітинка — звичні 5 футів; інший масштаб діє лише на вимірювання, заклинання й далі рахують клітинками.
export type SceneGrid = { columns: number; offsetX: number; offsetY: number; isVisible: boolean; opacity: number; scale?: GridScale };
export const DISTANCE_UNITS = { ft: "фт", m: "м", km: "км", mi: "миль" } as const;
export type DistanceUnit = keyof typeof DISTANCE_UNITS;
export type GridScale = { distance: number; unit: DistanceUnit };
const MAX_CELL_DISTANCE = 10_000;
/// aspect — ширина мапи, поділена на висоту; позиції на мапі — частки ширини й висоти.
export type MapFrame = { aspect: number; grid: SceneGrid };
export type GridCell = { column: number; row: number };

const wrapOffset = (value: number) => ((value % 1) + 1) % 1;

export function parseSceneGrid(raw: unknown): SceneGrid | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { columns, offsetX = 0, offsetY = 0, isVisible = true, opacity = GRID_OPACITY_RANGE.initial, scale: rawScale } = raw as Record<string, unknown>;
  if (typeof columns !== "number" || !Number.isFinite(columns) || columns < GRID_COLUMN_RANGE.min || columns > GRID_COLUMN_RANGE.max) return null;
  if (typeof offsetX !== "number" || typeof offsetY !== "number" || !Number.isFinite(offsetX) || !Number.isFinite(offsetY)) return null;
  const scale = parseGridScale(rawScale);
  return { columns: Math.round(columns * 100) / 100, offsetX: Math.round(wrapOffset(offsetX) * 1000) / 1000, offsetY: Math.round(wrapOffset(offsetY) * 1000) / 1000, isVisible: isVisible !== false, opacity: clampGridOpacity(opacity), ...(scale ? { scale } : {}) };
}

export function parseGridScale(raw: unknown): GridScale | null {
  const { distance, unit } = (raw ?? {}) as Record<string, unknown>;
  if (typeof distance !== "number" || typeof unit !== "string" || !Object.hasOwn(DISTANCE_UNITS, unit)) return null;
  const rounded = Math.round(distance * 100) / 100;
  if (!(rounded > 0) || rounded > MAX_CELL_DISTANCE || (rounded === FEET_PER_CELL && unit === "ft")) return null;
  return { distance: rounded, unit: unit as DistanceUnit };
}

export const findGridScale = (grid: SceneGrid): GridScale => grid.scale ?? { distance: FEET_PER_CELL, unit: "ft" };

const formatNumber = (value: number) => value.toLocaleString("uk-UA", { maximumFractionDigits: 1 });

export function formatGridDistance(cells: number, grid: SceneGrid): string {
  const { distance, unit } = findGridScale(grid);
  return `${formatNumber(cells * distance)} ${DISTANCE_UNITS[unit]}`;
}

function clampGridOpacity(raw: unknown): number {
  const opacity = typeof raw === "number" && Number.isFinite(raw) ? raw : GRID_OPACITY_RANGE.initial;
  return Math.round(Math.min(GRID_OPACITY_RANGE.max, Math.max(GRID_OPACITY_RANGE.min, opacity)) * 100) / 100;
}

export function findRowsPerColumn(frame: MapFrame): number {
  return frame.grid.columns / frame.aspect;
}

/// Скільки цілих клітинок видно на мапі й яка це відстань: так майстер звіряє сітку з намальованою.
export function findGridSize(frame: MapFrame): { columns: number; rows: number; distance: string } {
  const columns = Math.round(frame.grid.columns);
  const rows = Math.round(findRowsPerColumn(frame));
  return { columns, rows, distance: `${formatNumber(columns * findGridScale(frame.grid).distance)} × ${formatGridDistance(rows, frame.grid)}` };
}

export function findCell(point: TokenPosition, frame: MapFrame): GridCell {
  return {
    column: Math.floor(point.x * frame.grid.columns - frame.grid.offsetX),
    row: Math.floor(point.y * findRowsPerColumn(frame) - frame.grid.offsetY),
  };
}

const ARROW_DIRECTIONS: Record<string, TokenPosition> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
const FREE_ARROW_STEP = 0.02;

/// На сітці стрілка зсуває рівно на клітинку: менший крок знап повертав би токен назад.
/// Мапу повернуто на чверть за годинниковою стрілкою, а стрілка на клавіатурі має лишатися напрямком на екрані.
const QUARTER_TURNED_KEYS: Record<string, string> = { ArrowRight: "ArrowUp", ArrowUp: "ArrowLeft", ArrowLeft: "ArrowDown", ArrowDown: "ArrowRight" };

export function findTokenArrowStep(key: string, frame: MapFrame | null, isTurned = false): TokenPosition | null {
  const direction = ARROW_DIRECTIONS[isTurned ? (QUARTER_TURNED_KEYS[key] ?? key) : key];
  if (!direction) return null;
  const cell = frame ? { x: 1 / frame.grid.columns, y: 1 / findRowsPerColumn(frame) } : { x: FREE_ARROW_STEP, y: FREE_ARROW_STEP };
  return { x: direction.x * cell.x, y: direction.y * cell.y };
}

/// Найближча до точки клітинка, де ще не стоїть жоден токен: поставлені з клавіатури не лягають купою.
export function findFreeCellNear(point: TokenPosition, occupied: readonly TokenPosition[], frame: MapFrame | null): TokenPosition {
  if (!frame) return point;
  const taken = new Set(occupied.map((position) => keyOfCell(findCell(position, frame))));
  const start = findCell(point, frame);
  const columns = Math.floor(frame.grid.columns);
  const rows = Math.floor(findRowsPerColumn(frame));
  for (let ring = 0; ring <= Math.max(columns, rows); ring++) {
    for (let dy = -ring; dy <= ring; dy++) {
      for (let dx = -ring; dx <= ring; dx++) {
        const cell = { column: start.column + dx, row: start.row + dy };
        const isOnRing = Math.max(Math.abs(dx), Math.abs(dy)) === ring;
        const isOnMap = cell.column >= 0 && cell.row >= 0 && cell.column < columns && cell.row < rows;
        if (isOnRing && isOnMap && !taken.has(keyOfCell(cell))) return findCellCentre(cell, frame);
      }
    }
  }
  return point;
}

const keyOfCell = (cell: GridCell) => `${cell.column}:${cell.row}`;

function findCellCentre(cell: GridCell, frame: MapFrame): TokenPosition {
  return { x: (cell.column + frame.grid.offsetX + 0.5) / frame.grid.columns, y: (cell.row + frame.grid.offsetY + 0.5) / findRowsPerColumn(frame) };
}

/// Токен непарного розміру стає в центр клітинки, парного (2×2, 4×4) — на перетин ліній: так він закриває цілі клітинки.
export function snapToGrid(point: TokenPosition, frame: MapFrame, sizeCells = 1): TokenPosition {
  const shift = sizeCells % 2 === 1 ? 0.5 : 0;
  const snapAxis = (value: number, cellsAcross: number, offset: number) => {
    const cells = Math.round(value * cellsAcross - offset - shift) + shift + offset;
    return Math.min(1, Math.max(0, cells / cellsAcross));
  };
  return { x: snapAxis(point.x, frame.grid.columns, frame.grid.offsetX), y: snapAxis(point.y, findRowsPerColumn(frame), frame.grid.offsetY) };
}

/// Правило сітки обох редакцій: крок по діагоналі — теж одна клітинка.
export function measureGridCells(from: TokenPosition, to: TokenPosition, frame: MapFrame): number {
  const a = findCell(from, frame);
  const b = findCell(to, frame);
  return Math.max(Math.abs(a.column - b.column), Math.abs(a.row - b.row));
}

/// Вектор у футах; вісь y дивиться вниз, як на екрані.
export function findFeetVector(from: TokenPosition, to: TokenPosition, frame: MapFrame): { x: number; y: number } {
  return { x: (to.x - from.x) * frame.grid.columns * FEET_PER_CELL, y: (to.y - from.y) * findRowsPerColumn(frame) * FEET_PER_CELL };
}

export function moveByFeet(from: TokenPosition, feet: { x: number; y: number }, frame: MapFrame): TokenPosition {
  return { x: from.x + feet.x / (frame.grid.columns * FEET_PER_CELL), y: from.y + feet.y / (findRowsPerColumn(frame) * FEET_PER_CELL) };
}

export function findViewUnitsPerFoot(frame: MapFrame): number {
  return MAP_VIEW_WIDTH / (frame.grid.columns * FEET_PER_CELL);
}

export function toViewPoint(point: TokenPosition, aspect: number): { x: number; y: number } {
  return { x: point.x * MAP_VIEW_WIDTH, y: (point.y * MAP_VIEW_WIDTH) / aspect };
}

/// Лінії сітки одним шляхом SVG у координатах шару 100 × 100/aspect.
export function buildGridLinesPath(frame: MapFrame): string {
  const cell = MAP_VIEW_WIDTH / frame.grid.columns;
  const height = MAP_VIEW_WIDTH / frame.aspect;
  const lines: string[] = [];
  for (let x = frame.grid.offsetX * cell; x <= MAP_VIEW_WIDTH + 1e-6; x += cell) lines.push(`M${x.toFixed(3)} 0V${height.toFixed(3)}`);
  for (let y = frame.grid.offsetY * cell; y <= height + 1e-6; y += cell) lines.push(`M0 ${y.toFixed(3)}H${MAP_VIEW_WIDTH}`);
  return lines.join("");
}

/// Ряди сітки з мапи бібліотеки: стовпців стільки, скільки клітинок намальовано на картинці.
export function buildLibraryGrid(grid: { columns: number; rows: number } | null): SceneGrid | null {
  return grid ? parseSceneGrid({ columns: grid.columns, offsetX: 0, offsetY: 0, isVisible: true }) : null;
}

/// Майстер обводить рамкою cellsAcross × cellsAcross намальованих клітинок; клітинка квадратна, тож беремо середнє двох сторін.
export function buildGridFromCells(rect: { x: number; y: number; width: number; height: number }, cellsAcross: number, aspect: number): SceneGrid | null {
  const meanWidthShare = (Math.abs(rect.width) + Math.abs(rect.height) / aspect) / 2;
  if (!(meanWidthShare > 0) || !(cellsAcross >= 1)) return null;
  const columns = cellsAcross / meanWidthShare;
  const left = Math.min(rect.x, rect.x + rect.width);
  const top = Math.min(rect.y, rect.y + rect.height);
  return parseSceneGrid({ columns, offsetX: left * columns, offsetY: (top * columns) / aspect, isVisible: true });
}

/// Точка області стає на перетин ліній або в центр клітинки — як у правилах сітки й для аури навколо істоти.
export function snapToHalfCell(point: TokenPosition, frame: MapFrame): TokenPosition {
  const halfGrid = { ...frame.grid, columns: frame.grid.columns * 2, offsetX: (frame.grid.offsetX * 2) % 1, offsetY: (frame.grid.offsetY * 2) % 1 };
  return snapToGrid(point, { aspect: frame.aspect, grid: halfGrid }, 2);
}
