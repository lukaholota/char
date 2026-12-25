import { CARD_LAYERS, type SurfaceLayer } from "../surface-layers";
import { findPhotoTone, PHOTO_LAYERS } from "../surface-photos";

export const SHEET_FOLDER = "/world3d/environment/light";
export const SHEET_COLUMNS = 4;
const GROUND_COUNT = PHOTO_LAYERS.length - CARD_LAYERS.length;
export const SHEET_ROWS = Math.ceil(GROUND_COUNT / SHEET_COLUMNS);

/// Матеріали, які світ малює кодом, а не фото: тут лише їхній середній колір для зразків.
const TONES: Partial<Record<SurfaceLayer, number>> = {
  iron: 0x55585c, copper: 0x9a6242, snow: 0xe4eaf0, ice: 0xa9cbd8, crystal: 0x9fb4e8, glass: 0x9fc0c4, cloth: 0x8d8474, bone: 0xd3c6a6, ash: 0x55514e,
  quilt: 0x8a7a62, leather: 0x6d4a30, fur: 0x6b5744, scales: 0x5d6a4c, gold: 0xc79a45, wax: 0xe3d5ac, wool: 0x9d9080, birch: 0xc9c4b8, steel: 0x8e959c, mail: 0x777d82, weave: 0x8f8268,
};

/// Клітинка атласу з фото поверхні: null — фото немає, лише тон.
export function findSheetCell(layer: SurfaceLayer): { sheet: "ground" | "plants"; column: number; row: number } | null {
  const index = PHOTO_LAYERS.indexOf(layer);
  if (index < 0) return null;
  return index < GROUND_COUNT ? { sheet: "ground", column: index % SHEET_COLUMNS, row: Math.floor(index / SHEET_COLUMNS) } : { sheet: "plants", column: index - GROUND_COUNT, row: 0 };
}

export const findTone = (layer: SurfaceLayer) => TONES[layer] ?? findPhotoTone(layer) ?? 0x808080;
export const toCssColor = (tone: number) => `#${tone.toString(16).padStart(6, "0")}`;

/// Стиль квадратика-зразка: справжнє фото поверхні або її тон.
export function buildSwatch(layer: SurfaceLayer): Record<string, string> {
  const cell = findSheetCell(layer);
  if (!cell) return { backgroundColor: toCssColor(findTone(layer)) };
  return {
    backgroundColor: toCssColor(findTone(layer)), backgroundImage: `url(${SHEET_FOLDER}/ground.webp)`, backgroundSize: `${SHEET_COLUMNS * 100}% ${SHEET_ROWS * 100}%`,
    backgroundPosition: `${(cell.column / (SHEET_COLUMNS - 1)) * 100}% ${(cell.row / (SHEET_ROWS - 1)) * 100}%`,
  };
}

