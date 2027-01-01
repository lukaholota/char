import type { EffectPresentation, EffectStep } from "./effect-steps";
import type { SymbolGlyph } from "./sign-forms";
import { listSymbolUnfolding } from "./portions/zones-and-blasts-high";
import { burst, creep, double, fly, fume, gather, grow, leave, lick, lightUp, limb, overgrow, pour, prop, puff, react, say, swarm, thread, toss, wind } from "./presentation-parts";

/// Власні кроки й звуки варіанта, коли вибір змінює саму подію, а не лише барву.
export type ChoiceStaging = Pick<EffectPresentation, "steps" | "sounds">;

/// Мить, кількість, радіус і висота кожного пучка ниток.
const DRAWN_THREADS = [[600, 5, 0.8, 3.1], [850, 4, 0.4, 4.3], [1100, 6, 1.1, 2.3], [1400, 3, 0.6, 3.6]] as const;

export const DESTROYED_WATER: ChoiceStaging = {
  steps: [
    gather(0.16, 14),
    pour("pool", "center", 5, 1, 2700, { radius: 0.9, clear: 0.45, foam: 0.15, opensMs: 120 }),
    puff("mist", "center", 1.5, 1700, 150, { strength: 0.55, swirl: 0.8 }),
    ...DRAWN_THREADS.map(([at, count, radius, tall]) => thread("rise", "center", count, 0.014, 1900, { at, radius, tall, sag: 0.22, opensMs: 750, pulse: 1, glow: 0.45, snaps: true })),
    toss("grain", "center", "rise", 90, 1.6, 0.05, { at: 1500, lasts: 1500, pull: -2.2, tint: "core" }),
    fume("center", 1.7, 3.2, 2400, { at: 1800, form: "steam" }),
    { ...leave("cracks", "center", 2.5, 4600, 900), at: 2100 },
    { ...leave("cracks", "center", 1.4, 4400, 700), at: 2300 },
    { ...leave("dust", "center", 2.3, 4600, 1200), at: 2200 },
  ],
  sounds: [say("step-puddle", "center", 0.6), say("mist-out", "center", 0.55, { at: 700 }), say("fire-embers", "center", 0.45, { at: 1800 })],
};

/// Форма, кількість, висота, радіус, мить.
const THICKET = [["bramble", 26, 1.7, 2.6, 0], ["bramble", 34, 1.1, 5, 250], ["grass", 60, 0.95, 3.4, 150], ["grass", 70, 0.4, 5.2, 350]] as const;
export const OVERGROWN_PLANTS: ChoiceStaging = {
  steps: [
    gather(0.16, 14),
    ...THICKET.map(([form, amount, size, radius, at]) => grow(form, "center", amount, size, radius, 5600 - at, { at, petal: "#7ea23c", sown: "patch", opensMs: 900, glow: 0 })),
    grow("grass", "targets", 7, 0.3, 0.7, 5200, { at: 400, sown: "patch", opensMs: 900, glow: 0 }),
    grow("bramble", "targets", 4, 1.6, 0.75, 5100, { at: 500, petal: "#7ea23c", sown: "patch", opensMs: 1000, glow: 0 }),
    overgrow("veins", "body", 0.6, 4600, { at: 800, matter: "bark", course: "up", glow: 0, opensMs: 1800 }),
    toss("leaf", "center", "swirl", 90, 1.8, 0.14, { at: 200, lasts: 2600, pull: 0.4, tint: "body" }),
    leave("roots", "center", null, 5600, 700),
    leave("roots", "targets", 1.6, 5200, 900),
  ],
  sounds: [say("step-grass", "center", 0.8), say("weave-hum", "center", 0.5), say("step-grass", "center", 0.65, { at: 450 })],
};

/// Форма, барва пелюсток, кількість, висота, радіус, мить.
const MEADOW = [
  ["grass", undefined, 46, 0.44, 2.4, 0], ["grass", undefined, 52, 0.6, 4.8, 200],
  ["flower", "#f6f2e4", 16, 0.26, 3.4, 1200], ["flower", "#f2c53a", 14, 0.19, 4.6, 1400], ["flower", "#e0607e", 9, 0.3, 2.2, 1600],
  ["spike", "#8d6ad6", 14, 0.5, 4, 1800], ["spike", "#5b8fe0", 8, 0.38, 2.2, 2000],
] as const;
export const ENRICHED_LAND: ChoiceStaging = {
  steps: [
    gather(0.16, 14),
    ...MEADOW.map(([form, petal, amount, size, radius, at]) => grow(form, "center", amount, size, radius, 6600 - at, { at, petal, sown: "patch", opensMs: 1700, glow: 0 })),
    toss("grain", "center", "rise", 50, 0.7, 0.04, { at: 2300, lasts: 2400, pull: -0.4, tint: "core" }),
    lightUp("center", 1.1, 8, 2600, { at: 1900 }),
  ],
  sounds: [say("mist-in", "center", 0.4), say("heal-breath", "center", 0.6, { at: 1700 })],
};

export const SMOKE_OUT: ChoiceStaging = {
  steps: [
    gather(0.2, 16),
    lick("bright", "center", 20, 0.75, 0.7, 700),
    fume("center", 3.6, 2.6, 5400, { at: 450, form: "heap", opensMs: 1100, swirl: 1 }),
    puff("murk", "center", 2.6, 4600, 800, { at: 550, strength: 0.95, swirl: 1.6 }),
    toss("grain", "center", "rise", 70, 2.6, 0.06, { at: 450, lasts: 2200, pull: 0.3, tint: "dark" }),
    leave("scorch", "center", 1.2, 5200, 600),
  ],
  sounds: [say("fire-burst", "center", 0.45), say("mist-out", "center", 0.7, { at: 450 })],
};

/// Мить, коли знак спрацьовує.
const TRIGGER = 2300;
const unfold = (glyph: SymbolGlyph, sound: string, event: readonly EffectStep[], more: ChoiceStaging["sounds"] = []): ChoiceStaging =>
  ({ steps: [...listSymbolUnfolding(glyph), ...event], sounds: [say("weave-hold", "center", 0.55), say(sound, "center", 0.8, { at: TRIGGER }), ...more] });

/// Відстань від знака, поворот, висота й розмір уламків, що застигли в повітрі.
const HANGING_RUBBLE = [[0.7, 0.3, 0.5, 0.12], [1.1, 2.1, 1.1, 0.08], [1.6, 4, 0.35, 0.16], [2.1, 5.3, 1.5, 0.09], [1.4, 1.2, 1.8, 0.07], [2.4, 3.1, 0.8, 0.13], [0.9, 4.8, 1.4, 0.1], [2.2, 0.9, 0.25, 0.11], [1.9, 2.8, 1.3, 0.07], [2.5, 5.9, 0.6, 0.14]] as const;

export const TRIGGERED_SYMBOLS: Readonly<Record<string, ChoiceStaging>> = {
  death: unfold("death", "necrotic-hit", [
    toss("grain", "center", "inward", 90, 4, 0.11, { at: TRIGGER, lasts: 1200, pull: 0, tint: "dark" }),
    fume("center", 2.8, 2.4, 3200, { at: TRIGGER + 200, form: "shroud" }),
    { ...leave("scorch", "center", 2.8, 3400, 900), at: TRIGGER + 200 },
    react("sink", 0.4, 2000, { at: TRIGGER + 500 }),
  ]),
  discord: unfold("discord", "psychic-hit", [
    double("shadow", "targets", "stand", [0.85, 0.3, 0], 3300, { at: TRIGGER, pose: "lag", opensMs: 700, glow: 1, roams: 0.2 }),
    react("shake", 1, 2000, { at: TRIGGER + 500 }),
    react("flinch", 1, 300, { at: TRIGGER + 900 }),
    react("flinch", 1, 300, { at: TRIGGER + 2000 }),
    creep("targets", 0.4, 0.35, 3600, { at: TRIGGER, on: "head", opensMs: 800, strength: 0.6, swirl: 1.4 }),
    lightUp("center", 1.4, 8, 3000, { at: TRIGGER }),
  ], [say("blunt-hit", "targets", 0.6, { at: TRIGGER + 900 }), say("blunt-hit", "targets", 0.5, { at: TRIGGER + 2000 })]),
  fear: unfold("fear", "necrotic-hit", [
    limb("shade", "smoke", "center", 3, 2800, { at: TRIGGER, opensMs: 600 }),
    fume("center", 4.8, 1.4, 2400, { at: TRIGGER + 500, form: "surge", opensMs: 900 }),
    react("flinch", 1, 700, { at: TRIGGER + 800 }),
  ], [say("spirits-rise", "center", 0.6, { at: TRIGGER })]),
  hopelessness: unfold("hopelessness", "veil-fall", [
    { ...leave("slick", "center", 4.6, 3600, 900), at: TRIGGER },
    fume("center", 4.6, 1.1, 3600, { at: TRIGGER + 200, form: "bank", opensMs: 1200 }),
    toss("grain", "center", "rise", 160, 2.4, 0.07, { at: TRIGGER + 300, lasts: 2800, pull: 7, tint: "edge" }),
    react("sink", 0.55, 2800, { at: TRIGGER + 500 }),
  ]),
  insanity: unfold("insanity", "psychic-hit", [
    ...[[0.55, 0.45, 1.3], [-0.6, 0.3, 1.7], [0.1, -0.65, 1.5], [-0.45, -0.5, 1.15]].map(([aside, ahead, tall], index) => limb("grasp", "smoke", "targets", tall, 3300 - index * 200, { at: TRIGGER + index * 250, aside, ahead, turn: Math.atan2(-aside, -ahead), opensMs: 1100, glow: 0.9 })),
    limb("shade", "smoke", "center", 2.2, 3000, { at: TRIGGER + 200, opensMs: 1200 }),
    react("shake", 0.9, 3000, { at: TRIGGER + 500 }),
    react("flinch", 1, 300, { at: TRIGGER + 1500 }),
  ], [say("mock-voice", "targets", 0.5, { at: TRIGGER + 400 })]),
  pain: unfold("pain", "wound-thud", [
    { kind: "crack", from: "impact", at: TRIGGER, lasts: 3200, course: "reach", ways: 4, meters: 2.6, width: 0.32, ember: 1 },
    grow("bramble", "targets", 7, 0.95, 0.38, 2900, { at: TRIGGER + 100, petal: "#4a0c10", sown: "patch", opensMs: 1200, glow: 0 }),
    overgrow("veins", "body", 1, 3000, { at: TRIGGER + 100, course: "up", glow: 0.8, opensMs: 1500 }),
    react("bend", 1, 1400, { at: TRIGGER + 200 }),
    react("shake", 1, 2000, { at: TRIGGER + 300 }),
    react("bend", 1, 1400, { at: TRIGGER + 1500 }),
    react("shake", 1, 1500, { at: TRIGGER + 1700 }),
    ...[450, 1150, 1850].map((beat) => lightUp("targets", 1.6, 2.4, 260, { at: TRIGGER + beat })),
  ]),
  sleep: unfold("sleep", "mist-in", [
    toss("feather", "center", "rise", 56, 2.6, 0.2, { at: TRIGGER, lasts: 3400, pull: 1.4, tint: "core" }),
    puff("mist", "center", 3.2, 3800, 1400, { at: TRIGGER + 200, strength: 0.55, swirl: 0.15 }),
    react("sink", 0.6, 2800, { at: TRIGGER + 900 }),
  ], [say("heal-breath", "center", 0.5, { at: TRIGGER + 900 })]),
  stunning: unfold("stunning", "heavy-thump", [
    lightUp("center", 3, 12, 260, { at: TRIGGER }),
    burst("center", "fan", 140, 7, { at: TRIGGER, lasts: 500, pull: 3, size: 0.07, tint: "dark", chip: "grain" }),
    ...HANGING_RUBBLE.map(([radius, turn, lift, size]) => prop("shard", "stone", "center", "ground", size * 2.8, 3000, { at: TRIGGER, radius, turn, lift, ends: "break", tint: "body", trim: "dark", opensMs: 100 })),
    puff("mist", "center", 2, 2900, 150, { at: TRIGGER, strength: 0.25, swirl: 0 }),
    { ...leave("cracks", "center", 2.6, 3200, 150), at: TRIGGER },
    react("flinch", 0.45, 300, { at: TRIGGER }),
    react("freeze", 1, 2600, { at: TRIGGER + 150 }),
  ]),
};

const GUST_FLIGHT = fly("straight", "shaft", 0.22, 280, 18);
export const GUSTS: Readonly<Record<string, ChoiceStaging>> = {
  creature: {
    steps: [
      GUST_FLIGHT,
      wind("front", "source", 3, 4.5, 0.45, 900, { from: "flight", to: 1.1, opensMs: 500, tint: "core" }),
      toss("grain", "targets", "fan", 90, 6, 0.05, { lasts: 1400, pull: 1.2, tint: "edge" }),
      toss("leaf", "targets", "fan", 18, 5, 0.1, { lasts: 2200, pull: 0.8, tint: "body" }),
      swarm("leaf", "targets", 90, 0.13, 1800, { course: "pass", meters: 1.2, height: 1.8, tint: "body", trim: "edge", opensMs: 100 }),
      puff("mist", "targets", 0.9, 800, 160, { swirl: 0.4, strength: 0.35 }),
      leave("blown", "targets", 1.8, 3200, 250),
      react("flinch", 2.4, 700),
      react("shake", 1.6, 900, { at: 150 }),
    ],
    sounds: [say("mist-out", "source", 0.7, { from: "flight", at: 0 }), say("blunt-hit", "targets", 0.6)],
  },
  object: {
    steps: [
      GUST_FLIGHT,
      swarm("debris", "center", 110, 0.24, 2600, { course: "pass", meters: 1.8, height: 0.45, tint: "body", trim: "edge" }),
      toss("shard", "center", "fan", 36, 4.5, 0.2, { lasts: 2200, pull: 11, tint: "body" }),
      puff("mist", "center", 1.3, 1500, 200, { swirl: 0.3, strength: 0.6 }),
      leave("blown", "center", 2.6, 4200, 250),
      leave("dust", "center", 2, 3800, 700),
    ],
    sounds: [say("mist-out", "source", 0.6, { from: "flight", at: 0 }), say("step-gravel", "center", 0.8), say("blunt-hit", "center", 0.5, { at: 300 })],
  },
  harmless: {
    steps: [
      swarm("leaf", "center", 180, 0.17, 3600, { course: "whirl", meters: 1.8, height: 1.8, tint: "body", trim: "edge", opensMs: 900 }),
      toss("leaf", "center", "swirl", 50, 1.6, 0.16, { at: 400, lasts: 2600, pull: 0.3, tint: "body" }),
      leave("blown", "center", 1.6, 3600, 900),
    ],
    sounds: [say("step-grass", "center", 0.6), say("mist-in", "center", 0.45, { at: 300 })],
  },
};

export const SHAPED_WATER: Readonly<Record<string, ChoiceStaging>> = {
  flow: {
    steps: [
      pour("stream", "center", 2, 0.1, 3600, { radius: 0.35, opensMs: 600 }),
      { ...pour("pool", "center", 4, 0.8, 4600, { radius: 0.8, clear: 0.45, foam: 0.2, opensMs: 1400 }), at: 500 },
      toss("grain", "center", "fan", 30, 2, 0.05, { at: 700, lasts: 900, pull: 8, tint: "core" }),
    ],
    sounds: [say("step-puddle", "center", 0.8, { at: 500 }), say("mist-out", "source", 0.5)],
  },
  forms: {
    steps: [
      pour("pool", "center", 2, 0.9, 5400, { radius: 0.3, clear: 0.45, opensMs: 400 }),
      pour("jets", "center", 7, 0.09, 3200, { radius: 0.7, opensMs: 500 }),
      pour("globe", "center", 1, 0.42, 3800, { at: 600, lift: 0.5, opensMs: 1200, clear: 0.5 }),
      pour("crown", "center", 1, 0.4, 900, { at: 4400 }),
    ],
    sounds: [say("step-puddle", "center", 0.7), say("weave-hum", "center", 0.5, { at: 600 }), say("step-puddle", "center", 0.6, { at: 4400 })],
  },
  recolor: {
    steps: [pour("pool", "center", 4, 1, 5200, { radius: 0.8, clear: 0.55, foam: 0.16, opensMs: 1200, dye: "#7b21c9" })],
    sounds: [say("weave-hum", "center", 0.6), say("step-puddle", "center", 0.4)],
  },
  freeze: {
    steps: [
      pour("pool", "center", 4, 0.9, 5400, { radius: 0.7, clear: 0.45, foam: 0.2, opensMs: 300 }),
      { kind: "crystals", from: "impact", at: 900, lasts: 4400, opensMs: 900, amount: 26, size: 0.55, meters: 1, matter: "ice" },
      { ...leave("frost", "center", 2, 4600, 1200), at: 900 },
      puff("mist", "center", 1.4, 3000, 700, { at: 900, strength: 0.5, swirl: 0.2 }),
    ],
    sounds: [say("step-puddle", "center", 0.5), say("frost-hit", "center", 0.8, { at: 900 })],
  },
};

const CRUMBS = (place: "center" | "targets", at: number) => toss("grain", place, "rise", 90, 2.6, 0.09, { at, lasts: 1300, pull: 9, tint: "dark" });
const ROCKS = (amount: number, size: number, meters: number, at: number, opensMs: number) =>
  ({ kind: "crystals", from: "impact", at, lasts: 5600 - at, opensMs, amount, size, meters, matter: "stone" }) as const;
const STACK = (course: "wall" | "pillar", size: number, meters: number, at: number) =>
  ({ kind: "crystals", course, from: "impact", at, lasts: 5600 - at, opensMs: 1200, amount: 1, size, meters, matter: "stone" }) as const;
export const MOVED_EARTH: Readonly<Record<string, ChoiceStaging>> = {
  raise: {
    steps: [
      leave("cracks", "center", 3.4, 5600, 500),
      ROCKS(16, 1.7, 0.9, 200, 1800),
      ROCKS(48, 0.8, 2.3, 500, 1800),
      ...[200, 800, 1400].map((at) => CRUMBS("center", at)),
      puff("mist", "center", 3, 2400, 700, { at: 300, strength: 0.3, swirl: 0.4 }),
      react("shake", 0.5, 2000),
      react("lift", 0.9, 4000, { at: 700, when: undefined }),
    ],
    sounds: [say("heavy-thump", "center", 0.6), say("step-gravel", "center", 0.8, { at: 500 })],
  },
  lower: {
    steps: [
      leave("cracks", "center", 3.2, 5600, 400),
      ROCKS(40, 0.45, 2.3, 500, 900),
      toss("shard", "center", "inward", 60, 3.2, 0.14, { lasts: 1300, pull: 6, tint: "dark" }),
      toss("grain", "center", "inward", 140, 3.2, 0.09, { lasts: 1500, pull: 4, tint: "dark" }),
      puff("mist", "center", 2.4, 2600, 700, { at: 500, strength: 0.35, swirl: 0.8 }),
      react("shake", 0.5, 1600),
      react("sink", 0.9, 4400, { at: 500, when: undefined }),
    ],
    sounds: [say("step-gravel", "center", 0.8), say("heavy-thump", "center", 0.55, { at: 400 })],
  },
  trench: {
    steps: [
      { kind: "crack", from: "impact", at: 0, lasts: 5600, course: "outward", ways: 2, meters: 3.4, width: 1.1, ember: 0 },
      ROCKS(60, 0.55, 1.5, 250, 1100),
      ...[0, 350, 700].map((at) => toss("shard", "center", "fan", 30, 4, 0.15, { at, lasts: 1100, pull: 10, tint: "dark" })),
      puff("mist", "center", 2.4, 2400, 600, { strength: 0.3, swirl: 0.3 }),
    ],
    sounds: [say("step-gravel", "center", 0.9), say("blunt-hit", "center", 0.5, { at: 350 }), say("heavy-thump", "center", 0.5, { at: 700 })],
  },
  wall: {
    steps: [
      leave("cracks", "center", 3, 5600, 500),
      STACK("wall", 1.9, 4.5, 200),
      ...[200, 700].map((at) => CRUMBS("center", at)),
      puff("mist", "center", 3, 2200, 600, { at: 200, strength: 0.3, swirl: 0.3 }),
      react("shake", 0.5, 1800),
    ],
    sounds: [say("heavy-thump", "center", 0.7, { at: 200 }), say("step-gravel", "center", 0.8)],
  },
  pillar: {
    steps: [
      leave("cracks", "center", 2.2, 5600, 500),
      STACK("pillar", 3.2, 0.34, 200),
      CRUMBS("center", 200),
      puff("mist", "center", 1.6, 1800, 500, { at: 200, strength: 0.3, swirl: 0.3 }),
      react("shake", 0.5, 1800),
    ],
    sounds: [say("heavy-thump", "center", 0.7, { at: 200 }), say("step-gravel", "center", 0.7)],
  },
};

const MEADOW_BLOOMS = [["#8e2f4f", 7, 0.34, 1, 500], ["#5f3a80", 6, 0.26, 0.8, 800], ["#b99a5c", 7, 0.2, 1.15, 1100]] as const;
const OMEN = (form: "flare" | "eyes" | "shed" | "gust" | "steam" | "shower", place: "source" | "center" | "targets", lasts: number, meters: number, at = 0): EffectStep =>
  ({ kind: "omen", from: "impact", at, lasts, place, form, meters });
export const DRUID_SIGNS: Readonly<Record<string, ChoiceStaging>> = {
  weather: {
    steps: [
      puff("murk", "hand", 0.42, 4800, 1200, { strength: 0.85, swirl: 1 }),
      puff("mist", "hand", 0.55, 4800, 1400, { strength: 0.7, swirl: 0.7 }),
      burst("hand", "fan", 46, 0.55, { at: 1400, lasts: 2600, opensMs: 2000, pull: 3.4, size: 0.012, tint: "core" }),
      lightUp("hand", 1.2, 2, 160, { at: 2900 }),
    ],
    sounds: [say("mist-in", "source", 0.5), say("step-puddle", "source", 0.35, { at: 1500 })],
  },
  bloom: {
    steps: [
      grow("flower", "hand", 1, 0.14, 0, 5000, { opensMs: 2200, glow: 0, petal: "#9c3a5c" }),
      ...MEADOW_BLOOMS.map(([petal, amount, size, radius, at]) => grow("flower", "center", amount, size, radius, 5300 - at, { at, sown: "patch", opensMs: 2200, glow: 0, petal })),
      toss("petal", "hand", "swirl", 12, 0.5, 0.022, { at: 2100, lasts: 2400, pull: 0.5, tint: "dark" }),
      lightUp("hand", 0.9, 2.5, 3000, { at: 1500 }),
    ],
    sounds: [say("step-grass", "source", 0.5), say("heal-breath", "source", 0.45, { at: 1600 })],
  },
  nature: {
    steps: [
      toss("leaf", "center", "swirl", 46, 0.9, 0.09, { lasts: 3600, pull: 0.45, tint: "body" }),
      toss("leaf", "center", "rise", 30, 1.8, 0.08, { at: 500, lasts: 3000, pull: 1.6, tint: "edge" }),
      toss("petal", "center", "swirl", 24, 0.7, 0.045, { at: 800, lasts: 2800, pull: 0.3, tint: "core" }),
    ],
    sounds: [say("step-grass", "center", 0.7), say("mist-in", "center", 0.4, { at: 500 })],
  },
  fire: {
    steps: [
      prop("log", "wood", "center", "ground", 0.8, 5600, { opensMs: 300, tint: "dark", trim: "edge" }),
      lick("bright", "center", 6, 0.75, 0.2, 3400, { at: 800 }),
      lightUp("center", 1.8, 3.5, 3000, { at: 800 }),
      puff("murk", "center", 0.22, 1800, 600, { at: 3900, strength: 0.7, swirl: 1.2 }),
    ],
    sounds: [say("fire-embers", "center", 0.5, { at: 800 })],
  },
};

export const SMALL_WONDERS: Readonly<Record<string, ChoiceStaging>> = {
  sensory: {
    steps: [OMEN("shower", "center", 3200, 1.3), lightUp("center", 1.2, 3.5, 2600)],
    sounds: [say("spark-gather", "center", 0.6), say("weave-hum", "center", 0.4, { at: 700 })],
  },
  fire: {
    steps: [0, 700].flatMap((at) => [
      burst("hand", "ball", 44, 2.4, { at, lasts: 500, pull: 5, size: 0.06, tint: "core" }),
      lightUp("hand", 2.4, 2.5, 200, { at }),
    ]),
    sounds: [say("fire-embers", "source", 0.6), say("fire-embers", "source", 0.5, { at: 700 })],
  },
  clean: {
    steps: [
      overgrow("islands", "body", 0.6, 1500, { glow: 0, opensMs: 200 }),
      OMEN("shed", "targets", 3200, 1, 900),
      burst("targets", "rise", 60, 1.3, { at: 2900, lasts: 1500, pull: -0.2, size: 0.045, tint: "core" }),
      lightUp("targets", 1.8, 3, 900, { at: 2900 }),
    ],
    sounds: [say("mist-in", "targets", 0.55, { at: 900 }), say("spark-gather", "targets", 0.4, { at: 2900 })],
  },
  flavor: {
    steps: [OMEN("steam", "source", 4400, 1), puff("mist", "source", 0.8, 4400, 500, { at: 0, swirl: 1.6, strength: 0.6 })],
    sounds: [say("fire-embers", "source", 0.4), say("mist-in", "source", 0.3, { at: 1800 })],
  },
  mark: {
    steps: [
      { kind: "sign", from: "impact", at: 0, lasts: 5600, place: "center", form: "script", matter: "burnt", meters: 0.65, drawMs: 2400, glow: 0 },
      toss("grain", "center", "fan", 22, 1, 0.025, { at: 2400, lasts: 900, pull: 8, tint: "dark" }),
    ],
    sounds: [say("weave-hum", "center", 0.45), say("step-puddle", "center", 0.25, { at: 2400 })],
  },
  trinket: {
    steps: [
      burst("hand", "inward", 70, 0.9, { lasts: 1100, pull: 0.1, size: 0.025, tint: "core" }),
      prop("bell", "metal", "hand", "palm", 0.38, 4700, { lift: 0.3, at: 700, opensMs: 1100, motion: "open", glow: 0.45 }),
      lightUp("hand", 1.4, 2.5, 3600, { at: 700 }),
    ],
    sounds: [say("spark-gather", "source", 0.4), say("shield-glass", "source", 0.3, { at: 700 })],
  },
};

export const WONDERS: Readonly<Record<string, ChoiceStaging>> = {
  voice: {
    steps: [
      wind("ripple", "source", 4, 1.3, 0.3, 1900, { opensMs: 950, to: 0.92, turns: 3.6 }),
      ...[0, 350, 700].map((at) => toss("grain", "source", "fan", 80, 7, 0.06, { at, lasts: 1100, pull: 3, tint: "dark" })),
      ...[250, 600].map((at) => CRUMBS("center", at)),
      leave("dust", "center", 3, 2800, 300),
      react("flinch", 0.9, 500, { at: 250, when: undefined }),
      react("shake", 0.6, 1400, { at: 300, when: undefined }),
    ],
    sounds: [say("thunder-hit", "source", 0.9), say("thunder-hit", "source", 0.5, { at: 500 })],
  },
  fire: {
    steps: [
      OMEN("flare", "source", 3600, 16),
      lick("bright", "hand", 30, 0.45, 0.2, 1100), lick("bright", "hand", 48, 0.8, 0.28, 2400, { at: 950 }),
      lightUp("source", 2.6, 5, 2800, { at: 300 }),
    ],
    sounds: [say("fire-burst", "source", 0.45), say("fire-embers", "source", 0.6, { at: 200 }), say("fire-burst", "source", 0.55, { at: 950 })],
  },
  tremor: {
    steps: [
      leave("cracks", "center", 2.8, 4200, 600),
      ...[0, 500, 1000, 1500, 2000].map((at) => toss("shard", "center", "rise", 34, 2.2, 0.1, { at, lasts: 700, pull: 12, tint: "dark" })),
      puff("mist", "center", 3, 3000, 600, { strength: 0.18, swirl: 0.2 }),
      leave("dust", "center", 3, 4000, 900),
      react("shake", 0.8, 2600, { when: undefined }),
    ],
    sounds: [say("heavy-thump", "center", 0.5), say("step-gravel", "center", 0.8, { at: 300 }), say("heavy-thump", "center", 0.4, { at: 1300 })],
  },
  sound: {
    steps: [
      wind("ripple", "center", 5, 3, 0.35, 3200, { opensMs: 1200, to: 0.65, turns: 0 }),
      ...[0, 1000].map((at) => toss("grain", "center", "rise", 40, 1.8, 0.06, { at, lasts: 700, pull: 12, tint: "dark" })),
      react("flinch", 0.9, 500, { at: 500, when: undefined }),
    ],
    sounds: [say("thunder-hit", "center", 0.8), say("mock-voice", "center", 0.4, { at: 500 })],
  },
  doors: {
    steps: [
      OMEN("gust", "source", 2000, 12),
      wind("front", "source", 3, 4, 0.3, 1100, { opensMs: 800, to: 1 }),
      toss("shard", "center", "fan", 40, 6, 0.14, { lasts: 1600, pull: 9, tint: "dark" }),
      leave("blown", "center", 2.8, 3400, 300),
      react("flinch", 1.2, 500, { at: 250, when: undefined }),
      react("shake", 0.7, 900, { at: 400, when: undefined }),
    ],
    sounds: [say("door-open", "source", 0.9), say("blunt-hit", "source", 0.7, { at: 500 })],
  },
  eyes: {
    steps: [OMEN("eyes", "source", 4600, 1), puff("murk", "source", 0.5, 4200, 900, { at: 200, strength: 0.18, swirl: 0.8 })],
    sounds: [say("psychic-hit", "source", 0.45), say("weave-hum", "source", 0.4, { at: 300 })],
  },
};

const resize = (size: number, motes: "fan" | "inward", sound: string): ChoiceStaging => ({
  steps: [
    gather(0.18, 18),
    react("vanish", 1, 4000, { when: undefined }),
    double("solid", "targets", "resize", [0, 0, 0], 4000, { pose: "live", size, opensMs: 1500, glow: 0 }),
    toss("grain", "targets", motes, 90, motes === "fan" ? 3 : 2.2, 0.06, { at: 200, lasts: 1500, pull: 0, tint: "edge" }),
    puff("glow", "targets", size, 2400, 700, { strength: 0.3, swirl: 0.6 }),
    leave("dust", "targets", size * 1.3, 3600, 700),
  ],
  sounds: [say(sound, "targets", 0.6), say("heavy-thump", "targets", size > 1 ? 0.55 : 0.2, { at: 1400 })],
});
export const RESIZED: Readonly<Record<string, ChoiceStaging>> = { enlarge: resize(1.8, "fan", "weave-hum"), reduce: resize(0.5, "inward", "veil-fall") };

export const HARDENED_MUD: ChoiceStaging = {
  steps: [
    pour("mire", "center", 1, 5.4, 5600, { lift: 0.18, opensMs: 500 }),
    react("sink", 0.3, 4000, { at: 200, when: undefined }),
    ROCKS(48, 1.2, 2.8, 1500, 600),
    ROCKS(16, 0.95, 0.45, 1700, 500),
    overgrow("whole", "body", 1, 3600, { at: 1800, matter: "stone", course: "up", glow: 0, opensMs: 4200 }),
    { ...leave("cracks", "center", 3.2, 3900, 500), at: 1800 },
    puff("mist", "center", 3, 1600, 500, { at: 1700, strength: 0.18, swirl: 0.2 }),
    toss("shard", "targets", "rise", 24, 1.4, 0.12, { at: 2100, lasts: 900, pull: 10, tint: "dark" }),
    react("freeze", 1, 2400, { at: 2000, when: undefined }),
  ],
  sounds: [say("step-puddle", "center", 0.5), say("heavy-thump", "center", 0.7, { at: 1500 }), say("step-gravel", "center", 0.6, { at: 2200 })],
};
