import { ARRIVAL_CONE_SPELLS } from "./arrival-cone-presentations";
import { COMMON_2024, COMMON_SPELLS } from "./common-presentations";
import { PORTION_SPELLS } from "./portion-presentations";
import { PRESET_SPELLS_A_F } from "./preset-presentations-a-f";
import { PRESET_SPELLS_G_W } from "./preset-presentations-g-w";
import { REMOTE_2024_A_I, REMOTE_SPELLS_A_I } from "./remote-presentations-a-i";
import { REMOTE_2024_I_W, REMOTE_SPELLS_I_W } from "./remote-presentations-i-w";
import { ZONE_SPELLS } from "./zone-presentations";
import type { Ruleset } from "@/rules/types";
import type { EffectPresentation } from "./effect-steps";

const FIREBALL: EffectPresentation = {
  recipe: "projectile", windupMs: 180,
  palette: { core: "#fff0c2", body: "#ff7a1c", edge: "#c22a06", dark: "#4d4139" },
  steps: [
    { kind: "gather", from: "start", at: 0, lasts: 180, size: 0.26, motes: 26, swirl: 0.6 },
    { kind: "flight", from: "flight", at: 0, path: "arc", head: "flame", width: 0.12, tailMs: 320, metersPerSecond: 48, minMs: 200, maxMs: 420, gapMs: 0 },
    { kind: "flash", from: "impact", at: 0, lasts: 1100, place: "center", strength: 13, meters: 15 },
    { kind: "cloud", from: "impact", at: 0, lasts: 1950, place: "center", look: "fire", meters: null, opensMs: 480, swirl: 0.25, strength: 1 },
    { kind: "sparks", from: "impact", at: 60, lasts: 1500, place: "center", form: "ball", amount: 170, speed: 19, pull: 6, size: 0.05, tint: "body" },
    { kind: "sparks", from: "impact", at: 420, lasts: 1900, place: "center", form: "rise", amount: 80, speed: 1.8, pull: -0.6, size: 0.032, tint: "body" },
    { kind: "wash", from: "impact", at: 60, lasts: 6500, place: "center", look: "scorch", meters: null },
    { kind: "crystals", from: "impact", at: 0, lasts: 2400, opensMs: 420, amount: 30, size: 0.26, matter: "molten", breaks: true },
  ],
  sounds: [
    { name: "fire-gather", from: "start", at: 0, gain: 0.5, place: "source" },
    { name: "fire-launch", from: "flight", at: 0, gain: 0.6, place: "source" },
    { name: "fire-burst", from: "impact", at: 0, gain: 1, place: "center" },
    { name: "fire-embers", from: "impact", at: 420, gain: 0.45, place: "center" },
  ],
  lightShare: 0.45,
};

const MAGIC_MISSILE: EffectPresentation = {
  recipe: "projectile", windupMs: 220,
  palette: { core: "#f4f6ff", body: "#8fb4ff", edge: "#4a5fe0", dark: "#141a38" },
  steps: [
    { kind: "gather", from: "start", at: 0, lasts: 240, size: 0.16, motes: 18, swirl: 1.4 },
    { kind: "flight", from: "flight", at: 0, path: "wander", head: "dart", width: 0.075, tailMs: 380, metersPerSecond: 17, minMs: 420, maxMs: 900, gapMs: 55, isPerDie: true },
    { kind: "sparks", from: "impact", at: 0, lasts: 420, place: "targets", form: "ball", amount: 20, speed: 3.6, pull: 2, size: 0.022, tint: "body" },
    { kind: "wash", from: "impact", at: 0, lasts: 360, place: "targets", look: "ring", meters: 0.62 },
    { kind: "flash", from: "impact", at: 0, lasts: 260, place: "targets", strength: 1.5, meters: 3.2 },
  ],
  sounds: [
    { name: "arcane-gather", from: "start", at: 0, gain: 0.35, place: "source" },
    { name: "missile-note", from: "impact", at: 0, gain: 0.6, place: "targets" },
  ],
  lightShare: 0.6,
};

const ELDRITCH_BLAST: EffectPresentation = {
  recipe: "projectile", windupMs: 160,
  palette: { core: "#e2ccff", body: "#a350ff", edge: "#6a22e6", dark: "#07060f" },
  steps: [
    { kind: "gather", from: "start", at: 0, lasts: 170, size: 0.2, motes: 16, swirl: -2 },
    { kind: "flight", from: "flight", at: 0, path: "straight", head: "void", width: 0.27, tailMs: 540, metersPerSecond: 62, minMs: 110, maxMs: 330, gapMs: 210 },
    { kind: "cloud", from: "impact", at: 0, lasts: 560, place: "targets", look: "murk", meters: 0.85, opensMs: 110, swirl: 3, strength: 0.55, when: "hit" },
    { kind: "wash", from: "impact", at: 0, lasts: 420, place: "targets", look: "ring", meters: 1.5, when: "hit" },
    { kind: "sparks", from: "impact", at: 0, lasts: 520, place: "targets", form: "fan", amount: 46, speed: 6.5, pull: 3, size: 0.038, tint: "body", when: "hit" },
    { kind: "sparks", from: "impact", at: 0, lasts: 300, place: "targets", form: "fan", amount: 9, speed: 3, pull: 3, size: 0.018, tint: "edge", when: "miss" },
    { kind: "flash", from: "impact", at: 0, lasts: 280, place: "targets", strength: 2.4, meters: 4, when: "hit" },
  ],
  sounds: [
    { name: "eldritch-launch", from: "flight", at: 0, gain: 0.7, place: "source" },
    { name: "eldritch-hit", from: "impact", at: 0, gain: 0.8, place: "targets", when: "hit" },
    { name: "spell-pass", from: "impact", at: 0, gain: 0.35, place: "targets", when: "miss" },
  ],
  lightShare: 0.55,
};

const LIGHTNING_BOLT: EffectPresentation = {
  recipe: "beam", windupMs: 200,
  palette: { core: "#ffffff", body: "#a9d2ff", edge: "#5a72ff", dark: "#0b1020" },
  steps: [
    { kind: "gather", from: "start", at: 0, lasts: 210, size: 0.2, motes: 14, swirl: 0 },
    { kind: "beam", from: "impact", at: 0, lasts: 640, path: "jagged", along: "volume", width: 0.2, branches: 9 },
    { kind: "flash", from: "impact", at: 0, lasts: 330, place: "source", strength: 4.2, meters: 11 },
    { kind: "sparks", from: "impact", at: 30, lasts: 900, place: "targets", form: "ball", amount: 24, speed: 5.5, pull: 7, size: 0.02, tint: "body" },
    { kind: "wash", from: "impact", at: 0, lasts: 1700, place: "center", look: "scorch", meters: null },
  ],
  sounds: [
    { name: "spark-gather", from: "start", at: 0, gain: 0.45, place: "source" },
    { name: "lightning-crack", from: "impact", at: 0, gain: 1, place: "source" },
  ],
  lightShare: 0.6,
};

/// Один фронт на всі складники: ніщо не випереджає скалок, що летять від рук.
const COLD_FRONT = { from: "impact", at: 0, opensMs: 760 } as const;
const CONE_OF_COLD: EffectPresentation = {
  recipe: "cone", windupMs: 260,
  palette: { core: "#f6fcff", body: "#b4e2fa", edge: "#5fb0e6", dark: "#5d7c90" },
  steps: [
    { kind: "gather", from: "start", at: 0, lasts: 270, size: 0.17, motes: 24, swirl: 0.8 },
    { kind: "cloud", ...COLD_FRONT, lasts: 1900, place: "center", look: "frost", meters: null, swirl: 0.1, strength: 0.45 },
    { kind: "sparks", ...COLD_FRONT, lasts: 1250, place: "center", form: "cone", amount: 180, speed: 24, pull: 1.4, size: 0.034, tint: "core" },
    { kind: "crystals", ...COLD_FRONT, lasts: 2300, amount: 100, size: 0.5, breaks: true },
    { kind: "crystals", ...COLD_FRONT, lasts: 2000, at: 260, amount: 7, size: 2, meters: 0.75, breaks: true, when: "hit" },
    { kind: "wash", ...COLD_FRONT, lasts: 5200, place: "center", look: "frost", meters: null },
    { kind: "flash", from: "impact", at: 0, lasts: 500, place: "source", strength: 1.8, meters: 9 },
  ],
  sounds: [
    { name: "frost-gather", from: "start", at: 0, gain: 0.45, place: "source" },
    { name: "frost-blast", from: "impact", at: 0, gain: 0.9, place: "source" },
    { name: "ice-settle", from: "impact", at: 760, gain: 0.4, place: "center" },
    { name: "ice-settle", from: "impact", at: 2000, gain: 0.55, place: "center" },
  ],
  lightShare: 0.45,
};

const MISTY_STEP: EffectPresentation = {
  recipe: "step", windupMs: 120,
  palette: { core: "#f2f6fa", body: "#c4d2e6", edge: "#8c9dc0", dark: "#5a6488" },
  steps: [
    { kind: "vortex", from: "start", at: 0, lasts: 1500, place: "source", turn: 1 },
    { kind: "cloud", from: "start", at: 0, lasts: 2300, place: "source", look: "mist", meters: 1.35, opensMs: 220, swirl: 4, strength: 1 },
    { kind: "wash", from: "start", at: 0, lasts: 900, place: "source", look: "ring", meters: 2.2 },
    { kind: "vortex", from: "impact", at: 90, lasts: 1500, place: "center", turn: -1 },
    { kind: "cloud", from: "impact", at: 60, lasts: 2300, place: "center", look: "mist", meters: 1.35, opensMs: 160, swirl: -4, strength: 1 },
    { kind: "wash", from: "impact", at: 60, lasts: 900, place: "center", look: "ring", meters: 2.2 },
    { kind: "sparks", from: "impact", at: 90, lasts: 700, place: "center", form: "swirl", amount: 36, speed: 2.4, pull: -0.4, size: 0.018, tint: "core" },
  ],
  sounds: [
    { name: "mist-out", from: "start", at: 0, gain: 0.6, place: "source" },
    { name: "mist-in", from: "impact", at: 90, gain: 0.6, place: "center" },
  ],
  lightShare: 0.6,
};

const SHIELD: EffectPresentation = {
  recipe: "ward", windupMs: 60,
  palette: { core: "#ffffff", body: "#9cc8ff", edge: "#5f7dff", dark: "#1a2348" },
  steps: [
    { kind: "facet", from: "start", at: 0, lasts: 2000, size: 0.86, isWhole: true, isStruckSide: true },
    { kind: "wash", from: "start", at: 60, lasts: 900, place: "source", look: "ring", meters: 1.7 },
  ],
  sounds: [{ name: "shield-glass", from: "impact", at: 0, gain: 0.8, place: "source" }],
  lightShare: 0.6,
};

const COUNTERSPELL: EffectPresentation = {
  recipe: "interrupt", windupMs: 340,
  palette: { core: "#fff2f6", body: "#d58cff", edge: "#6d3fd0", dark: "#160d24" },
  steps: [
    { kind: "weave", from: "start", at: 0, lasts: 1050 },
    { kind: "beam", from: "start", at: 220, lasts: 330, path: "woven", along: "targets", width: 0.05, branches: 0 },
    { kind: "sparks", from: "impact", at: 0, lasts: 620, place: "targets", form: "fan", amount: 46, speed: 4.4, pull: 6, size: 0.02, tint: "body", when: "hit" },
    { kind: "wash", from: "impact", at: 0, lasts: 460, place: "targets", look: "ring", meters: 1.1, when: "hit" },
  ],
  sounds: [
    { name: "weave-hum", from: "start", at: 0, gain: 0.45, place: "targets" },
    { name: "weave-cut", from: "impact", at: 0, gain: 0.85, place: "targets", when: "hit" },
    { name: "weave-hold", from: "impact", at: 0, gain: 0.5, place: "targets", when: "miss" },
  ],
  lightShare: 0.6,
};

const CURE_WOUNDS: EffectPresentation = {
  recipe: "touch", windupMs: 280,
  palette: { core: "#fff6d2", body: "#ffbe48", edge: "#f08a12", dark: "#6b5a32" },
  steps: [
    { kind: "gather", from: "start", at: 0, lasts: 300, size: 0.15, motes: 16, swirl: 0.5 },
    { kind: "seam", from: "impact", at: 0, lasts: 1200 },
    { kind: "sparks", from: "impact", at: 180, lasts: 1300, place: "targets", form: "rise", amount: 48, speed: 0.9, pull: -0.3, size: 0.036, tint: "body" },
    { kind: "cloud", from: "impact", at: 60, lasts: 1300, place: "targets", look: "glow", meters: 0.95, opensMs: 500, swirl: 0.6, strength: 0.3 },
    { kind: "wash", from: "impact", at: 80, lasts: 1500, place: "targets", look: "light", meters: 1.05 },
    { kind: "flash", from: "impact", at: 0, lasts: 1200, place: "targets", strength: 2.4, meters: 3.4 },
  ],
  sounds: [{ name: "heal-breath", from: "impact", at: 0, gain: 0.7, place: "targets" }],
  lightShare: 0.7,
};

const SPIRIT_GUARDIANS: EffectPresentation = {
  recipe: "aura", windupMs: 320,
  palette: { core: "#fff8ea", body: "#f8e8c8", edge: "#d3c4a6", dark: "#4a4234" },
  steps: [
    { kind: "gather", from: "start", at: 0, lasts: 340, size: 0.3, motes: 22, swirl: 1 },
    { kind: "spirits", from: "impact", at: 0, lasts: 6200, count: 7 },
    { kind: "wash", from: "impact", at: 0, lasts: 6200, place: "center", look: "light", meters: null },
    { kind: "sparks", from: "impact", at: 200, lasts: 1500, place: "center", form: "swirl", amount: 60, speed: 1.6, pull: -0.1, size: 0.016, tint: "core" },
    { kind: "flash", from: "impact", at: 0, lasts: 1300, place: "center", strength: 1.6, meters: 6 },
  ],
  sounds: [{ name: "spirits-rise", from: "impact", at: 0, gain: 0.7, place: "source" }],
  lightShare: 0.6,
};

const INVISIBILITY: EffectPresentation = {
  recipe: "body", windupMs: 260,
  palette: { core: "#eef6ff", body: "#a9c0d6", edge: "#6d86a3", dark: "#2c3845" },
  steps: [
    { kind: "gather", from: "start", at: 0, lasts: 280, size: 0.12, motes: 12, swirl: 1.2 },
    { kind: "veil", from: "impact", at: 0, lasts: 2600 },
    { kind: "sparks", from: "impact", at: 100, lasts: 1000, place: "targets", form: "rise", amount: 26, speed: 1.1, pull: -0.3, size: 0.012, tint: "core" },
  ],
  sounds: [{ name: "veil-fall", from: "impact", at: 0, gain: 0.55, place: "targets" }],
  lightShare: 0.7,
};

const VICIOUS_MOCKERY: EffectPresentation = {
  recipe: "voice", windupMs: 180,
  palette: { core: "#ffe9f4", body: "#ff8dbd", edge: "#a5337a", dark: "#2a1022" },
  steps: [
    { kind: "syllables", from: "start", at: 40, lasts: 1000, count: 5 },
    { kind: "wash", from: "impact", at: 260, lasts: 520, place: "targets", look: "ring", meters: 0.7, when: "hit" },
  ],
  sounds: [
    { name: "mock-voice", from: "start", at: 40, gain: 0.7, place: "source" },
    { name: "mock-sting", from: "impact", at: 260, gain: 0.6, place: "targets", when: "hit" },
  ],
  lightShare: 0.8,
};

const SPRAY_OF_CARDS: EffectPresentation = {
  recipe: "cone", windupMs: 200,
  palette: { core: "#f3ead2", body: "#7a4fd0", edge: "#c0273a", dark: "#1c1430" },
  steps: [
    { kind: "gather", from: "start", at: 0, lasts: 210, size: 0.14, motes: 12, swirl: 1.6 },
    { kind: "sparks", from: "impact", at: 0, lasts: 2300, place: "center", form: "cone", amount: 26, speed: 11, pull: 2.2, size: 0.075, tint: "edge", chip: "card" },
    { kind: "sparks", from: "impact", at: 60, lasts: 2300, place: "center", form: "cone", amount: 22, speed: 11, pull: 2.2, size: 0.075, tint: "body", chip: "card" },
    { kind: "circles", from: "start", at: 0, lasts: 380, place: "source", form: "palm", radius: 0.3, corners: 4, count: 2, isRune: true },
    { kind: "slash", from: "impact", at: 160, lasts: 260, form: "cut", size: 0.7, when: "hit" },
  ],
  sounds: [{ name: "veil-fall", from: "impact", at: 0, gain: 0.7, place: "source" }],
  lightShare: 0.6,
};

const SPELLS: Readonly<Record<string, EffectPresentation>> = {
  ...COMMON_SPELLS, ...ARRIVAL_CONE_SPELLS, ...ZONE_SPELLS, ...REMOTE_SPELLS_A_I, ...REMOTE_SPELLS_I_W, ...PRESET_SPELLS_A_F, ...PRESET_SPELLS_G_W, ...PORTION_SPELLS,
  "fireball": FIREBALL, "magic-missile": MAGIC_MISSILE, "eldritch-blast": ELDRITCH_BLAST, "lightning-bolt": LIGHTNING_BOLT,
  "cone-of-cold": CONE_OF_COLD, "misty-step": MISTY_STEP, "shield": SHIELD, "counterspell": COUNTERSPELL,
  "cure-wounds": CURE_WOUNDS, "spirit-guardians": SPIRIT_GUARDIANS, "invisibility": INVISIBILITY, "vicious-mockery": VICIOUS_MOCKERY,
  "spray-of-cards": SPRAY_OF_CARDS,
};

export const PRESENTED_SPELLS = Object.keys(SPELLS);

/// Показ однаковий для обох редакцій, доки правило не змінює побачене; окремий запис редакції має перевагу.
const EDITION_SPELLS: Readonly<Partial<Record<Ruleset, Readonly<Record<string, EffectPresentation>>>>> = {
  /// 2024: ціль сама опирається чарам, тож розріз приходить трохи пізніше за жест.
  RULES_2024: { ...COMMON_2024, ...REMOTE_2024_A_I, ...REMOTE_2024_I_W, "counterspell": { ...COUNTERSPELL, windupMs: 460 } },
};

export const findSpellPresentation = (ruleset: Ruleset, key: string): EffectPresentation | null => EDITION_SPELLS[ruleset]?.[key] ?? SPELLS[key] ?? null;
