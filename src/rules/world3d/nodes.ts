import type { RuleConditionKey } from "@/rules/token-conditions";
import type { AmbientSoundKey, OwnSoundKey } from "@/rules/game-atmosphere";
import type { AbilityKey, DamageTypeKey } from "@/rules/types";
import type { FlatSource } from "./flat-scene/scene";
import type { Vec3Mm } from "./units";

/// Живе тут, а не в solids: hollow читає її під час завантаження модуля, а через solids виходить коло імпортів.
export const TERRAIN_THICKNESS = 600;
export const WORLD_LIMITS = { nodes: 4000, openings: 12, holes: 12, pulls: 12, reachMm: 512_000, heightMm: 120_000, terrainSide: 65, levels: 20, name: 80, actors: 120, underlay: { sideMm: { min: 1_000, max: 512_000 }, reachMm: 512_000, y: { min: -20_000, max: 60_000 } } } as const;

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
export const WATER_STYLES = ["river", "still", "marsh", "lava", "acid", "fall"] as const;
export type WaterStyle = (typeof WATER_STYLES)[number];
/// Рідини, що шкодять тому, хто в них ступає.
export type Hazard = Extract<WaterStyle, "lava" | "acid">;
export const findHazard = (style: WaterStyle): Hazard | null => (style === "lava" || style === "acid" ? style : null);

export type OpeningKind = "door" | "window" | "arch";
/// Секретні двері гравець бачить суцільною стіною, доки їх не відчинять.
/// Штора буває лише на вікні: закриває погляд, не прохід. isCurtained — запнута від початку.
export type WallOpening = { id: string; kind: OpeningKind; at: number; width: number; height: number; sill: number; isOpen?: true; isBarred?: true; isSecret?: true; hasCurtain?: true; isCurtained?: true } & DoorLeaves;
/// Без цих полів двері самі обирають вільне місце. left — петлі на −X стіни, якщо дивитися вздовж її −Z; out — від кімнати. Дві стулки висять з обох боків, тож hinge їм не потрібен.
export type DoorLeaves = { hinge?: "left" | "right"; swing?: "in" | "out"; leaves?: 1 | 2 };
export type RectHole = { x: number; z: number; w: number; d: number };

/// Низова рослинність по клітинках, у тому самому порядку, що paint: код біому («.» — рослини за покриттям) і густота 0–8, де 4 — природна.
export type TerrainGrowth = { seed: number; biomes: string; density: string };
export type TerrainNode = NodeBase & { kind: "terrain"; cell: number; columns: number; rows: number; heights: number[]; paint: string; growth?: TerrainGrowth };
/// Печера під горою: висоти — її підлога й стіни в тій самій сітці, що й земля над нею.
export type HollowNode = Omit<TerrainNode, "kind" | "growth"> & { kind: "hollow" };

export const isLand = (node: { kind: string }) => node.kind === "terrain" || node.kind === "hollow";
export type CutNode = NodeBase & { kind: "cut"; size: Vec3Mm };
export type WaterNode = NodeBase & { kind: "water"; size: Vec3Mm; style: WaterStyle };
export type SlabNode = NodeBase & { kind: "slab"; size: Vec3Mm; material: WorldMaterial; holes: RectHole[]; isRound?: true };
/// top "rail" — балюстрада: тіло не пускає, погляд і заклинання пускає. gable — висота фронтону над стіною.
export type WallNode = NodeBase & { kind: "wall"; size: Vec3Mm; material: WorldMaterial; openings: WallOpening[]; trim?: "timber" | "stone" | "none"; top?: "flat" | "crenels" | "rail" | "broken"; gable?: number };
export const STAIR_TURNS = ["none", "left", "right", "spiralLeft", "spiralRight"] as const;
/// У гвинта size[0] = size[2] — діаметр, at — центр унизу, yaw — напрям першої сходинки; оберти рахуються з висоти.
export type StairsNode = NodeBase & { kind: "stairs"; size: Vec3Mm; material: WorldMaterial; turn: (typeof STAIR_TURNS)[number]; isSolid?: true; rail?: true };
export type LadderNode = NodeBase & { kind: "ladder"; size: Vec3Mm; material: WorldMaterial };
export type RoofNode = NodeBase & { kind: "roof"; size: Vec3Mm; material: WorldMaterial; shape: "gable" | "hip" | "shed" | "vault" };
/// drop — наскільки дальній кінець вищий за ближній.
export type BridgeNode = NodeBase & { kind: "bridge"; size: Vec3Mm; style: "stone" | "planks" | "rope"; rise: number; drop?: number };
/// Предмет із 2D-мапи: верх короба малюється картинкою, боки — тоном її краю.
export const BLOCK_PICTURE = /^(library\/objects\/[a-z0-9-]{1,80}|token-images\/\d{1,12}\/[a-z0-9-]{1,64}(\.(webm|mp4))?)$/i;
/// Видима частина картинки без прозорих полів: ліво, верх, ширина, висота в тисячних частках полотна.
export type PictureFrame = [left: number, top: number, width: number, height: number];
/// isSeeThrough — ґрати, шибениця, крона: погляд минає за будь-якої висоти, а рух, удар і світло спиняються.
export type BlockNode = NodeBase & { kind: "block"; size: Vec3Mm; material: WorldMaterial; shape: "box" | "round" | "rock" | "wedge" | "cone"; picture?: string; pictureFrame?: PictureFrame; isSeeThrough?: true };
export type HatchNode = NodeBase & { kind: "hatch"; size: Vec3Mm; material: WorldMaterial; isOpen?: true; isBarred?: true };
/// pulls — важіль: ключі отворів, люків і ламп, які він перемикає разом. Гравцеві доходить порожній перелік.
/// Градуси навколо власних осей X і Z. Вертикальний предмет поля не має.
export type PropTilt = { pitch: number; roll: number };
/// stretch — розтяг уздовж власних осей X і Z понад scale: річ із 2D-мапи буває довша чи вужча за модель.
export type PropNode = NodeBase & { kind: "prop"; model: string; scale: number; stretch?: [x: number, z: number]; tint?: number; pulls?: string[]; tilt?: PropTilt };
export type LightNode = NodeBase & { kind: "light"; style: LightStyle; color: number; power: number; reach: number; isOff?: true };
export type ZoneNode = NodeBase & { kind: "zone"; size: Vec3Mm; use: ZoneUse; target?: ZoneTarget; trap?: ZoneTrap; sound?: ZoneSound };
export type AssetNode = NodeBase & { kind: "asset"; assetId: number; version: number; size: Vec3Mm; scale: number; isPassable?: true };

export const LIGHT_STYLES = ["lantern", "torch", "candle", "hearth", "crystal", "bare"] as const;
export type LightStyle = (typeof LIGHT_STYLES)[number];
/// portal веде в обидва боки, descent лише до цілі, exit — прохання перейти в іншу сцену, trap спиняє рух на своїй межі.
export const ZONE_USES = ["entrance", "interior", "difficult", "echo", "danger", "note", "portal", "descent", "exit", "trap", "sound"] as const;
export type ZoneUse = (typeof ZONE_USES)[number];
/// Портал і спуск ведуть у зону цього світу, вихід — у сцену кампанії.
export type ZoneTarget = { zone: string } | { scene: number };
export const TRAP_DIE_SIDES = [4, 6, 8, 10, 12, 20, 100] as const;
/// Числа задає майстер; усе, крім місця, необовʼязкове. Без isHalfOnSave вдалий ряткидок знімає всю шкоду.
export type ZoneTrap = { save?: AbilityKey; dc?: number; damage?: { count: number; sides: (typeof TRAP_DIE_SIDES)[number]; bonus?: number; type?: DamageTypeKey }; condition?: RuleConditionKey; isHalfOnSave?: true };
export const ZONE_SOUND_REACH_MM = 30_000;
/// volume — 0–100 посеред зони; reachMm — наскільки далеко за її краєм звук іще чутно.
export type ZoneSound = { key: AmbientSoundKey | OwnSoundKey; volume: number; reachMm: number };

export type WorldNode =
  | TerrainNode | HollowNode | CutNode | WaterNode | SlabNode | WallNode | StairsNode | LadderNode | RoofNode | BridgeNode | BlockNode | HatchNode | PropNode | LightNode | ZoneNode | AssetNode;
export type WorldNodeKind = WorldNode["kind"];

export type WorldLevel = { id: string; name: string; fromMm: number; toMm: number };
export const WEATHERS = ["clear", "rain", "snow", "fog", "ash"] as const;
export type WorldWeather = (typeof WEATHERS)[number];
export const WORLD_SIGHTS = ["open", "heroes"] as const;
export type WorldSight = (typeof WORLD_SIGHTS)[number];
/// Кому видно картинку мапи на землі: на ній бувають потаємні кімнати.
/// seen — гравцеві лише те, що бачили його герої: решту сервер не віддає.
export const UNDERLAY_AUDIENCES = ["seen", "all", "gm", "none"] as const;
export type UnderlayAudience = (typeof UNDERLAY_AUDIENCES)[number];
/// Картинка сцени лежить на землі без повороту: верх — менша z. size — ширина й глибина, center — x і z середини, усе цілі мм.
export type WorldUnderlay = { size: [number, number]; center: [number, number]; y: number; shownTo: UnderlayAudience };
/// hour — година доби 0–24: від неї рахуються сонце, небо й тон світла.
/// sight "heroes" — гравець бачить лише те, що видно його героям; без поля світ відкритий усім.
export type WorldSettings = { hour: number; weather: WorldWeather; windPercent: number; isUnderground: boolean; levels: WorldLevel[]; ground: TerrainPaint; sight?: WorldSight; underlay?: WorldUnderlay; source?: FlatSource };
export const DEFAULT_WORLD_SETTINGS: WorldSettings = { hour: 18.2, weather: "clear", windPercent: 30, isUnderground: false, levels: [], ground: "grass" };

export type WorldDocument = { settings: WorldSettings; nodes: WorldNode[] };

/// Стан партії окремо від будівлі: ключ — `${nodeId}` люка чи `${nodeId}:${openingId}` дверей.
/// Пастка без запису заряджена. waiting — хтось у неї ступив і майстер вирішує; sprung видно гравцям; missed — не спрацювала, лишилась таємною.
/// actors — усі, хто в неї ступив, доки майстер вирішує; callId — ключ кидків цієї картки: повтор другої шкоди не дає.
export type TrapState = { state: "waiting" | "sprung" | "missed"; actors?: string[]; callId?: string };
/// requests — прохання про перехід: ключ учасника → зона виходу. barred — засуви, які відсунув важіль: зачиняючи, він їх повертає.
/// hidden — групи й окремі вузли, які майстер сховав під час гри: доки вони тут, у світі їх немає. liveSpan — версії поспіль, що зʼявилися правками під час гри, а не публікацією.
export type WorldRuntime = {
  openings: Record<string, "open" | "closed" | "barred">; lights: Record<string, "on" | "off">; revealed: string[];
  curtains?: Record<string, "open" | "drawn">; traps?: Record<string, TrapState>; requests?: Record<string, string>; barred?: string[];
  hidden?: { groups: string[]; nodes: string[] }; liveSpan?: { from: number; to: number };
  /// Година й погода, які майстер виставив за столом; без них — ті, що у світі з редактора.
  hour?: number;
  weather?: WorldWeather;
};
export const EMPTY_RUNTIME: WorldRuntime = { openings: {}, lights: {}, revealed: [] };
export const findLitSettings = (settings: WorldSettings, { hour, weather }: WorldRuntime): WorldSettings => ({ ...settings, ...(hour === undefined ? {} : { hour }), ...(weather === undefined ? {} : { weather }) });

export const buildOpeningKey = (nodeId: string, openingId: string) => `${nodeId}:${openingId}`;

export function isOpeningPassable(node: { id: string }, opening: WallOpening, runtime: WorldRuntime): boolean {
  if (opening.kind === "arch") return true;
  const state = runtime.openings[buildOpeningKey(node.id, opening.id)];
  return state ? state === "open" : opening.isOpen === true;
}

export function isCurtainDrawn(node: { id: string }, opening: WallOpening, runtime: WorldRuntime): boolean {
  if (opening.kind !== "window" || !opening.hasCurtain) return false;
  const state = runtime.curtains?.[buildOpeningKey(node.id, opening.id)];
  return state ? state === "drawn" : opening.isCurtained === true;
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
