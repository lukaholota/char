import type { WorldNode } from "../nodes";
import { MM_PER_FOOT, placeLocal, type Vec3Mm } from "../units";
import { findNodeBox, listBoxCorners } from "./node-box";

export const GRID_STEPS = [1, 2.5, 5, 10] as const;
export const YAW_STEPS = [5, 15, 45, 90] as const;

export const snapValue = (value: number, step: number) => (step > 0 ? Math.round(Math.round(value / step) * step) : Math.round(value));
export const snapToGrid = ([x, y, z]: Vec3Mm, stepFeet: number): Vec3Mm => [snapValue(x, stepFeet * MM_PER_FOOT), Math.round(y), snapValue(z, stepFeet * MM_PER_FOOT)];

/// Кінці стін важать більше за кути підлог: саме до них чіпляють новий контур.
export type SnapAnchor = { point: Vec3Mm; nodeId: string };

export function listSnapAnchors(nodes: readonly WorldNode[], heightMm: number, reachMm = 600): SnapAnchor[] {
  return nodes.flatMap((node): SnapAnchor[] => {
    if (Math.abs(node.at[1] - heightMm) > reachMm) return [];
    if (node.kind === "wall") return findWallEnds(node).map((point) => ({ point, nodeId: node.id }));
    if (node.kind === "slab" || node.kind === "bridge") return listBoxCorners(findNodeBox(node)).map(([x, , z]) => ({ point: [Math.round(x), node.at[1], Math.round(z)], nodeId: node.id }));
    return [];
  });
}

export const findWallEnds = (wall: Extract<WorldNode, { kind: "wall" }>): [Vec3Mm, Vec3Mm] => [placeLocal(wall.at, wall.yaw, [-wall.size[0] / 2, 0, 0]), placeLocal(wall.at, wall.yaw, [wall.size[0] / 2, 0, 0])];

export type SnapPlan = { stepFeet: number; anchors: readonly SnapAnchor[]; reachMm: number; from?: Vec3Mm; isFree?: boolean };
export type Snapped = { point: Vec3Mm; kind: "anchor" | "line" | "grid" | "free"; anchor?: SnapAnchor };

/// Порядок: точний кут → вісь попередньої точки чи сусіда → сітка. isFree — тимчасово без прилипання.
export function snapPoint(point: Vec3Mm, { stepFeet, anchors, reachMm, from, isFree }: SnapPlan): Snapped {
  if (isFree) return { point: [Math.round(point[0]), Math.round(point[1]), Math.round(point[2])], kind: "free" };
  const near = findNearest(point, anchors, reachMm);
  if (near) return { point: [Math.round(near.point[0]), Math.round(point[1]), Math.round(near.point[2])], kind: "anchor", anchor: near };
  const grid = snapToGrid(point, stepFeet);
  const lines = from ? [from, ...anchors.map((anchor) => anchor.point)] : anchors.map((anchor) => anchor.point);
  const x = findLine(point[0], lines.map((line) => line[0]), reachMm / 2);
  const z = findLine(point[2], lines.map((line) => line[2]), reachMm / 2);
  return { point: [x ?? grid[0], grid[1], z ?? grid[2]], kind: x === null && z === null ? "grid" : "line" };
}

function findNearest(point: Vec3Mm, anchors: readonly SnapAnchor[], reachMm: number): SnapAnchor | null {
  let best: SnapAnchor | null = null;
  let bestAway = reachMm;
  for (const anchor of anchors) {
    const away = Math.hypot(anchor.point[0] - point[0], anchor.point[2] - point[2]);
    if (away > bestAway) continue;
    [best, bestAway] = [anchor, away];
  }
  return best;
}

function findLine(value: number, lines: readonly number[], reachMm: number): number | null {
  const near = lines.map((line) => ({ line, away: Math.abs(line - value) })).filter(({ away }) => away <= reachMm).sort((a, b) => a.away - b.away)[0];
  return near ? Math.round(near.line) : null;
}

/// Затиснутий Shift тримає відрізок на кроці кута, але довжину лишає за курсором.
export function snapDirection(from: Vec3Mm, to: Vec3Mm, stepDegrees: number): Vec3Mm {
  const [dx, dz] = [to[0] - from[0], to[2] - from[2]];
  const length = Math.hypot(dx, dz);
  const angle = (snapValue((Math.atan2(dz, dx) * 180) / Math.PI, stepDegrees) * Math.PI) / 180;
  return [Math.round(from[0] + Math.cos(angle) * length), to[1], Math.round(from[2] + Math.sin(angle) * length)];
}
