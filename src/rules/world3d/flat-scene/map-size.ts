import { findGridScale, type DistanceUnit, type SceneGrid } from "@/rules/game-grid";
import type { TokenPosition } from "@/rules/game-map";
import type { FlatPoint } from "../edit/outline";
import { MM_PER_FOOT } from "../units";

/// Країв світу 512 м; навколо мапи лишається смуга землі.
export const MAP_SIDE = { min: 3_000, max: 480_000 } as const;
export const ASPECT = { min: 0.1, max: 10 } as const;
export const MAP_WIDTH_FEET = { min: Math.ceil(MAP_SIDE.min / MM_PER_FOOT), max: Math.floor(MAP_SIDE.max / MM_PER_FOOT) } as const;
export type MapSize = { width: number; depth: number };

const MM_PER_UNIT: Record<DistanceUnit, number> = { ft: MM_PER_FOOT, m: 1_000, km: 1_000_000, mi: MM_PER_FOOT * 5280 };

/// Ширина за сіткою. null — сітки немає або її клітинка — кілометри: тоді ширину вводить майстер.
export function findGridWidth(grid: SceneGrid | null): number | null {
  if (!grid) return null;
  const { distance, unit } = findGridScale(grid);
  const width = Math.round(grid.columns * distance * MM_PER_UNIT[unit]);
  return width >= MAP_SIDE.min && width <= MAP_SIDE.max ? width : null;
}

/// Введена майстром ширина переважає сітку: інакше мапі, що за сіткою не вміщується, не було б ради.
export function findMapSize(grid: SceneGrid | null, widthFeet: number | null, aspect: number): MapSize | null {
  const width = widthFeet === null ? findGridWidth(grid) : Math.round(widthFeet * MM_PER_FOOT);
  if (width === null || !(aspect >= ASPECT.min && aspect <= ASPECT.max)) return null;
  const depth = Math.round(width / aspect);
  return [width, depth].every((side) => side >= MAP_SIDE.min && side <= MAP_SIDE.max) ? { width, depth } : null;
}

/// Середина мапи — початок світу, верх картинки — менша z.
export const placePoint = ({ x, y }: TokenPosition, { width, depth }: MapSize): FlatPoint => [Math.round((x - 0.5) * width) + 0, Math.round((y - 0.5) * depth) + 0];
