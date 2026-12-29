import { OWN_CELL_FEET } from "@/rules/game-lighting";
import type { MoveZone } from "./movement/crowd";
import type { WorldMoveMode } from "./path";
import { BLOCKS_EFFECT, BLOCKS_PAST_MERLONS, BLOCKS_SIGHT } from "./solids";
import type { WorldSpace } from "./space";
import type { WallBlock } from "./spells/wall-forms";
import { findZoneRule } from "./spells/zone-rules";
import { findFlatDistanceMm, toMm, type Vec3Mm } from "./units";
import { findDirection, isPointInVolume, isRoundCrossed, type SpellVolume } from "./volumes";
import { isBodyTouchingWall, isWallCrossed, listWallSegments } from "./wall-volume";
import type { ZoneView } from "./zones";

/// Правила зони відомі з назви закляття, тож сервер і передперегляд рахують однаково.
export type ZoneShape = Pick<ZoneView, "spell" | "ruleset" | "volume">;

const FEET_RISE_MM = 100;
const OFF_GROUND: readonly WorldMoveMode[] = ["fly", "jump"];

const hasBlock = ({ ruleset, spell }: ZoneShape, block: WallBlock) => findZoneRule(ruleset, spell)?.blocks.includes(block) === true;

/// Що зони роблять із рухом: важка місцевість дорожчає, крізь суцільну стіну не пройти.
export function buildMoveZones(zones: readonly ZoneShape[], mode: WorldMoveMode): MoveZone[] {
  return zones.flatMap((zone) => {
    const rule = findZoneRule(zone.ruleset, zone.spell);
    const isSolid = hasBlock(zone, "move");
    if (!rule || (!isSolid && rule.slow === 1) || ((rule.isOnGround || rule.isSlowOnGround) && OFF_GROUND.includes(mode))) return [];
    return [{ factor: isSolid ? Infinity : rule.slow, isSolid, isIn: buildFeetCheck(zone.volume) }];
  });
}

/// Те, об що спиняються поштовх, стрибок і телепортація.
export const listSolidZones = (zones: readonly ZoneShape[]) => buildMoveZones(zones, "fly").filter(({ isSolid }) => isSolid);

/// shortcut: перешкоду між серцевиною зони й підлогою не враховано — за глухою стіною вона теж сповільнює; уточнити, коли хтось поставить Павутину крізь стіну.
function buildFeetCheck(volume: SpellVolume): MoveZone["isIn"] {
  const { at, radiusMm } = findBounds(volume);
  const isIn: MoveZone["isIn"] = volume.shape === "wall" ? (feet, body) => isBodyTouchingWall(volume, { at: feet, body }) : (feet) => isPointInVolume(volume, [feet[0], feet[1] + FEET_RISE_MM, feet[2]]);
  return (feet, body) => findFlatDistanceMm(feet, at) <= radiusMm + body.radius && isIn(feet, body);
}

/// Маршрут питає зону тисячі разів: далеке відсікає коло.
function findBounds(volume: SpellVolume): { at: Vec3Mm; radiusMm: number } {
  const { origin, sizeFeet, widthFeet = 0, points } = volume;
  const at = points?.length ? points[Math.floor(points.length / 2)] : origin;
  return { at, radiusMm: toMm(sizeFeet * (volume.shape === "cube" ? 1.5 : 1.2) + widthFeet) };
}

/// Промінь спиняють і стіни світу, і стіни заклять. Без таких зон простір лишається тим самим обʼєктом.
export function blockRays<Space extends Pick<WorldSpace, "isRayClear">>(space: Space, zones: readonly ZoneShape[]): Space {
  const walls = zones.flatMap((zone) => {
    const blocks = (hasBlock(zone, "sight") ? BLOCKS_SIGHT : 0) | (hasBlock(zone, "effect") ? BLOCKS_EFFECT | BLOCKS_PAST_MERLONS : 0);
    return blocks ? [{ volume: zone.volume, blocks }] : [];
  });
  if (!walls.length) return space;
  return { ...space, isRayClear: (from, to, blocks, ...rest) => !walls.some((wall) => wall.blocks & blocks && isZoneCrossed(wall.volume, from, to)) && space.isRayClear(from, to, blocks, ...rest) };
}

function isZoneCrossed(volume: SpellVolume, from: Vec3Mm, to: Vec3Mm): boolean {
  if (volume.shape === "wall") return isWallCrossed(volume, from, to);
  return isRoundCrossed(volume, from, to) && !(isPointInVolume(volume, from) && isWithinOwnCell(from, to));
}

const OWN_CELL_MM = toMm(OWN_CELL_FEET);
const isWithinOwnCell = (eye: Vec3Mm, point: Vec3Mm) => findFlatDistanceMm(eye, point) <= OWN_CELL_MM && Math.abs(eye[1] - point[1]) <= OWN_CELL_MM * 2;

/// Око в тумані: далі власної клітинки не бачить нічого.
export const isInMurk = (zones: readonly ZoneShape[], eye: Vec3Mm) => zones.some((zone) => zone.volume.shape !== "wall" && hasBlock(zone, "sight") && isPointInVolume(zone.volume, eye));

export const listSightWalls = <Zone extends ZoneShape>(zones: readonly Zone[]) => zones.filter((zone) => hasBlock(zone, "sight"));

const LOOK_RISE_MM = 150;
const BESIDE_MM = 400;
const SHARES = [0.05, 0.35, 0.65, 0.95];
const SIDES = [-0.9, 0, 0.9];
const RING_LOOKS = 8;

/// Де шукати зону очима: видно хоч одне місце — видно зону. У стіни це місця обабіч.
export function listZoneSpots(volume: SpellVolume): Vec3Mm[] {
  if (volume.shape === "wall") return listWallSpots(volume);
  const spots = volume.shape === "sphere" || volume.shape === "cylinder" ? listRoundSpots(volume) : listForwardSpots(volume);
  return spots.filter((spot) => isPointInVolume(volume, spot));
}

function listRoundSpots({ shape, origin, sizeFeet, heightFeet }: SpellVolume): Vec3Mm[] {
  const radius = toMm(sizeFeet);
  const heights = shape === "sphere" ? [-0.6 * radius, LOOK_RISE_MM, radius * 0.7] : [LOOK_RISE_MM, toMm(heightFeet ?? sizeFeet) * 0.9];
  return heights.flatMap((height) => [[origin[0], origin[1] + height, origin[2]] as const, ...listDirections().flatMap(([x, z]) => [0.45, 0.75, 0.95].map((share): Vec3Mm => [origin[0] + x * radius * share, origin[1] + height, origin[2] + z * radius * share]))]);
}

const listDirections = () => Array.from({ length: RING_LOOKS }, (_, index) => findDirection((index * 360) / RING_LOOKS)).map(([x, , z]) => [x, z] as const);

function listForwardSpots(volume: SpellVolume): Vec3Mm[] {
  const { origin, sizeFeet, widthFeet = 5, yaw = 0, pitch = 0 } = volume;
  const [forward, right, length] = [findDirection(yaw, pitch), findDirection(yaw + 90), toMm(sizeFeet)];
  return SHARES.flatMap((share) => {
    const half = volume.shape === "cone" ? (length * share) / 2 : toMm(volume.shape === "line" ? widthFeet : sizeFeet) / 2;
    return SIDES.map((side): Vec3Mm => [origin[0] + forward[0] * length * share + right[0] * half * side, origin[1] + forward[1] * length * share + LOOK_RISE_MM, origin[2] + forward[2] * length * share + right[2] * half * side]);
  });
}

function listWallSpots(volume: SpellVolume): Vec3Mm[] {
  const segments = listWallSegments(volume);
  const aside = toMm(volume.widthFeet ?? 1) / 2 + BESIDE_MM;
  const heights = [LOOK_RISE_MM * 2, toMm(volume.heightFeet ?? volume.sizeFeet) * 0.5, toMm(volume.heightFeet ?? volume.sizeFeet) * 0.95];
  const shown = volume.bend ? segments.filter((_, index) => index % (segments.length / RING_LOOKS) === 0) : segments;
  return shown.flatMap(([from, to]) => {
    const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
    const length = Math.hypot(dx, dz) || 1;
    return (volume.bend ? [0.5] : [0.02, 0.25, 0.5, 0.75, 0.98]).flatMap((share) => heights.flatMap((height) => [-aside, aside].map((side): Vec3Mm => [from[0] + dx * share + (dz / length) * side, from[1] + (to[1] - from[1]) * share + height, from[2] + dz * share - (dx / length) * side])));
  });
}
