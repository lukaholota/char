import type { Ruleset } from "@/rules/types";
import { DESTROYED_WATER, DRUID_SIGNS, ENRICHED_LAND, GUSTS, HARDENED_MUD, MOVED_EARTH, OVERGROWN_PLANTS, RESIZED, SHAPED_WATER, SMALL_WONDERS, SMOKE_OUT, TRIGGERED_SYMBOLS, WONDERS, type ChoiceStaging } from "./choice-stagings";
import type { EffectPalette, EffectPresentation, EffectStep, FigureStep, FlightStep } from "./effect-steps";
import type { SchoolLook } from "./school-casting";
import { isSpellChoice } from "./spell-choices";
import { overgrow, prop, puff, swarm, thread } from "./presentation-parts";
import { DAMAGE_LOOKS } from "./strike-presentations";
import type { ZoneLook } from "./zone-looks";

/// Що саме вибір змінює у вигляді; усе не назване лишається від самого закляття. staging — власні кроки замість спільних: тоді зі вбрання на них лягає лише palette.
export type ChoiceLook = Partial<SchoolLook> & {
  staging?: ChoiceStaging;
  damageType?: string;
  flight?: Partial<Omit<FlightStep, "kind" | "from" | "at" | "when">>;
  zone?: Partial<Pick<ZoneLook, "cloud" | "wash" | "strands">>;
  /// Духи темного бога: рогаті біси й женці.
  isFell?: boolean;
  figure?: FigureStep["form"];
  /// Кроки, які має лише цей вибір.
  adds?: readonly EffectStep[];
};

const paint = (core: string, body: string, edge: string, dark: string): EffectPalette => ({ core, body, edge, dark });
const PAINTS = {
  amber: paint("#fff6dc", "#ffc25a", "#d9822a", "#4a3012"), blue: paint("#e6f1ff", "#4f97ff", "#1f4fd6", "#0c1a44"),
  green: paint("#e6ffe4", "#52d86a", "#1c8a3e", "#0c3018"), red: paint("#ffe6e0", "#ff5747", "#b81c1c", "#3c0c0c"),
  violet: paint("#f6e8ff", "#b062ff", "#6a22c4", "#240c44"), air: paint("#f8fdff", "#c4d8e2", "#7b95a3", "#2f3b42"),
  water: paint("#effbff", "#5fb4dc", "#1f6a9c", "#0e2c3e"), ice: paint("#f6fcff", "#b4e2fa", "#5fb0e6", "#5d7c90"),
  stone: paint("#ece7de", "#a59c8e", "#6b6258", "#2b2723"), soil: paint("#ecd3a6", "#a1743f", "#5f4122", "#241709"),
  leaf: paint("#f1ffd4", "#8fcf5e", "#3f8a3a", "#152c14"), bloom: paint("#fff0f6", "#ff9ac0", "#c2558c", "#3a1730"),
  smoke: paint("#b9b4b0", "#6a6562", "#37332f", "#12100f"), flame: paint("#fff0c2", "#ff7a1c", "#c22a06", "#1b1512"),
  gold: paint("#fffdf0", "#ffe08a", "#e0a63a", "#6a542a"), shade: paint("#cbbfe0", "#5c4a7c", "#2a1c40", "#0a0612"),
  steel: paint("#ffffff", "#c9d4df", "#7c8a9a", "#262d36"), blood: paint("#ffd9d2", "#c23b3b", "#6e1414", "#260707"),
  thicket: paint("#dce8b0", "#64802f", "#34501f", "#101c0a"), tilth: paint("#fff3b8", "#6da838", "#f2b632", "#1c3a0c"),
  force: paint("#f4f6ff", "#a79bff", "#5b46d8", "#161233"), sick: paint("#f0f6b8", "#a9b03e", "#5d641c", "#23260c"),
  dream: paint("#f0eaff", "#9aa6f0", "#4e56b0", "#1a1c40"), gall: paint("#ffc8b8", "#5c1020", "#45081a", "#17030a"), pearl: paint("#ffffff", "#ece6da", "#b0a48c", "#3a352b"),
} as const;
const MOTIONS = {
  rise: { form: "rise", pull: -1, speed: 2.4 }, drift: { form: "rise", pull: -0.2, speed: 0.7 }, fall: { form: "ball", pull: 9, speed: 1.6 },
  out: { form: "ball", pull: 1, speed: 5 }, pull: { form: "inward", pull: 0, speed: 1.6 }, swirl: { form: "swirl", pull: -0.3, speed: 1.8 }, fan: { form: "fan", pull: 6, speed: 4 },
} as const;
const show = (tone: keyof typeof PAINTS, motion: keyof typeof MOTIONS, sound: string, more: ChoiceLook = {}): ChoiceLook => ({ palette: PAINTS[tone], ...MOTIONS[motion], sound, ...more });

/// Польоти й частинки різні й без кольору: вид шкоди має впізнати й той, хто кольорів не розрізняє.
const DAMAGE_TWISTS: Readonly<Record<string, ChoiceLook>> = {
  FIRE: { flight: { head: "flame", width: 0.2, tailMs: 420, metersPerSecond: 26 } },
  COLD: { flight: { head: "dart", width: 0.09, tailMs: 520, metersPerSecond: 44 } },
  LIGHTNING: { flight: { head: "dart", path: "wander", width: 0.05, tailMs: 240, metersPerSecond: 60 } },
  ACID: { flight: { head: "dart", path: "arc", width: 0.2, tailMs: 110, metersPerSecond: 15, maxMs: 700 } },
  POISON: { flight: { head: "void", path: "wander", width: 0.26, tailMs: 760, metersPerSecond: 13, maxMs: 750 } },
  THUNDER: { flight: { head: "dart", width: 0.26, tailMs: 130, metersPerSecond: 34 } },
  NECROTIC: { flight: { head: "void", width: 0.17, tailMs: 460, metersPerSecond: 22, maxMs: 600 } },
  RADIANT: { flight: { head: "dart", width: 0.13, tailMs: 620, metersPerSecond: 48 } },
  PSYCHIC: { form: "swirl", flight: { head: "void", path: "wander", width: 0.1, tailMs: 380, metersPerSecond: 24, maxMs: 600 } },
  FORCE: { flight: { head: "dart", width: 0.11, tailMs: 260, metersPerSecond: 40 } },
  SLASHING: { palette: PAINTS.steel, form: "swirl", pull: 0, speed: 3.4 },
  PIERCING: { palette: PAINTS.steel, form: "inward", pull: 0, speed: 3 },
  BLUDGEONING: { palette: PAINTS.stone },
};
const showDamage = (damageType: string): ChoiceLook => ({ ...DAMAGE_LOOKS[damageType], damageType, ...DAMAGE_TWISTS[damageType] });

const COLORS = Object.fromEntries((["amber", "blue", "green", "red", "violet"] as const).map((tone) => [tone, { palette: PAINTS[tone] }]));
const MIST = { cloud: { look: "mist", strength: 0.9 } } as const;
const VINES = { strands: { form: "vines", amount: 80, width: 0.06 }, wash: "roots" } as const;
const ELEMENTS: Record<string, ChoiceLook> = {
  air: show("air", "swirl", "mist-out", { cloud: "mist" }), earth: show("soil", "fall", "blunt-hit", { cloud: "mist" }),
  fire: show("flame", "rise", "fire-hit", { cloud: "fire" }), water: show("water", "fan", "mist-in", { cloud: "mist" }),
};
const SYMBOL_LOOKS: Record<string, ChoiceLook> = {
  death: show("smoke", "pull", "necrotic-hit", { cloud: "murk" }), discord: show("blood", "swirl", "psychic-hit"), fear: show("shade", "rise", "necrotic-hit", { cloud: "murk" }),
  hopelessness: show("dream", "fall", "veil-fall", { cloud: "murk" }), insanity: show("shade", "swirl", "psychic-hit"), pain: show("gall", "pull", "blade-hit"),
  sleep: show("dream", "drift", "heal-breath", { cloud: "mist" }), stunning: show("stone", "out", "heavy-thump"),
};
const SYMBOLS = Object.fromEntries(Object.entries(SYMBOL_LOOKS).map(([choice, look]) => [choice, { ...look, staging: TRIGGERED_SYMBOLS[choice] }]));

const stageEach = (looks: Readonly<Record<string, ChoiceLook>>, stagings: Readonly<Record<string, ChoiceStaging>>) =>
  Object.fromEntries(Object.entries(looks).map(([choice, look]) => [choice, { ...look, staging: stagings[choice] }]));

const LOOKS: Readonly<Record<string, Readonly<Record<string, ChoiceLook>>>> = {
  /// Звичні «Духи захисники» й «Подих дракона» і так сяйні та вогняні.
  "chromatic-orb": Object.fromEntries(["ACID", "COLD", "FIRE", "LIGHTNING", "POISON", "THUNDER"].map((type) => [type, { ...showDamage(type), flight: { ...DAMAGE_TWISTS[type].flight, head: "orb", width: 0.2 } }])),
  "spirit-guardians": { RADIANT: {}, NECROTIC: { ...showDamage("NECROTIC"), isFell: true } },
  "dragons-breath": { FIRE: { damageType: "FIRE" } },
  "light": COLORS, "leomunds-tiny-hut": COLORS, "faerie-fire": COLORS,
  "conjure-elemental": ELEMENTS, "elementalism": { ...ELEMENTS, sculpt: show("stone", "swirl", "weave-hum") },
  "symbol": SYMBOLS,
  "pulse-wave": { pull: show("shade", "pull", "mist-in", { cloud: "murk" }), push: show("force", "out", "force-hit", { cloud: "glow" }) },
  "enlarge-reduce": stageEach({ enlarge: show("amber", "out", "weave-hum"), reduce: show("dream", "pull", "veil-fall") }, RESIZED),
  "control-water": { flood: show("water", "rise", "mist-in"), part: show("ice", "fan", "mist-out"), redirect: show("water", "out", "mist-out"), whirlpool: show("blue", "swirl", "weave-hum") },
  "control-winds": { gusts: show("air", "fan", "mist-out"), downdraft: show("steel", "fall", "blunt-hit"), updraft: show("pearl", "rise", "mist-in") },
  "gust": stageEach({ creature: show("air", "fan", "blunt-hit"), object: show("stone", "out", "blunt-hit"), harmless: show("leaf", "swirl", "mist-out") }, GUSTS),
  "control-flames": { spread: show("flame", "out", "fire-hit"), douse: show("smoke", "drift", "mist-out", { cloud: "murk" }), recolor: show("violet", "rise", "weave-hum"), images: show("amber", "swirl", "weave-hum") },
  "shape-water": stageEach({ flow: show("water", "fan", "mist-out"), forms: show("blue", "swirl", "weave-hum"), recolor: show("steel", "drift", "mist-in"), freeze: show("ice", "pull", "frost-hit", { cloud: "frost" }) }, SHAPED_WATER),
  "mold-earth": { move: show("soil", "out", "blunt-hit"), pattern: show("soil", "swirl", "weave-hum"), terrain: show("stone", "fall", "blunt-hit") },
  "druidcraft": stageEach({ weather: show("air", "swirl", "mist-out"), bloom: show("bloom", "drift", "heal-breath"), nature: show("leaf", "fall", "step-grass"), fire: show("flame", "rise", "fire-hit") }, DRUID_SIGNS),
  "prestidigitation": stageEach({ sensory: show("gold", "out", "arcane-hit"), fire: show("flame", "rise", "fire-hit"), clean: show("soil", "swirl", "mist-in"), flavor: show("bloom", "drift", "heal-breath"), mark: show("shade", "pull", "weave-hum"), trinket: show("steel", "fall", "shield-glass") }, SMALL_WONDERS),
  "thaumaturgy": stageEach({ voice: show("gold", "out", "thunder-hit"), fire: show("flame", "rise", "fire-hit"), tremor: show("stone", "fall", "blunt-hit"), sound: show("dream", "swirl", "thunder-hit"), doors: show("soil", "fan", "blunt-hit"), eyes: show("red", "pull", "psychic-hit") }, WONDERS),
  "create-or-destroy-water": { create: show("water", "fall", "mist-in"), destroy: show("water", "drift", "mist-out", { staging: DESTROYED_WATER }) },
  "transmute-rock": { mud: show("soil", "drift", "mist-in", { zone: { wash: "slick" } }), rock: show("stone", "fall", "blunt-hit", { staging: HARDENED_MUD }) },
  "move-earth": stageEach({ raise: show("soil", "rise", "blunt-hit"), lower: show("soil", "pull", "blunt-hit"), trench: show("soil", "fan", "blunt-hit"), wall: show("stone", "out", "blunt-hit"), pillar: show("steel", "rise", "blunt-hit") }, MOVED_EARTH),
  "plant-growth": { overgrowth: show("thicket", "rise", "step-grass", { zone: VINES, staging: OVERGROWN_PLANTS }), enrich: show("tilth", "drift", "heal-breath", { staging: ENRICHED_LAND }) },
  "pyrotechnics": { fireworks: {}, smoke: show("smoke", "drift", "mist-out", { zone: { cloud: { look: "murk", strength: 1.6 } }, staging: SMOKE_OUT }) },
  "bigbys-hand": { fist: show("force", "out", "blunt-hit", { slash: "blow" }), forceful: show("blue", "fan", "force-hit"), grasping: show("violet", "pull", "force-hit"), interposing: show("steel", "drift", "shield-glass") },
  "contaminated-hands": { strike: show("sick", "out", "blunt-hit", { slash: "blow" }), throw: show("sick", "fan", "blunt-hit"), grasp: show("green", "swirl", "acid-hit"), crush: show("shade", "pull", "blunt-hit") },
  "eyebite": { asleep: show("dream", "drift", "heal-breath"), panicked: show("shade", "rise", "necrotic-hit"), sickened: show("sick", "swirl", "acid-hit") },
  "blindness-deafness": { blindness: show("smoke", "pull", "veil-fall", { cloud: "murk" }), deafness: show("steel", "drift", "veil-fall", { cloud: "mist" }) },
  "antipathy-sympathy": { antipathy: show("red", "out", "psychic-hit"), sympathy: show("bloom", "pull", "heal-breath") },
  "hallow": { darkness: show("shade", "pull", "necrotic-hit", { zone: { cloud: { look: "murk", strength: 3.4 } } }), daylight: show("pearl", "rise", "radiant-hit", { zone: { wash: "light" } }) },
  "imprisonment": { burial: show("soil", "fall", "blunt-hit"), chaining: show("steel", "swirl", "shield-block"), hedged: show("leaf", "drift", "weave-hum"), minimus: show("gold", "pull", "shield-glass"), slumber: show("dream", "drift", "heal-breath") },
  "guardian-of-nature": {
    beast: show("blood", "out", "blunt-hit", { palette: paint("#ffd428", "#8a5a2c", "#cdbb94", "#281608"), adds: [
      ...[-0.45, 0.45].map((turn) => prop("star", "light", "source", "brow", 0.07, 2600, { at: 500, radius: 0.12, turn, lift: -0.07, opensMs: 300, tint: "core", glow: 1 })),
      prop("thorn", "bone", "source", "brow", 0.46, 2900, { at: 300, count: 2, radius: 0.16, turn: 1.57, lift: 0.1, points: "up", motion: "open", opensMs: 1500, tint: "edge", trim: "body" }),
      overgrow("islands", "body", 0.55, 2900, { place: "source", at: 300, course: "down", opensMs: 900, glow: 0, palette: paint("#ffd428", "#5a3a1c", "#6a4420", "#1c0e04") }),
      prop("thorn", "bone", "source", "wrist", 0.3, 2800, { count: 3, radius: 0.1, points: "down", opensMs: 500, tint: "edge", trim: "body" }),
      ...[900, 1900].map((at) => puff("mist", "source", 0.6, 800, 200, { at, strength: 1 })),
    ] }),
    tree: show("leaf", "rise", "step-grass", { palette: paint("#9cc84a", "#6a4c28", "#8a6a40", "#2a1c0e"), adds: [
      puff("mist", "source", 1, 2900, 600, { strength: 0.3, swirl: 1.5 }),
      overgrow("whole", "body", 1, 3200, { place: "source", matter: "bark", course: "up", opensMs: 1300, glow: 0 }),
      thread("ground", "source", 9, 0.035, 3200, { radius: 0.9, opensMs: 1100, on: "feet", glow: 0 }),
      swarm("leaf", "source", 28, 0.09, 3000, { at: 600, height: 1.7, meters: 0.45, tint: "core", trim: "core" }),
    ] }),
  },
  "tashas-otherworldly-guise": { lower: show("flame", "rise", "fire-hit", { cloud: "murk" }), upper: show("gold", "drift", "radiant-hit", { cloud: "glow" }) },
  "alter-self": { aquatic: show("water", "swirl", "mist-in"), appearance: show("dream", "drift", "veil-fall"), weapons: show("blood", "fan", "blade-hit") },
  "forcecage": { cage: show("steel", "fall", "shield-block"), box: show("force", "out", "shield-glass", { figure: "box", zone: { cloud: { look: "glow", strength: 0.35 } } }) },
  "dancing-lights": { lights: show("amber", "drift", "weave-hum"), figure: show("pearl", "swirl", "weave-hum") },
  "galders-tower": { round: show("pearl", "swirl", "blunt-hit", { corners: 0 }), square: show("stone", "rise", "blunt-hit", { corners: 4 }) },
  "healing-spirit": { beast: show("amber", "drift", "heal-breath"), fey: show("leaf", "swirl", "heal-breath") },
  "spiritual-weapon": {
    sword: { ...MOTIONS.swirl, slash: "cut", sound: "blade-hit", corners: 4 }, mace: { ...MOTIONS.fall, slash: "blow", sound: "blunt-hit", corners: 6 }, hammer: { ...MOTIONS.out, slash: "blow", sound: "blunt-hit", corners: 8 },
    axe: { ...MOTIONS.fan, slash: "cut", sound: "blade-hit", corners: 3 }, spear: { ...MOTIONS.rise, slash: "thrust", sound: "pierce-hit", corners: 5 },
  },
  "mordenkainens-private-sanctum": { fog: show("pearl", "drift", "mist-in", { zone: MIST }) },
  "guards-and-wards": { lights: show("gold", "drift", "weave-hum"), mouths: show("bloom", "swirl", "spell-pass"), stench: show("sick", "drift", "mist-in", { zone: { cloud: { look: "mist", strength: 1.1 } } }), wind: show("air", "fan", "mist-out", { zone: { cloud: { look: "mist", strength: 0.5 } } }) },
  "druid-grove": { fog: show("pearl", "drift", "mist-in", { zone: MIST }), undergrowth: show("green", "rise", "step-grass", { zone: VINES }), guardians: show("soil", "swirl", "step-grass") },
};

/// null — вибору немає або він незнайомий: показ лишається таким, як був.
export function findChoiceLook(ruleset: Ruleset, spell: string | null, choice?: string | null): ChoiceLook | null {
  if (!spell || !choice || !isSpellChoice(ruleset, spell, choice)) return null;
  return LOOKS[spell]?.[choice] ?? (choice in DAMAGE_LOOKS ? showDamage(choice) : null);
}

/// Власний показ закляття у вбранні вибору.
export function dressPresentation(shown: EffectPresentation, chosen: ChoiceLook, isHidden = false): EffectPresentation {
  const added = isHidden ? [] : chosen.adds ?? [];
  return {
    ...shown, palette: chosen.palette ?? shown.palette,
    steps: [...shown.steps.flatMap((step) => dressStep(step, chosen, isHidden) ?? []), ...added],
    sounds: shown.sounds.map((sound) => (chosen.sound && sound.from === "impact" && sound.when !== "miss" ? { ...sound, name: chosen.sound } : sound)),
  };
}

function dressStep(step: EffectStep, { form, pull, speed, cloud, mark, slash, corners, flight, palette, damageType, isFell, figure }: ChoiceLook, isHidden: boolean): EffectStep | null {
  if (step.kind === "flight") return { ...step, ...flight };
  if (step.kind === "spirits") return { ...step, isFell };
  if (step.kind === "figure") return { ...step, form: figure ?? step.form };
  if (step.kind === "circles") return { ...step, corners: corners ?? step.corners };
  if (step.kind === "slash" && step.when !== "miss") return { ...step, form: slash ?? step.form };
  if (step.kind === "cloud") return { ...step, look: cloud ?? (palette && step.look === "jet" ? "glow" : step.look) };
  if (step.kind === "wash" && step.look === "scorch" && palette && damageType) return mark ? { ...step, look: mark } : null;
  if (step.kind !== "sparks" || !form || step.opensMs || step.when === "miss") return step;
  return { ...step, form: form === "fan" && (isHidden || step.place === "center") ? "ball" : form, pull: pull ?? step.pull, speed: Math.max(speed ?? step.speed, step.place === "center" ? step.speed * 0.6 : 0) };
}
