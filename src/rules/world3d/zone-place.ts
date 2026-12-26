import { findActorBody } from "./actor-body";
import type { WorldActorView } from "./protocol";
import { BLOCKS_EFFECT, BLOCKS_PAST_MERLONS } from "./solids";
import type { WorldSpace } from "./space";
import { findSpatialProfile, isVolumeFromCaster } from "./spells/spatial-profile";
import { isZoneRooted } from "./spells/zone-rules";
import { findDistanceMm, toMm, type Vec3Mm } from "./units";
import type { SpellVolume } from "./volumes";
import { listWallSegments } from "./wall-volume";
import { blockRays, type ZoneShape } from "./zone-space";

type PlaceSpace = Pick<WorldSpace, "findLowestFloor" | "findSurfaceNear" | "isRayClear">;
/// zones — лише відомі тому, хто чаклує: таємна стіна не видає себе відмовою.
export type ZonePlacing = ZoneShape & { caster: Pick<WorldActorView, "at" | "size"> };
/// line — єдина вада, яку майстер може відкинути: решту місць світ не тримає.
export type PlaceTrouble = { kind: "range" | "world" | "ground" | "line"; text: string };

const TOUCH_FEET = 5;
/// Приціл рахує від краю фігурки й притягує точку до поверхні.
const AIM_SLACK_MM = 600;
export const SUPPORT_REACH_MM = 700;
const LINE_LIFT_MM = 60;
/// Груди й очі: через поруччя чаклують, крізь стіну — ні.
const CASTER_SHARES = [0.6, 0.92];

/// Чому зона тут не стане; null — місце підходить. Сервер і приціл питають те саме.
export function findPlaceTrouble(zone: ZonePlacing, space: PlaceSpace, zones: readonly ZoneShape[]): PlaceTrouble | null {
  const { ruleset, spell, volume, caster } = zone;
  const base = volume.points ?? [volume.origin];
  if (isVolumeFromCaster(ruleset, spell, volume.shape)) return isAtCaster(volume.origin, caster) ? null : { kind: "range", text: "Це заклинання йде від самого заклинача" };
  const rangeFeet = Math.max(findSpatialProfile(ruleset, spell)?.rangeFeet ?? 0, TOUCH_FEET);
  const rangeMm = toMm(rangeFeet) + findActorBody(caster.size).radius + AIM_SLACK_MM;
  if (base.some((point) => findDistanceMm(caster.at, point) > rangeMm)) return { kind: "range", text: `Задалеко: дальність ${rangeFeet} фт` };
  const spotTrouble = findSpotTrouble(base, space, isZoneRooted(ruleset, spell));
  if (spotTrouble) return spotTrouble;
  const rays = blockRays(space, zones);
  if (isPathClear(volume, caster, rays, BLOCKS_EFFECT)) return null;
  return { kind: "line", text: isPathClear(volume, caster, rays, BLOCKS_PAST_MERLONS) ? "Зубець закриває це місце: ступіть до проміжку" : "Між заклиначем і цим місцем суцільна перешкода" };
}

/// Чи може зона тут бути взагалі: спільне для постановки й кожного руху. Глибину рахуємо від поверхонь, а не від нуля: у печері й погребі місце законне.
export function findSpotTrouble(base: readonly Vec3Mm[], space: Pick<WorldSpace, "findLowestFloor" | "findSurfaceNear">, isRooted: boolean): PlaceTrouble | null {
  if (base.some(([x, y, z]) => space.findLowestFloor(x, z) > y + SUPPORT_REACH_MM)) return { kind: "world", text: "Тут край світу або глибина під землею" };
  if (isRooted && !base.every((point) => space.findSurfaceNear(point, SUPPORT_REACH_MM))) return { kind: "ground", text: "Це заклинання стоїть на землі чи підлозі, а тут нема опори" };
  return null;
}

/// Конус, лінія чи куб починаються біля самого тіла, хоч би яке воно було велике.
function isAtCaster(origin: Vec3Mm, { at, size }: ZonePlacing["caster"]): boolean {
  const { height, radius } = findActorBody(size);
  return findDistanceMm(at, origin) <= Math.hypot(height, radius) + AIM_SLACK_MM;
}

/// Стіна росте звідти, куди дістає погляд, тож досить чистої дороги до будь-якого місця її основи.
function isPathClear(volume: SpellVolume, { at, size }: ZonePlacing["caster"], space: Pick<WorldSpace, "isRayClear">, blocks: number): boolean {
  const { height } = findActorBody(size);
  const starts = CASTER_SHARES.map((share): Vec3Mm => [at[0], at[1] + height * share, at[2]]);
  const ends = volume.shape === "wall" ? listWallSegments(volume).flat() : [volume.origin];
  return ends.some(([x, y, z]) => starts.some((start) => space.isRayClear(start, [x, y + LINE_LIFT_MM, z], blocks)));
}
