import { BLOCKS_EFFECT, BLOCKS_MOVE } from "./solids";
import type { WorldSpace } from "./space";
import { findZoneRule } from "./spells/zone-rules";
import { findDistanceMm, findFlatDistanceMm, toMm, type Vec3Mm } from "./units";
import type { SpellVolume } from "./volumes";
import { findSpotTrouble, SUPPORT_REACH_MM } from "./zone-place";
import { blockRays, type ZoneShape } from "./zone-space";
import { moveVolume, type ZoneView } from "./zones";

/// casterAt — null, коли заклинача у світі не видно. zones — інші зони, відомі тому, хто рухає.
export type ZoneMoveScene = { space: WorldSpace; casterAt: Vec3Mm | null; zones: readonly ZoneShape[] };

const SLACK_MM = 300;
/// Нижчі перешкоди вогняна сфера перескакує.
const HOP_MM = toMm(5) + 50;

export const findZoneMove = ({ ruleset, spell, anchorKey }: Pick<ZoneView, "ruleset" | "spell" | "anchorKey">) => (anchorKey === null ? (findZoneRule(ruleset, spell)?.move ?? null) : null);

/// Форма зони незмінна: рухається лише її місце.
export const moveZoneTo = (volume: SpellVolume, [x, y, z]: Vec3Mm): SpellVolume => moveVolume(volume, [x - volume.origin[0], y - volume.origin[1], z - volume.origin[2]]);

/// Та, що котиться по землі, стає на опору під вибраною точкою.
export function findZoneGoal(zone: ZoneShape, goal: Vec3Mm, space: Pick<WorldSpace, "findSurfaceNear">): Vec3Mm {
  const surface = findZoneRule(zone.ruleset, zone.spell)?.move?.path === "ground" ? space.findSurfaceNear(goal, SUPPORT_REACH_MM) : null;
  return surface ? [goal[0], Math.round(surface.y), goal[2]] : goal;
}

/// Чому зона туди не піде; null — дорога вільна. Сервер і приціл питають те саме.
/// shortcut: дальність міряється навпростець, а скільки разів за хід її рухали, не рахуємо; додати разом з обліком дій.
export function findMoveObstacle(zone: ZoneShape, goal: Vec3Mm, { space, casterAt, zones }: ZoneMoveScene): string | null {
  const move = findZoneRule(zone.ruleset, zone.spell)?.move;
  const { origin } = zone.volume;
  if (!move) return "Ця зона не рухається";
  if (findDistanceMm(origin, goal) > toMm(move.feet) + SLACK_MM) return `Задалеко: за раз ${move.feet} фт`;
  if (move.path === "away" && casterAt && findFlatDistanceMm(casterAt, goal) <= findFlatDistanceMm(casterAt, origin)) return "Ця зона рухається лише геть від заклинача";
  const isRolling = move.path === "ground";
  const spotTrouble = findSpotTrouble([goal], space, isRolling);
  if (spotTrouble) return spotTrouble.text;
  return !isRolling || blockRays(space, zones).isRayClear(raise(origin), raise(goal), BLOCKS_MOVE | BLOCKS_EFFECT) ? null : "Дорогу перекрито";
}

const raise = ([x, y, z]: Vec3Mm): Vec3Mm => [x, y + HOP_MM, z];
