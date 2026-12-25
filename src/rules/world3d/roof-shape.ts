import type { RoofNode } from "./nodes";
import { placeLocal, type Vec3Mm } from "./units";

/// Схил у власних осях: eave — середина звису, +Z веде від звису до хребта, підйом рівний rise. Половина ширини йде від halfEave до halfRidge.
export type RoofSlope = { eave: Vec3Mm; yaw: number; run: number; rise: number; halfEave: number; halfRidge: number };

/// Дах у координатах вузла. Двосхилий має хребет уздовж X; вальмовий — уздовж довшого боку, усі чотири схили однаково круті, над квадратом — шатро.
export function buildRoofSlopes({ size: [width, rise, depth], shape }: Pick<RoofNode, "size" | "shape">): RoofSlope[] {
  if (shape === "shed") return [{ eave: [0, 0, -depth / 2], yaw: 0, run: depth, rise, halfEave: width / 2, halfRidge: width / 2 }];
  const run = (shape === "hip" ? Math.min(width, depth) : depth) / 2;
  const cut = shape === "hip" ? run : 0;
  const alongX = [0, 180].map((yaw): RoofSlope => ({ eave: [0, 0, yaw ? depth / 2 : -depth / 2], yaw, run, rise, halfEave: width / 2, halfRidge: width / 2 - cut }));
  if (shape === "gable") return alongX;
  return [...alongX, ...[90, -90].map((yaw): RoofSlope => ({ eave: [yaw > 0 ? -width / 2 : width / 2, 0, 0], yaw, run, rise, halfEave: depth / 2, halfRidge: depth / 2 - cut }))];
}

/// Кути схилу в координатах вузла: два на звисі, два на хребті. У трикутного схилу два останні збігаються.
export const listSlopeCorners = ({ eave, yaw, run, rise, halfEave, halfRidge }: RoofSlope): Vec3Mm[] =>
  ([[-halfEave, 0, 0], [halfEave, 0, 0], [halfRidge, rise, run], [-halfRidge, rise, run]] satisfies Vec3Mm[]).map((corner) => placeLocal(eave, yaw, corner));
