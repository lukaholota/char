import type { WorldNode } from "@/rules/world3d/nodes";
import { findBounds } from "@/rules/world3d/edit/node-box";

export type Edge = { minX: number; minZ: number; maxX: number; maxZ: number };
/// Пляма споруди, що виходить за край рельєфу; near і away — найменший та найбільший відступ від краю.
export type Yard = Edge & { floor: number; near: number; away: number };

const GROUNDLESS: ReadonlySet<WorldNode["kind"]> = new Set(["terrain", "hollow", "cut", "water", "zone", "light", "roof"]);
const CLEARANCE = 0.3;
/// Ширша за половину найбільшої клітинки далини, тож і всередині трикутника земля не підіймається над підлогою.
const APRON = 24;
const SLOPE = 0.35;
const [SHORTEST_RAMP, LONGEST_RAMP] = [0.3, 3];

export function listYards(nodes: readonly WorldNode[], edge: Edge): Yard[] {
  return nodes.flatMap((node) => {
    if (GROUNDLESS.has(node.kind)) return [];
    const { min, max } = findBounds([node])!;
    const [minX, floor, minZ, maxX, , maxZ] = [...min, ...max].map((value) => value / 1000);
    const away = Math.max(edge.minX - minX, maxX - edge.maxX, edge.minZ - minZ, maxZ - edge.maxZ);
    const near = Math.max(0, edge.minX - maxX, minX - edge.maxX, edge.minZ - maxZ, minZ - edge.maxZ);
    return away > 0 ? [{ minX, minZ, maxX, maxZ, floor, near, away }] : [];
  });
}

/// Смуга, на якій долина сходить від краю рельєфу до підлоги споруди.
export const findRamp = (yards: readonly Yard[]) => Math.min(LONGEST_RAMP, Math.max(SHORTEST_RAMP, Math.min(...yards.map(({ near }) => near))));

type Land = { x: number; z: number; far: number; y: number; edge: number };

/// Споруда за краєм рельєфу стоїть у долині, а не під травою.
export function sinkLand(yards: readonly Yard[], { x, z, far, y, edge }: Land): number {
  if (!yards.length) return y;
  const lowest = Math.min(...yards.map((yard) => yard.floor - CLEARANCE + SLOPE * Math.max(0, findGap(yard, x, z) - APRON)));
  return Math.min(y, edge + (lowest - edge) * Math.min(1, far / findRamp(yards)));
}

export const isByYard = (yards: readonly Yard[], x: number, z: number, reach: number) => yards.some((yard) => findGap(yard, x, z) < reach);

const findGap = ({ minX, minZ, maxX, maxZ }: Edge, x: number, z: number) => Math.hypot(Math.max(0, minX - x, x - maxX), Math.max(0, minZ - z, z - maxZ));
