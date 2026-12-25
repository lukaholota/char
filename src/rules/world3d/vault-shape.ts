import type { RoofNode } from "./nodes";

const FLATNESS = 2.3;

/// Низ склепіння над at.y: по краях 0, посередині size[1]. Сусідні склепіння сходяться рівним ребром.
export const findVaultHeight = ({ size: [width, rise, depth] }: Pick<RoofNode, "size">, x: number, z: number): number =>
  rise * easeToEdge((2 * x) / width) * easeToEdge((2 * z) / depth);

const easeToEdge = (share: number) => 1 - Math.min(1, Math.abs(share)) ** FLATNESS;
