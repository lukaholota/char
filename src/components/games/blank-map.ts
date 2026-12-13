import { buildLibraryGrid } from "@/rules/game-grid";
import type { SceneLayout } from "@/rules/uvtt-import";

export const BLANK_MAP_CELLS = { min: 5, max: 100 } as const;
export const INITIAL_BLANK_MAP = { columns: "30", rows: "20" };
export type BlankMapDraft = { columns: string; rows: string };

const PAPER_COLOR = "#4a4640";
const MAX_EDGE_PIXELS = 4000;
const MAX_CELL_PIXELS = 100;

export function parseBlankMapSize({ columns, rows }: BlankMapDraft): { columns: number; rows: number } | null {
  const size = { columns: Number(columns), rows: Number(rows) };
  return [size.columns, size.rows].every((cells) => Number.isInteger(cells) && cells >= BLANK_MAP_CELLS.min && cells <= BLANK_MAP_CELLS.max) ? size : null;
}

export function buildBlankMapLayout(size: { columns: number; rows: number }): SceneLayout {
  return { grid: buildLibraryGrid(size)!, lighting: "off", walls: [], lights: [] };
}

export function drawBlankMap({ columns, rows }: { columns: number; rows: number }): Promise<Blob | null> {
  const cellPixels = Math.min(MAX_CELL_PIXELS, Math.floor(MAX_EDGE_PIXELS / Math.max(columns, rows)));
  const canvas = document.createElement("canvas");
  canvas.width = columns * cellPixels;
  canvas.height = rows * cellPixels;
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  context.fillStyle = PAPER_COLOR;
  context.fillRect(0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
