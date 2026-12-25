import { findGapMm, isWithinFeet, type AimSide } from "./aim-line";
import type { Vec3Mm } from "../units";

export type Reactor = AimSide & { key: string };

/// shortcut: довжину зброї чужих істот кімната гравцеві не віддає, тож досяжність — 5 футів; брати справжню, коли знімок її нестиме.
const REACH_FEET = 5;

/// Хто з ворогів дістає до шляху, але вже не дістає до того, хто пішов далі: з його досяжності вийшли.
export function listLeftReactors(points: readonly Vec3Mm[], size: string, foes: readonly Reactor[]): Reactor[] {
  const isNear = (at: Vec3Mm, foe: Reactor) => isWithinFeet(findGapMm({ at, size }, foe), REACH_FEET);
  return foes.filter((foe) => points.some((end, index) => index > 0 && !isNear(end, foe) && isNear(findClosestPoint(points[index - 1], end, foe.at), foe)));
}

function findClosestPoint(from: Vec3Mm, to: Vec3Mm, at: Vec3Mm): Vec3Mm {
  const way = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const length = way[0] ** 2 + way[1] ** 2 + way[2] ** 2;
  if (length === 0) return from;
  const share = Math.min(1, Math.max(0, ((at[0] - from[0]) * way[0] + (at[1] - from[1]) * way[1] + (at[2] - from[2]) * way[2]) / length));
  return [from[0] + way[0] * share, from[1] + way[1] * share, from[2] + way[2] * share];
}
