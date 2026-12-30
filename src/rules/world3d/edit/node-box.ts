import { UNCARVED_MM } from "../hollow";
import type { TerrainNode, WorldNode } from "../nodes";
import { findPropSize } from "../prop-size";
import { buildStairParts, findAssetSize, findBridgeHeight } from "../solids";
import { isSpiral } from "../spiral";
import { findPropReach, type Reach } from "../tilt";
import { placeLocal, rotateFlat, type Vec3Mm } from "../units";

/// Повернута коробка вузла: рамка вибору, прилипання й центри рахуються від неї, а не від сітки моделі.
export type NodeBox = { center: Vec3Mm; size: Vec3Mm; yaw: number };

const LIGHT_BOX = 400;
const centered = (width: number, depth: number, y: [number, number]): Reach => ({ x: [-width / 2, width / 2], y, z: [-depth / 2, depth / 2] });

export function findNodeBox(node: WorldNode): NodeBox {
  const { x, y, z } = findReach(node);
  const local: Vec3Mm = [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2];
  return { center: placeLocal(node.at, node.yaw, local), size: [x[1] - x[0], y[1] - y[0], z[1] - z[0]], yaw: node.yaw };
}

function findReach(node: WorldNode): Reach {
  switch (node.kind) {
    case "terrain": return findTerrainReach(node);
    case "hollow": return findTerrainReach({ ...node, heights: node.heights.filter((height) => height < UNCARVED_MM) });
    case "slab":
    case "hatch": return centered(node.size[0], node.size[2], [-node.size[1], 0]);
    case "water": return centered(node.size[0], node.size[2], node.style === "fall" ? [0, node.size[1]] : [-node.size[1], 0]);
    case "wall": return centered(node.size[0], node.size[2], [0, node.size[1] + (node.gable ?? 0)]);
    case "stairs": return findStairsReach(node);
    case "bridge": {
      const heights = [-0.5, 0, 0.5].map((share) => findBridgeHeight(node, share * node.size[2]));
      return centered(node.size[0], node.size[2], [Math.min(...heights) - node.size[1], Math.max(...heights)]);
    }
    case "prop": return findPropReach(findPropSize(node), node.tilt);
    case "asset": {
      const [width, height, depth] = findAssetSize(node);
      return centered(width, depth, [0, height]);
    }
    case "light": return centered(LIGHT_BOX, LIGHT_BOX, [-LIGHT_BOX / 2, LIGHT_BOX / 2]);
    default: return centered(node.size[0], node.size[2], [0, node.size[1]]);
  }
}

function findTerrainReach(node: Pick<TerrainNode, "heights" | "columns" | "rows" | "cell">): Reach {
  let [low, high] = [Infinity, -Infinity];
  for (const height of node.heights) {
    low = Math.min(low, height);
    high = Math.max(high, height);
  }
  return { x: [0, node.columns * node.cell], y: [low, high], z: [0, node.rows * node.cell] };
}

function findStairsReach(node: Extract<WorldNode, { kind: "stairs" }>): Reach {
  if (isSpiral(node)) return centered(node.size[0], node.size[2], [0, node.size[1]]);
  const corners = buildStairParts(node).flights.flatMap((flight) =>
    [[-1, 0], [1, 0], [-1, 1], [1, 1]].map(([side, along]) => placeLocal(flight.from, flight.yaw, [(side * flight.width) / 2, 0, along * flight.run])),
  );
  const extra = node.turn === "none" ? 0 : node.size[0];
  const xs = corners.map(([x]) => x);
  const zs = corners.map(([, , z]) => z);
  return { x: [Math.min(...xs, -node.size[0] / 2), Math.max(...xs, node.size[0] / 2)], y: [0, node.size[1]], z: [Math.min(...zs), Math.max(...zs, node.size[2] + extra)] };
}

/// Кути основи за годинниковою стрілкою у світі.
export function listBoxCorners(box: NodeBox): Vec3Mm[] {
  const [halfX, halfZ] = [box.size[0] / 2, box.size[2] / 2];
  const bottom = -box.size[1] / 2;
  return [[-halfX, -halfZ], [halfX, -halfZ], [halfX, halfZ], [-halfX, halfZ]].map(([x, z]) => placeLocal(box.center, box.yaw, [x, bottom, z]));
}

export type Bounds = { min: Vec3Mm; max: Vec3Mm };

export function findBounds(nodes: readonly WorldNode[]): Bounds | null {
  if (!nodes.length) return null;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const node of nodes) {
    const box = findNodeBox(node);
    for (const corner of listBoxCorners(box)) {
      const point = [corner[0], corner[1], corner[2]];
      point.forEach((value, axis) => {
        min[axis] = Math.min(min[axis], value);
        max[axis] = Math.max(max[axis], axis === 1 ? value + box.size[1] : value);
      });
    }
  }
  return { min: [min[0], min[1], min[2]], max: [max[0], max[1], max[2]] };
}

export function findPivot(nodes: readonly WorldNode[]): Vec3Mm {
  const bounds = findBounds(nodes);
  if (!bounds) return [0, 0, 0];
  return [Math.round((bounds.min[0] + bounds.max[0]) / 2), Math.round(bounds.min[1]), Math.round((bounds.min[2] + bounds.max[2]) / 2)];
}

export function isPointInBox(box: NodeBox, x: number, z: number, margin = 0): boolean {
  const local = rotateFlat(x - box.center[0], z - box.center[2], -box.yaw);
  return Math.abs(local.x) <= box.size[0] / 2 + margin && Math.abs(local.z) <= box.size[2] / 2 + margin;
}

/// Найбільший просвіт між двома повернутими коробками вздовж їхніх осей; менше нуля — перетинаються.
export function findGap(a: NodeBox, b: NodeBox): number {
  const [x, z] = [b.center[0] - a.center[0], b.center[2] - a.center[2]];
  return Math.max(...[a.yaw, a.yaw + 90, b.yaw, b.yaw + 90].map((yaw) => {
    const axis = rotateFlat(1, 0, yaw);
    return Math.abs(x * axis.x + z * axis.z) - measureReach(a, axis) - measureReach(b, axis);
  }));
}

function measureReach({ size, yaw }: NodeBox, axis: { x: number; z: number }): number {
  const [along, across] = [rotateFlat(1, 0, yaw), rotateFlat(0, 1, yaw)];
  return (Math.abs(along.x * axis.x + along.z * axis.z) * size[0] + Math.abs(across.x * axis.x + across.z * axis.z) * size[2]) / 2;
}
