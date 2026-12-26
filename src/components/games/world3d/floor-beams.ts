import type { SlabNode } from "@/rules/world3d/nodes";

/// Балки перекриття: часті лежать уздовж X, сволоки під ними — вздовж Z, лише в залі, довшій за пʼять метрів. Усе в міліметрах плити.
export const JOIST = { high: 220, wide: 170 } as const;
export const MAIN_BEAM = { high: 290, wide: 260 } as const;
const [JOIST_STEP, HALL, HALL_BAY] = [1150, 5000, 3300];

export function listJoists({ size: [, , depth] }: Pick<SlabNode, "size">): number[] {
  const count = Math.max(2, Math.round(depth / JOIST_STEP));
  return Array.from({ length: count + 1 }, (_, index) => -depth / 2 + 120 + ((depth - 240) * index) / count);
}

export function listMainBeams({ size: [width] }: Pick<SlabNode, "size">): number[] {
  const count = width < HALL ? 1 : Math.max(2, Math.round(width / HALL_BAY));
  return Array.from({ length: count - 1 }, (_, index) => -width / 2 + (width * (index + 1)) / count);
}
