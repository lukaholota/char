import type { Body } from "./space";
import { findDistanceMm, toMm, type Vec3Mm } from "./units";
import type { SpellVolume, VolumeTarget } from "./volumes";

export type WallSegment = readonly [from: Vec3Mm, to: Vec3Mm];
export const WALL_POINTS_LIMIT = 12;
/// 1 — ліворуч від напрямку стіни або зовні кільця, -1 — навпаки.
export type WallSide = 1 | -1;

const RING_PARTS = 32;
const FOOT_LIFT_MM = 100;

const findHalfThickness = ({ widthFeet = 1 }: SpellVolume) => toMm(widthFeet) / 2;
const findWallHeight = ({ heightFeet, sizeFeet }: SpellVolume) => toMm(heightFeet ?? sizeFeet);
const findBendRadius = ({ sizeFeet }: SpellVolume) => toMm(sizeFeet) / 2;

/// Відтинки основи: ламана стоїть на своїх точках, кільце й купол — на колі довкола центру.
export function listWallSegments(volume: SpellVolume): WallSegment[] {
  const points = volume.bend ? listRingPoints(volume) : (volume.points ?? []);
  return points.slice(1).map((to, index) => [points[index], to]);
}

function listRingPoints(volume: SpellVolume): Vec3Mm[] {
  const { origin } = volume;
  const radius = findBendRadius(volume);
  return Array.from({ length: RING_PARTS + 1 }, (_, part) => {
    const angle = ((part % RING_PARTS) / RING_PARTS) * Math.PI * 2;
    return [origin[0] + Math.sin(angle) * radius, origin[1], origin[2] + Math.cos(angle) * radius];
  });
}

export const findWallLengthMm = ({ points = [] }: SpellVolume) => points.slice(1).reduce((sum, point, index) => sum + findDistanceMm(points[index], point), 0);

/// Найближче місце основи; для купола — під його стінкою.
export function findWallBase(volume: SpellVolume, to: Vec3Mm): { at: Vec3Mm; flatMm: number } {
  if (volume.bend) {
    const [dx, dz] = [to[0] - volume.origin[0], to[2] - volume.origin[2]];
    const [away, radius] = [Math.hypot(dx, dz), findBendRadius(volume)];
    const [x, z] = away > 0 ? [dx / away, dz / away] : [0, 1];
    return { at: [volume.origin[0] + x * radius, volume.origin[1], volume.origin[2] + z * radius], flatMm: Math.abs(away - radius) };
  }
  return listWallSegments(volume).map((segment) => findNearestOn(segment, to)).reduce((best, next) => (next.flatMm < best.flatMm ? next : best), { at: volume.origin, flatMm: Infinity });
}

function findNearestOn([from, to]: WallSegment, point: Vec3Mm): { at: Vec3Mm; flatMm: number } {
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  const share = Math.min(1, Math.max(0, ((point[0] - from[0]) * dx + (point[2] - from[2]) * dz) / (dx * dx + dz * dz || 1)));
  const at = lerp(from, to, share);
  return { at, flatMm: Math.hypot(point[0] - at[0], point[2] - at[2]) };
}

const lerp = (from: Vec3Mm, to: Vec3Mm, share: number): Vec3Mm => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];

const SAME_PLACE_MM = 1;

/// На зламі найближчі обидва відтинки, тож бік визначає сума їхніх нормалей, а не випадковий перший.
export function findWallSide(volume: SpellVolume, point: Vec3Mm): WallSide {
  if (volume.bend) return Math.hypot(point[0] - volume.origin[0], point[2] - volume.origin[2]) >= findBendRadius(volume) ? 1 : -1;
  const nearest = findWallBase(volume, point);
  const lean = listWallSegments(volume).reduce((sum, segment) => {
    if (findNearestOn(segment, point).flatMm > nearest.flatMm + SAME_PLACE_MM) return sum;
    const [[fromX, , fromZ], [toX, , toZ]] = segment;
    const length = Math.hypot(toX - fromX, toZ - fromZ) || 1;
    return sum + ((toZ - fromZ) * (point[0] - nearest.at[0]) - (toX - fromX) * (point[2] - nearest.at[2])) / length;
  }, 0);
  return lean >= 0 ? 1 : -1;
}

/// «За 10 футів від цього боку або всередині стіни»: сама стіна діє на кожного, хто її торкається.
export function isBodyNearWall(volume: SpellVolume, target: VolumeTarget, nearMm: number): boolean {
  if (volume.side === undefined || findWallSide(volume, target.at) === volume.side) return isBodyTouchingWall(volume, target, nearMm);
  return isBodyTouchingWall(volume, target);
}

type Flat = readonly [x: number, z: number];
const BEND_FAN_PARTS = 4;
const MITER_LIMIT = 3;

/// Смуга вздовж обраного боку: місця основи й відступи від них на reachMm. Усередині зламу сусідні відтинки сходяться в кут, зовні — віялом.
export function listSideColumns(volume: SpellVolume, reachMm: number): { base: Vec3Mm; away: Flat }[] {
  const side = volume.side ?? 1;
  if (volume.bend) {
    const reach = side === 1 ? reachMm : Math.min(reachMm, findBendRadius(volume));
    return listRingPoints(volume).map((base) => ({ base, away: scale(toUnit([base[0] - volume.origin[0], base[2] - volume.origin[2]]), reach * side) }));
  }
  const segments = listWallSegments(volume).filter(([from, to]) => from[0] !== to[0] || from[2] !== to[2]);
  const normals = segments.map(([from, to]) => toUnit([(to[2] - from[2]) * side, (from[0] - to[0]) * side]));
  return segments.flatMap(([from, to], index) => {
    const start = index === 0 ? [normals[0]] : findJoint(normals[index - 1], normals[index], [to[0] - from[0], to[2] - from[2]]);
    const end = index === segments.length - 1 ? [{ base: to, away: scale(normals[index], reachMm) }] : [];
    return [...start.map((away) => ({ base: from, away: scale(away, reachMm) })), ...end];
  });
}

function findJoint(before: Flat, after: Flat, way: Flat): Flat[] {
  const sum: Flat = [before[0] + after[0], before[1] + after[1]];
  const isInner = way[0] * before[0] + way[1] * before[1] > 0;
  if (isInner) return [scale(sum, Math.min(1 / (1 + before[0] * after[0] + before[1] * after[1] || 1), MITER_LIMIT / 2))];
  return Array.from({ length: BEND_FAN_PARTS + 1 }, (_, part) => toUnit([before[0] + ((after[0] - before[0]) * part) / BEND_FAN_PARTS, before[1] + ((after[1] - before[1]) * part) / BEND_FAN_PARTS]));
}

const scale = ([x, z]: Flat, by: number): Flat => [x * by, z * by];
const toUnit = ([x, z]: Flat): Flat => scale([x, z], 1 / (Math.hypot(x, z) || 1));

export function isPointInWall(volume: SpellVolume, point: Vec3Mm, edgeMm: number): boolean {
  const reachMm = findHalfThickness(volume) + edgeMm;
  if (volume.bend === "dome") return Math.abs(findDistanceMm(point, volume.origin) - findBendRadius(volume)) <= reachMm;
  const { at, flatMm } = findWallBase(volume, point);
  return flatMm <= reachMm && point[1] >= at[1] - edgeMm && point[1] <= at[1] + findWallHeight(volume) + edgeMm;
}

/// Тіло торкається стіни. spreadMm розширює її: «за 10 футів від стіни»; відʼємний — дозволений нахлист.
export function isBodyTouchingWall(volume: SpellVolume, { at, body }: VolumeTarget, spreadMm = 0): boolean {
  const reachMm = findHalfThickness(volume) + spreadMm;
  if (volume.bend === "dome") return isBodyTouchingShell(volume, at, body, reachMm);
  const base = findWallBase(volume, at);
  return base.flatMm <= reachMm + body.radius && at[1] <= base.at[1] + findWallHeight(volume) && base.at[1] <= at[1] + body.height;
}

function isBodyTouchingShell(volume: SpellVolume, at: Vec3Mm, body: Body, reachMm: number): boolean {
  const { origin } = volume;
  const away = Math.hypot(at[0] - origin[0], at[2] - origin[2]);
  const [feet, head] = [at[1] - origin[1], at[1] + body.height - origin[1]];
  const nearest = Math.hypot(Math.max(0, away - body.radius), feet > 0 ? feet : head < 0 ? head : 0);
  const farthest = Math.hypot(away + body.radius, Math.max(Math.abs(feet), Math.abs(head)));
  const radius = findBendRadius(volume);
  return nearest <= radius + reachMm && farthest >= radius - reachMm;
}

/// Стіна росте з основи, тож до тіла дотягується від найближчого до нього місця, а не від першої точки.
export function findWallFoot(volume: SpellVolume, target: Vec3Mm): Vec3Mm {
  const { at } = volume.bend === "dome" ? { at: volume.origin } : findWallBase(volume, target);
  return [at[0], at[1] + FOOT_LIFT_MM, at[2]];
}

/// Чи перетинає відрізок стіну. shortcut: рахуємо за серединою товщі, тож зсередини товстої стіни видно у свій бік; уточнити, коли зʼявиться правило «всередині сліпий».
export function isWallCrossed(volume: SpellVolume, from: Vec3Mm, to: Vec3Mm): boolean {
  if (volume.bend === "dome") return isShellCrossed(volume, from, to);
  const height = findWallHeight(volume);
  return listWallSegments(volume).some((segment) => {
    const cross = findFlatCross([from, to], segment);
    if (!cross) return false;
    const rise = lerp(from, to, cross.along)[1] - lerp(segment[0], segment[1], cross.across)[1];
    return rise >= 0 && rise <= height;
  });
}

function findFlatCross([a, b]: WallSegment, [c, d]: WallSegment): { along: number; across: number } | null {
  const [rx, rz, sx, sz] = [b[0] - a[0], b[2] - a[2], d[0] - c[0], d[2] - c[2]];
  const turn = rx * sz - rz * sx;
  if (turn === 0) return null;
  const [qx, qz] = [c[0] - a[0], c[2] - a[2]];
  const [along, across] = [(qx * sz - qz * sx) / turn, (qx * rz - qz * rx) / turn];
  return along >= 0 && along <= 1 && across >= 0 && across <= 1 ? { along, across } : null;
}

function isShellCrossed(volume: SpellVolume, from: Vec3Mm, to: Vec3Mm): boolean {
  const radius = findBendRadius(volume);
  const [isFromInside, isToInside] = [from, to].map((point) => findDistanceMm(point, volume.origin) < radius);
  if (isFromInside !== isToInside) return true;
  if (isFromInside) return false;
  const length = findDistanceMm(from, to);
  const share = length === 0 ? 0 : [0, 1, 2].reduce((sum, axis) => sum + (volume.origin[axis] - from[axis]) * (to[axis] - from[axis]), 0) / length ** 2;
  return share > 0 && share < 1 && findDistanceMm(lerp(from, to, share), volume.origin) < radius;
}
