import { z } from "zod";
import { ABILITY_KEYS } from "@/rules/feat-grants";
import { AMBIENT_SOUNDS, isOwnSoundKey, type OwnSoundKey } from "@/rules/game-atmosphere";
import { TOKEN_CONDITION_LABELS, type RuleConditionKey } from "@/rules/token-conditions";
import { DAMAGE_TYPE_KEYS } from "@/rules/types";
import { BIOME_CODES, BLOCK_PICTURE, DENSITY_CODES, GROWTH_SEED_LIMIT, LIGHT_STYLES, PAINT_CODES, STAIR_TURNS, TERRAIN_PAINTS, TRAP_DIE_SIDES, UNDERLAY_AUDIENCES, WATER_STYLES, WEATHERS, WORLD_LIMITS, WORLD_MATERIALS, WORLD_SIGHTS, ZONE_SOUND_REACH_MM, ZONE_USES, type WallNode, type WallOpening, type WorldNode, type WorldSettings } from "./nodes";
import { flatChoice } from "./flat-scene/parse-choice";
import { isPropModel } from "./props";
import { TILT_LIMIT } from "./tilt";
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
  hinge: z.enum(["left", "right"]).optional(), swing: z.enum(["in", "out"]).optional(), leaves: z.union([z.literal(1), z.literal(2)]).optional(),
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
const soundKey = z.union([z.enum(AMBIENT_SOUNDS), z.custom<OwnSoundKey>(isOwnSoundKey)]);
const sound = z.strictObject({ key: soundKey, volume: z.number().int().min(0).max(100), reachMm: length(ZONE_SOUND_REACH_MM, 0) });

const lean = z.number().min(-TILT_LIMIT).max(TILT_LIMIT).refine((degrees) => Number.isInteger(Math.round(degrees * 1e6) / 1e5));
const stretch = z.number().min(0.6).max(1.6);
const tilt = z.strictObject({ pitch: lean, roll: lean }).refine(({ pitch, roll }) => pitch !== 0 || roll !== 0);

const frameEdge = z.number().int().min(0).max(1000);
const frameSide = z.number().int().min(1).max(1000);
const pictureFrame = z.tuple([frameEdge, frameEdge, frameSide, frameSide]).refine(([left, top, width, height]) => left + width <= 1000 && top + height <= 1000);

const grid = {
  cell: length(4000, 250), columns: z.number().int().min(1).max(WORLD_LIMITS.terrainSide - 1), rows: z.number().int().min(1).max(WORLD_LIMITS.terrainSide - 1),
  heights: z.array(level).max(WORLD_LIMITS.terrainSide ** 2), paint: cellCodes,
};

const node = z.discriminatedUnion("kind", [
  z.strictObject({
    ...base, kind: z.literal("terrain"), ...grid,
    growth: z.strictObject({ seed: z.number().int().min(0).max(GROWTH_SEED_LIMIT), biomes: cellCodes, density: cellCodes }).optional(),
  }),
  z.strictObject({ ...base, kind: z.literal("hollow"), ...grid }),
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
  z.strictObject({ ...base, kind: z.literal("block"), size: box(), material, shape: z.enum(["box", "round", "rock", "wedge", "cone"]), picture: z.string().regex(BLOCK_PICTURE).optional(), pictureFrame: pictureFrame.optional(), isSeeThrough: flag })
    .refine((block) => !block.pictureFrame || block.picture !== undefined),
  z.strictObject({ ...base, kind: z.literal("hatch"), size: box(6000, 500, 6000), material, isOpen: flag, isBarred: flag }),
  z.strictObject({ ...base, kind: z.literal("prop"), model: z.string().refine(isPropModel), scale: z.number().min(0.2).max(5), stretch: z.tuple([stretch, stretch]).optional(), tint: color.optional(), pulls: z.array(thingKey).max(WORLD_LIMITS.pulls).refine((keys) => new Set(keys).size === keys.length).optional(), tilt: tilt.optional() }),
  z.strictObject({ ...base, kind: z.literal("light"), style: z.enum(LIGHT_STYLES), color, power: z.number().min(0).max(1000), reach: length(60_000, 500), isOff: flag }),
  z.strictObject({ ...base, kind: z.literal("zone"), size: box(), use: z.enum(ZONE_USES), target: target.optional(), trap: trap.optional(), sound: sound.optional() }),
  z.strictObject({ ...base, kind: z.literal("asset"), assetId: rowNumber, version: rowNumber, size: box(60_000, 60_000, 60_000), scale: z.number().min(0.2).max(5), isPassable: flag }),
]);

const underlayLimits = WORLD_LIMITS.underlay;
const underlaySide = length(underlayLimits.sideMm.max, underlayLimits.sideMm.min);
const underlayPlace = z.number().int().min(-underlayLimits.reachMm).max(underlayLimits.reachMm);
const underlay = z.strictObject({
  size: z.tuple([underlaySide, underlaySide]), center: z.tuple([underlayPlace, underlayPlace]), y: z.number().int().min(underlayLimits.y.min).max(underlayLimits.y.max), shownTo: z.enum(UNDERLAY_AUDIENCES),
});

const print = z.string().max(8);
const source = z.strictObject({
  scene: rowNumber, choice: flatChoice, picture: z.string().max(200), size: z.tuple([underlaySide, underlaySide]),
  taken: z.array(z.tuple([id, z.string().max(80), print, print])).max(WORLD_LIMITS.nodes),
});

const settings = z.strictObject({
  hour: z.number().min(0).max(24), weather: z.enum(WEATHERS), windPercent: z.number().min(0).max(100), isUnderground: z.boolean(), ground: z.enum(TERRAIN_PAINTS),
  levels: z.array(z.strictObject({ id, name: z.string().trim().min(1).max(40), fromMm: level, toMm: level }).refine((item) => item.fromMm < item.toMm)).max(WORLD_LIMITS.levels).refine((levels) => new Set(levels.map((item) => item.id)).size === levels.length),
  sight: z.enum(WORLD_SIGHTS).optional(),
  underlay: underlay.optional(),
  /// Застарілий звʼязок із 2D губимо сам, а не разом зі світом.
  source: source.optional().catch(undefined),
});

export function parseWorldNode(value: unknown): WorldNode | null {
  const result = node.safeParse(value);
  if (!result.success) return null;
  const parsed = result.data as WorldNode;
  if (parsed.kind === "terrain" || parsed.kind === "hollow") return isTerrainWhole(parsed) ? parsed : null;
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

function isTerrainWhole(land: Extract<WorldNode, { kind: "terrain" | "hollow" }>): boolean {
  const { heights, paint, columns, rows } = land;
  const growth = land.kind === "terrain" ? land.growth : undefined;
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
