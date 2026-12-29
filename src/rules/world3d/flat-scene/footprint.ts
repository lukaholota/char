import type { FlatPoint } from "../edit/outline";
import { rotateFlat } from "../units";

/// Повернутий прямокутник у плані: at — середина, w — уздовж власної осі X.
export type Footprint = { at: FlatPoint; yaw: number; w: number; d: number };

export function placeOnPlan({ at, yaw }: Pick<Footprint, "at" | "yaw">, x: number, z: number): FlatPoint {
  const turned = rotateFlat(x, z, yaw);
  return [Math.round(at[0] + turned.x) || 0, Math.round(at[1] + turned.z) || 0];
}

const toLocal = ({ at, yaw }: Footprint, [x, z]: FlatPoint) => rotateFlat(x - at[0], z - at[1], -yaw);

export function isInside(footprint: Footprint, point: FlatPoint): boolean {
  const { x, z } = toLocal(footprint, point);
  return Math.abs(x) <= footprint.w / 2 && Math.abs(z) <= footprint.d / 2;
}

/// Відстань від точки до прямокутника; усередині — нуль.
export function findGap(footprint: Footprint, point: FlatPoint): number {
  const { x, z } = toLocal(footprint, point);
  return Math.hypot(Math.max(0, Math.abs(x) - footprint.w / 2), Math.max(0, Math.abs(z) - footprint.d / 2));
}

const listCorners = (footprint: Footprint) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => placeOnPlan(footprint, (x * footprint.w) / 2, (z * footprint.d) / 2));

/// Один із боків from лишає весь to по той бік.
function isPastSide(from: Footprint, to: Footprint): boolean {
  const corners = listCorners(to).map((corner) => toLocal(from, corner));
  return ([["x", from.w / 2], ["z", from.d / 2]] as const).some(([axis, half]) => corners.every((corner) => corner[axis] >= half) || corners.every((corner) => corner[axis] <= -half));
}

export const isOverlapping = (one: Footprint, other: Footprint) => !isPastSide(one, other) && !isPastSide(other, one);
