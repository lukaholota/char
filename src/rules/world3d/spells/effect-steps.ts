/// Складники показу: з них збирається кожне заклинання, тож нове описують даними, а не кодом.
/// Час у мс. start — замах, flight — зліт снаряда, impact — дотик; за кілька цілей дотик у кожної свій.
type Moment = { from: "start" | "flight" | "impact"; at: number; lasts: number };
type Place = { place: "hand" | "source" | "center" | "targets" };
/// Крок лише для влучання, лише для промаху або для обох.
type Condition = { when?: "hit" | "miss" };

export type GatherStep = Moment & Condition & { kind: "gather"; size: number; motes: number; swirl: number };
export type FlightStep = Condition & {
  kind: "flight"; from: "flight"; at: number;
  path: "straight" | "arc" | "wander"; head: "flame" | "dart" | "void" | "shaft"; width: number; tailMs: number;
  metersPerSecond: number; minMs: number; maxMs: number; gapMs: number;
  /// Кожен кубик кидка — окремий снаряд у ту саму ціль.
  isPerDie?: boolean;
};
export type BeamStep = Moment & Condition & { kind: "beam"; path: "jagged" | "woven"; along: "volume" | "targets"; width: number; branches: number };
export type CloudLook = "fire" | "frost" | "mist" | "glow" | "murk" | "jet" | "pillar" | "blaze";
/// meters: null — точно межі обʼєму правила.
export type CloudStep = Moment & Condition & Place & { kind: "cloud"; look: CloudLook; meters: number | null; opensMs: number; swirl: number; strength: number };
/// opensMs — частинки їдуть на хребті хвилі, що за цей час доходить до межі зони.
export type SparksStep = Moment & Condition & Place & { kind: "sparks"; form: "ball" | "cone" | "rise" | "fan" | "swirl" | "inward"; opensMs?: number; amount: number; speed: number; pull: number; size: number; tint: "core" | "body" | "edge" };
export type CrystalsStep = Moment & Condition & { kind: "crystals"; opensMs: number; amount: number; size: number };
export type WashStep = Moment & Condition & Place & { kind: "wash"; look: "scorch" | "frost" | "light" | "ring" | "roots" | "slick"; meters: number | null; opensMs?: number };
export type FlashStep = Moment & Condition & Place & { kind: "flash"; strength: number; meters: number };
export type VortexStep = Moment & Condition & { kind: "vortex"; place: "source" | "center" | "targets"; turn: 1 | -1 };
/// isWhole — цілий кокон навколо тіла, інакше грань між заклиначем і нападником.
export type FacetStep = Moment & { kind: "facet"; size: number; isWhole?: boolean };
export type WeaveStep = Moment & { kind: "weave" };
export type SeamStep = Moment & { kind: "seam" };
export type SpiritsStep = Moment & { kind: "spirits"; count: number; isFell?: boolean };
export type VeilStep = Moment & { kind: "veil" };
/// Слід дотику: розтин, наскрізний укол, поштовх навсібіч, іскра на підставленому залізі, розряди по тілу, стовп світла згори, промені сонця над головою.
export type SlashStep = Moment & Condition & { kind: "slash"; form: "cut" | "thrust" | "blow" | "parry" | "arcs" | "shaft" | "sun"; size: number };
/// wrap — кола обіймають тіло, crown — вінець над головою, sigil — печать на землі. corners 0 — коло.
export type CirclesStep = Moment & Condition & Place & { kind: "circles"; form: "wrap" | "crown" | "sigil" | "palm"; radius: number; corners: number; count: number };
/// Павутина, лози чи колючки в межах зони.
export type StrandsStep = Moment & { kind: "strands"; place: "center"; form: "web" | "vines" | "thorns"; amount: number; width: number };
export type SyllablesStep = Moment & Condition & { kind: "syllables"; count: number };

export type EffectStep = GatherStep | FlightStep | BeamStep | CloudStep | SparksStep | CrystalsStep | WashStep | FlashStep | VortexStep | FacetStep | WeaveStep | SeamStep | SpiritsStep | VeilStep | SlashStep | SyllablesStep | CirclesStep | StrandsStep;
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
