import { z } from "zod";
import { ABILITY_KEYS } from "@/rules/feat-grants";
import { TOKEN_CONDITION_LABELS, type RuleConditionKey } from "@/rules/token-conditions";
import { DAMAGE_TYPE_KEYS } from "@/rules/types";
import { BIOME_CODES, DENSITY_CODES, GROWTH_SEED_LIMIT, LIGHT_STYLES, PAINT_CODES, STAIR_TURNS, TERRAIN_PAINTS, TRAP_DIE_SIDES, UNDERLAY_AUDIENCES, WATER_STYLES, WEATHERS, WORLD_LIMITS, WORLD_MATERIALS, WORLD_SIGHTS, ZONE_USES, type WallNode, type WallOpening, type WorldNode, type WorldSettings } from "./nodes";
import { isPropModel } from "./props";
import { rowNumber } from "./row-number";
import type { Vec3Mm } from "./units";

const { reachMm, heightMm } = WORLD_LIMITS;
const flag = z.literal(true).optional();
const id = z.string().regex(/^[a-z0-9-]{1,40}$/i);
const reach = z.number().int().min(-reachMm).max(reachMm);
const level = z.number().int().min(-heightMm).max(heightMm);
const length = (max: number, min = 20) => z.number().int().min(min).max(max);
const point = z.tuple([reach, level, reach]);
const box = (width = 128_000, height = 60_000, depth = 128_000) => z.tuple([length(width), length(height), length(depth)]);
const material = z.enum(WORLD_MATERIALS);
const color = z.number().int().min(0).max(0xffffff);
const base = {
  id, at: point, yaw: z.number().min(-360).max(360),
  name: z.string().trim().max(WORLD_LIMITS.name).optional(), group: z.string().max(40).optional(), level: z.string().max(40).optional(),
  isSecret: flag, isLocked: flag,
};
const opening = z.strictObject({
  id, kind: z.enum(["door", "window", "arch"]), at: reach, width: length(20_000, 100), height: length(20_000, 100), sill: z.number().int().min(0).max(20_000),
  isOpen: flag, isBarred: flag, isSecret: flag, hasCurtain: flag, isCurtained: flag,
});
const hole = z.strictObject({ x: reach, z: reach, w: length(128_000), d: length(128_000) });

const cellCodes = z.string().max((WORLD_LIMITS.terrainSide - 1) ** 2);

/// Ключ отвору — «стіна:отвір», люка й лампи — сам вузол.
const thingKey = z.string().regex(/^[a-z0-9-]{1,40}(:[a-z0-9-]{1,40})?$/i);
const target = z.union([z.strictObject({ zone: id }), z.strictObject({ scene: rowNumber })]);
const trap = z.strictObject({
  save: z.enum(ABILITY_KEYS).optional(), dc: z.number().int().min(1).max(40).optional(),
  damage: z.strictObject({ count: z.number().int().min(1).max(40), sides: z.literal(TRAP_DIE_SIDES), bonus: z.number().int().min(0).max(200).optional(), type: z.enum(DAMAGE_TYPE_KEYS).optional() }).optional(),
  condition: z.enum(Object.keys(TOKEN_CONDITION_LABELS) as RuleConditionKey[]).optional(),
  isHalfOnSave: z.literal(true).optional(),
});

const node = z.discriminatedUnion("kind", [
  z.strictObject({
    ...base, kind: z.literal("terrain"), cell: length(4000, 250), columns: z.number().int().min(1).max(WORLD_LIMITS.terrainSide - 1), rows: z.number().int().min(1).max(WORLD_LIMITS.terrainSide - 1),
    heights: z.array(level).max(WORLD_LIMITS.terrainSide ** 2), paint: cellCodes,
    growth: z.strictObject({ seed: z.number().int().min(0).max(GROWTH_SEED_LIMIT), biomes: cellCodes, density: cellCodes }).optional(),
  }),
  z.strictObject({ ...base, kind: z.literal("cut"), size: box() }),
  z.strictObject({ ...base, kind: z.literal("water"), size: box(512_000, 60_000, 512_000), style: z.enum(WATER_STYLES) }),
  z.strictObject({ ...base, kind: z.literal("slab"), size: box(), material, holes: z.array(hole).max(WORLD_LIMITS.holes), isRound: flag }),
  z.strictObject({
    ...base, kind: z.literal("wall"), size: box(128_000, 40_000, 6000), material, openings: z.array(opening).max(WORLD_LIMITS.openings),
    trim: z.enum(["timber", "stone", "none"]).optional(), top: z.enum(["flat", "crenels", "rail", "broken"]).optional(), gable: length(20_000).optional(),
  }),
  z.strictObject({ ...base, kind: z.literal("stairs"), size: box(12_000, 20_000, 40_000), material, turn: z.enum(STAIR_TURNS), isSolid: flag, rail: flag }),
  z.strictObject({ ...base, kind: z.literal("ladder"), size: box(3000, 40_000, 2000), material }),
  z.strictObject({ ...base, kind: z.literal("roof"), size: box(), material, shape: z.enum(["gable", "hip", "shed", "vault"]) }),
  z.strictObject({ ...base, kind: z.literal("bridge"), size: box(20_000, 4000, 128_000), style: z.enum(["stone", "planks", "rope"]), rise: z.number().int().min(-5000).max(10_000), drop: z.number().int().min(-20_000).max(20_000).optional() }),
  z.strictObject({ ...base, kind: z.literal("block"), size: box(), material, shape: z.enum(["box", "round", "rock", "wedge", "cone"]) }),
  z.strictObject({ ...base, kind: z.literal("hatch"), size: box(6000, 500, 6000), material, isOpen: flag, isBarred: flag }),
  z.strictObject({ ...base, kind: z.literal("prop"), model: z.string().refine(isPropModel), scale: z.number().min(0.2).max(5), tint: color.optional(), pulls: z.array(thingKey).max(WORLD_LIMITS.pulls).refine((keys) => new Set(keys).size === keys.length).optional() }),
  z.strictObject({ ...base, kind: z.literal("light"), style: z.enum(LIGHT_STYLES), color, power: z.number().min(0).max(1000), reach: length(60_000, 500), isOff: flag }),
  z.strictObject({ ...base, kind: z.literal("zone"), size: box(), use: z.enum(ZONE_USES), target: target.optional(), trap: trap.optional() }),
  z.strictObject({ ...base, kind: z.literal("asset"), assetId: rowNumber, version: rowNumber, size: box(60_000, 60_000, 60_000), scale: z.number().min(0.01).max(100), isPassable: flag }),
]);

const underlayLimits = WORLD_LIMITS.underlay;
const underlaySide = length(underlayLimits.sideMm.max, underlayLimits.sideMm.min);
const underlayPlace = z.number().int().min(-underlayLimits.reachMm).max(underlayLimits.reachMm);
const underlay = z.strictObject({
  size: z.tuple([underlaySide, underlaySide]), center: z.tuple([underlayPlace, underlayPlace]), y: z.number().int().min(underlayLimits.y.min).max(underlayLimits.y.max), shownTo: z.enum(UNDERLAY_AUDIENCES),
});

const settings = z.strictObject({
  hour: z.number().min(0).max(24), weather: z.enum(WEATHERS), windPercent: z.number().min(0).max(100), isUnderground: z.boolean(), ground: z.enum(TERRAIN_PAINTS),
  levels: z.array(z.strictObject({ id, name: z.string().trim().min(1).max(40), fromMm: level, toMm: level }).refine((item) => item.fromMm < item.toMm)).max(WORLD_LIMITS.levels).refine((levels) => new Set(levels.map((item) => item.id)).size === levels.length),
  sight: z.enum(WORLD_SIGHTS).optional(),
  underlay: underlay.optional(),
});

export function parseWorldNode(value: unknown): WorldNode | null {
  const result = node.safeParse(value);
  if (!result.success) return null;
  const parsed = result.data as WorldNode;
  if (parsed.kind === "terrain") return isTerrainWhole(parsed) ? parsed : null;
  return parsed.kind !== "wall" || isWallWhole(parsed) ? parsed : null;
}

/// Міліметр запасу — на округлення: отвір упритул до краю стіни справний.
const EDGE_SLACK_MM = 1;
export const isOpeningInside = ([length, height]: Vec3Mm, opening: WallOpening) =>
  Math.abs(opening.at) + opening.width / 2 <= length / 2 + EDGE_SLACK_MM && opening.sill + opening.height <= height + EDGE_SLACK_MM;
/// Щаблі руїни обминають отвори згори, тож потаємні двері видали б себе формою верху.
const hidesDoorInRuin = ({ top, openings }: WallNode) => top === "broken" && openings.some(({ isSecret }) => isSecret);
export const isWallWhole = (wall: WallNode) => !hidesDoorInRuin(wall) && areOpeningsWhole(wall);
const areOpeningsWhole = ({ size, openings }: WallNode) => new Set(openings.map(({ id: key }) => key)).size === openings.length && openings.every((opening) => isOpeningInside(size, opening));

function isTerrainWhole({ heights, paint, growth, columns, rows }: Extract<WorldNode, { kind: "terrain" }>): boolean {
  const isCoded = (cells: string, codes: string) => cells.length === columns * rows && [...cells].every((code) => codes.includes(code));
  return heights.length === (columns + 1) * (rows + 1) && isCoded(paint, PAINT_CODES.slice(0, TERRAIN_PAINTS.length)) && (!growth || (isCoded(growth.biomes, BIOME_CODES) && isCoded(growth.density, DENSITY_CODES)));
}

export function parseWorldSettings(value: unknown): WorldSettings | null {
  const result = settings.safeParse(value);
  return result.success ? result.data : null;
}

export function parseWorldPoint(value: unknown): Vec3Mm | null {
  const result = point.safeParse(value);
  return result.success ? result.data : null;
}
