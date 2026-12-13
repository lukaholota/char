"use client";

import { formatGridDistance, MAP_VIEW_WIDTH, measureGridCells, type MapFrame } from "@/rules/game-grid";
import type { TokenPosition } from "@/rules/game-map";
import type { SceneWallView } from "@/rules/game-walls";
import { snapOpeningToWalls } from "@/rules/map-terrain-geometry";
import { countDifficultCells } from "@/rules/map-terrain-lookup";
import { useTerrainPicture, useTerrainWalls } from "./MapTerrain";
import { hasFlowingTiles } from "./terrain-water";
import { useMapTerrain } from "./use-map-terrain";
import { useWaterMotion } from "./use-token-scale";

export type BoardTerrain = ReturnType<typeof useBoardTerrain>;

export function useBoardTerrain(props: Parameters<typeof useMapTerrain>[0]) {
  const { view, aspect, openings } = props;
  const editor = useMapTerrain(props);
  const { items } = editor;
  const { walls, lines } = useTerrainWalls(items, openings, aspect);
  const cellUnits = editor.cellShare * MAP_VIEW_WIDTH;
  const picture = useTerrainPicture(items, walls, aspect, cellUnits);
  const [isWaterMoving, changeWaterMoving] = useWaterMotion(view.id);
  return {
    editor, items, walls, lines, cellUnits, picture,
    waterMotion: items && hasFlowingTiles(items) ? { isOn: isWaterMoving, onChange: changeWaterMoving } : null,
    /// Поки місцевість не намальована, гравець побачив би мапу під нею — те, що майстер міг навмисно закрити.
    isMapWithheld: view.myRole !== "GM" && (items === null || (items.length > 0 && !picture)),
    snapOpening: (from: TokenPosition, to: TokenPosition): [TokenPosition, TokenPosition] => (aspect ? snapOpeningToWalls(walls.chains, from, to, aspect) : [from, to]),
    describeMove: (from: TokenPosition, to: TokenPosition, frame: MapFrame, isTargetHidden: boolean) => {
      const cells = measureGridCells(from, to, frame);
      const extraCells = isTargetHidden ? 0 : countDifficultCells(items ?? [], from, to, frame);
      return `${formatGridDistance(cells, frame.grid)}${extraCells ? ` · витрата ${formatGridDistance(cells + extraCells, frame.grid)}` : ""}`;
    },
  };
}
