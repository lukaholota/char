import type { WorldNode } from "@/rules/world3d/nodes";
import { findPropSize } from "@/rules/world3d/prop-size";
import { findPropSpec } from "@/rules/world3d/props";
import { findNodeSize } from "@/rules/world3d/solids";
import type { isInsideVolume } from "@/rules/world3d/space";
import { findPropReach } from "@/rules/world3d/tilt";

type Volume = Parameters<typeof isInsideVolume>[0];
const EDGE = 300;
/// Рослина росте трохи нижче за річ, що стоїть на нерівній землі.
const BELOW = 600;
const STANDING: ReadonlySet<WorldNode["kind"]> = new Set(["block", "asset", "wall", "stairs"]);

/// Місце, яке річ тримає чистим на намальованій луці: слід із запасом, хай вона пласка чи без тіла. Дерево й камінь трава обростає впритул, але не крізь: зрізаний стовбур порожній.
export function findClearing(node: WorldNode): Volume[] {
  const spec = node.kind === "prop" ? findPropSpec(node.model) : null;
  const isNature = spec?.category === "nature";
  if (isNature && spec.body === "none") return [];
  const size = node.kind === "prop" ? spec && findPropSize(node) : STANDING.has(node.kind) && findNodeSize(node);
  if (!size) return [];
  const edge = isNature ? 0 : EDGE;
  const { x, y, z } = findPropReach(size, node.kind === "prop" ? node.tilt : undefined);
  return [{ at: [node.at[0], node.at[1] + y[0] - BELOW, node.at[2]], yaw: node.yaw, size: [x[1] - x[0] + 2 * edge, y[1] - y[0] + BELOW, z[1] - z[0] + 2 * edge] }];
}

/// Кущ із самого краю ями нависав би над нею.
const PIT_RIM = 300;

export function findPitVolume(node: WorldNode): Volume[] {
  if (node.kind !== "cut") return [];
  const [width, height, depth] = node.size;
  return [{ at: [node.at[0], node.at[1] - 50, node.at[2]], yaw: node.yaw, size: [width + 2 * PIT_RIM, height + 50, depth + 2 * PIT_RIM] }];
}
