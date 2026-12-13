import type { TokenPosition } from "./game-map";

/// Місцевість — список намальованого майстром у порядку накладання: точки в частках мапи, довжини — у частках її ширини.
export type TileFlow = { driftX: number; driftY: number; waveX: number; waveY: number; waveLength: number; waveSpeed: number };
export type TileLook = {
  tile: string;
  scale: number;
  hue: number;
  saturation: number;
  brightness: number;
  contrast: number;
  isShuffled: boolean;
  isWater: boolean;
  isDifficult: boolean;
  note: string;
  flow: TileFlow | null;
};
/// look === null — невидима стіна: лише перекриває огляд і рух.
export type WallStyle = { look: TileLook | null; thickness: number };
export const BRUSH_TIPS = ["soft", "hard", "rough", "patchy", "hatched", "splatter", "grainy"] as const;
export type BrushTip = (typeof BRUSH_TIPS)[number];
export const ERASE_TARGETS = ["both", "floor", "walls"] as const;
export type EraseTarget = (typeof ERASE_TARGETS)[number];

type ItemBase = { id: string; z: number; points: TokenPosition[] };
export type TerrainRoom = ItemBase & { kind: "room"; corners: number[]; floor: TileLook | null; wall: WallStyle | null; isMerged: boolean; blocksSight: boolean };
export type TerrainWall = ItemBase & { kind: "wall"; wall: WallStyle; blocksSight: boolean };
export type TerrainEraser = ItemBase & { kind: "erase"; target: EraseTarget };
/// look === null — гумка пензля: стирає лише намальоване пензлем, а не підлогу кімнат. roomId — кімната, за стіни якої мазок не виходить.
export type TerrainStroke = ItemBase & { kind: "stroke"; look: TileLook | null; size: number; opacity: number; tip: BrushTip; roomId: string | null };
export type TerrainItem = TerrainRoom | TerrainWall | TerrainEraser | TerrainStroke;
export type TerrainEdit = { removedIds: string[]; put: TerrainItem[] };
export type SceneTerrain = { revision: number; items: TerrainItem[] };

export const TERRAIN_LIMITS = { items: 400, points: 12_000, shapePoints: 64, note: 80 } as const;
export const TERRAIN_REACH = { min: -1, max: 2 } as const;
export const STROKE_SIZE = { min: 0.001, max: 0.5 } as const;
export const TILE_RANGES = {
  scale: { min: 10, max: 500, step: 10, initial: 100 },
  hue: { min: -180, max: 180, step: 5, initial: 0 },
  saturation: { min: 0, max: 200, step: 5, initial: 100 },
  brightness: { min: 20, max: 200, step: 5, initial: 100 },
  contrast: { min: 20, max: 200, step: 5, initial: 100 },
} as const;
export const FLOW_RANGES = {
  driftX: { min: -2, max: 2, step: 0.1 },
  driftY: { min: -2, max: 2, step: 0.1 },
  waveX: { min: 0, max: 0.5, step: 0.02 },
  waveY: { min: 0, max: 0.5, step: 0.02 },
  waveLength: { min: 0.25, max: 5, step: 0.25 },
  waveSpeed: { min: 0, max: 2, step: 0.1 },
} as const;
/// Довжини — у клітинках: так вода на великій і малій мапі тече однаково.
export const WATER_FLOW: TileFlow = { driftX: 0.1, driftY: 0, waveX: 0.08, waveY: 0.06, waveLength: 1.5, waveSpeed: 0.3 };

export const buildTileLook = (tile: string, look: Partial<TileLook> = {}): TileLook => ({ tile, scale: 100, hue: 0, saturation: 100, brightness: 100, contrast: 100, isShuffled: false, isWater: false, isDifficult: false, note: "", flow: null, ...look });
export const createTerrainId = () => Math.random().toString(36).slice(2, 12).padEnd(10, "0");
export const findNextLevel = (items: readonly TerrainItem[]) => (items.at(-1)?.z ?? -1) + 1;

export function applyTerrainEdit(items: readonly TerrainItem[], { removedIds, put }: TerrainEdit): TerrainItem[] {
  const replaced = new Set([...removedIds, ...put.map((item) => item.id)]);
  return [...items.filter((item) => !replaced.has(item.id)), ...put].toSorted((left, right) => left.z - right.z);
}

/// Правка, що повертає місцевість до стану перед edit.
export function findReverseEdit(items: readonly TerrainItem[], { removedIds, put }: TerrainEdit): TerrainEdit {
  const touched = new Set([...removedIds, ...put.map((item) => item.id)]);
  const before = items.filter((item) => touched.has(item.id));
  const beforeIds = new Set(before.map((item) => item.id));
  return { removedIds: put.flatMap((item) => (beforeIds.has(item.id) ? [] : [item.id])), put: before };
}

export function isTerrainTooBig(items: readonly TerrainItem[]): boolean {
  return items.length > TERRAIN_LIMITS.items || items.reduce((total, item) => total + item.points.length, 0) > TERRAIN_LIMITS.points;
}

export function listItemLooks(item: TerrainItem): TileLook[] {
  const looks = item.kind === "room" ? [item.floor, item.wall?.look] : item.kind === "wall" ? [item.wall.look] : item.kind === "stroke" ? [item.look] : [];
  return looks.filter((look) => look !== null && look !== undefined);
}

export const listTileKeys = (items: readonly TerrainItem[]) => [...new Set(items.flatMap(listItemLooks).map((look) => look.tile))];

/// Опис плитки — нотатка майстра: у ньому може бути те, чого гравці ще не знають.
export function hideTileNotes(items: readonly TerrainItem[]): TerrainItem[] {
  const hide = <T extends TileLook | null>(look: T): T => (look && { ...look, note: "" });
  const hideOnWall = <T extends WallStyle | null>(wall: T): T => (wall && { ...wall, look: hide(wall.look) });
  return items.map((item) => {
    if (item.kind === "room") return { ...item, floor: hide(item.floor), wall: hideOnWall(item.wall) };
    if (item.kind === "wall") return { ...item, wall: hideOnWall(item.wall) };
    return item.kind === "stroke" ? { ...item, look: hide(item.look) } : item;
  });
}
