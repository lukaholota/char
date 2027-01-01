import type { EffectPresentation, EffectRecipe, EffectSound, EffectStep, PropStep, SlashStep } from "../effect-steps";
import { burst, circle, figure, fly, gather, grow, inscribe, leave, lick, lightUp, limb, paint, pour, present, puff, say, thread, toss, prop, wind, FLAME, ACID, rune, build, standAt } from "../presentation-parts";

const stage = (recipe: EffectRecipe, palette: EffectPresentation["palette"], steps: readonly EffectStep[], sounds: readonly EffectSound[]) =>
  present(recipe, palette, [gather(0.12, 10), ...steps], sounds);
const hear = (name: string, gain: number, at = 0) => say(name, "center", gain, { at });
const sweep = (form: SlashStep["form"], size: number, at: number, lasts: number): SlashStep => ({ kind: "slash", from: "impact", at, lasts, form, size });

const DOOR_BARS = [{ lift: -0.45, at: 0 }, { lift: 0.05, at: 550 }, { lift: 0.55, at: 1100 }] as const;
const dropBar = ({ lift, at }: (typeof DOOR_BARS)[number]): EffectStep[] => [
  prop("band", "metal", "center", "body", 1.05, 4600 - at, { at, turn: 0, radius: 0, lift, motion: "fall", opensMs: 280, tint: "body", trim: "dark" }),
  { ...toss("grain", "center", "ball", 16, 0.8, 0.028, { lasts: 700, pull: 5, tint: "edge" }), at: at + 280 },
  { ...lightUp("center", 1.8, 3, 220), at: at + 280 },
];
const WISPS = [
  { turn: -1.2, radius: 1.3, lift: 0.2, turns: 0.2, size: 0.4, flashAt: 300 },
  { turn: 0.5, radius: 0.9, lift: 1.35, turns: -0.24, size: 0.32, flashAt: 1000 },
  { turn: 1.9, radius: 1.7, lift: -0.3, turns: 0.15, size: 0.46, flashAt: 1700 },
  { turn: 3.6, radius: 1.2, lift: 0.8, turns: -0.18, size: 0.36, flashAt: 2600 },
] as const;
const floatWisp = ({ turn, radius, lift, turns, size, flashAt }: (typeof WISPS)[number]): EffectStep[] => {
  const orbit = (at: number, ball: number, lasts: number, tint: "core" | "body") =>
    prop("orb", "light", "center", "body", ball, lasts, { at, turn: turn + turns * Math.PI * 2 * (at / 1000), radius, lift, turns, tint, trim: "body", glow: 1, motion: "open", opensMs: 300 });
  return [orbit(0, size, 5600, "body"), orbit(flashAt, size * 1.4, 900, "core"), { ...lightUp("center", 2.4, 5, 320), at: flashAt }];
};

const FLAME_GESTURES = [
  { at: 100, inHand: 0.14, onGround: 0.45, reach: 0.12 },
  { at: 1400, inHand: 0.3, onGround: 1.3, reach: 0.35 },
  { at: 2700, inHand: 0.1, onGround: 0.3, reach: 0.08 },
] as const;

const VALUE_TURNS = [
  { at: 0, matter: "stone", tint: "edge", lasts: 1500 },
  { at: 1200, matter: "metal", tint: "body", lasts: 1500 },
  { at: 2400, matter: "stone", tint: "edge", lasts: 1500 },
  { at: 3600, matter: "metal", tint: "body", lasts: 2000 },
] as const;

const BLADE_METERS = 0.95;
const climbBlade = (form: "shard" | "orb", matter: "glass", size: number, tint: "body" | "edge", look: Partial<PropStep>) =>
  [0.3, 0.42, 0.54, 0.66, 0.78].map((height, step) =>
    prop(form, matter, "hand", "palm", size, 3600 - step * 350, { at: 500 + step * 350, lift: height * BLADE_METERS - size / 2, radius: 0.04, turn: Math.PI / 2, tint, trim: "core", opensMs: 250, ...look }));

const BLADE_ICE = [[0.28, 1, 0.26], [0.36, -1, 0.17], [0.47, -1, 0.24], [0.6, 1, 0.2], [0.68, -1, 0.14], [0.76, 1, 0.2]] as const;

const JUMBLED_GLYPHS = ["rune", "chevron", "pointer", "crescent"] as const;
const REWRITTEN_GLYPHS = ["bone", "ring", "chevron", "rune"] as const;
const SCRIPT_PHASES = [0, 1, 2, 3, 4] as const;
/// Знаки повзуть зі сплутаних місць у рівні рядки й на півдорозі стають іншою азбукою.
const SCRIPT_TURN = 0.45;
const SCRIPT_SCALE = 1.45;
const SCRIPT_FRONT = 0.22 * SCRIPT_SCALE;
const writeGlyph = (cell: number): PropStep[] => SCRIPT_PHASES.map((phase) => {
  const astray = 1 - phase / (SCRIPT_PHASES.length - 1);
  const isRewritten = phase > 2;
  const form = (isRewritten ? REWRITTEN_GLYPHS : JUMBLED_GLYPHS)[(cell * 3 + Math.floor(cell / 4)) % 4];
  const side = (((cell % 4) - 1.5) * 0.22 + (((cell * 7 + 3) % 11) - 5) * 0.05 * astray) * SCRIPT_SCALE;
  const rise = ((1.5 - Math.floor(cell / 4)) * 0.28 + (((cell * 5 + 1) % 9) - 4) * 0.055 * astray) * SCRIPT_SCALE;
  const tint = isRewritten ? "body" : "dark";
  return prop(form, isRewritten ? "light" : "cloth", "center", "body", 0.19 * SCRIPT_SCALE, phase === 4 ? 1700 : 900, { at: 400 + phase * 700, turn: SCRIPT_TURN + Math.atan2(side, SCRIPT_FRONT), radius: Math.hypot(side, SCRIPT_FRONT), lift: 0.75 + rise, points: form === "bone" ? "along" : "up", motion: phase === 4 ? "hang" : "tremble", opensMs: 100, tint, trim: tint, glow: isRewritten ? 0.7 : 0 });
});

const FEAST = [
  { form: "coin", matter: "wood", size: 1.5, at: 300, turn: 0, radius: 1.35, lift: -0.02, points: "out", tint: "dark" },
  { form: "loaf", matter: "cloth", size: 0.9, at: 700, turn: -0.22, radius: 1.5, lift: 0.08, points: "up", tint: "edge" },
  { form: "loaf", matter: "cloth", size: 0.75, at: 1000, turn: 0.32, radius: 1.35, lift: 0.08, points: "up", tint: "edge" },
  { form: "loaf", matter: "cloth", size: 0.6, at: 1300, turn: -0.05, radius: 1.05, lift: 0.08, points: "up", tint: "edge" },
  { form: "bell", matter: "wood", size: 0.6, at: 1500, turn: -0.95, radius: 1.25, lift: 0, points: "down", tint: "edge" },
  { form: "jug", matter: "stone", size: 1.25, at: 2000, turn: 0.95, radius: 1.25, lift: 0, points: "up", tint: "edge" },
] as const;
const setDown = ({ form, matter, size, at, turn, radius, lift, points, tint }: (typeof FEAST)[number]): EffectStep[] => [
  prop(form, matter, "center", "ground", size, 5600 - at, { at, turn, radius, lift, points, motion: "fall", opensMs: 350, tint, trim: form === "loaf" ? "core" : tint, glow: form === "loaf" ? 0.12 : 0 }),
  { ...toss("grain", "center", "ball", 8, 0.9, 0.022, { lasts: 500, pull: 5, tint: "dark" }), at: at + 340 },
];

const ROCKFALLS = [{ at: 700, size: 0.75 }, { at: 2300, size: 1 }] as const;

const QUIVER = { aside: -0.62, ahead: 0.3, size: 0.8, sunk: 0.3 };
const QUIVER_ARROWS = [
  { aside: -0.06, ahead: 0.02, size: 0.92 }, { aside: 0.055, ahead: -0.035, size: 0.86 }, { aside: 0, ahead: 0.06, size: 1 },
  { aside: -0.02, ahead: -0.06, size: 0.89 }, { aside: 0.07, ahead: 0.035, size: 0.96 },
] as const;
const igniteArrow = ({ aside, ahead, size }: (typeof QUIVER_ARROWS)[number], index: number): EffectStep[] => {
  const at = 800 + index * 320;
  const spot = standAt(QUIVER.aside + aside, QUIVER.ahead + ahead);
  const flame = (side: number, tint: "body" | "core", rise: number) =>
    prop("shard", "light", "center", "ground", side, 5200 - at, { ...spot, at, lift: size + QUIVER.sunk - 0.1 + rise, tint, trim: "core", glow: 1, motion: "tremble", opensMs: 150 });
  return [
    prop("arrow", "wood", "center", "ground", size, 5200, { ...spot, lift: QUIVER.sunk, motion: "open", opensMs: 250 }),
    flame(0.2, "body", 0),
    flame(0.11, "core", 0.1),
    { ...lightUp("center", 1.6, 2.5, 220), at },
  ];
};

const CORDON = [
  { turn: 0.3, radius: 1.2 }, { turn: 1.25, radius: 1.35 }, { turn: 2.5, radius: 1.15 },
  { turn: 3.35, radius: 1.3 }, { turn: 4.45, radius: 1.2 }, { turn: 5.5, radius: 1.4 },
] as const;
const GUARD_ARROW = { size: 1.4, sunk: -0.12, fletching: 0.85, shudders: 450 };
const holdFor = (from: number, until: number) => ({ at: from, lasts: Math.round(Math.max((until - from) * 1.25, until - from + 450, 900)) });
const guardArrow = (spot: (typeof CORDON)[number], index: number): EffectStep[] => {
  const { size, sunk, fletching, shudders } = GUARD_ARROW;
  const stuck = { ...spot, lift: sunk, points: "down", tint: "body", trim: "core" } as const;
  const show = (from: number, until: number, motion: PropStep["motion"], opensMs: number) =>
    prop("arrow", "wood", "center", "ground", size, 0, { ...stuck, motion, opensMs, ...holdFor(from, until) });
  const [first, second] = [1300 + index * 240, 3000 + index * 240];
  return [
    show(index * 110, first, "fall", 320),
    ...[first, second].flatMap((at, round) => [
      show(at, at + shudders, "tremble", 40),
      show(at + shudders, round ? 5600 : second, "open", 1),
      prop("star", "light", "center", "ground", 0.42, 900, { ...spot, at, lift: size * fletching + sunk - 0.23, tint: "core", trim: "edge", glow: 1, motion: "open", opensMs: 120 }),
    ]),
  ];
};

const GLINTS = [
  { at: 150, turn: 0.4, radius: 0.75, lift: 2.7, size: 0.3 }, { at: 360, turn: 2.6, radius: 0.5, lift: 2.05, size: 0.22 },
  { at: 640, turn: 4.9, radius: 0.85, lift: 2.4, size: 0.34 }, { at: 820, turn: 1.5, radius: 0.9, lift: 1.5, size: 0.24 },
  { at: 1150, turn: 3.7, radius: 0.6, lift: 3, size: 0.28 }, { at: 1330, turn: 5.8, radius: 0.55, lift: 1.05, size: 0.22 },
  { at: 1600, turn: 0.9, radius: 1.15, lift: 0.75, size: 0.3 }, { at: 1960, turn: 4.2, radius: 1, lift: 1.9, size: 0.26 },
  { at: 2200, turn: 2, radius: 0.8, lift: 2.9, size: 0.22 }, { at: 2550, turn: 5.2, radius: 1.2, lift: 0.2, size: 0.34 },
] as const;
const throwGlint = ({ at, turn, radius, lift, size }: (typeof GLINTS)[number], index: number): EffectStep[] => [
  prop("star", "light", "center", "ground", size, 950, { at, turn, radius, lift, tint: index % 3 ? "body" : "core", trim: "core", glow: 1, motion: "open", opensMs: 130 }),
  ...(index % 2 ? [] : [{ ...lightUp("center", 2.6, 5, 240), at }]),
];

const BERRIES = [
  { turn: 0.3, radius: 0.04, lift: 0.14, size: 0.13 },
  { turn: 2.4, radius: 0.12, lift: 0.07, size: 0.115 },
  { turn: 4.2, radius: 0.1, lift: 0.2, size: 0.105 },
  { turn: 1.3, radius: 0.15, lift: 0.03, size: 0.12 },
  { turn: 5.4, radius: 0.13, lift: 0.13, size: 0.11 },
] as const;

export const OBJECTS_AND_PLACES_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "alarm": stage("zone", paint("#fffbe8", "#e8d8a0", "#9a8650", "#3a331f"), [
    prop("thorn", "wood", "center", "ground", 0.65, 5600, { count: 5, radius: 1.5, turn: 0.5, motion: "fall", opensMs: 300, tint: "dark", trim: "edge" }),
    thread("rings", "center", 1, 0.018, 5300, { at: 300, tall: 0.44, radius: 1.5, sag: 0, glow: 0.7, opensMs: 800 }),
    prop("bell", "metal", "center", "ground", 0.4, 2000, { at: 1100, radius: 1.5, turn: 0.5, lift: 0.03, motion: "swing", opensMs: 100 }),
    prop("bell", "metal", "center", "ground", 0.4, 2900, { at: 3100, radius: 1.5, turn: 0.5, lift: 0.03, opensMs: 100 }),
    { ...lightUp("center", 1.4, 4, 260), at: 1200 },
  ], [hear("weave-hold", 0.5, 300), hear("shield-glass", 0.45, 1200)]),

  "arcane-lock": present("touch", paint("#ffe6a8", "#8d97a6", "#4a505e", "#121016"), [
    gather(0.12, 10),
    ...DOOR_BARS.flatMap(dropBar),
    { ...leave("dust", "center", 1, 3200, 300), at: 250 },
  ], [hear("weave-hum", 0.45), ...DOOR_BARS.map(({ at }) => hear("door-close", 0.6, at + 280))]),

  "catapult": present("projectile", paint("#a58862", "#8a6c48", "#5e4a32", "#2c2218"), [
    gather(0.2, 14),
    fly("straight", "shaft", 0.25, 520, 9, { minMs: 500, maxMs: 800, carries: { chip: "grain", size: 0.4 } }),
    puff("murk", "source", 0.35, 600, 160, { from: "flight", swirl: 1.4, strength: 0.25 }),
    leave("dust", "source", 1.3, 1400, 200),
    { ...puff("murk", "targets", 0.9, 900, 160, { strength: 0.65 }), when: "hit" },
    { ...leave("dust", "targets", 1.4, 1600, 180), when: "hit" },
    { ...toss("grain", "targets", "ball", 9, 3, 0.16, { lasts: 1300, pull: 6, tint: "edge" }), when: "hit" },
    { ...sweep("blow", 0.6, 0, 260), when: "hit" },
    burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" }),
  ], [
    { name: "arrow-loose", from: "flight", at: 0, gain: 0.7, place: "source" },
    say("blunt-hit", "targets", 0.85, { when: "hit" }),
    say("spell-pass", "targets", 0.4, { when: "miss" }),
  ], 170),
  "clairvoyance": stage("zone", paint("#f2f8ff", "#a9c4e4", "#3a5f9a", "#1c2638"), [
    puff("mist", "center", 1.1, 4400, 500, { swirl: 2.4, strength: 0.75 }),
    toss("grain", "center", "inward", 60, 1.4, 0.02, { lasts: 1400, pull: 0, tint: "core" }),
    limb("eye", "veil", "center", 0.34, 3400, { at: 900, rise: 1.35, opensMs: 1300, glow: 0.45 }),
    { ...lightUp("center", 1.6, 4, 500), at: 2200 },
  ], [hear("mist-in", 0.6), hear("weave-hum", 0.4, 500)]),
  "continual-flame": stage("touch", paint("#a8dcff", "#4cb0ff", "#1c50c8", "#565660"), [
    prop("snowball", "stone", "center", "ground", 0.17, 6200, { count: 7, radius: 0.27, lift: -0.05, motion: "open", opensMs: 300, tint: "dark", trim: "dark" }),
    ...[200, 400, 600].map((at) => lick("bright", "center", 24, 0.55, 0.07, 6000 - at, { at })),
    { ...lightUp("center", 3.2, 9, 5600), at: 400 },
  ], [hear("radiant-hit", 0.35, 500)]),

  "control-flames": { ...stage("zone", paint("#ffcf6a", "#ff6410", "#b82604", "#2a1208"), [
    ...FLAME_GESTURES.flatMap(({ at, inHand, onGround, reach }) => [
      lick("bright", "hand", 14, inHand, 0.05, 1100, { at }),
      lick("bright", "center", 24, onGround, reach, 1100, { at }),
      { ...lightUp("center", 2.4, 5, 700), at },
    ]),
    leave("scorch", "center", 0.9, 4200),
  ], [hear("fire-gather", 0.4), hear("fire-embers", 0.45, 500), hear("fire-burst", 0.3, 1400)]), castFrom: "palm" },
  "cordon-of-arrows": stage("zone", paint("#fff4d8", "#d9b26a", "#8a5a2a", "#2e2014"), [
    ...CORDON.flatMap(guardArrow),
    toss("grain", "center", "ball", 40, 3, 0.025, { at: 320, lasts: 700, pull: 6, tint: "dark" }),
    { ...leave("dust", "center", 1.5, 3600, 300), at: 320 },
  ], [hear("arrow-loose", 0.5), hear("pierce-hit", 0.55, 340), hear("arrow-loose", 0.3, 1300), hear("arrow-loose", 0.3, 3000)]),

  "create-food-and-water": stage("zone", paint("#fbe8bc", "#4c84a8", "#c8903c", "#62442a"), [
    ...FEAST.flatMap(setDown),
    pour("globe", "center", 1, 0.24, 1500, { at: 2500, opensMs: 800, lift: 0.8, clear: 0.6, foam: 0.25, breaks: true }),
    pour("pool", "center", 1, 0.45, 1700, { at: 3850, opensMs: 300, clear: 0.7 }),
    leave("dust", "center", 1.8, 4200, 900),
    { ...lightUp("center", 2.2, 5, 4200), at: 500 },
  ], [hear("arcane-gather", 0.45), ...[650, 1750, 2350].map((at) => hear("heavy-thump", 0.25, at)), hear("step-puddle", 0.5, 3850)]),
  "dancing-lights": stage("zone", paint("#fffbe6", "#ffe58a", "#7ec8ff", "#2a2c48"), [
    puff("glow", "center", 0.5, 5600, 600, { swirl: 0.4, strength: 0.2 }),
    burst("center", "swirl", 24, 0.6, { pull: -0.15, size: 0.03, lasts: 5200, tint: "core" }),
    ...WISPS.flatMap(floatWisp),
  ], [hear("missile-note", 0.45, 250), hear("missile-note", 0.35, 950), hear("missile-note", 0.45, 1650)]),
  "distort-value": stage("touch", paint("#fff2b8", "#d9a52e", "#3f9a82", "#1f3a30"), [
    ...VALUE_TURNS.flatMap(({ at, matter, tint, lasts }) => [
      prop("jug", matter, "hand", "palm", 0.42, lasts, { at, tint, trim: "dark", opensMs: 250 }),
      burst("hand", "ball", 14, 0.7, { at, lasts: 500, pull: 0, size: 0.012, tint: "core" }),
      { ...lightUp("hand", 2, 3, 300), at },
    ]),
  ], [hear("shield-glass", 0.3, 1000), hear("acid-hit", 0.25, 250)]),

  "druidcraft": { ...present("summon", paint("#fff2b8", "#6d9450", "#efc3d6", "#3a2a18"), [
    grow("flower", "hand", 1, 0.16, 0, 4600, { opensMs: 2300, glow: 0.12 }),
    lightUp("hand", 1.6, 3, 2400),
    { ...lightUp("hand", 2.6, 3, 3000), at: 1700 },
    burst("hand", "ball", 14, 0.12, { at: 1700, lasts: 2400, pull: -0.04, size: 0.011, tint: "core" }),
  ], [say("step-grass", "source", 0.5), say("heal-breath", "source", 0.35, { at: 1500 })]), castFrom: "palm" },
  "elemental-weapon": stage("touch", paint("#eef6ff", "#c8d4e4", "#3ab8e8", "#5a6272"), [
    prop("sword", "metal", "hand", "palm", BLADE_METERS, 4400, { turn: 0, tint: "body", trim: "dark" }),
    ...BLADE_ICE.map(([height, side, size], step) => prop("shard", "glass", "hand", "palm", size, 3600 - step * 250, { at: 500 + step * 250, lift: height * BLADE_METERS - size / 2, radius: 0.05, turn: side * Math.PI / 2, tint: "edge", trim: "core", opensMs: 250, glow: 0.7, ends: "break" })),
    { ...puff("mist", "hand", 0.55, 2600, 700, { strength: 0.45, swirl: 2 }), at: 900 },
    toss("grain", "hand", "ball", 40, 0.7, 0.022, { at: 1400, lasts: 2400, pull: 3, tint: "core" }),
    { ...lightUp("hand", 2.2, 3.5, 2600), at: 600 },
  ], [hear("blade-swing", 0.6), hear("frost-gather", 0.45, 500), hear("ice-settle", 0.4, 2100)]),
  "elementalism": { ...stage("zone", paint("#ffffff", "#3fa9ff", "#ff6a10", "#8a5a22"), [
    lick("bright", "hand", 30, 0.38, 0.06, 1100),
    pour("crown", "hand", 1, 0.3, 1100, { at: 1100, clear: 0.6, foam: 0.6 }),
    prop("orb", "glass", "hand", "palm", 0.26, 1100, { at: 1100, tint: "body", trim: "core", motion: "tremble", opensMs: 200 }),
    puff("mist", "hand", 0.8, 1100, 250, { at: 2200, swirl: 5, strength: 0.75 }),
    wind("spiral", "source", 2, 0.5, 0.09, 1200, { at: 2200, tint: "core", to: 1.05, turns: 1, opensMs: 300 }),
    prop("shard", "stone", "hand", "palm", 0.32, 1500, { at: 3300, count: 5, radius: 0.35, tall: 0.24, turns: 0.4, tint: "dark", motion: "spread", opensMs: 300, ends: "break" }),
    toss("grain", "hand", "ball", 30, 1, 0.032, { at: 3300, lasts: 1100, pull: 5, tint: "dark" }),
  ], [say("fire-gather", "source", 0.35), say("frost-gather", "source", 0.3, { at: 1100 }), say("step-stone", "source", 0.5, { at: 3300 })]), castFrom: "palm" },
  "fetid-blade": stage("touch", ACID, [
    prop("sword", "metal", "hand", "palm", BLADE_METERS, 4400, { tint: "dark", trim: "edge" }),
    ...climbBlade("orb", "glass", 0.065, "body", { glow: 0.5, motion: "tremble" }),
    toss("grain", "hand", "rise", 40, 0.4, 0.016, { at: 300, lasts: 3800, pull: -0.25, tint: "body" }),
    { ...lightUp("hand", 1.4, 2.5, 2600), at: 600 },
  ], [hear("acid-hit", 0.55), hear("blade-swing", 0.3)]),
  "flame-arrows": stage("touch", FLAME, [
    prop("quiver", "wood", "center", "ground", QUIVER.size, 5400, { ...standAt(QUIVER.aside, QUIVER.ahead), motion: "open", opensMs: 250, tint: "dark", trim: "edge" }),
    ...QUIVER_ARROWS.flatMap(igniteArrow),
  ], [hear("fire-hit", 0.35, 800), hear("fire-hit", 0.45, 1450), hear("fire-hit", 0.55, 2100)]),
  "flaming-sphere": present("zone", FLAME, [
    gather(0.16, 14),
    fly("straight", "flame", 0.42, 600, 7, { minMs: 500, maxMs: 900 }),
    puff("blaze", "center", null, 5200, 350, { swirl: 3, strength: 1 }),
    { kind: "vortex", from: "impact", at: 0, lasts: 4200, place: "center", turn: 1 },
    burst("center", "swirl", 60, 3.2, { pull: 0, size: 0.045, lasts: 4200 }),
    leave("scorch", "center", null, 6500),
    lightUp("center", 3, 7, 2400),
  ], [
    { name: "fire-launch", from: "flight", at: 0, gain: 0.6, place: "source" },
    hear("fire-burst", 0.7),
    hear("fire-embers", 0.5, 500),
  ]),

  "galders-tower": stage("zone", paint("#ffc870", "#a89d89", "#4a5561", "#4a3524"), [
    build("keep", "center", 2.1, 4.9, 6000, { opensMs: 2600, glow: 0 }),
    ...[900, 1400, 1900, 2400].map((at) => toss("grain", "center", "ball", 34, 3.4, 0.08, { at, lasts: 900, pull: 9, tint: "body" })), leave("dust", "center", 2.4, 4400, 500),
    { ...lightUp("center", 1.8, 5, 1600), at: 2700 },
  ], [hear("weave-hum", 0.45), hear("heavy-thump", 0.45, 900), hear("heavy-thump", 0.5, 1700), hear("heavy-thump", 0.65, 2500)]),

  "goodberry": { ...stage("touch", paint("#ffd9dd", "#e0203c", "#4f8f35", "#2a0a10"), [
    grow("shoot", "hand", 1, 0.3, 0, 6000, { opensMs: 1500, glow: 0.05 }),
    ...BERRIES.flatMap(({ turn, radius, lift, size }, index) => [
      prop("orb", "glass", "hand", "palm", 0.08, 1500, { at: 600 + index * 130, turn, radius, lift, tint: "edge", motion: "open", opensMs: 500 }),
      prop("orb", "glass", "hand", "palm", size, 3800 - index * 130, { at: 2000 + index * 130, turn, radius, lift, tint: "body", trim: "core", glow: 0.35, motion: "open", opensMs: 600 }),
    ]),
    { ...lightUp("hand", 1.4, 2, 2400), at: 2200 },
  ], [hear("step-grass", 0.6), hear("heal-breath", 0.45, 700)]), castFrom: "palm" },
  "identify": { ...stage("touch", paint("#ffffff", "#8fe0ec", "#3a8aa8", "#142830"), [
    prop("jug", "metal", "hand", "palm", 0.3, 4800, { tint: "edge", trim: "dark" }),
    prop("lens", "glass", "hand", "palm", 0.3, 4400, { at: 400, turn: 0, lift: 0.46, points: "out", motion: "hang", opensMs: 300, tint: "core", trim: "body", glow: 0.3 }),
    ...[{ at: 900, lift: 0.04 }, { at: 1900, lift: 0.18 }, { at: 2900, lift: 0.32 }].flatMap(({ at, lift }) => [
      prop("rune", "light", "hand", "palm", 0.07, 1100, { at, count: 7, radius: 0.19, tall: 0.05, turns: 0.35, lift, motion: "open", opensMs: 350, tint: "body", trim: "core", glow: 1 }),
      { ...lightUp("hand", 1.6, 2, 300), at },
    ]),
  ], [hear("missile-note", 0.4, 900), hear("missile-note", 0.45, 1900), hear("missile-note", 0.5, 2900)]), castFrom: "palm" },

  "illusory-script": stage("touch", paint("#fbf0d8", "#7a2ac8", "#3fc8b8", "#241a34"), [
    prop("scroll", "bone", "center", "body", 1.6 * SCRIPT_SCALE, 5000, { turn: SCRIPT_TURN, lift: 0.75, tint: "core", trim: "edge", motion: "open", opensMs: 450 }),
    ...[...Array(16).keys()].flatMap(writeGlyph),
    ...(["rune", "chevron", "crescent"] as const).map((form, index) => prop(form, "light", "center", "body", 0.46, 3400, { at: 1500 + index * 250, count: 2, radius: 1.6 + index * 0.1, turns: 0.3, turn: index * 1.05, lift: index * 0.5 + 0.2, tint: "edge", trim: "body", glow: 1, opensMs: 500 })),
    { ...lightUp("center", 1.8, 3, 2600), at: 1500 },
  ], [hear("veil-fall", 0.55), hear("weave-hum", 0.35, 1900)]),

  "immovable-object": stage("touch", paint("#ffffff", "#a9bccf", "#566a80", "#1a222c"), [
    prop("hammer", "metal", "center", "body", 1.3, 4800, { turn: 0, lift: 0.2, points: "along", motion: "open", opensMs: 200 }),
    ...ROCKFALLS.flatMap(({ at, size }): EffectStep[] => [
      prop("shard", "stone", "center", "body", size, 1400, { at, lift: 0.2 + size * 0.6, motion: "fall", opensMs: 800, ends: "break", tint: "edge", trim: "dark" }),
      { ...burst("center", "ball", 34, 2.6, { chip: "grain", pull: 7, size: 0.035, lasts: 1100, tint: "edge" }), at: at + 1350 },
      { ...lightUp("center", 2.2, 4, 240), at: at + 850 },
    ]),
    { ...leave("dust", "center", 1.3, 2400, 400), at: 2050 },
  ], [hear("door-close", 0.5), ...ROCKFALLS.map(({ at }) => hear("heavy-thump", 0.7, at + 850))]),

  "jims-glowing-coin": present("projectile", paint("#fffbe0", "#ffd23a", "#e09a10", "#5a4410"), [
    gather(0.1, 8),
    fly("wander", "dart", 0.05, 300, 9, { minMs: 450, maxMs: 800, carries: { chip: "coin", size: 0.26 } }),
    prop("coin", "metal", "center", "overhead", 0.48, 3600, { lift: 0.1, turns: 1.1, opensMs: 100, glow: 0.7 }),
    ...GLINTS.flatMap(throwGlint),
  ], [
    { name: "arrow-loose", from: "flight", at: 0, gain: 0.35, place: "source" },
    hear("shield-glass", 0.55),
    hear("missile-note", 0.45, 900),
  ]),

  "knock": present("projectile", paint("#fdf6ff", "#b49bff", "#6a52d8", "#1c1636"), [
    gather(0.2, 16),
    fly("straight", "dart", 0.06, 260, 34),
    burst("center", "inward", 70, 1.4, { pull: 0, lasts: 800, size: 0.025 }),
    prop("padlock", "metal", "center", "body", 0.55, 900, { turn: 0, radius: 0.28, lift: 0.22, motion: "tremble", opensMs: 150, ends: "break", tint: "core", trim: "edge", glow: 0.25 }),
    prop("shard", "metal", "center", "body", 0.34, 1300, { at: 900, count: 9, radius: 0.85, tall: 0.8, lift: 0.22, points: "out", motion: "spread", opensMs: 300, ends: "break", tint: "edge", trim: "core", glow: 0.6 }),
    { ...sweep("blow", 1.1, 900, 350) },
    toss("grain", "center", "ball", 40, 4, 0.03, { at: 900, lasts: 1100, pull: 6, tint: "dark" }),
    { ...leave("dust", "center", 1.2, 1900, 300), at: 900 },
    { ...lightUp("center", 3.2, 5, 420), at: 900 },
  ], [
    { name: "arcane-gather", from: "start", at: 0, gain: 0.4, place: "source" },
    hear("heavy-thump", 0.7),
    hear("door-open", 0.8, 900),
  ]),
};
