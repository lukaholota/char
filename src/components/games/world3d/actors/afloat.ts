import { findActorBody } from "@/rules/world3d/actor-body";
import type { WorldMoveMode } from "@/rules/world3d/path";
import { SWIM_DEPTH_MM, type WorldSpace } from "@/rules/world3d/space";

/// Глибину плавання правила міряють людиною: їй вода по груди. Нижчі й вищі пливуть від такої самої частки свого зросту.
const CHEST = SWIM_DEPTH_MM / findActorBody("MEDIUM").height;
const LANDED_MM = 50;
/// Нижче поверхні плавання — пірнання: на цій глибині тіло вже там, де його веде шлях.
const DIVE = 0.5;

type Place = { x: number; y: number; z: number };

/// Де показати корінь тіла у воді й чи пливе воно; top — поверхня води над тим, хто пливе. Висота неперервна: тіло стоїть на дні, доки вода не дійде йому до грудей.
export function findAfloat(space: Pick<WorldSpace, "findWaterTop" | "findSurfaceNear" | "findLowestFloor">, { x, y, z }: Place, height: number, mode: WorldMoveMode): { y: number; way: WorldMoveMode; top?: number } {
  const point = [x * 1000, y * 1000, z * 1000] as const;
  const top = mode === "walk" || mode === "swim" ? space.findWaterTop([...point]) : null;
  if (top === null) return { y, way: mode === "swim" ? "walk" : mode };
  const surface = space.findSurfaceNear([...point], LANDED_MM);
  const floor = surface?.isDeep ? space.findLowestFloor(point[0], point[2]) / 1000 : surface || mode === "walk" ? y : -Infinity;
  const afloat = top / 1000 - CHEST * height;
  if (afloat <= floor) return { y: floor, way: "walk" };
  const dive = Math.min(1, Math.max(0, (top - SWIM_DEPTH_MM) / 1000 - y) / DIVE);
  return { y: afloat + (y - afloat) * dive, way: "swim", top: top / 1000 };
}
