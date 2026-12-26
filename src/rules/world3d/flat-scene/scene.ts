import type { SceneGrid } from "@/rules/game-grid";
import type { LightSource, SceneLighting } from "@/rules/game-lighting";
import type { TokenPosition } from "@/rules/game-map";
import type { WallLine } from "@/rules/game-walls";
import type { TerrainItem } from "@/rules/map-terrain";
import type { TerrainPaint, UnderlayAudience, WorldDocument, WorldMaterial } from "../nodes";

/// Усе, що береться з 2D-сцени. Частки ширини й висоти мапи тут ще не метри.
export type FlatScene = {
  walls: WallLine[];
  terrain: TerrainItem[];
  lights: (LightSource & { isOn: boolean })[];
  grid: SceneGrid | null;
  lighting: SceneLighting;
  hasFog: boolean;
  weather: string;
  heroes: TokenPosition[];
  objects: number;
  creatures: number;
  drawings: number;
  floors: number;
};

export const FLAT_PLACES = ["dungeon", "cave", "building", "outdoors"] as const;
export type FlatPlace = (typeof FLAT_PLACES)[number];

/// widthFeet потрібна лише мапі без придатної сітки. aspect — ширина картинки, поділена на висоту.
export type FlatChoice = {
  place: FlatPlace;
  height: number;
  thickness: number;
  material: WorldMaterial;
  ground: TerrainPaint;
  widthFeet: number | null;
  aspect: number;
  shownTo: UnderlayAudience;
};

export type FlatResult = { world: WorldDocument; leftovers: string[] };
