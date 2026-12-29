import type { SceneGrid } from "@/rules/game-grid";
import type { ObjectAppearance } from "@/rules/game-objects";
import type { LightSource, SceneLighting } from "@/rules/game-lighting";
import type { TokenPosition } from "@/rules/game-map";
import type { WallLine } from "@/rules/game-walls";
import type { TerrainItem } from "@/rules/map-terrain";
import type { PictureFrame, TerrainPaint, UnderlayAudience, WorldDocument, WorldMaterial } from "../nodes";

/// Предмет чи картинка на мапі. art null — власна картинка майстра. floor null — головна мапа, інакше інший її поверх.
/// aspect — ширина всього полотна, поділена на висоту; widthCells в art — бібліотечний розмір, height — висота категорії в міліметрах, color — барва середини предмета, 0xRRGGBB. appearance — повзунки «Вигляду».
export type FlatObject = {
  id: number;
  imageKey: string; at: TokenPosition; widthCells: number; aspect: number; heightScale: number; rotation: number;
  name: string | null; isHidden: boolean; floor: number | null; heightFeet: number | null; appearance?: ObjectAppearance;
  art: { category: string; slug: string; widthCells: number; frame: PictureFrame; height: number; color: number } | null;
};

/// Усе, що береться з 2D-сцени. Частки ширини й висоти мапи тут ще не метри.
export type FlatScene = {
  walls: WallLine[];
  terrain: TerrainItem[];
  lights: (LightSource & { id: number; isOn: boolean })[];
  grid: SceneGrid | null;
  lighting: SceneLighting;
  hasFog: boolean;
  weather: string;
  heroes: TokenPosition[];
  /// У порядку малювання: пізніший лежить поверх ранішого.
  objects: FlatObject[];
  creatures: TokenPosition[];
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
  hasCeiling: boolean;
  /// Лише в кімнатах без лампи майстра.
  hasTorches: boolean;
};

/// Один вузол, що прийшов з 2D: його id, ключ речі на мапі (див. flat-source), відбиток вузла й відбиток самої речі на той час.
export type FlatTaken = [nodeId: string, key: string, print: string, rowPrint: string];
/// Звʼязок 3D-сцени з 2D: з неї майстер підтягує зміни. picture — ключ картинки мапи, size — розмір мапи в міліметрах.
export type FlatSource = { scene: number; choice: FlatChoice; picture: string; size: [number, number]; taken: FlatTaken[] };

/// ceilings — де на мапі кімнати з власною стелею, за порядком номерів у її назві; todos — що майстрові варто доробити в редакторі, leftovers — що лишилось тільки на мапі, things — чим стали предмети мапи.
export type FlatResult = { world: WorldDocument; size: [number, number]; taken: FlatTaken[]; ceilings: TokenPosition[]; todos: string[]; leftovers: string[]; things: { models: number; volumes: number; flats: number } };
