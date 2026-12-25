import type { WorldNode } from "../nodes";
import type { Vec3Mm } from "../units";

export const SMALLEST_MM = 20;
/// Межі ті самі, що перевіряє сервер: тест звіряє цю таблицю з розбором вузлів.
export const SIZE_TOPS: Record<SizedNode["kind"], Vec3Mm> = {
  cut: [128_000, 60_000, 128_000], water: [512_000, 60_000, 512_000], slab: [128_000, 60_000, 128_000], wall: [128_000, 40_000, 6000], stairs: [12_000, 20_000, 40_000],
  ladder: [3000, 40_000, 2000], roof: [128_000, 60_000, 128_000], bridge: [20_000, 4000, 128_000], block: [128_000, 60_000, 128_000], hatch: [6000, 500, 6000], zone: [128_000, 60_000, 128_000], asset: [60_000, 60_000, 60_000],
};
export const PROP_SCALES = { least: 0.2, most: 5 } as const;

export type SizedNode = Extract<WorldNode, { size: Vec3Mm }>;
export const isSizedNode = (node: WorldNode): node is SizedNode => "size" in node;

export function clampSize(kind: SizedNode["kind"], size: Vec3Mm): Vec3Mm {
  const tops = SIZE_TOPS[kind];
  const clamp = (axis: 0 | 1 | 2) => Math.round(Math.min(tops[axis], Math.max(SMALLEST_MM, size[axis])));
  return [clamp(0), clamp(1), clamp(2)];
}

export const clampScale = (scale: number) => Math.round(Math.min(PROP_SCALES.most, Math.max(PROP_SCALES.least, scale)) * 1000) / 1000;
