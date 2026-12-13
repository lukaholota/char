import { z } from "zod";
import { BRUSH_TIPS, ERASE_TARGETS, FLOW_RANGES, STROKE_SIZE, TERRAIN_LIMITS, TERRAIN_REACH, TILE_RANGES, type TerrainEdit, type TerrainItem } from "@/rules/map-terrain";
import { STROKE_POINT_LIMIT } from "@/rules/map-strokes";

const within = ({ min, max }: { min: number; max: number }) => z.number().min(min).max(max);
/// Кімнату можна зсунути так, що частина лежить за краєм мапи, — координати не обрізаємо.
const share = within(TERRAIN_REACH).transform((value) => Math.round(value * 10_000) / 10_000);
const point = z.object({ x: share, y: share });
const pointsBetween = (min: number, max: number) => z.array(point).min(min).max(max);
const shapePoints = pointsBetween(3, TERRAIN_LIMITS.shapePoints);

const flow = z.object({
  driftX: within(FLOW_RANGES.driftX),
  driftY: within(FLOW_RANGES.driftY),
  waveX: within(FLOW_RANGES.waveX),
  waveY: within(FLOW_RANGES.waveY),
  waveLength: within(FLOW_RANGES.waveLength),
  waveSpeed: within(FLOW_RANGES.waveSpeed),
});
const look = z.object({
  tile: z.string().min(1).max(200).regex(/^[\w-]+(?:\/[\w-]+)+$/),
  scale: within(TILE_RANGES.scale),
  hue: within(TILE_RANGES.hue),
  saturation: within(TILE_RANGES.saturation),
  brightness: within(TILE_RANGES.brightness),
  contrast: within(TILE_RANGES.contrast),
  isShuffled: z.boolean(),
  isWater: z.boolean(),
  isDifficult: z.boolean(),
  note: z.string().trim().max(TERRAIN_LIMITS.note),
  flow: flow.nullable(),
});
const wall = z.object({ look: look.nullable(), thickness: within({ min: 0.0005, max: 0.2 }) });
const base = { id: z.string().regex(/^[a-z0-9]{6,12}$/), z: z.number().min(-1_000_000).max(1_000_000) };

const item = z.discriminatedUnion("kind", [
  z.object({ ...base, kind: z.literal("room"), points: shapePoints, corners: z.array(within({ min: 0, max: 1 })).max(TERRAIN_LIMITS.shapePoints), floor: look.nullable(), wall: wall.nullable(), isMerged: z.boolean(), blocksSight: z.boolean() }),
  z.object({ ...base, kind: z.literal("wall"), points: pointsBetween(2, TERRAIN_LIMITS.shapePoints), wall, blocksSight: z.boolean() }),
  z.object({ ...base, kind: z.literal("erase"), points: shapePoints, target: z.enum(ERASE_TARGETS) }),
  z.object({ ...base, kind: z.literal("stroke"), points: pointsBetween(1, STROKE_POINT_LIMIT), look: look.nullable(), size: within(STROKE_SIZE), opacity: within({ min: 0.05, max: 1 }), tip: z.enum(BRUSH_TIPS), roomId: base.id.nullable().default(null) }),
]);
const edit = z.object({ removedIds: z.array(base.id).max(TERRAIN_LIMITS.items), put: z.array(item).max(TERRAIN_LIMITS.items) }).refine(({ removedIds, put }) => removedIds.length + put.length > 0);

export const parseTerrainEdit = (raw: unknown): TerrainEdit | null => edit.safeParse(raw).data ?? null;

/// Один зіпсований запис не має ховати всю мапу.
export function readStoredTerrain(raw: unknown): TerrainItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((stored) => item.safeParse(stored).data ?? []).toSorted((left, right) => left.z - right.z);
}
