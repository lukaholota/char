import type { TerrainPaint, WorldMaterial, WorldSettings } from "../nodes";
import { toMm } from "../units";
import type { FlatChoice, FlatPlace, FlatScene } from "./scene";

export const PLACE_MATERIALS = ["ashlar", "fieldstone", "brick", "plaster", "timber", "rock"] as const satisfies readonly WorldMaterial[];
export const PLACE_GROUNDS = ["cobble", "earth", "gravel", "sand", "grass", "snow", "rock"] as const satisfies readonly TerrainPaint[];
type PlaceLook = Pick<FlatChoice, "height" | "thickness"> & { material: (typeof PLACE_MATERIALS)[number]; ground: (typeof PLACE_GROUNDS)[number]; isUnderground: boolean };

export const PLACE_LOOKS: Record<FlatPlace, PlaceLook> = {
  dungeon: { height: toMm(10), thickness: toMm(1), material: "ashlar", ground: "cobble", isUnderground: true },
  cave: { height: toMm(14), thickness: toMm(1.5), material: "rock", ground: "earth", isUnderground: true },
  building: { height: toMm(10), thickness: toMm(0.8), material: "plaster", ground: "earth", isUnderground: false },
  outdoors: { height: toMm(10), thickness: toMm(1.5), material: "fieldstone", ground: "grass", isUnderground: false },
};
export const PLACE_LIMITS = { height: { min: 2000, max: 12_000 }, thickness: { min: 100, max: 1500 } } as const;

const STRAIGHT_SLOPE = Math.tan((8 * Math.PI) / 180);
const CAVE_SHARE = 0.5;

/// Печеру видає ламана обводка: здебільшого її відрізки не йдуть уздовж осей мапи. Для здогаду досить часток мапи, без її пропорції.
function findSlantedShare({ walls }: FlatScene): number {
  const edges = walls.flatMap(({ points }) => points.slice(1).map((to, index) => [Math.abs(to.x - points[index].x), Math.abs(to.y - points[index].y)]));
  const measure = (list: number[][]) => list.reduce((sum, [dx, dy]) => sum + Math.hypot(dx, dy), 0);
  const total = measure(edges);
  return total ? measure(edges.filter(([dx, dy]) => Math.min(dx, dy) > Math.max(dx, dy) * STRAIGHT_SLOPE)) / total : 0;
}

export function guessPlace(scene: FlatScene): FlatPlace {
  const hasRooms = scene.walls.length > 0 || scene.terrain.some((item) => item.kind === "room" && item.wall);
  if (!hasRooms) return "outdoors";
  if (findSlantedShare(scene) >= CAVE_SHARE) return "cave";
  if (scene.walls.some(({ kind }) => kind === "window")) return "building";
  const isDark = scene.lighting === "dark" || scene.lighting === "dim";
  return isDark || scene.walls.some(({ lock }) => lock === "secret") ? "dungeon" : "building";
}

/// Туман і темрява на мапі ховають від гравців кімнати: ні світ, ні картинка під ним не мають їх видати.
export const isMapHidden = ({ lighting, hasFog }: Pick<FlatScene, "lighting" | "hasFog">) => lighting !== "off" || hasFog;

const HOURS = { off: 14, bright: 14, dim: 19.5, dark: 23 } as const;
const WEATHERS: Record<string, WorldSettings["weather"]> = { rain: "rain", storm: "rain", snow: "snow", blizzard: "snow", fog: "fog" };

/// Мапу без темряви 3D теж має показати видною: підземелля без неба там було б чорним.
export const isDaylit = ({ lighting }: Pick<FlatScene, "lighting">) => lighting === "off" || lighting === "bright";

export function buildFlatSettings(scene: FlatScene, { place, ground }: Pick<FlatChoice, "place" | "ground">): WorldSettings {
  const isUnderground = PLACE_LOOKS[place].isUnderground && !isDaylit(scene);
  return {
    hour: isUnderground ? 12 : HOURS[scene.lighting], weather: isUnderground ? "clear" : (WEATHERS[scene.weather] ?? "clear"), windPercent: isUnderground ? 0 : 20, isUnderground, levels: [], ground,
    ...(isMapHidden(scene) && { sight: "heroes" as const }),
  };
}
