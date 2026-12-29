import type { TerrainNode, TerrainPaint } from "../nodes";
import { buildTerrainTiles } from "../templates/terrain";
import type { MapSize } from "./map-size";

const MARGIN_MM = 6_000;
const TILE_SIDES = [40, 64] as const;
const LARGEST_CELL = 4_000;
/// Середина мапи — кут чотирьох ділянок, у кожній side × side клітинок.
export type GroundGrid = { side: number; cell: number };

export function findGroundGrid({ width, depth }: MapSize): GroundGrid {
  const reach = Math.max(width, depth) / 2 + MARGIN_MM;
  const side = TILE_SIDES.find((option) => reach / option <= LARGEST_CELL) ?? TILE_SIDES[1];
  return { side, cell: Math.ceil(reach / side / 50) * 50 };
}

/// Земля з запасом довкола мапи: на ній лежить картинка.
export const buildGround = ({ side, cell }: GroundGrid, findPaint: (x: number, z: number) => TerrainPaint): TerrainNode[] =>
  buildTerrainTiles({ corner: [-side * cell, 0, -side * cell], tiles: [2, 2], side, cell, findHeight: () => 0, findPaint });
