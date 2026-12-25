import type { Vec3Mm } from "./units";

export const WORLD_SCHEMA_VERSION = 1;
export const WORLD_LIMITS = { nodes: 4000, openings: 12, holes: 12, reachMm: 512_000, heightMm: 120_000, terrainSide: 65, levels: 20, name: 80, actors: 120 } as const;

export const WORLD_MATERIALS = [
  "fieldstone", "ashlar", "cobble", "slate", "brick", "plaster", "timber", "planks", "darkwood", "shingle", "thatch", "iron", "copper",
  "grass", "meadow", "earth", "mud", "gravel", "sand", "rock", "snow", "ice", "moss", "autumn", "salt", "crystal", "glass", "cloth", "bone", "ash",
] as const;
export type WorldMaterial = (typeof WORLD_MATERIALS)[number];

export const TERRAIN_PAINTS = ["grass", "meadow", "earth", "mud", "gravel", "sand", "rock", "snow", "moss", "autumn", "salt", "cobble", "ash", "ice"] as const satisfies readonly WorldMaterial[];
export type TerrainPaint = (typeof TERRAIN_PAINTS)[number];
export const DIFFICULT_PAINTS: readonly TerrainPaint[] = ["mud", "snow"];

type NodeBase = {
  id: string;
  at: Vec3Mm;
  yaw: number;
  name?: string;
  group?: string;
  level?: string;
  isSecret?: true;
  isLocked?: true;
};

/// fall — вертикальна завіса водоспаду: у ній не плавають.
export const WATER_STYLES = ["river", "still", "marsh", "lava", "fall"] as const;
export type WaterStyle = (typeof WATER_STYLES)[number];

export type OpeningKind = "door" | "window" | "arch";
/// Секретні двері гравець бачить суцільною стіною, доки їх не відчинять.
export type WallOpening = { id: string; kind: OpeningKind; at: number; width: number; height: number; sill: number; isOpen?: true; isBarred?: true; isSecret?: true };
export type RectHole = { x: number; z: number; w: number; d: number };

/// Низова рослинність по клітинках, у тому самому порядку, що paint: код біому («.» — рослини за покриттям) і густота 0–8, де 4 — природна.
export type TerrainGrowth = { seed: number; biomes: string; density: string };
export type TerrainNode = NodeBase & { kind: "terrain"; cell: number; columns: number; rows: number; heights: number[]; paint: string; growth?: TerrainGrowth };
export type CutNode = NodeBase & { kind: "cut"; size: Vec3Mm };
export type WaterNode = NodeBase & { kind: "water"; size: Vec3Mm; style: WaterStyle };
export type SlabNode = NodeBase & { kind: "slab"; size: Vec3Mm; material: WorldMaterial; holes: RectHole[]; isRound?: true };
/// top "rail" — балюстрада: тіло не пускає, погляд і заклинання пускає. gable — висота фронтону над стіною.
export type WallNode = NodeBase & { kind: "wall"; size: Vec3Mm; material: WorldMaterial; openings: WallOpening[]; trim?: "timber" | "stone" | "none"; top?: "flat" | "crenels" | "rail"; gable?: number };
export type StairsNode = NodeBase & { kind: "stairs"; size: Vec3Mm; material: WorldMaterial; turn: "none" | "left" | "right"; isSolid?: true; rail?: true };
export type LadderNode = NodeBase & { kind: "ladder"; size: Vec3Mm; material: WorldMaterial };
export type RoofNode = NodeBase & { kind: "roof"; size: Vec3Mm; material: WorldMaterial; shape: "gable" | "hip" | "shed" | "vault" };
/// drop — наскільки дальній кінець вищий за ближній.
export type BridgeNode = NodeBase & { kind: "bridge"; size: Vec3Mm; style: "stone" | "planks" | "rope"; rise: number; drop?: number };
export type BlockNode = NodeBase & { kind: "block"; size: Vec3Mm; material: WorldMaterial; shape: "box" | "round" | "rock" | "wedge" | "cone" };
export type HatchNode = NodeBase & { kind: "hatch"; size: Vec3Mm; material: WorldMaterial; isOpen?: true; isBarred?: true };
export type PropNode = NodeBase & { kind: "prop"; model: string; scale: number; tint?: number };
export type LightNode = NodeBase & { kind: "light"; style: LightStyle; color: number; power: number; reach: number; isOff?: true };
export type ZoneNode = NodeBase & { kind: "zone"; size: Vec3Mm; use: ZoneUse };
export type AssetNode = NodeBase & { kind: "asset"; assetId: number; version: number; size: Vec3Mm; scale: number; isPassable?: true };

export const LIGHT_STYLES = ["lantern", "torch", "candle", "hearth", "crystal", "bare"] as const;
export type LightStyle = (typeof LIGHT_STYLES)[number];
export const ZONE_USES = ["entrance", "interior", "difficult", "echo", "danger", "note"] as const;
export type ZoneUse = (typeof ZONE_USES)[number];

export type WorldNode =
  | TerrainNode | CutNode | WaterNode | SlabNode | WallNode | StairsNode | LadderNode | RoofNode | BridgeNode | BlockNode | HatchNode | PropNode | LightNode | ZoneNode | AssetNode;
export type WorldNodeKind = WorldNode["kind"];

export type WorldLevel = { id: string; name: string; fromMm: number; toMm: number };
export const WEATHERS = ["clear", "rain", "snow", "fog", "ash"] as const;
export type WorldWeather = (typeof WEATHERS)[number];
export const WORLD_SIGHTS = ["open", "heroes"] as const;
export type WorldSight = (typeof WORLD_SIGHTS)[number];
/// hour — година доби 0–24: від неї рахуються сонце, небо й тон світла.
/// sight "heroes" — гравець бачить лише те, що видно його героям; без поля світ відкритий усім.
export type WorldSettings = { hour: number; weather: WorldWeather; windPercent: number; isUnderground: boolean; levels: WorldLevel[]; ground: TerrainPaint; sight?: WorldSight };
export const DEFAULT_WORLD_SETTINGS: WorldSettings = { hour: 18.2, weather: "clear", windPercent: 30, isUnderground: false, levels: [], ground: "grass" };

export type WorldDocument = { settings: WorldSettings; nodes: WorldNode[] };

/// Стан партії окремо від будівлі: ключ — `${nodeId}` люка чи `${nodeId}:${openingId}` дверей.
export type WorldRuntime = { openings: Record<string, "open" | "closed" | "barred">; lights: Record<string, "on" | "off">; revealed: string[] };
export const EMPTY_RUNTIME: WorldRuntime = { openings: {}, lights: {}, revealed: [] };

export const buildOpeningKey = (nodeId: string, openingId: string) => `${nodeId}:${openingId}`;

export function isOpeningPassable(node: { id: string }, opening: WallOpening, runtime: WorldRuntime): boolean {
  if (opening.kind === "arch") return true;
  const state = runtime.openings[buildOpeningKey(node.id, opening.id)];
  return state ? state === "open" : opening.isOpen === true;
}

export const isHatchOpen = (node: HatchNode, runtime: WorldRuntime) => (runtime.openings[node.id] ? runtime.openings[node.id] === "open" : node.isOpen === true);
export const isLightOn = (node: LightNode, runtime: WorldRuntime) => (runtime.lights[node.id] ? runtime.lights[node.id] === "on" : node.isOff !== true);

export const PAINT_CODES = "abcdefghijklmnopqrstuvwxyz";
export const findPaintCode = (paint: TerrainPaint) => PAINT_CODES[TERRAIN_PAINTS.indexOf(paint)];
export const findPaint = (code: string): TerrainPaint => TERRAIN_PAINTS[PAINT_CODES.indexOf(code)] ?? "grass";

export const BIOMES = ["meadow", "forest", "shore", "marsh", "autumn", "rocky"] as const;
export type Biome = (typeof BIOMES)[number];
export const BIOME_CODES = `.${PAINT_CODES.slice(0, BIOMES.length)}`;
export const DENSITY_CODES = "012345678";
export const NATURAL_DENSITY = 4;
export const GROWTH_SEED_LIMIT = 99_999;
export const findBiomeCode = (biome: Biome | null) => BIOME_CODES[biome ? BIOMES.indexOf(biome) + 1 : 0];

/// share — множник природної густоти, 0–2. Без growth земля родить те, що каже покриття.
export function findGrowth({ growth }: Pick<TerrainNode, "growth">, cellIndex: number): { biome: Biome | null; share: number } {
  if (!growth) return { biome: null, share: 1 };
  return { biome: BIOMES[BIOME_CODES.indexOf(growth.biomes[cellIndex]) - 1] ?? null, share: Number(growth.density[cellIndex]) / NATURAL_DENSITY };
}
