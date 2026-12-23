import { DISTANCE_UNITS, FEET_PER_CELL, findGridScale, type SceneGrid } from "./game-grid";

export const MAX_TOKEN_ELEVATION_FEET = 1000;
/// Шари, на яких малюють токени в повітрі: вищий токен закриває нижчий, і його тінь лягає на всіх під ним.
/// shortcut: пʼята й дальші висоти ділять верхній шар, додати шарів, якщо на сцені літатиме стільки різних висот
const AIRBORNE_LAYERS = 4;

export function parseElevationFeet(raw: unknown): number | null {
  return typeof raw === "number" && Number.isInteger(raw) && Math.abs(raw) <= MAX_TOKEN_ELEVATION_FEET ? raw : null;
}

export function clampElevationFeet(feet: number): number {
  return Math.min(MAX_TOKEN_ELEVATION_FEET, Math.max(-MAX_TOKEN_ELEVATION_FEET, Math.round(feet)));
}

const findDistancePerFoot = (grid: SceneGrid | null) => (grid ? findGridScale(grid).distance : FEET_PER_CELL) / FEET_PER_CELL;
export const findElevationUnit = (grid: SceneGrid | null) => DISTANCE_UNITS[grid ? findGridScale(grid).unit : "ft"];

/// «+30», «−10» або «0» в одиницях мапи.
export function formatElevation(feet: number, grid: SceneGrid | null): string {
  const distance = Math.abs(feet * findDistancePerFoot(grid)).toLocaleString("uk-UA", { maximumFractionDigits: 1 });
  return `${feet > 0 ? "+" : feet < 0 ? "−" : ""}${distance}`;
}

/// Те, що ввели в полі, в одиницях мапи: «30», «+30», «-10», «−1,5».
export function parseElevationText(text: string, grid: SceneGrid | null): number | null {
  const cleaned = text.replace(/\s/g, "").replace("−", "-").replace(",", ".");
  const distance = cleaned === "" ? NaN : Number(cleaned);
  return Number.isFinite(distance) ? clampElevationFeet(distance / findDistancePerFoot(grid)) : null;
}

export function findAirborneLayer(feet: number, allFeet: number[]): number {
  const lower = new Set(allFeet.filter((other) => other > 0 && other < feet));
  return Math.min(lower.size, AIRBORNE_LAYERS - 1);
}
