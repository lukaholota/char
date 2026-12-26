import type { StairsNode, WorldNode } from "./nodes";
import { placeLocal, rotateFlat, type Vec3Mm } from "./units";

/// Чверть оберту на кожні 900 мм підйому: сходинка не вища за 225 мм, тож навіть через одну — ще звичайний крок.
const QUARTER_RISE_MM = 900;
export const WEDGE_DEGREES = 22.5;
const WEDGES_PER_QUARTER = 90 / WEDGE_DEGREES;
const HALF_WEDGE = (WEDGE_DEGREES * Math.PI) / 360;
/// Не тонша за підсходинку: крізь щілини між сходинками не видно.
export const SPIRAL_TREAD_MM = 240;
export const SPIRAL_LANDING_MM = 150;
/// Далі від стовпа, ніж плечі того, хто йде під площадкою.
const LANDING_FROM_MM = 350;
/// Ближче до стовпа клини вужчі за крок, і людина впирається в сходинку через дві.
const LANE_MM = 600;
/// Далі від осі сусідні точки лінії ходи стояли б рідше за крок пошуку.
const LANE_LIMIT_MM = 850;
const LANE_EXITS_MM = [0, 250, 500, 750];
export const LANE_BODY_MM = 450;

/// yaw — від осі назовні. Сходинка — клин від кола до осі, площадка — прямокутник від from до кола.
export type SpiralStep = { yaw: number; top: number };
export type SpiralLanding = { center: Vec3Mm; yaw: number; width: number; depth: number };
/// side — з якого боку осі вхід; walkYaw і exitYaw — куди йдуть унизу й куди сходять нагорі; margin — наскільки проріз ширший за коло з трьох боків.
export type SpiralStairs = { side: 1 | -1; radius: number; post: number; lane: number; riser: number; steps: SpiralStep[]; landing: SpiralLanding; exitYaw: number; margin: number };

export const isSpiral = ({ turn }: Pick<StairsNode, "turn">) => turn === "spiralLeft" || turn === "spiralRight";

export function buildSpiral({ size: [width, rise, depth], turn }: Pick<StairsNode, "size" | "turn">): SpiralStairs {
  const side = turn === "spiralRight" ? 1 : -1;
  const radius = Math.min(width, depth) / 2;
  const quarters = Math.max(1, Math.ceil(rise / QUARTER_RISE_MM));
  const count = quarters * WEDGES_PER_QUARTER;
  const riser = rise / count;
  const lane = Math.min(LANE_LIMIT_MM, Math.max(LANE_MM, radius * 0.65));
  const findYaw = (degrees: number) => side * (90 - degrees);
  const exitYaw = findYaw(quarters * 90);
  const from = Math.min(radius / 2, Math.max(LANDING_FROM_MM, radius * 0.4));
  return {
    side, radius, lane, riser, exitYaw,
    post: Math.max(80, Math.min(120, radius * 0.12)),
    steps: Array.from({ length: count }, (_, index) => ({ yaw: findYaw((index + 0.5) * WEDGE_DEGREES), top: riser * (index + 1) })),
    landing: { center: placeLocal([0, 0, 0], exitYaw, [(-side * radius) / 4, rise, (from + radius) / 2]), yaw: exitYaw, width: radius / 2, depth: radius - from },
    margin: Math.max(0, lane + LANE_BODY_MM - radius),
  };
}

/// Серединою кожної сходинки, а нагорі — з площадки назовні.
export function listSpiralLane(node: WorldNode): Vec3Mm[] {
  if (node.kind !== "stairs" || !isSpiral(node)) return [];
  const { side, lane, steps, exitYaw } = buildSpiral(node);
  const rounds = steps.slice(0, 360 / WEDGE_DEGREES);
  return [
    ...rounds.map(({ yaw }) => placeLocal([0, 0, 0], yaw, [0, 0, lane])),
    ...LANE_EXITS_MM.map((out) => placeLocal([0, 0, 0], exitYaw, [-side * 60, 0, lane + out])),
  ].map((point) => placeLocal(node.at, node.yaw, point));
}

/// Основа клина: outer — половина хорди на колі, depth — від неї до осі.
export const findWedgeBase = (radius: number) => ({ outer: radius * Math.sin(HALF_WEDGE), depth: radius * Math.cos(HALF_WEDGE) });

/// Сходинка під точкою; коли витків кілька — та, що найближча до висоти y. index = steps.length — площадка.
export function findSpiralStep(spiral: SpiralStairs, [x, y, z]: Vec3Mm, edgeMm = 0): { index: number; top: number; walkYaw: number } | null {
  const { side, radius, steps, landing } = spiral;
  const degrees = ((Math.atan2(z, side * x) * 180) / Math.PI + 360) % 360;
  const spot = rotateFlat(x - landing.center[0], z - landing.center[2], -landing.yaw);
  const isOnLanding = Math.abs(spot.x) <= landing.width / 2 + edgeMm && Math.abs(spot.z) <= landing.depth / 2 + edgeMm;
  const isOnWedge = Math.hypot(x, z) <= radius + edgeMm;
  const found = [
    ...steps.flatMap(({ top }, index) => (isOnWedge && index % (360 / WEDGE_DEGREES) === Math.floor(degrees / WEDGE_DEGREES) ? [{ index, top }] : [])),
    ...(isOnLanding ? [{ index: steps.length, top: landing.center[1] }] : []),
  ];
  if (!found.length) return null;
  const nearest = found.reduce((best, step) => (Math.abs(step.top - y) < Math.abs(best.top - y) ? step : best));
  return { ...nearest, walkYaw: -side * degrees };
}
