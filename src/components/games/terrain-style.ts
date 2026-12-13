import { STROKE_SIZE, type BrushTip, type TerrainRoom, type TerrainStroke, type TerrainWall, type TileLook, type WallStyle } from "@/rules/map-terrain";
import { buildDefaultLook } from "@/lib/refs/map-tiles";

/// Вибір майстра пам'ятає плитку й тоді, коли підлогу чи стіни вимкнено. Розміри — у клітинках.
export type WallMaterial = "tile" | "hidden" | "none";
export type WallChoice = { material: WallMaterial; look: TileLook; cells: number };
export type RoomStyle = { hasFloor: boolean; floor: TileLook; wall: WallChoice; isMerged: boolean; blocksSight: boolean };
export type WallLineStyle = { wall: WallChoice; blocksSight: boolean };
export type BrushStyle = { isEraser: boolean; look: TileLook; cells: number; opacity: number; tip: BrushTip; isInRoom: boolean };

export const WALL_CELLS = { min: 0.05, max: 1, step: 0.05 };
export const BRUSH_CELLS = { min: 0.25, max: 8, step: 0.25 };
export const ROUNDING_CELLS = { min: 0, max: 5, step: 0.25 };

const THICKNESS = { min: 0.0005, max: 0.2 };
const hold = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, value));
const toCells = (share: number, cellShare: number) => Math.round((share / cellShare) * 100) / 100;

const buildStartWall = (): WallChoice => ({ material: "tile", look: buildDefaultLook("map-tiles/wall-stone"), cells: 0.25 });
export const buildStartRoomStyle = (): RoomStyle => ({ hasFloor: true, floor: buildDefaultLook("map-tiles/flagstone"), wall: buildStartWall(), isMerged: true, blocksSight: true });
export const buildStartWallStyle = (): WallLineStyle => ({ wall: buildStartWall(), blocksSight: true });
export const buildStartBrush = (): BrushStyle => ({ isEraser: false, look: buildDefaultLook("map-tiles/dirt"), cells: 1.5, opacity: 1, tip: "soft", isInRoom: false });

const buildWallStyle = ({ material, look, cells }: WallChoice, cellShare: number): WallStyle => ({ look: material === "tile" ? look : null, thickness: hold(cells * cellShare, THICKNESS) });
const readWallChoice = (wall: WallStyle | null, cellShare: number): WallChoice => {
  const start = buildStartWall();
  return wall ? { material: wall.look ? "tile" : "hidden", look: wall.look ?? start.look, cells: toCells(wall.thickness, cellShare) } : { ...start, material: "none" };
};

export const buildRoomParts = (style: RoomStyle, cellShare: number): Pick<TerrainRoom, "floor" | "wall" | "isMerged" | "blocksSight"> => ({
  floor: style.hasFloor ? style.floor : null,
  wall: style.wall.material === "none" ? null : buildWallStyle(style.wall, cellShare),
  isMerged: style.isMerged,
  blocksSight: style.blocksSight,
});
export const readRoomStyle = (room: TerrainRoom, cellShare: number): RoomStyle => ({ hasFloor: room.floor !== null, floor: room.floor ?? buildStartRoomStyle().floor, wall: readWallChoice(room.wall, cellShare), isMerged: room.isMerged, blocksSight: room.blocksSight });

export const buildWallParts = (style: WallLineStyle, cellShare: number): Pick<TerrainWall, "wall" | "blocksSight"> => ({ wall: buildWallStyle(style.wall, cellShare), blocksSight: style.blocksSight });
export const readWallLineStyle = (wall: TerrainWall, cellShare: number): WallLineStyle => ({ wall: readWallChoice(wall.wall, cellShare), blocksSight: wall.blocksSight });

export const buildStrokeParts = (style: BrushStyle, cellShare: number): Pick<TerrainStroke, "look" | "size" | "opacity" | "tip"> => ({ look: style.isEraser ? null : style.look, size: hold(style.cells * cellShare, STROKE_SIZE), opacity: style.opacity, tip: style.tip });
export const readBrushStyle = (stroke: TerrainStroke, cellShare: number): BrushStyle => ({ isEraser: stroke.look === null, look: stroke.look ?? buildStartBrush().look, cells: toCells(stroke.size, cellShare), opacity: stroke.opacity, tip: stroke.tip, isInRoom: stroke.roomId !== null });
