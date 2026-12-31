import { toEntitySlug } from "@/lib/slug-utils";
import { isDamageTypeKey } from "@/rules/damage-parts";
import { parseAreaPlacement, type AreaPlacement } from "@/rules/game-areas";
import type { DamageTypeKey, Ruleset } from "@/rules/types";
import { isSpellChoice } from "./spells/spell-choices";
import { VOLUME_SHAPES, type SpellVolume } from "./volumes";
import { WORLD_LIMITS } from "./nodes";
import type { Vec3Mm } from "./units";
import { WALL_POINTS_LIMIT } from "./wall-volume";

/// Де саме у світі сталася дія. Записується поруч із кидком у журнал, тож кожен стіл бачить ту саму постановку в тому самому місці.
/// volume: null — дія по обраних цілях, без зони. damageType — чим бʼє атака: у самому d20 цього немає. isShot — стріляють, навіть упритул. choice — обраний варіант закляття. area — та сама зона на пласкій мапі, де метрів світу немає.
export type WorldCue = { sceneId: number; from: string | null; spell: string | null; volume: SpellVolume | null; ruleset?: Ruleset; damageType?: DamageTypeKey; isShot?: true; choice?: string; area?: AreaPlacement };

const ACTOR_KEY = /^(hero|creature):[1-9]\d{0,9}$/;
const SPELL_KEY_LIMIT = 80;
const SIZE_LIMIT_FEET = 1000;

export function parseWorldCue(value: unknown): WorldCue | null {
  if (!isRecord(value)) return null;
  const { sceneId, from, spell, ruleset, damageType, isShot, choice } = value;
  const volume = value.volume === null ? null : parseVolume(value.volume);
  if (volume === undefined || !Number.isInteger(sceneId) || (sceneId as number) <= 0) return null;
  if (from !== null && !(typeof from === "string" && ACTOR_KEY.test(from))) return null;
  if (spell !== null && !(typeof spell === "string" && spell.length > 0 && spell.length <= SPELL_KEY_LIMIT)) return null;
  const area = parseAreaPlacement(value.area);
  return { sceneId: sceneId as number, from, spell, volume, ...(ruleset === "RULES_2014" || ruleset === "RULES_2024" ? { ruleset } : {}), ...(isDamageTypeKey(damageType) ? { damageType } : {}), ...(isShot === true ? { isShot } : {}), ...(isCueChoice(ruleset, spell, choice) ? { choice } : {}), ...(area ? { area } : {}) };
}

export const isCueChoice = (ruleset: unknown, spell: unknown, choice: unknown): choice is string =>
  (ruleset === "RULES_2014" || ruleset === "RULES_2024") && typeof spell === "string" && typeof choice === "string" && isSpellChoice(ruleset, toEntitySlug(spell), choice);

export function parseVolume(value: unknown): SpellVolume | undefined {
  if (!isRecord(value) || !VOLUME_SHAPES.includes(value.shape as SpellVolume["shape"])) return undefined;
  const origin = parsePoint(value.origin);
  if (!origin || !isSize(value.sizeFeet)) return undefined;
  const volume: SpellVolume = { shape: value.shape as SpellVolume["shape"], origin, sizeFeet: value.sizeFeet };
  for (const key of ["heightFeet", "widthFeet"] as const) {
    if (value[key] === undefined) continue;
    if (!isSize(value[key])) return undefined;
    volume[key] = value[key];
  }
  for (const key of ["yaw", "pitch"] as const) {
    const angle = value[key];
    if (angle === undefined) continue;
    if (typeof angle !== "number" || !Number.isFinite(angle) || Math.abs(angle) > 360) return undefined;
    volume[key] = angle;
  }
  return volume.shape === "wall" ? parseWall(volume, value) : volume;
}

/// Стіна або загнута довкола центру, або стоїть на ламаній: без основи її немає де ставити.
function parseWall(volume: SpellVolume, { bend, points, side }: Record<string, unknown>): SpellVolume | undefined {
  if (side !== undefined && side !== 1 && side !== -1) return undefined;
  if (side !== undefined) volume.side = side;
  if (bend === "ring" || bend === "dome") return points === undefined ? { ...volume, bend } : undefined;
  if (bend !== undefined || !Array.isArray(points) || points.length < 2 || points.length > WALL_POINTS_LIMIT) return undefined;
  const base = points.map(parsePoint);
  return base.every((point) => point !== null) ? { ...volume, points: base } : undefined;
}

function parsePoint(value: unknown): Vec3Mm | null {
  if (!Array.isArray(value) || value.length !== 3 || !value.every(Number.isInteger)) return null;
  const [x, y, z] = value as [number, number, number];
  const { reachMm, heightMm } = WORLD_LIMITS;
  return Math.abs(x) <= reachMm && Math.abs(z) <= reachMm && Math.abs(y) <= heightMm ? [x, y, z] : null;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isSize = (value: unknown): value is number => typeof value === "number" && value > 0 && value <= SIZE_LIMIT_FEET;
