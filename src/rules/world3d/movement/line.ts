import { findDistanceMm, type Vec3Mm } from "../units";

const SAMPLE_MM = 125;
const STRAIGHT_TOLERANCE_MM = 25;

export const findPointAlong = (from: Vec3Mm, to: Vec3Mm, share: number): Vec3Mm => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];

export function listSamples(from: Vec3Mm, to: Vec3Mm, step = SAMPLE_MM): Vec3Mm[] {
  const count = Math.max(1, Math.ceil(findDistanceMm(from, to) / step));
  return Array.from({ length: count }, (_, index) => findPointAlong(from, to, (index + 1) / count));
}

export const isNearLine = (points: readonly Vec3Mm[], at: Vec3Mm, reachMm: number) =>
  points.slice(1).some((to, index) => listSamples(points[index], to, reachMm / 2).some((sample) => findDistanceMm(sample, at) <= reachMm));

export const measureLength = (points: readonly Vec3Mm[]) => points.slice(1).reduce((length, point, index) => length + findDistanceMm(points[index], point), 0);

export function dropStraightPoints(points: Vec3Mm[]): Vec3Mm[] {
  if (points.length < 3) return points;
  const [first, last] = [points[0], points[points.length - 1]];
  let farthest = { index: 0, distance: 0 };
  points.forEach((point, index) => {
    const distance = findDistanceToSegment(point, first, last);
    if (distance > farthest.distance) farthest = { index, distance };
  });
  if (farthest.distance <= STRAIGHT_TOLERANCE_MM) return [first, last];
  return [...dropStraightPoints(points.slice(0, farthest.index + 1)).slice(0, -1), ...dropStraightPoints(points.slice(farthest.index))];
}

function findDistanceToSegment(point: Vec3Mm, from: Vec3Mm, to: Vec3Mm): number {
  const direction: Vec3Mm = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const lengthSquared = direction[0] ** 2 + direction[1] ** 2 + direction[2] ** 2;
  if (!lengthSquared) return findDistanceMm(point, from);
  const share = Math.min(1, Math.max(0, ((point[0] - from[0]) * direction[0] + (point[1] - from[1]) * direction[1] + (point[2] - from[2]) * direction[2]) / lengthSquared));
  return findDistanceMm(point, findPointAlong(from, to, share));
}
