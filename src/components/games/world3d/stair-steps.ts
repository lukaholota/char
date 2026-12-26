import type { StairsNode } from "@/rules/world3d/nodes";
import { buildStairParts } from "@/rules/world3d/solids";
import { buildSpiral, findSpiralStep, isSpiral, WEDGE_DEGREES } from "@/rules/world3d/spiral";
import { rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import { findStepWear } from "./draw-rock-steps";

const STEP_MM = 190;
/// Дошка виступає за сходинку на два пальці.
const NOSE_MM = 20;
const EDGE_MM = 60;
/// За один крок гвинтовими сходами тіло повертається не більше.
const TURN_PER_STEP = 25;

export const countStairSteps = (riseMm: number) => Math.max(2, Math.round(riseMm / STEP_MM));
export const isHewn = (node: StairsNode) => Boolean(node.isSolid) && node.material === "rock";

/// top — верх намальованої сходинки, height — її висота, yaw — куди сходи ведуть угору; way — рівний підйом під точкою, коли правила знають лише сходинки; stride — найдовший крок, з яким стопа не перелітає клинів.
export type StairStep = { top: number; height: number; yaw: number; way?: number; stride?: number };

/// Правила ведуть сходами рівним схилом, а стопа й кільце лягають на намальовану сходинку.
export function findStairStep(node: StairsNode, x: number, z: number, y = node.at[1]): StairStep | null {
  const place = rotateFlat(x - node.at[0], z - node.at[2], -node.yaw);
  if (isSpiral(node)) return findWedge(node, [place.x, y - node.at[1], place.z]);
  const { flights, landing } = buildStairParts(node);
  const findWear = (across: number, depth: number) => (isHewn(node) ? findStepWear(across, depth) * 1000 : 0);
  for (const { from, yaw, width, rise, run } of flights) {
    const spot = rotateFlat(place.x - from[0], place.z - from[2], -yaw);
    const ahead = spot.z + (node.isSolid ? 0 : NOSE_MM);
    if (Math.abs(spot.x) > width / 2 + EDGE_MM || ahead < 0 || spot.z > run) continue;
    const steps = countStairSteps(rise);
    const along = (ahead / run) * steps;
    const step = Math.min(steps - 1, Math.floor(along));
    return { top: node.at[1] + from[1] + (rise * (step + 1)) / steps - findWear(spot.x / width + 0.5, along - step), height: rise / steps, yaw: node.yaw + yaw };
  }
  if (!landing) return null;
  const { center, side } = landing;
  return { top: node.at[1] + center[1] - findWear((place.x - center[0]) / side + 0.5, (place.z - center[2]) / side + 0.5), height: 0, yaw: node.yaw };
}

function findWedge(node: StairsNode, place: Vec3Mm): StairStep | null {
  const spiral = buildSpiral(node);
  const step = findSpiralStep(spiral, place, EDGE_MM);
  if (!step) return null;
  const isLanding = step.index === spiral.steps.length;
  const top = node.at[1] + step.top;
  const left = isLanding ? 0 : 1 - ((Math.abs(step.walkYaw) / WEDGE_DEGREES) % 1);
  return { top, height: isLanding ? 0 : spiral.riser, yaw: node.yaw + step.walkYaw, way: top - spiral.riser * left, stride: (spiral.lane * TURN_PER_STEP * Math.PI) / 180 };
}
