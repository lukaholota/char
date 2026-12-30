import type { CaveGlow } from "@/rules/world3d/edit/cave-lights";
import { createStore, type StoreApi } from "zustand";
import type { HALL } from "@/rules/world3d/edit/furnish-hall";
import type { HOMESTEAD } from "@/rules/world3d/edit/homestead";
import type { VignetteId } from "@/rules/world3d/edit/vignette-sets";
import { NATURAL_DENSITY, type BlockNode, type BridgeNode, type LightNode, type RoofNode, type StairsNode, type TerrainPaint, type WallNode, type WaterNode, type WorldDocument, type WorldMaterial, type WorldNode, type ZoneNode } from "@/rules/world3d/nodes";
import type { WorldProblem } from "@/rules/world3d/inspect";
import type { PropModel } from "@/rules/world3d/props";
import type { OpeningPreset } from "@/rules/world3d/edit/openings";
import type { GrowthChoice, GrowthMask } from "@/rules/world3d/edit/growth";
import type { TurnAxis } from "@/rules/world3d/edit/slope";
import type { SculptMode } from "@/rules/world3d/edit/terrain-brush";
import type { DraftStatus } from "./draft-sync";
import type { Removal } from "./editor-removal";
import type { ViewMode } from "./scene-view";
import type { Vec3Mm } from "@/rules/world3d/units";

export const TOOL_IDS = [
  "select", "room", "wall", "opening", "roof", "building", "slab", "stairs", "bridge", "block",
  "terrain", "paint", "water", "cut", "cave", "plants", "prop", "light", "zone", "stamp", "measure",
] as const;
export type ToolId = (typeof TOOL_IDS)[number];

export type ToolOptions = {
  /// turnAxis — навколо чого крутять ручка, кнопки й R; isLocal — рух уздовж осей самого обʼєкта, а не світу.
  select: { isAdding: boolean; isFraming: boolean; turnAxis: TurnAxis; isLocal: boolean };
  room: { shape: "rect" | "free"; floor: WorldMaterial | "none"; name: string; isLevelled: boolean };
  wall: { height: number; thickness: number; material: WorldMaterial; trim: NonNullable<WallNode["trim"]>; top: NonNullable<WallNode["top"]>; bulge: number };
  opening: { preset: OpeningPreset };
  /// Форма, покрівля й розміри даху лежать у building: інструмент той самий.
  roof: Record<never, never>;
  building: { group: string | null; floor: WorldMaterial; roof: RoofNode["shape"]; isRoofPicked: boolean; roofMaterial: WorldMaterial; rise: number; overhang: number; depth: number };
  slab: { mode: "slab" | "round" | "hole"; material: WorldMaterial; thickness: number };
  stairs: { kind: "stairs" | "slope" | "ladder"; width: number; turn: StairsNode["turn"]; material: WorldMaterial; hasRail: boolean };
  bridge: { style: BridgeNode["style"]; width: number; rise: number };
  block: { shape: BlockNode["shape"]; material: WorldMaterial; height: number };
  /// level — точна висота для «Вирівняти»; null — висота місця, з якого почато мазок.
  terrain: { mode: SculptMode | "slope"; radius: number; hardness: number; strength: number; level: number | null; peak: number };
  paint: { paint: TerrainPaint; radius: number };
  /// swing — на скільки річка відходить убік від проведеної смуги.
  water: { style: WaterNode["style"]; depth: number; isDug: boolean; bank: number; swing: number };
  cut: { depth: number };
  cave: { mode: "hall" | "passage"; width: number; floor: number; paint: TerrainPaint; light: CaveGlow };
  /// grow міняє низову рослинність самої землі, plant і erase ставлять і прибирають окремі дерева. growth.density: 0 — без рослин, 4 — природна.
  plants: { mode: "grow" | "plant" | "erase"; radius: number; growth: { biome: GrowthChoice; density: number; mask: GrowthMask; hasGround: boolean }; models: PropModel[]; density: number; seed: number };
  prop: { model: PropModel; scale: number; tint: number | null };
  light: { style: LightNode["style"]; color: number; power: number; reach: number };
  /// scene — куди веде «Вихід у сцену».
  zone: { use: ZoneNode["use"]; height: number; name: string; scene: number | null };
  /// vignette складається наново щоразу, тож її вузлів тут немає; seed росте з кожною поставленою.
  stamp: { nodes: readonly WorldNode[]; name: string; vignette: VignetteId | typeof HOMESTEAD | typeof HALL | null; seed: number };
  measure: { mode: "ruler" | "route"; body: "SMALL" | "MEDIUM" | "LARGE" | "HUGE" };
};

export const DEFAULT_OPTIONS: ToolOptions = {
  select: { isAdding: false, isFraming: false, turnAxis: "y", isLocal: false },
  room: { shape: "rect", floor: "planks", name: "", isLevelled: true },
  wall: { height: 3048, thickness: 305, material: "plaster", trim: "timber", top: "flat", bulge: 0 },
  opening: { preset: "door" },
  roof: {},
  building: { group: null, floor: "planks", roof: "gable", isRoofPicked: false, roofMaterial: "shingle", rise: 2743, overhang: 610, depth: 3048 },
  slab: { mode: "slab", material: "planks", thickness: 240 },
  stairs: { kind: "stairs", width: 1219, turn: "none", material: "timber", hasRail: true },
  bridge: { style: "planks", width: 1829, rise: 0 },
  block: { shape: "box", material: "ashlar", height: 1524 },
  terrain: { mode: "raise", radius: 3048, hardness: 0.35, strength: 0.4, level: null, peak: 9144 },
  paint: { paint: "earth", radius: 1524 },
  water: { style: "still", depth: 1524, isDug: true, bank: 152, swing: 0 },
  cut: { depth: 3048 },
  cave: { mode: "hall", width: 3048, floor: 0, paint: "rock", light: "crystals" },
  plants: { mode: "grow", radius: 4572, growth: { biome: "meadow", density: NATURAL_DENSITY, mask: "all", hasGround: true }, models: ["oak", "birch", "bush"], density: 6, seed: 1 },
  prop: { model: "table", scale: 1, tint: null },
  light: { style: "lantern", color: 0xffb765, power: 60, reach: 9144 },
  zone: { use: "entrance", height: 3048, name: "", scene: null },
  stamp: { nodes: [], name: "", vignette: null, seed: 0 },
  measure: { mode: "ruler", body: "MEDIUM" },
};

export type EditorPanel = "tool" | "tree" | "world" | "publish" | "conflicts";
export type Lookout = { at: Vec3Mm | null; size: "SMALL" | "MEDIUM" | "LARGE" | "HUGE"; darkvision: number };
export type Notice = { text: string; isError: boolean };

export type EditorState = DraftStatus & {
  /// left — що було вибране, коли майстер узяв інший інструмент: сам вибір тоді знімається.
  document: WorldDocument; tool: ToolId; options: ToolOptions; selection: readonly string[]; left: readonly string[]; openingId: string | null;
  /// Щойно поставлене: його майже завжди хочуть одразу назвати, підняти чи перефарбувати.
  placed: readonly string[];
  /// auto — поверхня під курсором; інакше id рівня, на підлозі якого стоїть нове.
  workLevel: string; stepFeet: number; yawStep: number;
  /// isAlongSlope — предмет сам лягає за нахилом поверхні; isFree — те саме, що затиснутий Alt, для дотику.
  isAlongSlope: boolean; isFree: boolean;
  /// Сховане лише на цьому екрані: на сервер і гравцям не йде.
  hidden: ReadonlySet<string>;
  /// «Показати лише» памʼятає зайве, а не потрібне: щойно поставлене видно одразу.
  isolation: { name: string; outside: ReadonlySet<string> } | null;
  /// Дахи: null — вирішує інструмент.
  roofs: boolean | null;
  removal: Removal | null;
  /// Режим перегляду й уявний глядач для «Видимості»: лише на цьому екрані.
  viewMode: ViewMode | null; lookout: Lookout;
  undo: string | null; redo: string | null; panel: EditorPanel | null; hint: string; notice: Notice | null; reading: string | null;
  /// Де саме торкнулися вибраної стіни: там стане отвір.
  touched: { id: string; point: Vec3Mm } | null;
  /// Чи є що довершувати кнопкою «Готово»: дотиком подвійного кліку не зробиш.
  canFinish: boolean; isRehearsing: boolean; isSampling: boolean; isLinking: boolean; isLooking: boolean; problems: readonly WorldProblem[] | null;
};
export type EditorStore = StoreApi<EditorState>;

export const createEditorStore = (document: WorldDocument, status: DraftStatus): EditorStore =>
  createStore<EditorState>(() => ({
    ...status, document, tool: "select", options: DEFAULT_OPTIONS, selection: [], left: [], openingId: null, placed: [], workLevel: "auto", stepFeet: 2.5, yawStep: 15, isAlongSlope: false, isFree: false, hidden: new Set<string>(), isolation: null, roofs: null, removal: null, viewMode: null, lookout: { at: null, size: "MEDIUM", darkvision: 0 },
    undo: null, redo: null, panel: "tool", hint: "", notice: null, reading: null, touched: null, canFinish: false, isRehearsing: false, isSampling: false, isLinking: false, isLooking: false, problems: null,
  }));
