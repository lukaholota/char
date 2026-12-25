import type { CastIntent } from "./cast-intents";
import type { EffectPalette, EffectPresentation, EffectRecipe, EffectStep } from "./effect-steps";
import type { SpellSchool } from "./spell-schools";
import type { DamageLook } from "./strike-presentations";

/// Школу впізнають за трьома ознаками одразу: колір, фігура в долоні й рух частинок. Самого кольору не досить.
export type SchoolLook = DamageLook & { corners: number };
const PLAIN: SchoolLook = { palette: { core: "#f4f6ff", body: "#b6c4e8", edge: "#6f80b8", dark: "#262c40" }, corners: 0, form: "swirl", pull: -0.2, speed: 1.2, cloud: "glow", sound: "arcane-hit" };
const SCHOOL_LOOKS: Readonly<Record<SpellSchool, SchoolLook>> = {
  evocation: { palette: { core: "#fff1d6", body: "#ff9a4d", edge: "#d1481c", dark: "#3a1a0e" }, corners: 0, form: "fan", pull: 3, speed: 3.6, cloud: "glow", sound: "arcane-hit" },
  conjuration: { palette: { core: "#eafff8", body: "#5fd9c0", edge: "#1f8f86", dark: "#0f2e2f" }, corners: 4, form: "rise", pull: -0.5, speed: 1.3, cloud: "mist", sound: "mist-in" },
  transmutation: { palette: { core: "#fff4d8", body: "#d9a05a", edge: "#9a5a2c", dark: "#33200f" }, corners: 8, form: "swirl", pull: 0.6, speed: 2.2, cloud: "glow", sound: "weave-hum" },
  abjuration: { palette: { core: "#f4f9ff", body: "#8fbcff", edge: "#4a72e0", dark: "#16213f" }, corners: 6, form: "ball", pull: 2, speed: 1.4, cloud: "glow", sound: "shield-glass" },
  necromancy: { palette: { core: "#d9e6cf", body: "#74916f", edge: "#36503f", dark: "#0a100c" }, corners: 3, form: "inward", pull: 0, speed: 1.4, cloud: "murk", sound: "necrotic-hit" },
  enchantment: { palette: { core: "#ffeaf5", body: "#ff93c6", edge: "#b8478f", dark: "#30122a" }, corners: 5, form: "swirl", pull: -0.4, speed: 0.9, cloud: "glow", sound: "heal-breath" },
  divination: { palette: { core: "#ffffff", body: "#e6dfc0", edge: "#a89a62", dark: "#3b3826" }, corners: 12, form: "inward", pull: -0.6, speed: 0.9, cloud: "glow", sound: "radiant-hit" },
  illusion: { palette: { core: "#f7f0ff", body: "#c3a6f2", edge: "#7c5cc4", dark: "#241a3a" }, corners: 7, form: "rise", pull: -0.2, speed: 0.7, cloud: "mist", sound: "veil-fall" },
};

export const findSchoolLook = (school: SpellSchool | null) => (school ? SCHOOL_LOOKS[school] : PLAIN);

/// Печать під ногами: за нею з висоти видно, хто чаклує, а кути називають школу.
export const markCaster = ({ corners }: SchoolLook): EffectStep => ({ kind: "circles", from: "start", at: 0, lasts: 1900, place: "source", form: "sigil", radius: 1.15, corners, count: corners > 4 ? 1 : 2 });

const SHOWN_INTENTS: Readonly<Record<CastIntent, (look: SchoolLook) => EffectStep[]>> = {
  ward: () => [
    { kind: "facet", from: "start", at: 0, lasts: 1900, size: 0.86, isWhole: true },
    { kind: "wash", from: "start", at: 60, lasts: 900, place: "source", look: "ring", meters: 1.7 },
  ],
  step: () => [
    { kind: "vortex", from: "start", at: 0, lasts: 1500, place: "source", turn: 1 },
    { kind: "cloud", from: "start", at: 0, lasts: 1900, place: "source", look: "mist", meters: 1.35, opensMs: 220, swirl: 4, strength: 0.9 },
    { kind: "wash", from: "start", at: 0, lasts: 900, place: "source", look: "ring", meters: 2.2 },
  ],
  light: () => [
    { kind: "slash", from: "impact", at: 0, lasts: 1700, form: "sun", size: 1 },
    { kind: "circles", from: "impact", at: 0, lasts: 1900, place: "source", form: "crown", radius: 0.42, corners: 0, count: 2 },
    { kind: "wash", from: "impact", at: 0, lasts: 2100, place: "source", look: "light", meters: 2.8 },
    { kind: "flash", from: "impact", at: 0, lasts: 1900, place: "source", strength: 2.2, meters: 6 },
  ],
  other: (look) => [markCaster(look)],
};
const LIGHT_PALETTE: EffectPalette = { core: "#fffbe8", body: "#ffd98a", edge: "#e09a3c", dark: "#4a3818" };

type Casting = { look: SchoolLook; intent: CastIntent; recipe?: EffectRecipe; palette?: EffectPalette };
/// Чаклування без цілі: сила збирається в долоні, а навколо заклинача постає форма, видна з тактичної висоти. Ні влучання, ні польоту.
export const buildCasting = ({ look, intent, recipe = "cast", palette = intent === "light" ? LIGHT_PALETTE : look.palette }: Casting): EffectPresentation => ({
  recipe, palette, windupMs: 260, lightShare: 0.6,
  steps: [
    { kind: "gather", from: "start", at: 0, lasts: 300, size: 0.2, motes: 20, swirl: 1.2 },
    ...SHOWN_INTENTS[intent](look),
    { kind: "circles", from: "impact", at: 0, lasts: 1100, place: "hand", form: "palm", radius: 0.36, corners: look.corners, count: 2 },
    { kind: "sparks", from: "impact", at: 40, lasts: 1200, place: "hand", form: look.form, amount: 34, speed: look.speed, pull: look.pull, size: 0.03, tint: "body" },
  ],
  sounds: [
    { name: "arcane-gather", from: "start", at: 0, gain: 0.35, place: "source" },
    { name: look.sound, from: "impact", at: 0, gain: 0.4, place: "source" },
  ],
});
