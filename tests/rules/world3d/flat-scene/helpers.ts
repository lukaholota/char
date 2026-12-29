import { DEFAULT_LIGHT_LOOK } from "@/rules/game-lighting";
import { buildWall, type WallLine } from "@/rules/game-walls";
import { PLACE_LOOKS } from "@/rules/world3d/flat-scene/places";
import type { FlatChoice, FlatPlace, FlatScene } from "@/rules/world3d/flat-scene/scene";

/// Вигадана корчма: 20×10 клітинок по 5 футів, тобто 30480×15240 мм.
export const ASPECT = 2;
export const INN = { width: 30_480, depth: 15_240 };
export const at = (x: number, y: number) => ({ x, y });
export const buildLine = (kind: "door" | "window", from: [number, number], to: [number, number], patch: Partial<WallLine> = {}): WallLine =>
  ({ kind, isOpen: false, lock: "none", isCurtained: false, points: [at(...from), at(...to)], ...patch });
export const buildDrawnWall = (...points: [number, number][]) => buildWall(points.map(([x, y]) => at(x, y)));
export const buildLight = (x: number, y: number, patch: Partial<FlatScene["lights"][number]> = {}): FlatScene["lights"][number] =>
  ({ id: Math.round(x * 1000) * 10_000 + Math.round(y * 1000), at: at(x, y), brightFeet: 20, dimFeet: 20, look: DEFAULT_LIGHT_LOOK, isOn: true, ...patch });

export const buildScene = (patch: Partial<FlatScene> = {}): FlatScene => ({
  walls: [], terrain: [], lights: [], grid: { columns: 20, offsetX: 0, offsetY: 0, isVisible: true, opacity: 1 },
  lighting: "off", hasFog: false, weather: "none", heroes: [], objects: [], creatures: [], drawings: 0, floors: 0, ...patch,
});
export const buildChoice = (place: FlatPlace = "building", patch: Partial<FlatChoice> = {}): FlatChoice => {
  const { height, thickness, material, ground } = PLACE_LOOKS[place];
  return { place, height, thickness, material, ground, widthFeet: null, aspect: ASPECT, shownTo: "all", hasCeiling: true, hasTorches: true, ...patch };
};

/// Зал із дверима в південній стіні й вікном у північній; кінці намальовані рукою, з розбіжністю на долоню.
export const buildInn = (patch: Partial<FlatScene> = {}): FlatScene => buildScene({
  walls: [
    buildDrawnWall([0.45, 0.8], [0.2, 0.8], [0.2, 0.2], [0.4, 0.2]),
    buildLine("window", [0.401, 0.2], [0.45, 0.2], { isCurtained: true }),
    buildDrawnWall([0.45, 0.2], [0.8, 0.2], [0.8, 0.8], [0.501, 0.8]),
    buildLine("door", [0.45, 0.803], [0.5, 0.8]),
  ],
  ...patch,
});

export const buildRandom = (seed: number) => () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646;
