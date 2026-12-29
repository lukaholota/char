import type { PropNode } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";
import type { Ground } from "./build-terrain";

const M = 0.001;
/// Модель кірки лежить на березі, що падає до води (+Z) на 0,34; сухий край — за 0,6 м від середини (`make_salt` у cave.py).
const [SHORE_SLOPE, DRY_REACH, SIDE_REACH] = [0.34, 0.6, 0.6];

/// Нахил кірки навколо осі X у радіанах: на рівній підлозі сухий край висів би в повітрі, тож він опускається до землі.
/// Де земля й так сягає краю, кірка лишається, якою її зроблено.
export function findCrustLean({ at, yaw, scale }: Pick<PropNode, "at" | "yaw" | "scale">, ground: Pick<Ground, "findHeight">): number {
  const reach = DRY_REACH * scale;
  const heights = [-SIDE_REACH, 0, SIDE_REACH].flatMap((side) => {
    const { x, z } = rotateFlat(side * scale, -reach, yaw);
    return ground.findHeight(at[0] * M + x, at[2] * M + z) ?? [];
  });
  if (!heights.length) return 0;
  const rise = (Math.min(...heights) - at[1] * M) / reach;
  return Math.atan(Math.min(SHORE_SLOPE, Math.max(0, rise))) - Math.atan(SHORE_SLOPE);
}
