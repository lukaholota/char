import { BLOCKS_EFFECT } from "./solids";
import type { Body, WorldSpace } from "./space";
import { toMm, toRadians, type Vec3Mm } from "./units";
import { isReachedAround, type SpreadSpace } from "./spread";
import { findWallFoot, isBodyTouchingWall, isPointInWall, type WallSide } from "./wall-volume";

export const VOLUME_SHAPES = ["sphere", "cylinder", "cone", "cube", "line", "wall"] as const;
export type VolumeShape = (typeof VOLUME_SHAPES)[number];
/// yaw і pitch — напрямок для конуса, лінії та куба; height — для циліндра й стіни, width — для лінії й товщини стіни.
/// Стіна: sizeFeet — найбільша довжина, points — її основа, товщина порівну обабіч, side — бік, що діє (findWallSide); без нього діють обидва. Із bend основа — коло діаметром sizeFeet довкола origin.
export type SpellVolume = { shape: VolumeShape; origin: Vec3Mm; sizeFeet: number; heightFeet?: number; widthFeet?: number; yaw?: number; pitch?: number; bend?: "ring" | "dome"; points?: Vec3Mm[]; side?: WallSide };
export type VolumeTarget = { at: Vec3Mm; body: Body };

const EDGE_MM = 2;
const DEFAULT_LINE_WIDTH_FEET = 5;

export function findDirection(yaw = 0, pitch = 0): Vec3Mm {
  const flat = Math.cos(toRadians(pitch));
  return [Math.sin(toRadians(yaw)) * flat, Math.sin(toRadians(pitch)), Math.cos(toRadians(yaw)) * flat];
}

export function isPointInVolume(volume: SpellVolume, point: Vec3Mm): boolean {
  if (volume.shape === "wall") return isPointInWall(volume, point, EDGE_MM);
  const size = toMm(volume.sizeFeet) + EDGE_MM;
  const offset: Vec3Mm = [point[0] - volume.origin[0], point[1] - volume.origin[1], point[2] - volume.origin[2]];
  if (volume.shape === "sphere") return Math.hypot(...offset) <= size;
  if (volume.shape === "cylinder") return Math.hypot(offset[0], offset[2]) <= size && offset[1] >= -EDGE_MM && offset[1] <= toMm(volume.heightFeet ?? volume.sizeFeet) + EDGE_MM;
  const forward = findDirection(volume.yaw, volume.pitch);
  const along = offset[0] * forward[0] + offset[1] * forward[1] + offset[2] * forward[2];
  if (along < -EDGE_MM || along > size) return false;
  const across = Math.sqrt(Math.max(0, Math.hypot(...offset) ** 2 - along ** 2));
  if (volume.shape === "cone") return across <= along / 2 + EDGE_MM;
  if (volume.shape === "line") return across <= toMm(volume.widthFeet ?? DEFAULT_LINE_WIDTH_FEET) / 2 + EDGE_MM;
  return isInsideCubeSides(volume, offset, forward);
}

/// Чи проходить відрізок крізь кулю або циліндр: інших непрозорих хмар закляття не мають.
export function isRoundCrossed({ shape, origin, sizeFeet, heightFeet }: SpellVolume, from: Vec3Mm, to: Vec3Mm): boolean {
  const way: Vec3Mm = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const [first, last] = shape === "sphere" ? [0, 1] : findSharesBetween(from[1], way[1], origin[1], origin[1] + toMm(heightFeet ?? sizeFeet));
  if (first > last) return false;
  const rise = shape === "sphere" ? 1 : 0;
  const length = way[0] ** 2 + way[1] ** 2 * rise + way[2] ** 2;
  const nearest = length && ((origin[0] - from[0]) * way[0] + (origin[1] - from[1]) * way[1] * rise + (origin[2] - from[2]) * way[2]) / length;
  const share = Math.min(last, Math.max(first, nearest));
  return Math.hypot(from[0] + way[0] * share - origin[0], (from[1] + way[1] * share - origin[1]) * rise, from[2] + way[2] * share - origin[2]) <= toMm(sizeFeet);
}

/// Частина відрізка між двома висотами; перша частка більша за другу — він їх оминув.
function findSharesBetween(start: number, rise: number, low: number, high: number): [number, number] {
  if (rise === 0) return start >= low && start <= high ? [0, 1] : [1, 0];
  const [one, other] = [(low - start) / rise, (high - start) / rise];
  return [Math.max(0, Math.min(one, other)), Math.min(1, Math.max(one, other))];
}

function isInsideCubeSides(volume: SpellVolume, offset: Vec3Mm, forward: Vec3Mm): boolean {
  const half = toMm(volume.sizeFeet) / 2 + EDGE_MM;
  const right = findDirection((volume.yaw ?? 0) + 90);
  const up: Vec3Mm = [forward[1] * right[2] - forward[2] * right[1], forward[2] * right[0] - forward[0] * right[2], forward[0] * right[1] - forward[1] * right[0]];
  const project = (axis: Vec3Mm) => Math.abs(offset[0] * axis[0] + offset[1] * axis[1] + offset[2] * axis[2]);
  return project(right) <= half && project(up) <= half;
}

const BODY_SHARES = [0.08, 0.5, 0.92];

/// Точки тіла на висоті стоп, грудей і голови: вісь, найближчий до джерела бік та обидва краї силуету — з-за рогу визирає саме край.
export function listBodyPoints({ at, body }: VolumeTarget, towards: Vec3Mm): Vec3Mm[] {
  const [dx, dz] = [towards[0] - at[0], towards[2] - at[2]];
  const distance = Math.hypot(dx, dz);
  const [x, z] = distance > 0 ? [dx / distance, dz / distance] : [0, 1];
  const near = Math.min(body.radius, distance);
  /// Дотична від джерела торкається круглого тіла трохи ближче за його середину.
  const lean = distance > body.radius ? body.radius / distance : 0;
  const [ahead, aside] = [body.radius * lean, body.radius * Math.sqrt(1 - lean * lean)];
  const spots = [[0, 0], [x * near, z * near], ...[-aside, aside].map((side) => [x * ahead - z * side, z * ahead + x * side])];
  return BODY_SHARES.flatMap((share) => spots.map(([spotX, spotZ]): Vec3Mm => [at[0] + spotX, at[1] + body.height * share, at[2] + spotZ]));
}

/// Ціль уражена, якщо якась точка тіла лежить в обʼємі й до неї від джерела немає суцільної перешкоди. isSpreading — зона огинає кути, тож досить обхідного шляху в межах її розміру.
export function isBodyInVolume(volume: SpellVolume, target: VolumeTarget, space: SpreadSpace | null, isSpreading = false): boolean {
  if (volume.shape === "wall") return isBodyTouchingWall(volume, target, EDGE_MM) && (space === null || isBodyInSight(space, findWallFoot(volume, target.at), target, BLOCKS_EFFECT));
  const points = listBodyPoints(target, volume.origin).filter((point) => isPointInVolume(volume, point));
  if (!points.length || space === null || points.some((point) => space.isRayClear(volume.origin, point, BLOCKS_EFFECT))) return points.length > 0;
  return isSpreading && isReachedAround(space, volume.origin, points, toMm(volume.sizeFeet));
}

export function isBodyInSight(space: Pick<WorldSpace, "isRayClear">, eye: Vec3Mm, target: VolumeTarget, blocks: number, isPassed?: (supportId: string) => boolean): boolean {
  return listBodyPoints(target, eye).some((point) => space.isRayClear(eye, point, blocks, undefined, isPassed));
}
