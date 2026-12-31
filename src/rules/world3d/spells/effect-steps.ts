import type { GlyphMotion, GlyphName } from "./glyphs";

/// Складники показу: з них збирається кожне заклинання, тож нове описують даними, а не кодом.
/// Час у мс. start — замах, flight — зліт снаряда, impact — дотик; за кілька цілей дотик у кожної свій.
type Moment = { from: "start" | "flight" | "impact"; at: number; lasts: number };
type Place = { place: "hand" | "source" | "center" | "targets" };
/// Крок лише для влучання, лише для промаху або для обох.
type Condition = { when?: "hit" | "miss" };

export type GatherStep = Moment & Condition & { kind: "gather"; size: number; motes: number; swirl: number };
export type FlightStep = Condition & {
  kind: "flight"; from: "flight"; at: number;
  path: "straight" | "arc" | "wander"; head: "flame" | "dart" | "void" | "shaft" | "orb"; width: number; tailMs: number;
  metersPerSecond: number; minMs: number; maxMs: number; gapMs: number;
  /// Кожен кубик кидка — окремий снаряд у ту саму ціль.
  isPerDie?: boolean;
  /// Річ, що летить: уламок, лист чи ніж.
  carries?: { chip: Chip; size: number };
};
export type BeamStep = Moment & Condition & { kind: "beam"; path: "jagged" | "woven" | "vine" | "void"; along: "volume" | "targets"; width: number; branches: number };
export type CloudLook = "fire" | "frost" | "mist" | "glow" | "murk" | "jet" | "pillar" | "blaze";
/// meters: null — точно межі обʼєму правила.
export type CloudStep = Moment & Condition & Place & { kind: "cloud"; look: CloudLook; meters: number | null; opensMs: number; swirl: number; strength: number; };
/// opensMs — частинки їдуть на хребті хвилі, що за цей час доходить до межі зони.
/// chip — не іскра, а непрозорий шматок речовини, що перевертається в польоті.
export type Chip = "card" | "leaf" | "petal" | "feather" | "blade" | "coin" | "grain" | "shard";
export type SparksStep = Moment & Condition & Place & { kind: "sparks"; form: "ball" | "cone" | "rise" | "fan" | "swirl" | "inward"; opensMs?: number; amount: number; speed: number; pull: number; size: number; tint: keyof EffectPalette; chip?: Chip };
/// З чого брили; без назви — лід.
export type CrystalMatter = "ice" | "stone" | "molten";
/// meters — гроно довкола цілі, а не по всій зоні; course path — хід по землі від заклинача, що кінчається гроном біля цілі.
/// breaks — наприкінці брили розлітаються на скалки, а не просто осідають.
export type CrystalsStep = Moment & Condition & { kind: "crystals"; opensMs: number; amount: number; size: number; meters?: number; course?: "path"; matter?: CrystalMatter; breaks?: boolean };
export type WashStep = Moment & Condition & Place & { kind: "wash"; look: "scorch" | "frost" | "light" | "ring" | "roots" | "slick" | "dust" | "blown" | "pool" | "maze" | "cracks"; meters: number | null; opensMs?: number };
export type FlashStep = Moment & Condition & Place & { kind: "flash"; strength: number; meters: number };
export type VortexStep = Moment & Condition & { kind: "vortex"; place: "source" | "center" | "targets"; turn: 1 | -1 };
/// isWhole — цілий кокон навколо тіла, інакше грань між заклиначем і нападником.
export type FacetStep = Moment & { kind: "facet"; size: number; isWhole?: boolean };
export type WeaveStep = Moment & { kind: "weave" };
export type SeamStep = Moment & { kind: "seam" };
export type SpiritsStep = Moment & { kind: "spirits"; count: number; isFell?: boolean };
/// coat — тіло лишається видним: на ньому жар розпеченого заліза або іній.
export type VeilStep = Moment & Condition & { kind: "veil"; coat?: "hot" | "rime" };
/// Слід дотику: розтин, наскрізний укол, поштовх навсібіч, іскра на підставленому залізі, розряди по тілу, стовп світла згори, промені сонця над головою.
export type SlashStep = Moment & Condition & { kind: "slash"; form: "cut" | "thrust" | "blow" | "parry" | "arcs" | "shaft" | "sun"; size: number };
/// wrap — кола обіймають тіло, crown — вінець над головою, sigil — печать на землі. corners 0 — коло.
export type CirclesStep = Moment & Condition & Place & { kind: "circles"; form: "wrap" | "crown" | "sigil" | "palm"; radius: number; corners: number; count: number; isRune?: boolean; breaksAt?: number };
/// Павутина, лози чи колючки в межах зони.
export type StrandsStep = Moment & { kind: "strands"; place: "center"; form: "web" | "vines" | "thorns"; amount: number; width: number };
/// Річ, намальована світлом: рука над місцем, клітка чи коробка навколо нього, годинник і око над головою, крила за спиною. size — у метрах.
/// Форма з glyphs.ts — плаский знак лицем до камери; лише для нього діють motion (типово rise) і stands (типово overhead; ground — горілиць на підлозі). shift зсуває намальоване лініями, але не руку, бочку й кинджали.
export type FigureStep = Moment & Condition & Place & { kind: "figure"; form: "hand" | "cage" | "box" | "hourglass" | "eye" | "wings" | "bones" | "glint" | "rays" | "nerves" | "barrel" | "daggers" | GlyphName; size: number; motion?: GlyphMotion; stands?: "overhead" | "face" | "chest" | "floor" | "ground"; shift?: readonly [side: number, ahead: number, up?: number]; tint?: keyof EffectPalette };
export type SyllablesStep = Moment & Condition & { kind: "syllables"; count: number };

/// Напівпрозора заповнена поверхня. upright — стоїть лицем до камери, а з bend (дуга в радіанах) огортає місце; dome — півкуля на всю зону; plate — лежить на землі, bend — висота валів.
/// count полотен стають по колу на відстані radius; turn — довертає все коло відносно камери; rise — низ над підлогою.
export type SurfaceStep = Moment & Condition & Place & {
  kind: "surface"; look: "weave" | "cloth" | "murk" | "rock" | "pane"; form: "upright" | "dome" | "plate"; motion: "fade" | "rise" | "fall" | "close" | "roll" | "sweep";
  width: number; height: number; count: number; radius: number; rise: number; turn: number; bend: number; opacity: number; tint: keyof EffectPalette; trim: keyof EffectPalette;
};
/// Довгі рвані розломи по землі: назустріч одне одному чи від осередку. meters — довжина кожного, ember — жар у глибині.
export type CrackStep = Moment & Condition & { kind: "crack"; course: "converge" | "outward"; ways: number; meters: number; width: number; ember: number };
/// Брили з неба: at — мить першого удару, далі через gapMs; meters — розкид довкола осередку, size — брила в метрах.
export type FallStep = Moment & Condition & { kind: "fall"; matter: "stone" | "molten"; rocks: number; meters: number; size: number; gapMs: number; fallMs: number };

export type EffectStep = SurfaceStep | CrackStep | FallStep | GatherStep | FlightStep | BeamStep | CloudStep | SparksStep | CrystalsStep | WashStep | FlashStep | VortexStep | FacetStep | WeaveStep | SeamStep | SpiritsStep | VeilStep | SlashStep | SyllablesStep | CirclesStep | StrandsStep | FigureStep;
export type EffectStepKind = EffectStep["kind"];

export type EffectPalette = { core: string; body: string; edge: string; dark: string };
export type EffectSound = { name: string; from: Moment["from"]; at: number; gain: number; place: "source" | "center" | "targets"; when?: "hit" | "miss" };
export type EffectRecipe = "projectile" | "beam" | "cone" | "burst" | "aura" | "touch" | "body" | "step" | "ward" | "interrupt" | "voice" | "strike" | "pillar" | "zone" | "boon" | "summon" | "curse" | "cast";

export type EffectPresentation = {
  recipe: EffectRecipe;
  palette: EffectPalette;
  /// Від початку жесту до сили, що зривається з руки.
  windupMs: number;
  steps: readonly EffectStep[];
  sounds: readonly EffectSound[];
  /// Частка частинок для слабкого пристрою.
  lightShare: number;
};
