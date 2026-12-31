import type { CirclesStep, EffectPresentation, FigureStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, limb, paint, present, puff, rift, say, thread, toss, drape, pour, prop, grow, overgrow, summon, wind } from "../presentation-parts";

const LAMP = paint("#fffdf0", "#ffe39a", "#e8b44a", "#6a5426");
const LINKED = paint("#e6fffb", "#35e0c0", "#7a5cff", "#10283a");
const LIPS = paint("#fff4ea", "#c8c0b4", "#8a8078", "#241c18");
const PEBBLE = paint("#fff3d6", "#ffa13a", "#a8642a", "#6a5a46");
const TEMPERED = paint("#ffffff", "#aee0ff", "#4f9bff", "#1c2a44");
const PAINTED = paint("#ffd94a", "#ff6fae", "#2fc2a8", "#23233a");
const WET_EARTH = paint("#c9a578", "#94704a", "#664a30", "#2a1d12");
const SLATE = paint("#eceae4", "#a3a099", "#6d6a63", "#34322e");
const MIRAGE = paint("#f6eaff", "#b48cff", "#43c8d8", "#22183a");
const FURROW = paint("#ffe9b0", "#6e4a28", "#4a3018", "#2a1a0c");
const ROPE = paint("#fff4dc", "#ffe0b4", "#7d7f92", "#1c1712");
const BARK = paint("#e6ffb8", "#7fb83a", "#8a5a2c", "#3a2a14");
const SKETCH = paint("#ffffff", "#f08a3c", "#3c7ff0", "#1d2333");
const SKY = paint("#ffffff", "#cfe6ff", "#86b6ee", "#41597c");
const FILAMENT = paint("#ffffff", "#d6f4ea", "#8fd3bd", "#24443a");
const DISK = paint("#f4f8ff", "#86a8ff", "#4a5fe0", "#172048");
const SURF = paint("#ffffff", "#8fe0dc", "#2e96a8", "#10353c");

const HELD_PEBBLES = [{ turn: 0.4, size: 0.072 }, { turn: 2.5, size: 0.062 }, { turn: 4.6, size: 0.082 }] as const;

const SKY_LETTERS = [
  ...[0, 1, 2, 3].map((row) => [-0.95, row] as const), [-0.6, 1.5] as const,
  ...[0, 1, 2, 3].map((row) => [-0.25, row] as const), ...[0, 1, 2, 3].map((row) => [0.6, row] as const),
];

const raise = (form: FigureStep["form"], size: number, lasts: number, motion: FigureStep["motion"] = "rise", more: Partial<FigureStep> = {}) =>
  figure(form, "center", size, lasts, { stands: "floor", motion, ...more });
const pulse = (place: CirclesStep["place"], at: number, lasts: number): CirclesStep => ({ ...circle("sigil", place, 0.75, 6, 2, lasts), at });
const hoop = (radius: number, at: number): CirclesStep => ({ ...circle("wrap", "center", radius, 0, 1, 3600), at });

const WAVE_CRESTS = [
  { at: 100, ahead: 2.2, width: 3.6, height: 1.2, lasts: 900 },
  { at: 450, ahead: 1.1, width: 4.2, height: 2, lasts: 900 },
  { at: 800, ahead: 0, width: 4.6, height: 2.8, lasts: 1500 },
] as const;

export const CRAFTED_THINGS_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "light": present("touch", LAMP, [
    gather(0.1, 10),
    burst("source", "cone", 30, 7, { lasts: 700, pull: 0, size: 0.03, tint: "core" }),
    prop("sword", "metal", "center", "ground", 1.7, 4800, { turn: -0.7, radius: 0.6, lift: -0.08, points: "down", motion: "open", opensMs: 200, tint: "dark", trim: "edge" }),
    prop("sword", "light", "center", "ground", 1.73, 4300, { at: 500, turn: -0.7, radius: 0.6, lift: -0.08, points: "down", motion: "hang", opensMs: 900, tint: "body", trim: "core", glow: 0.7 }),
    puff("glow", "center", 0.9, 4000, 900, { at: 500, strength: 0.35, swirl: 0.2 }),
    burst("center", "ball", 36, 1.1, { at: 550, pull: 0, size: 0.03, lasts: 3400, tint: "core" }),
    { ...lightUp("center", 3.5, 10, 3600), at: 450 },
  ], [say("radiant-hit", "center", 0.45)]),
  "linked-glyphs": present("touch", LINKED, [
    gather(0.12, 10),
    pulse("source", 0, 650),
    lightUp("source", 1.8, 4, 350),
    pulse("center", 550, 650),
    { ...lightUp("center", 1.8, 4, 350), at: 550 },
    pulse("source", 1150, 1600),
    pulse("center", 1500, 1600),
  ], [say("weave-hum", "source", 0.6), say("weave-hold", "center", 0.6, { at: 550 })]),
  // needs form: lips
  "magic-mouth": present("cast", LIPS, [
    gather(0.12, 10),
    { kind: "syllables", from: "start", at: 200, lasts: 1200, count: 5 },
    toss("grain", "center", "ball", 30, 1.6, 0.03, { at: 700, lasts: 1100, pull: 5, tint: "dark" }),
    prop("mask", "stone", "center", "body", 0.8, 1300, { at: 700, turn: 0, lift: 0.35, motion: "open", opensMs: 900, tint: "body", trim: "dark" }),
    prop("mask", "stone", "center", "body", 0.8, 2400, { at: 1900, turn: 0, lift: 0.35, motion: "tremble", opensMs: 50, tint: "body", trim: "dark" }),
    ...[2000, 2700, 3400].map((at) => ({ ...lightUp("center", 1.6, 2.5, 240), at })),
  ], [say("mock-voice", "center", 0.6, { at: 2000 }), say("step-stone", "center", 0.5, { at: 700 })]),

  "magic-stone": { ...present("touch", PEBBLE, [
    gather(0.1, 10),
    ...HELD_PEBBLES.flatMap(({ turn, size }, index) => {
      const at = 700 + index * 650;
      return [
        prop("orb", "stone", "hand", "palm", size, 4400, { turn, radius: 0.055, tint: "edge", motion: "open", opensMs: 250 }),
        prop("orb", "light", "hand", "palm", size * 1.15, 3600 - index * 650, { at, turn, radius: 0.055, tint: "body", trim: "core", glow: 1, motion: "open", opensMs: 200 }),
        burst("hand", "ball", 16, 0.9, { at, lasts: 500, pull: 0, size: 0.012, tint: "core" }),
        { ...lightUp("hand", 3, 3, 350), at },
      ];
    }),
  ], [700, 1350, 2000].map((at) => say("force-hit", "source", 0.3, { at }))), castFrom: "palm" },
  "magic-weapon": present("touch", TEMPERED, [
    gather(0.12, 12),
    prop("sword", "metal", "hand", "palm", 1, 4400, { tint: "dark", trim: "edge" }),
    ...[0.24, 0.33, 0.42, 0.51, 0.6, 0.69, 0.78, 0.87].flatMap((height, step) => [-1, 1].map((edge) =>
      prop("shard", "light", "hand", "palm", 0.11, 3400 - step * 110, { at: 700 + step * 110, turn: (edge * Math.PI) / 2, radius: 0.035, lift: height - 0.055, tint: "body", trim: "core", glow: 1, motion: "open", opensMs: 120 }))),
    { ...lightUp("hand", 2.6, 3.5, 2400), at: 900 },
  ], [say("blade-swing", "center", 0.5), say("shield-glass", "center", 0.35, { at: 400 })]),
  "major-image": present("cast", PAINTED, [
    gather(0.16, 14),
    wind("spiral", "center", 2, 0.75, 0.09, 2000, { tint: "edge", to: 1.1, turns: 1.2 }),
    wind("spiral", "center", 2, 0.55, 0.07, 2000, { at: 250, tint: "body", to: 0.6, turns: 0.4 }),
    ...(["core", "body", "edge"] as const).map((tint, index) => burst("center", "inward", 50, 2.2, { at: index * 300, lasts: 900, pull: 0, size: 0.06, tint })),
    summon("drake", "spirit", "center", 1.5, 3800, { at: 900, rise: 0.25, opensMs: 1400, glow: 0.45 }),
    lightUp("center", 1.6, 4, 3000),
  ], [say("weave-hum", "center", 0.5), say("spirits-rise", "center", 0.35, { at: 900 })]),
  "maximilians-earthen-grasp": present("cast", WET_EARTH, [
    gather(0.14, 12), toss("grain", "center", "inward", 70, 1, 0.13, { lasts: 800, pull: 0, tint: "dark" }),
    leave("cracks", "center", 2.4, 5400, 260), { kind: "crystals", from: "impact", at: 0, lasts: 1600, opensMs: 240, amount: 30, size: 0.26, meters: 1.4, matter: "stone", breaks: true }, leave("dust", "center", 2.2, 5000, 600),
    limb("grasp", "stone", "center", 3, 4800, { at: 200, opensMs: 900, glow: 0 }),
    ...[250, 600].map((at) => toss("grain", "center", "rise", 50, 5.4, 0.14, { at, lasts: 1400, pull: 12, tint: "dark" })),
    toss("shard", "center", "ball", 36, 5, 0.17, { at: 1450, lasts: 1300, pull: 12, tint: "edge" }), toss("grain", "center", "ball", 50, 5, 0.1, { at: 1450, lasts: 1300, pull: 12, tint: "dark" }),
    puff("mist", "center", 1.7, 1500, 200, { at: 1430, swirl: 0.2, strength: 1.1 }),
    toss("grain", "center", "ball", 40, 1.6, 0.1, { at: 2500, lasts: 1500, pull: 9, tint: "dark" }),
  ], [say("step-gravel", "center", 0.8), say("heavy-thump", "center", 0.6, { at: 300 }), say("heavy-thump", "center", 0.95, { at: 1430 }), say("step-stone", "center", 0.7, { at: 1600 })]),
  "meld-into-stone": present("touch", SLATE, [
    gather(0.12, 10),
    { kind: "veil", from: "impact", at: 0, lasts: 2800 },
    { ...circle("wrap", "center", 0.55, 6, 5, 3400), at: 500 },
    toss("grain", "center", "swirl", 60, 0.15, 0.2, { at: 400, lasts: 3400, pull: 0, tint: "body" }),
    toss("grain", "center", "swirl", 40, 0.1, 0.17, { at: 900, lasts: 3200, pull: 0, tint: "edge" }),
    puff("murk", "center", 1, 3200, 800, { at: 700, strength: 0.45, swirl: 0 }),
    leave("cracks", "center", 1.3, 3800, 500),
  ], [say("step-stone", "center", 0.8), say("heavy-thump", "center", 0.45, { at: 500 })]),
  "minor-illusion": present("cast", MIRAGE, [
    gather(0.1, 8),
    rift("slit", "light", "center", 0.35, 0.8, 2200, { rise: 0.05, opensMs: 600 }),
    burst("center", "swirl", 40, 0.9, { at: 500, lasts: 1600, pull: -0.2, size: 0.03, tint: "edge" }),
    summon("rat", "spirit", "center", 0.45, 3200, { at: 1000, opensMs: 900, glow: 0.55 }),
  ], [say("mist-in", "center", 0.35)]),
  "mold-earth": present("cast", FURROW, [
    gather(0.12, 10),
    drape("rock", "plate", "center", 3.2, 3.2, 4600, { motion: "roll", bend: 0.24, turn: 0.5, opacity: 0.95 }),
    toss("grain", "center", "rise", 60, 2, 0.07, { lasts: 1400, pull: 9, tint: "edge" }),
    toss("grain", "center", "ball", 40, 1.6, 0.05, { at: 900, lasts: 1200, pull: 8, tint: "dark" }),
    { ...leave("dust", "center", 2.2, 3600, 700), at: 300 },
  ], [say("step-gravel", "center", 0.8), say("step-gravel", "center", 0.6, { at: 500 })]),
  "rope-trick": present("touch", ROPE, [
    gather(0.12, 10),
    thread("coil", "center", 3, 0.036, 4200, { radius: 0.036, tall: 2.25, opensMs: 700, glow: 0.6 }),
    rift("slit", "void", "center", 0.5, 1.5, 3700, { at: 550, rise: 1.75, opensMs: 600 }),
    toss("grain", "center", "swirl", 26, 0.7, 0.04, { at: 100, lasts: 1300, pull: -1.4, tint: "body" }),
    burst("center", "inward", 34, 1.4, { at: 600, lasts: 900, pull: 0, size: 0.018, tint: "core" }),
    leave("dust", "center", 0.9, 3800, 400),
  ], [say("weave-cut", "center", 0.5, { at: 550 }), say("step-wood", "center", 0.5)]),
  // needs form: staff with a knobbed head
  "shillelagh": { ...present("touch", BARK, [
    gather(0.12, 10),
    grow("shoot", "hand", 1, 0.9, 0, 4400, { opensMs: 2200, glow: 0.2 }),
    overgrow("whole", "weapon", 1, 4200, { matter: "bark", course: "up", place: "source", glow: 0.2, opensMs: 2000 }),
    toss("leaf", "hand", "rise", 22, 1.1, 0.09, { at: 1200, lasts: 2200, pull: -0.2 }),
    toss("shard", "hand", "ball", 14, 1.2, 0.05, { at: 400, lasts: 900, pull: 4, tint: "dark" }),
    { ...lightUp("hand", 1.4, 3, 2400), at: 600 },
  ], [say("step-wood", "center", 0.7), say("step-grass", "center", 0.6, { at: 450 })]), castFrom: "palm" },
  "silent-image": present("cast", SKETCH, [
    gather(0.12, 10),
    summon("wolf", "smoke", "center", 1.05, 2900, { opensMs: 900, glow: 0.2 }),
    summon("wolf", "spirit", "center", 1.05, 3400, { at: 1500, opensMs: 1500, glow: 0.6 }),
    puff("glow", "center", 0.8, 2800, 900, { at: 1500, strength: 0.3, swirl: 0 }),
  ], [say("veil-fall", "center", 0.2)]),
  // waits for cloud-shaped letters
  "skywrite": present("cast", SKY, [
    wind("spiral", "center", 2, 1.3, 0.12, 4600, { tint: "core", to: 1.8, turns: 1.2 }),
    ...SKY_LETTERS.map(([across, row], index) => prop("orb", "shadow", "center", "overhead", 0.4, 5200 - index * 190, { at: 300 + index * 190, turn: Math.sign(across) * Math.PI / 2, radius: Math.abs(across), lift: row * 0.3, motion: "open", opensMs: 400, tint: "core", trim: "core", glow: 0.6 })),
    burst("center", "swirl", 40, 2.4, { at: 300, lasts: 3400, pull: -0.5, size: 0.04, tint: "body" }),
  ], [say("mist-out", "center", 0.6)]),
  "snare": present("touch", FILAMENT, [
    gather(0.1, 10),
    circle("sigil", "center", 1.2, 0, 1, 600),
    { ...circle("sigil", "center", 0.6, 0, 1, 600), at: 350 },
    { ...circle("wrap", "center", 0.4, 0, 2, 500), at: 700 },
    { ...circle("crown", "center", 0.3, 0, 2, 2200), at: 1050 },
    burst("center", "rise", 40, 7, { at: 1000, lasts: 800, pull: -1, size: 0.02, tint: "core" }),
  ], [say("weave-hold", "center", 0.5), say("blade-swing", "center", 0.6, { at: 900 })]),
  "tensers-floating-disk": present("cast", DISK, [
    gather(0.12, 12),
    circle("sigil", "center", 0.9, 0, 1, 3600),
    hoop(0.95, 500), hoop(0.72, 580), hoop(0.5, 660), hoop(0.28, 740),
    puff("glow", "center", 0.7, 3200, 900, { at: 500, strength: 0.25 }),
  ], [say("arcane-hit", "center", 0.45), say("weave-hum", "center", 0.4, { at: 500 })]),
  "tidal-wave": present("cast", SURF, [
    gather(0.16, 14),
    ...WAVE_CRESTS.map(({ at, ahead, width, height, lasts }) => ({ ...drape("murk", "upright", "center", width, height, lasts, { at, motion: "rise", bend: 2.2, turn: Math.PI, radius: -ahead - width / 2.2, opacity: 1, tint: "body", trim: "core" }) })),
    pour("crown", "center", 7, 0.65, 1200, { at: 1200, radius: 1.5, clear: 0.5, foam: 0.8 }),
    burst("center", "fan", 160, 8, { at: 1100, lasts: 1300, pull: 7, size: 0.06, tint: "core" }),
    toss("shard", "center", "fan", 50, 7, 0.09, { at: 1250, lasts: 1500, pull: 9 }),
    puff("mist", "center", 2.2, 2000, 500, { at: 1300, strength: 0.4, swirl: 0.5 }),
    leave("slick", "center", 2.8, 5200, 900),
  ], [say("step-puddle", "center", 0.9), say("body-fall", "center", 0.6, { at: 350 })]),
};
