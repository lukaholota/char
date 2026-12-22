import { findFreeCellNear, type MapFrame } from "@/rules/game-grid";
import { OFF_MAP_REACH, parseTokenPosition, shiftTokenPosition, type TokenPosition } from "@/rules/game-map";

export type ShareRect = { x: number; y: number; width: number; height: number };
export type GroupMove = { id: number; at: TokenPosition | null };
export type PositionMove = { id: number; at: TokenPosition };
export type MapTokenMoves = { heroes: GroupMove[]; creatures: PositionMove[] };
type PlacedItem = { key: string; position: TokenPosition };

export const GROUP_MOVE_LIMIT = 200;

export function isPointInRect(point: TokenPosition, rect: ShareRect): boolean {
  return point.x >= rect.x && point.x <= rect.x + rect.width && point.y >= rect.y && point.y <= rect.y + rect.height;
}

export function collectKeysInRect(items: readonly PlacedItem[], rect: ShareRect): string[] {
  return items.filter((item) => isPointInRect(item.position, rect)).map((item) => item.key);
}

/// Shift додає до вибору, Ctrl чи ⌘ знімає з нього — і кліком, і рамкою; без клавіші вибір замінюється.
export type GroupPick = "add" | "remove";

export function changeGroupKeys(current: readonly string[], hits: readonly string[], pick: GroupPick | null): string[] {
  if (pick === "remove") return current.filter((key) => !hits.includes(key));
  if (pick === "add") return [...current, ...hits.filter((key) => !current.includes(key))];
  return [...hits];
}

/// Уся група зсувається на той самий крок; край мапи (чи чорного поля, з reach) зупиняє кожен токен окремо.
export function shiftGroup<T extends PlacedItem>(items: readonly T[], step: TokenPosition, reach = 0): (T & { next: TokenPosition })[] {
  return items.map((item) => ({ ...item, next: shiftTokenPosition(item.position, step, reach) }));
}

export type GroupTurn = { degrees: number; factor: number };

/// Група крутиться й росте навколо спільної середини, як одна картинка. Кут рахуємо в пропорціях мапи, бо частки ширини й висоти різні.
export function turnAroundPivot(point: TokenPosition, pivot: TokenPosition, { degrees, factor }: GroupTurn, aspect: number): TokenPosition {
  const angle = (degrees * Math.PI) / 180;
  const [dx, dy] = [point.x - pivot.x, (point.y - pivot.y) / aspect];
  return { x: pivot.x + factor * (dx * Math.cos(angle) - dy * Math.sin(angle)), y: pivot.y + factor * (dx * Math.sin(angle) + dy * Math.cos(angle)) * aspect };
}

export const addRotation = (rotation: number, degrees: number) => (((rotation + degrees) % 360) + 360) % 360;

/// Середнє, а не середина рамки: воно не зсувається від повороту, тож повний оберт кроками повертає групу на місце.
export function findPointsMean(points: TokenPosition[]): TokenPosition {
  const sum = points.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y }), { x: 0, y: 0 });
  return { x: sum.x / points.length, y: sum.y / points.length };
}

/// Рамка стоїть посередині точок, а не їхніх країв: тоді вона крутиться навколо тієї самої точки, що й сама група.
export function findGroupFrame(points: TokenPosition[]): ShareRect {
  const mean = findPointsMean(points);
  const [halfWidth, halfHeight] = [Math.max(...points.map((point) => Math.abs(point.x - mean.x))), Math.max(...points.map((point) => Math.abs(point.y - mean.y)))];
  return { x: mean.x - halfWidth, y: mean.y - halfHeight, width: 2 * halfWidth, height: 2 * halfHeight };
}

const LOOSE_STEP = 0.04;

/// Партія стає навколо точки дотику: на сітці — по вільних клітинках, без неї — колом, щоб токени не лягли купою.
export function findPartySpots(point: TokenPosition, count: number, occupied: readonly TokenPosition[], frame: MapFrame | null, aspect: number): TokenPosition[] {
  const spots: TokenPosition[] = [];
  for (let index = 0; index < count; index++) {
    spots.push(frame ? findFreeCellNear(point, [...occupied, ...spots], frame) : shiftTokenPosition(point, findCircleStep(index, count - 1, aspect)));
  }
  return spots;
}

function findCircleStep(index: number, around: number, aspect: number): TokenPosition {
  if (index === 0) return { x: 0, y: 0 };
  const angle = (2 * Math.PI * (index - 1)) / around;
  const radius = Math.max(LOOSE_STEP, (LOOSE_STEP * around) / (2 * Math.PI));
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) * aspect };
}

const isId = (value: unknown): value is number => Number.isInteger(value) && (value as number) > 0;

export function parseGroupMoves(raw: unknown, canRemove: boolean, reach = 0): GroupMove[] | null {
  if (!Array.isArray(raw) || raw.length > GROUP_MOVE_LIMIT) return null;
  const moves: GroupMove[] = [];
  for (const entry of raw) {
    const { id, at } = (typeof entry === "object" && entry !== null ? entry : {}) as Record<string, unknown>;
    const isRemoval = at === null && canRemove;
    const position = isRemoval ? null : parseTokenPosition(at, reach);
    if (!isId(id) || (!isRemoval && !position)) return null;
    moves.push({ id, at: position });
  }
  return new Set(moves.map((move) => move.id)).size === moves.length ? moves : null;
}

export function parseMapTokenMoves(raw: unknown): MapTokenMoves | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { heroes, creatures } = raw as Record<string, unknown>;
  const parsed = { heroes: parseGroupMoves(heroes, true, OFF_MAP_REACH), creatures: parseGroupMoves(creatures, false, OFF_MAP_REACH) };
  return parsed.heroes && parsed.creatures ? { heroes: parsed.heroes, creatures: keepPlaced(parsed.creatures) } : null;
}

export function parsePositionMoves(raw: unknown, reach = 0): PositionMove[] | null {
  const moves = parseGroupMoves(raw, false, reach);
  return moves && keepPlaced(moves);
}

const keepPlaced = (moves: GroupMove[]): PositionMove[] => moves.flatMap((move) => (move.at ? [{ id: move.id, at: move.at }] : []));

export const findIdInGroupKey = (key: string) => Number(key.slice(key.lastIndexOf("-") + 1));

type GroupedRow = { id: number; groupKey: string | null };
export type MapGroupRows = { objects: readonly GroupedRow[]; drawings: readonly GroupedRow[]; creatures: readonly GroupedRow[] };

/// Сталі групи сцени ключами вибору; рядок, що лишився в групі сам, — уже не група.
export function collectMapGroups({ objects, drawings, creatures }: MapGroupRows): string[][] {
  const groups = new Map<string, string[]>();
  const add = (kind: string) => (row: GroupedRow) => row.groupKey && groups.set(row.groupKey, [...(groups.get(row.groupKey) ?? []), `${kind}-${row.id}`]);
  objects.forEach(add("object"));
  drawings.forEach(add("drawing"));
  creatures.forEach(add("creature"));
  return [...groups.values()].filter((keys) => keys.length > 1);
}

export type GroupedIds = { objects: number[]; drawings: number[]; creatures: number[] };
const GROUPED_KINDS = { object: "objects", drawing: "drawings", creature: "creatures" } as const;

/// Героїв не групуємо: їхні токени належать гравцям.
export function parseGroupedKeys(raw: unknown): GroupedIds | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > GROUP_MOVE_LIMIT || new Set(raw).size !== raw.length) return null;
  const ids: GroupedIds = { objects: [], drawings: [], creatures: [] };
  for (const key of raw) {
    const match = typeof key === "string" ? /^(object|drawing|creature)-(\d+)$/.exec(key) : null;
    const id = match ? Number(match[2]) : 0;
    if (!match || !isId(id)) return null;
    ids[GROUPED_KINDS[match[1] as keyof typeof GROUPED_KINDS]].push(id);
  }
  return ids;
}

/// Нова група забирає своїх учасників зі старих груп; розгрупування просто їх звільняє.
export function changeMapGroups(groups: readonly string[][], keys: readonly string[], isGrouped: boolean): string[][] {
  const rest = groups.map((group) => group.filter((key) => !keys.includes(key))).filter((group) => group.length > 1);
  return isGrouped && keys.length > 1 ? [...rest, [...keys]] : rest;
}
