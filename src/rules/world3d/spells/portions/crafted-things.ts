import type { CirclesStep, EffectPresentation, EffectStep, FigureStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, limb, paint, present, puff, rift, say, thread, toss, drape, pour, prop, grow, overgrow, summon, wind, standAt } from "../presentation-parts";

const LAMP = paint("#fffdf0", "#ffe39a", "#e8b44a", "#6a5426");
const LINKED = paint("#e6fffb", "#35e0c0", "#7a5cff", "#10283a");
const LIPS = paint("#fff4e4", "#d02c48", "#8a847c", "#200608");
const PEBBLE = paint("#fff3d6", "#ffa13a", "#a8642a", "#6a5a46");
const TEMPERED = paint("#ffffff", "#aee0ff", "#4f9bff", "#1c2a44");
const PAINTED = paint("#e8f4ff", "#5a86b8", "#2c4a78", "#101a2c");
const WET_EARTH = paint("#c9a578", "#94704a", "#664a30", "#2a1d12");
const SLATE = paint("#eceae4", "#a3a099", "#6d6a63", "#34322e");
const MIRAGE = paint("#efe6d8", "#a8764e", "#6e4a32", "#3a241a");
const FURROW = paint("#ffe9b0", "#6e4a28", "#4a3018", "#2a1a0c");
const ROPE = paint("#fff4dc", "#ffe0b4", "#7d7f92", "#1c1712");
const BARK = paint("#e8dcc0", "#6e8a3a", "#7a5230", "#2e1e10");
const SKETCH = paint("#ffffff", "#c8c2b8", "#8a9ab0", "#3a3c44");
const SKY = paint("#ffffff", "#cfe6ff", "#86b6ee", "#41597c");
const FILAMENT = paint("#ffffff", "#d6f4ea", "#8fd3bd", "#24443a");
const DISK = paint("#f4f8ff", "#86a8ff", "#4a5fe0", "#172048");
const SURF = paint("#ffffff", "#8fe0dc", "#2e96a8", "#10353c");

const HELD_PEBBLES = [{ turn: 0.4, size: 0.115 }, { turn: 2.5, size: 0.1 }, { turn: 4.6, size: 0.13 }] as const;


const raise = (form: FigureStep["form"], size: number, lasts: number, motion: FigureStep["motion"] = "rise", more: Partial<FigureStep> = {}) =>
  figure(form, "center", size, lasts, { stands: "floor", motion, ...more });
const pulse = (place: CirclesStep["place"], at: number, lasts: number): CirclesStep => ({ ...circle("sigil", place, 0.75, 6, 2, lasts), at });
const hoop = (radius: number, at: number): CirclesStep => ({ ...circle("wrap", "center", radius, 0, 1, 3600), at });

const WAVE_CRESTS = [
  { at: 100, ahead: 2.2, width: 3.6, height: 1.2, lasts: 900 },
  { at: 450, ahead: 1.1, width: 4.2, height: 2, lasts: 900 },
  { at: 800, ahead: 0, width: 4.6, height: 2.8, lasts: 1500 },
] as const;

/// Кожна фаза — губи стулені чи розкриті; фази перекриваються, щоб рот не блимав.
const LIP_PHASES = [[500, false], [1400, true], [2300, false], [3200, true], [4100, false], [5200, false]] as const;
const TOOTH_TURNS = [-0.46, -0.15, 0.15, 0.46] as const;
const LIPS_SIZE = 1.6;
const moveLips = () => LIP_PHASES.slice(0, -1).flatMap(([at, isOpen], index) => {
  const lasts = LIP_PHASES[index + 1][0] - at + 250, gap = isOpen ? 0.28 : 0;
  const held = { at, turn: 0, motion: "open", opensMs: 1, ends: "melt" } as const;
  const lip = (form: "upper-lip" | "lower-lip", lift: number) => prop(form, "wood", "center", "body", LIPS_SIZE, lasts, { ...held, radius: 0.85, lift, glow: 0.3, tint: "body", trim: "body" });
  const hollow = (points: "up" | "down", lift: number) => prop("lower-lip", "stone", "center", "body", LIPS_SIZE * 0.9, lasts, { ...held, radius: 0.7, lift, points, tint: "dark", trim: "dark" });
  const tooth = (points: "up" | "down", lift: number) => (turn: number) => prop("thorn", "bone", "center", "body", 0.28, lasts, { ...held, turn, radius: 0.84, lift, points, tint: "core", trim: "core" });
  const inside = isOpen ? [hollow("down", 0.2), hollow("up", -0.2), ...TOOTH_TURNS.map(tooth("down", gap - 0.08)), ...TOOTH_TURNS.map(tooth("up", 0.06 - gap))] : [];
  return [...inside, lip("upper-lip", 0.105 * LIPS_SIZE + gap), lip("lower-lip", -0.13 * LIPS_SIZE - gap)];
});

const CLUB_LEAVES = [{ turn: 0.8, lift: 0.34 }, { turn: 2.9, lift: 0.52 }, { turn: 4.9, lift: 0.44 }] as const;

const SKY_LETTERS = [{ form: "cloud-a", aside: -1.05, lift: 0.05, at: 0 }, { form: "cloud-be", aside: 0.05, lift: 0.22, at: 850 }, { form: "cloud-ve", aside: 1.1, lift: 0.1, at: 1700 }] as const;
const writeLetter = ({ form, aside, lift, at }: (typeof SKY_LETTERS)[number]): EffectStep[] => [
  prop(form, "snow", "center", "overhead", 1.05, 5600 - at, { ...standAt(aside, 1.9), at, lift, motion: "open", opensMs: 650, tint: "core", trim: "body", glow: 0.3 }),
  { ...toss("grain", "center", "swirl", 24, 1.4, 0.03, { at, lasts: 900, pull: -1.5, tint: "core" }) },
];
const FURROW_SIZES = [0.46, 0.6, 0.5, 0.64, 0.48, 0.56] as const;
const FURROWS = [-0.75, 0, 0.75].flatMap((ahead, row) => FURROW_SIZES.map((_, index) => ({
  ahead: ahead + (index % 2 ? 0.05 : -0.04), aside: -1.1 + index * 0.44, at: row * 280 + index * 150, size: FURROW_SIZES[(index + row * 2) % FURROW_SIZES.length],
})));
const raiseClod = ({ aside, ahead, at, size }: (typeof FURROWS)[number], index: number): EffectStep[] => [
  prop("clod", "stone", "center", "ground", size, 5200 - at, { ...standAt(aside, ahead), at, lift: -size * 0.22, motion: "open", opensMs: 320, tint: index % 3 ? "body" : "edge", trim: "dark" }),
  ...(index % 6 ? [] : [toss("grain", "center", "rise", 24, 2, 0.06, { at, lasts: 1100, pull: 9, tint: "edge" })]),
];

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
    prop("coin", "stone", "center", "body", 2, 5400, { turn: 0, radius: 0.45, motion: "open", opensMs: 500, tint: "edge", trim: "edge" }),
    ...moveLips(),
    ...[1400, 3200].map((at) => toss("grain", "center", "ball", 24, 1.6, 0.05, { at, lasts: 900, pull: 3, tint: "core" })),
    ...[1400, 3200].map((at) => ({ ...lightUp("center", 2.4, 3.5, 500), at })),
    { ...leave("dust", "center", 1.3, 3200, 700), at: 500 },
  ], [say("step-stone", "center", 0.6), say("mock-voice", "center", 0.6, { at: 1400 }), say("mock-voice", "center", 0.6, { at: 3200 })]),

  "magic-stone": { ...present("touch", PEBBLE, [
    gather(0.1, 10),
    ...HELD_PEBBLES.flatMap(({ turn, size }, index) => {
      const at = 700 + index * 650;
      return [
        prop("orb", "stone", "hand", "palm", size, 4400, { turn, radius: 0.095, tint: "edge", motion: "open", opensMs: 250 }),
        prop("orb", "light", "hand", "palm", size * 1.15, 3600 - index * 650, { at, turn, radius: 0.095, tint: "body", trim: "core", glow: 1, motion: "open", opensMs: 200 }),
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
    puff("mist", "center", 1.8, 3000, 800, { strength: 0.6, swirl: 0.4 }),
    summon("drake", "veil", "center", 1.3, 4200, { at: 700, rise: 0.2, opensMs: 1700, glow: 0.5 }),
    { ...lightUp("center", 1.8, 5, 3000), at: 900 },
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
    toss("grain", "center", "inward", 110, 1.6, 0.055, { lasts: 1100, pull: -0.3, tint: "body" }),
    prop("jug", "stone", "center", "ground", 1.05, 1900, { at: 600, turn: 0, motion: "open", opensMs: 1100, tint: "body", trim: "edge", ends: "melt" }),
    prop("jug", "stone", "center", "ground", 1.05, 900, { at: 2500, turn: 0, motion: "tremble", opensMs: 1, tint: "body", trim: "edge", ends: "melt" }),
    prop("jug", "stone", "center", "ground", 1.05, 1300, { at: 3400, turn: 0, motion: "hang", opensMs: 1, tint: "body", trim: "edge" }),
  ], [say("mist-in", "center", 0.35), say("step-gravel", "center", 0.4, { at: 900 })]),
  "mold-earth": present("cast", FURROW, [
    gather(0.12, 10),
    ...FURROWS.flatMap(raiseClod),
    toss("grain", "center", "ball", 40, 1.6, 0.05, { at: 900, lasts: 1200, pull: 8, tint: "dark" }),
    { ...leave("dust", "center", 1.6, 3600, 700), at: 300 },
  ], [say("step-gravel", "center", 0.8), say("step-gravel", "center", 0.6, { at: 500 }), say("step-gravel", "center", 0.5, { at: 1000 })]),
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
    prop("bone", "wood", "hand", "palm", 1, 5000, { turn: 0, lift: -0.22, motion: "open", opensMs: 800, tint: "edge", trim: "dark" }),
    prop("snowball", "wood", "hand", "palm", 0.3, 4300, { at: 700, turn: 0, lift: 0.55, motion: "open", opensMs: 500, tint: "edge", trim: "dark" }),
    ...CLUB_LEAVES.map(({ turn, lift }, index) => prop("crescent", "cloth", "hand", "palm", 0.14, 3400 - index * 200, { at: 1500 + index * 200, turn, radius: 0.13, lift, motion: "open", opensMs: 350, tint: "body", trim: "body" })),
    toss("leaf", "hand", "rise", 9, 0.8, 0.08, { at: 1500, lasts: 2000, pull: -0.2 }),
    toss("shard", "hand", "ball", 14, 1.2, 0.05, { at: 700, lasts: 900, pull: 4, tint: "dark" }),
    { ...lightUp("hand", 1.4, 3, 2000), at: 600 },
  ], [say("step-wood", "center", 0.7), say("step-grass", "center", 0.6, { at: 1500 })]), castFrom: "palm" },
  "silent-image": present("cast", SKETCH, [
    gather(0.12, 10),
    toss("grain", "center", "inward", 40, 1.4, 0.03, { lasts: 900, pull: -0.2, tint: "body" }),
    summon("wolf", "veil", "center", 1.15, 4200, { at: 500, opensMs: 1700, glow: 0.45 }),
    { ...lightUp("center", 1.4, 3, 2600), at: 1400 },
  ], [say("veil-fall", "center", 0.35)]),
  // waits for cloud-shaped letters
  "skywrite": present("cast", SKY, [
    gather(0.12, 10),
    ...SKY_LETTERS.flatMap(writeLetter),
  ], [say("mist-out", "center", 0.6), say("mist-out", "center", 0.4, { at: 1150 })]),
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
