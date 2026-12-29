import { buildMediaImageUrl } from "@/lib/media-url";
import { parseFloorId, type FloorId } from "./game-floors";
import { isOnMap, OFF_MAP_REACH, parseTokenPosition, type TokenPosition } from "./game-map";
import { addRotation, turnAroundPivot, type GroupTurn } from "./map-group";
import type { StretchAxis, TokenTransform } from "./token-transform";

/// Обʼєкт — картинка, що лежить на мапі: без хітів, ініціативи й статблоку.
/// floor — поверх, на якому лежить обʼєкт (null — основна мапа); aspect — ширина картинки до висоти, для сліду плану поверху.
/// heightFeet — висота предмета для тіні (0 — плаский, тіні немає; null — типова для картинки).
/// heightScale — розтяг лише по висоті: килим стає доріжкою, ширина лишається.
export type ObjectPlacement = { at: TokenPosition; widthCells: number; heightScale: number; rotation: number; name: string | null; isHidden: boolean; sortOrder: number; floor: FloorId; aspect: number; heightFeet?: number | null; appearance?: ObjectAppearance };
export type SceneObjectView = ObjectPlacement & { id: number; imageKey: string; imageUrl: string; defaultHeightFeet: number };
type SceneObjectRow = { id: number; imageKey: string; name: string | null; x: number; y: number; widthCells: number; heightScale: number; rotation: number; isHidden: boolean; sortOrder: number; floor: number | null; aspect: number; heightFeet?: number | null; appearance?: unknown };

export type ObjectAppearance = { brightness: number; contrast: number; hue: number; opacity: number };
export const DEFAULT_OBJECT_APPEARANCE: ObjectAppearance = { brightness: 100, contrast: 100, hue: 0, opacity: 100 };
export const OBJECT_APPEARANCE_LIMITS = {
  brightness: { min: 0, max: 200, step: 5 },
  contrast: { min: 0, max: 200, step: 5 },
  hue: { min: -180, max: 180, step: 5 },
  opacity: { min: 0, max: 100, step: 5 },
} as const;

/// План поверху буває завширшки з усю мапу, тож межа ширини — як у найширшої сітки.
export const OBJECT_LIMITS = { perScene: 100, nameLength: 40, widthCells: { min: 0.25, max: 300 }, heightScale: { min: 0.05, max: 20 }, aspect: { min: 0.05, max: 20 }, heightFeet: { min: 0, max: 300 } } as const;
/// Без сітки обʼєкт міряється умовною клітинкою в двадцяту частину ширини мапи.
export const CELLS_ACROSS_MAP_WITHOUT_GRID = 20;

/// Вставлена копія каменя чи дерева трохи інша за розміром і поворотом, тож купа однакових предметів не виглядає штампом.
/// sizeSpread 0.3 — ширина від 70 % до 130 % оригіналу.
export function scatterObjectPlacement(placement: ObjectPlacement, sizeSpread = 0.3, random: () => number = Math.random): ObjectPlacement {
  const width = Math.round(placement.widthCells * (1 + (random() * 2 - 1) * sizeSpread) * 100) / 100;
  return { ...placement, widthCells: Math.min(OBJECT_LIMITS.widthCells.max, Math.max(OBJECT_LIMITS.widthCells.min, width)), rotation: Math.floor(random() * 360) };
}

export function placeObjectCopy(placement: ObjectPlacement, at: TokenPosition, scatter: { isOn: boolean; sizeSpread: number }, isScatterForced = false): ObjectPlacement {
  return { ...(scatter.isOn || isScatterForced ? scatterObjectPlacement(placement, scatter.sizeSpread) : placement), at };
}

const SORT_ORDER_LIMIT = 1_000_000;

/// Пропорції картинки, що не читаються чи виходять за межі, не мають ламати постановку обʼєкта.
export function clampObjectAspect(width: number, height: number): number {
  const aspect = width / height;
  if (!Number.isFinite(aspect) || aspect <= 0) return 1;
  return Math.round(Math.min(OBJECT_LIMITS.aspect.max, Math.max(OBJECT_LIMITS.aspect.min, aspect)) * 1000) / 1000;
}

const isInRange = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
export const isRotation = (value: unknown): value is number => Number.isInteger(value) && isInRange(value, 0, 359);
export const isSortOrder = (value: unknown): value is number => Number.isInteger(value) && isInRange(value, -SORT_ORDER_LIMIT, SORT_ORDER_LIMIT);

const isObjectHeight = (value: unknown): value is number | null => value === null || (Number.isInteger(value) && isInRange(value, OBJECT_LIMITS.heightFeet.min, OBJECT_LIMITS.heightFeet.max));

export function parseObjectPlacement(raw: unknown): ObjectPlacement | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { at, widthCells, heightScale = 1, rotation, name, isHidden, sortOrder, floor = null, aspect = 1, heightFeet = null, appearance } = raw as Record<string, unknown>;
  const point = parseOffMapPoint(at);
  if (!point) return null;
  if (!isInRange(widthCells, OBJECT_LIMITS.widthCells.min, OBJECT_LIMITS.widthCells.max) || !isInRange(heightScale, OBJECT_LIMITS.heightScale.min, OBJECT_LIMITS.heightScale.max)) return null;
  if (!isRotation(rotation) || !isSortOrder(sortOrder)) return null;
  if (typeof isHidden !== "boolean") return null;
  const parsedName = parseObjectName(name);
  const parsedFloor = parseFloorId(floor);
  if (parsedName === undefined || parsedFloor === undefined || !isInRange(aspect, OBJECT_LIMITS.aspect.min, OBJECT_LIMITS.aspect.max)) return null;
  if (!isObjectHeight(heightFeet)) return null;
  const parsedAppearance = parseObjectAppearance(appearance);
  if (parsedAppearance === null) return null;
  return { at: point, widthCells: Math.round(widthCells * 100) / 100, heightScale: Math.round(heightScale * 100) / 100, rotation, name: parsedName, isHidden, sortOrder, floor: parsedFloor, aspect: Math.round(aspect * 1000) / 1000, ...(heightFeet === null ? {} : { heightFeet }), ...(parsedAppearance ? { appearance: parsedAppearance } : {}) };
}

export type ObjectChange = { id: number; placement: ObjectPlacement };

export function parseObjectChanges(raw: unknown): ObjectChange[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > OBJECT_LIMITS.perScene) return null;
  const changes = raw.map((change) => ({ id: change?.id as unknown, placement: parseObjectPlacement(change?.placement) }));
  const isValid = (change: (typeof changes)[number]): change is ObjectChange => Number.isInteger(change.id) && (change.id as number) > 0 && change.placement !== null;
  return changes.every(isValid) && new Set(changes.map((change) => change.id)).size === changes.length ? changes : null;
}

function parseOffMapPoint(raw: unknown): TokenPosition | null {
  const point = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const isInReach = (value: unknown) => isInRange(value, -OFF_MAP_REACH, 1 + OFF_MAP_REACH);
  return isInReach(point.x) && isInReach(point.y) ? parseTokenPosition(point, OFF_MAP_REACH) : null;
}

export function parseObjectAppearance(raw: unknown): ObjectAppearance | null | undefined {
  if (raw == null) return undefined;
  if (typeof raw !== "object") return null;
  const { brightness, contrast, hue, opacity } = raw as Record<string, unknown>;
  const limits = OBJECT_APPEARANCE_LIMITS;
  if (!isInRange(brightness, limits.brightness.min, limits.brightness.max) || !isInRange(contrast, limits.contrast.min, limits.contrast.max) || !isInRange(hue, limits.hue.min, limits.hue.max) || !isInRange(opacity, limits.opacity.min, limits.opacity.max)) return null;
  return { brightness, contrast, hue, opacity };
}

function parseObjectName(raw: unknown): string | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (trimmed.length > OBJECT_LIMITS.nameLength) return undefined;
  return trimmed || null;
}

/// Схований обʼєкт і обʼєкт у чорному полі поза мапою гравцю не віддаються зовсім: у відповіді сервера їх немає.
export function buildSceneObjectViews(rows: SceneObjectRow[], isGm: boolean, findDefaultHeight: (imageKey: string) => number): SceneObjectView[] {
  return rows
    .filter((row) => isGm || (!row.isHidden && isOnMap({ x: row.x, y: row.y })))
    .toSorted((left, right) => left.sortOrder - right.sortOrder || left.id - right.id)
    .map((row) => ({
      id: row.id,
      imageKey: row.imageKey,
      imageUrl: buildMediaImageUrl(row.imageKey, "full"),
      at: { x: row.x, y: row.y },
      widthCells: row.widthCells,
      heightScale: row.heightScale,
      rotation: row.rotation,
      name: row.name,
      isHidden: row.isHidden,
      sortOrder: row.sortOrder,
      floor: row.floor,
      aspect: row.aspect,
      heightFeet: row.heightFeet ?? null,
      defaultHeightFeet: findDefaultHeight(row.imageKey),
      appearance: parseObjectAppearance(row.appearance) ?? undefined,
    }));
}

export const findObjectHeight = (object: Pick<SceneObjectView, "heightFeet" | "defaultHeightFeet">) => object.heightFeet ?? object.defaultHeightFeet;

/// Ширина обʼєкта в частках ширини мапи: на сітці — клітинки, без неї — умовні клітинки.
export function findObjectWidthShare(widthCells: number, gridColumns: number | null): number {
  return widthCells / (gridColumns ?? CELLS_ACROSS_MAP_WITHOUT_GRID);
}

/// Ручки повороту й розміру токена працюють із відсотками: 100% — одна клітинка.
export const OBJECT_SCALE_RANGE = { min: OBJECT_LIMITS.widthCells.min * 100, max: OBJECT_LIMITS.widthCells.max * 100 } as const;

export function toObjectTransform(object: Pick<ObjectPlacement, "rotation" | "widthCells">): TokenTransform {
  return { rotation: object.rotation, scale: Math.round(object.widthCells * 100) };
}

export function applyObjectTransform<T extends ObjectPlacement>(object: T, transform: TokenTransform): T {
  const widthCells = Math.min(OBJECT_LIMITS.widthCells.max, Math.max(OBJECT_LIMITS.widthCells.min, transform.scale / 100));
  return { ...object, rotation: transform.rotation, widthCells };
}

const fitToRange = (value: number, { min, max }: { min: number; max: number }) => Math.round(Math.min(max, Math.max(min, value)) * 100) / 100;

/// Бічна ручка: ширина росте без висоти (heightScale стискається назад), висота — без ширини.
export function stretchObject<T extends ObjectPlacement>(object: T, axis: StretchAxis, factor: number): T {
  if (axis === "height") return { ...object, heightScale: fitToRange(object.heightScale * factor, OBJECT_LIMITS.heightScale) };
  const widthCells = fitToRange(object.widthCells * factor, OBJECT_LIMITS.widthCells);
  return { ...object, widthCells, heightScale: fitToRange((object.heightScale * object.widthCells) / widthCells, OBJECT_LIMITS.heightScale) };
}

export function turnObjectWithGroup<T extends ObjectPlacement>(object: T, pivot: TokenPosition, turn: GroupTurn, aspect: number): T {
  const at = parseTokenPosition(turnAroundPivot(object.at, pivot, turn, aspect), OFF_MAP_REACH) ?? object.at;
  return { ...object, at, rotation: addRotation(object.rotation, turn.degrees), widthCells: fitToRange(object.widthCells * turn.factor, OBJECT_LIMITS.widthCells) };
}

export function findFrontSortOrder(objects: Pick<ObjectPlacement, "sortOrder">[]): number {
  return Math.min(SORT_ORDER_LIMIT, Math.max(0, ...objects.map((object) => object.sortOrder + 1)));
}

export function findBackSortOrder(objects: Pick<ObjectPlacement, "sortOrder">[]): number {
  return Math.max(-SORT_ORDER_LIMIT, Math.min(0, ...objects.map((object) => object.sortOrder - 1)));
}

export function toObjectPlacement(object: ObjectPlacement): ObjectPlacement {
  const { at, widthCells, heightScale, rotation, name, isHidden, sortOrder, floor, aspect, heightFeet = null, appearance } = object;
  return { at, widthCells, heightScale, rotation, name, isHidden, sortOrder, floor, aspect, ...(heightFeet === null ? {} : { heightFeet }), ...(appearance ? { appearance } : {}) };
}
