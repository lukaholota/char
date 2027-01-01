import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep, FigureStep, PropStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, paint, present, puff, say, toss, plate, double, overgrow, prop, drape, limb, summon, grow, lick, breath, swarm, wind, shine, standAt } from "../presentation-parts";

/// Чорне око над заклиначем: спершу стулені повіки, тоді розплющується щілиною-зіницею.
const EYE_SIZE = 1.5;
const EYE_HEIGHT = 0.6;
const openEye = ([at, lasts, gap]: readonly [number, number, number]): EffectStep[] => {
  const held = { at, turn: 0, motion: "open", opensMs: 120, ends: "melt" } as const;
  const lid = (points: "up" | "down", side: 1 | -1) => prop("lower-lip", "metal", "source", "overhead", EYE_SIZE, lasts, { ...held, radius: 0.12, points, lift: EYE_HEIGHT - EYE_SIZE / 2 + side * (0.13 * EYE_SIZE + gap), tint: "dark", trim: "body", glow: 0.35 });
  return [lid("down", 1), lid("up", -1)];
};
const stage = (recipe: EffectRecipe, palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present(recipe, palette, [gather(0.14, 12), ...steps], sounds);
const hangStill = (form: "orb" | "shard", matter: "stone" | "glass", count: number, size: number, radius: number, tall: number, lift: number, more: Partial<PropStep> = {}) =>
  prop(form, matter, "source", "body", size, 4500, { count, radius, tall, lift, ends: "break", tint: "body", trim: "dark", ...more });
const RAIN = Array.from({ length: 14 }, (_, index) => ({ at: 800 + index * 220, radius: [0.7, 1.6, 2.5][index % 3], turn: index * 0.9 }));
const fallRain = ({ at, radius, turn }: (typeof RAIN)[number]) =>
  prop("shard", "glass", "source", "ground", 0.34, 900, { at, count: 16, radius, tall: 1.2, lift: 0.5, turn, points: "down", motion: "fall", opensMs: 800, tint: "core", trim: "core", glow: 0.55 });
const WYRM_HIDE = paint("#d07a44", "#96381e", "#5a1a10", "#1c0a08");
const WARD_EMBER = paint("#ffd27a", "#ff7c28", "#7a1c08", "#1c0604");
const WARD_FROST = paint("#ffffff", "#cfeaff", "#8cbcdc", "#4a6a88");
const WARD_WET = paint("#d8f0ff", "#587c90", "#3a5668", "#0c1c2c");
const WARD_STATIC = paint("#ffffff", "#8ad0ff", "#2a4cc0", "#0a1030");
const BLOWS = [{ at: 1300, turn: 1.2 }, { at: 2100, turn: -1.4 }, { at: 2900, turn: 0.4 }] as const;
const glanceOff = ({ at, turn }: (typeof BLOWS)[number]): EffectStep[] => [
  prop("arrow", "metal", "source", "body", 0.7, 900, { at: at - 250, turn, radius: 0.45, lift: 0.25, points: "in", motion: "close", opensMs: 250, ends: "break", tint: "dark", trim: "edge" }),
  toss("shard", "source", "ball", 18, 3.6, 0.05, { at, lasts: 700, pull: 9, tint: "core" }),
  later(at, lightUp("source", 2.6, 4, 180)),
];
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });
const sign = (form: FigureStep["form"], stands: FigureStep["stands"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "source", size, lasts, { stands, ...more });

const PATH_TURN = 2.4;
const PATH_STONES = [...Array(6).keys()].map((index) => ({ at: index * 260, radius: 0.6 + index * 0.38, turn: PATH_TURN + (index % 2 ? 0.14 : -0.14), size: 0.72 - (index % 3) * 0.05 }));
const layStone = ({ at, radius, turn, size }: (typeof PATH_STONES)[number]): EffectStep =>
  prop("seal", "stone", "source", "ground", size, 4800 - at, { at, radius, turn, lift: 0.03, points: "out", motion: "open", opensMs: 300, tint: "core", trim: "body", glow: 0.75 });

const ERASED = [
  { aside: -0.5, ahead: 1.1, size: 0.5 }, { aside: -0.1, ahead: 1.35, size: 0.36 }, { aside: 0.3, ahead: 0.95, size: 0.56 }, { aside: 0.62, ahead: 1.3, size: 0.4 },
  { aside: -0.75, ahead: 1.5, size: 0.32 }, { aside: 0.05, ahead: 0.75, size: 0.3 }, { aside: 0.85, ahead: 0.9, size: 0.34 },
] as const;
const eraseShard = ({ aside, ahead, size }: (typeof ERASED)[number], index: number): PropStep =>
  prop("shard", "shadow", "source", "ground", size * 1.7, 1500, { ...standAt(aside, ahead), at: 750 + index * 90, lift: 0.1 + (index % 3) * 0.28, motion: "tremble", opensMs: 250, ends: "break", tint: "dark", trim: "edge", glow: 0.45 });
const WRITTEN = [
  { turn: -1.75, lift: 0.5 }, { turn: -1.15, lift: 0.85 }, { turn: -0.58, lift: 0.45 }, { turn: 0.02, lift: 0.3 }, { turn: 0.6, lift: 0.55 }, { turn: 1.16, lift: 0.9 }, { turn: 1.74, lift: 0.6 },
] as const;
const writeRune = ({ turn, lift }: (typeof WRITTEN)[number], index: number): PropStep =>
  prop("rune", "light", "source", "ground", 0.42 + (index % 3) * 0.05, 3700 - index * 230, { at: 1900 + index * 230, turn, radius: 1.15, lift, motion: "open", opensMs: 320, tint: index % 2 ? "body" : "edge", trim: "core", glow: 1 });
const LEAKING_RAYS = [
  { at: 250, points: "up", turn: 0.4, size: 0.62 }, { at: 400, points: "out", turn: 1.2, size: 0.5 }, { at: 650, points: "out", turn: -1.5, size: 0.4 },
  { at: 850, points: "up", turn: 2.5, size: 0.44 }, { at: 1150, points: "down", turn: 2.2, size: 0.34 }, { at: 1500, points: "out", turn: 2.9, size: 0.56 },
  { at: 1900, points: "out", turn: 0.1, size: 0.36 },
] as const;
const leakRay = ({ at, points, turn, size }: (typeof LEAKING_RAYS)[number]): PropStep => {
  const [radius, lift] = points === "out" ? [size / 2, 0.06 - size / 2] : [0.03, points === "up" ? 0 : 0.06 - size];
  return prop("ray", "light", "hand", "palm", size, 3600 - at, { at, points, turn, radius, lift, isCrossed: true, motion: "tremble", tint: "body", trim: "core", glow: 1, opensMs: 180 });
};

const CROWN_STARS = Array.from({ length: 7 }, (_, index) => ({ at: index * 130, turn: (index / 7) * Math.PI * 2, size: index % 2 ? 0.3 : 0.38, lift: index % 2 ? 1.08 : 1.2 }));
const orbitStar = ({ at, turn, size, lift }: (typeof CROWN_STARS)[number], index: number): EffectStep[] => {
  const turns = 0.14;
  const course = { at, turn: turn + turns * Math.PI * 2 * (at / 1000), turns, radius: 0.55, lift, motion: "open", glow: 1 } as const;
  return [
    prop("star", "light", "source", "body", size, 4600 - at, { ...course, tint: index % 3 ? "body" : "edge", trim: "core" }),
    prop("orb", "light", "source", "body", size * 0.3, 4600 - at, { ...course, tint: "core" }),
    later(at, lightUp("source", 1.6, 3, 220)),
  ];
};
export const SELF_HIGH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "contaminated-power": { ...stage("aura", paint("#f4ffb8", "#b4e434", "#8c32b4", "#160a22"), [say("necrotic-hit", "source", 0.4), say("weave-hum", "source", 0.45, { at: 500 })], [
    prop("shard", "glass", "hand", "palm", 0.18, 3600, { motion: "tremble", tint: "body", trim: "core", glow: 0.9 }),
    ...LEAKING_RAYS.map(leakRay),
    later(600, lightUp("hand", 2.4, 4, 2200)),
    overgrow("veins", "body", 0.25, 2800, { at: 900, place: "source", course: "up", glow: 0.8, opensMs: 1300 }),
  ]), castFrom: "palm" },
  // waits for volumes
  "control-weather": stage("aura", paint("#eef4ff", "#90aad0", "#4c5c84", "#161c2a"), [say("mist-out", "source", 0.5), say("thunder-hit", "source", 0.45, { at: 1600 })], [
    swarm("leaf", "source", 380, 0.11, 4800, { whirls: 1, meters: 4, height: 2.6, tint: "edge", trim: "body", opensMs: 600 }),
    leave("slick", "source", 3.6, 4800, 1600),
    puff("mist", "source", 1.6, 4200, 1200, { at: 400, swirl: 1.6, strength: 0.08 }),
    ...RAIN.map(fallRain),
    later(1500, lightUp("source", 4, 12, 160)),
    later(1720, lightUp("source", 3, 10, 260)),
    later(2600, wind("front", "source", 2, 4.5, 0.45, 1400, { to: 1.1, tint: "core", opensMs: 800 })),
    later(3400, lightUp("source", 4, 12, 200)),
  ]),
  "crown-of-stars": stage("aura", paint("#fffef2", "#bcccff", "#ffe89c", "#0e1236"), [say("radiant-hit", "source", 0.4), say("spirits-rise", "source", 0.35, { at: 500 })], [
    ...CROWN_STARS.flatMap(orbitStar),
    burst("source", "swirl", 70, 0.6, { lasts: 3800, pull: 0, size: 0.03, tint: "body" }),
  ]),
  "draconic-transformation": stage("aura", paint("#ffe2a4", "#b4562c", "#6a2414", "#1c0a08"), [say("heavy-thump", "source", 0.55, { at: 900 }), say("fire-gather", "source", 0.4)], [
    overgrow("scales", "body", 0.9, 4200, { place: "source", course: "up", glow: 0.3, opensMs: 1300 }),
    limb("wings", "hide", "source", 1.9, 3400, { at: 900, ahead: -0.3, opensMs: 700, palette: WYRM_HIDE }),
    later(1900, burst("source", "fan", 70, 4.5, { lasts: 800, pull: 3, size: 0.04, tint: "body" })),
    later(1900, leave("dust", "source", 2.2, 1800, 300)),
    later(1500, lightUp("source", 2, 5, 700)),
  ]),
  etherealness: stage("body", paint("#ffffff", "#e6def4", "#a4ccc8", "#56566e"), [say("veil-fall", "source", 0.6), say("mist-out", "source", 0.4, { at: 500 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3600 },
    circle("wrap", "source", 0.55, 0, 4, 2600),
    later(300, puff("mist", "source", 1.3, 3000, 900, { strength: 0.5, swirl: 0.3 })),
    later(300, leave("ring", "source", 1.8, 2200, 1200)),
    burst("source", "rise", 40, 0.5, { at: 400, lasts: 2800, pull: -0.2, size: 0.03, tint: "core" }),
  ]),
  eyebite: stage("aura", paint("#c79cf0", "#521486", "#230838", "#040008"), [say("psychic-hit", "source", 0.5, { at: 600 }), say("necrotic-hit", "source", 0.4)], [
    ...([[0, 950, -0.06], [700, 3600, 0.08]] as const).flatMap(openEye),
    prop("coin", "stone", "source", "overhead", 0.66, 3600, { at: 700, turn: 0, motion: "open", opensMs: 300, lift: EYE_HEIGHT - 0.33, tint: "dark", trim: "dark" }),
    prop("orb", "light", "source", "overhead", 0.48, 3600, { at: 800, turn: 0, radius: 0.1, motion: "open", opensMs: 350, lift: EYE_HEIGHT - 0.24, tint: "body", trim: "core", glow: 1 }),
    prop("shard", "stone", "source", "overhead", 0.56, 3600, { at: 900, turn: 0, radius: 0.36, motion: "open", opensMs: 350, lift: EYE_HEIGHT - 0.28, tint: "dark", trim: "dark" }),
    puff("murk", "source", 1.3, 4200, 500, { strength: 0.6 }),
    burst("source", "fan", 60, 3.4, { at: 900, lasts: 900, pull: 1, size: 0.06, tint: "body" }),
    wind("front", "source", 2, 3.2, 0.34, 1200, { at: 950, opensMs: 600, to: 1.1, tint: "body" }),
    leave("pool", "source", 1.4, 4000, 700),
    lightUp("source", 1.4, 5, 2600, { at: 900 }),
  ]),
  "find-the-path": stage("aura", paint("#ffd44c", "#fffce4", "#9a9486", "#4a453c"), [say("radiant-hit", "source", 0.35), say("step-stone", "source", 0.45, { at: 700 }), say("step-stone", "source", 0.45, { at: 1300 })], [
    ...PATH_STONES.map(layStone),
    prop("chevron", "light", "source", "ground", 0.9, 3400, { at: 1500, radius: 2.5, turn: PATH_TURN, points: "out", lift: 0.5, tint: "core", trim: "body", glow: 1, opensMs: 500 }),
    ...[0, 500, 1000].map((at) => later(at, toss("grain", "source", "rise", 14, 1.4, 0.03, { lasts: 900, pull: 2, tint: "core" }))),
    leave("dust", "source", 1.2, 4600, 500),
    later(300, burst("source", "fan", 50, 3.2, { lasts: 1600, pull: 0, size: 0.03, tint: "core" })),
    later(600, lightUp("source", 2, 5, 2600)),
  ]),
  "glibness": stage("aura", paint("#ffffff", "#e8c860", "#b8c8e8", "#3a3020"), [say("weave-hum", "source", 0.45), say("mock-voice", "source", 0.3)], [
    prop("mask", "metal", "source", "overhead", 1.05, 3800, { turn: 0, motion: "swing", opensMs: 400, lift: 0.1, tint: "body", trim: "core", glow: 0.6, ends: "break" }),
    { kind: "syllables", from: "impact", at: 300, lasts: 2400, count: 14 },
    wind("spiral", "source", 3, 0.9, 0.16, 3400, { at: 200, to: 1.1, turns: 1.2, opensMs: 900, tint: "edge" }),
    toss("grain", "source", "swirl", 50, 2.6, 0.06, { at: 300, lasts: 2800, pull: -0.2, tint: "core" }),
    ...shine("source", 0.6, 3.6, 2400, { at: 200, strength: 1.4 }),
    later(300, lightUp("source", 3.5, 4, 2800)),
  ]),
  "investiture-of-stone": stage("ward", paint("#ece4d2", "#96928a", "#625c52", "#282016"), [say("heavy-thump", "source", 0.6, { at: 500 }), say("step-stone", "source", 0.45), say("heavy-thump", "source", 0.5, { at: 1300 })], [
    leave("cracks", "source", 1.5, 4200, 260), toss("shard", "source", "rise", 16, 2.6, 0.13, { lasts: 1000, pull: 5, tint: "edge" }),
    plate("slabs", "stone", "source", 4200, { opensMs: 1400, ends: "break" }),
    later(200, puff("mist", "source", 1.1, 1800, 500, { swirl: 0.8, strength: 0.4 })),
    ...[450, 900, 1350].map((at) => later(at, toss("grain", "source", "ball", 20, 2.4, 0.06, { pull: 10, lasts: 900, tint: "edge" }))),
    later(300, leave("dust", "source", 1.8, 3400, 600)), later(1300, lightUp("source", 2.6, 4, 700)),
  ]),
  "invulnerability": stage("aura", paint("#ffffff", "#d8dee8", "#8a94a4", "#262c36"), [say("shield-glass", "source", 0.5), say("shield-block", "source", 0.55, { at: 1300 }), say("shield-block", "source", 0.55, { at: 2100 }), say("shield-block", "source", 0.55, { at: 2900 })], [
    overgrow("whole", "body", 1, 4400, { matter: "metal", place: "source", course: "up", glow: 0.2, opensMs: 1100 }),
    ...BLOWS.flatMap(glanceOff),
  ]),
  "magic-jar": { ...stage("aura", paint("#eafff6", "#6cdcac", "#4c3c94", "#0a1816"), [say("spirits-rise", "source", 0.5), say("shield-glass", "source", 0.35, { at: 1100 })], [
    prop("jug", "glass", "hand", "palm", 0.34, 4400, { motion: "open", opensMs: 500, tint: "body", trim: "edge" }),
    prop("mask", "light", "hand", "palm", 0.15, 3200, { at: 1100, lift: 0.07, motion: "open", opensMs: 1400, tint: "core", trim: "body", glow: 0.9 }),
    burst("hand", "inward", 30, 0.9, { at: 300, lasts: 1200, pull: 0, size: 0.022, tint: "body" }),
    later(1100, lightUp("hand", 1.4, 3, 2600)),
  ]), castFrom: "palm" },
  "primordial-ward": stage("aura", paint("#f4f8ff", "#ff7c28", "#48b0ff", "#5a5048"), [say("fire-gather", "source", 0.4), say("frost-gather", "source", 0.4, { at: 900 }), say("step-stone", "source", 0.5, { at: 2000 }), say("step-puddle", "source", 0.55, { at: 3300 }), say("weave-hold", "source", 0.55, { at: 4400 })], [
    lick("bright", "source", 18, 0.32, 0.2, 900),
    overgrow("veins", "body", 1, 950, { place: "source", course: "up", glow: 1, opensMs: 450, palette: WARD_EMBER }),
    lightUp("source", 2.2, 5, 900),
    overgrow("whole", "body", 1, 1150, { at: 900, place: "source", course: "down", glow: 0.55, opensMs: 450, palette: WARD_FROST }),
    prop("shard", "glass", "source", "body", 0.3, 1100, { at: 1000, count: 12, radius: 0.46, tall: 1.3, points: "out", motion: "open", opensMs: 250, ends: "break", tint: "core", trim: "edge" }),
    plate("slabs", "stone", "source", 1800, { at: 2000, opensMs: 500, tint: "dark", trim: "dark", ends: "break" }),
    overgrow("whole", "body", 1, 1200, { at: 3300, matter: "metal", place: "source", course: "down", glow: 0.15, opensMs: 500, palette: WARD_WET }),
    toss("grain", "source", "rise", 70, 0.5, 0.04, { at: 3500, lasts: 1000, pull: 9, tint: "edge" }),
    overgrow("veins", "body", 1, 900, { at: 4400, place: "source", course: "up", glow: 1, opensMs: 150, palette: WARD_STATIC }),
    ...[4450, 4600, 4750].flatMap((at): EffectStep[] => [burst("source", "ball", 30, 3, { at, lasts: 260, pull: 0, size: 0.022, tint: "core" }), later(at, lightUp("source", 2.4, 4, 100))]),
  ]),
  "shapechange": stage("body", paint("#fff0c8", "#b08a58", "#6a5638", "#1a130c"), [say("spirits-rise", "source", 0.5), say("weave-hum", "source", 0.4, { at: 400 }), say("heavy-thump", "source", 0.8, { at: 2100 })], [
    { kind: "react", from: "impact", at: 350, lasts: 4000, place: "source", motion: "vanish", strength: 1 }, summon("wolf", "hide", "source", 1.35, 2500, { at: 100, opensMs: 650, glow: 0.15 }),
    puff("mist", "source", 1.6, 3000, 600, { swirl: 3, strength: 0.6 }), toss("grain", "source", "swirl", 70, 3, 0.05, { at: 300, lasts: 1700, pull: -0.4, tint: "body" }),
    toss("grain", "source", "inward", 80, 2.2, 0.06, { at: 900, lasts: 1100, pull: 0, tint: "body" }),
    summon("drake", "hide", "source", 2, 3200, { at: 1450, opensMs: 850, glow: 0.1 }),
    ...[later(2100, lightUp("source", 2.4, 6, 700)), later(2100, leave("cracks", "source", 1.9, 3400, 160)), later(2100, leave("dust", "source", 2.2, 3200, 300))], toss("grain", "source", "ball", 50, 4.4, 0.05, { at: 2100, lasts: 900, pull: 10, tint: "edge" }),
  ]),
  "tashas-otherworldly-guise": stage("aura", paint("#fbf6ee", "#d6ccbc", "#8a7f70", "#2a2420"), [say("spirits-rise", "source", 0.45), say("radiant-hit", "source", 0.45, { at: 600 })], [
    limb("wings", "hide", "source", 2.1, 3600, { ahead: -0.25, opensMs: 1500, glow: 0.15 }),
    toss("feather", "source", "fan", 7, 1.6, 0.11, { at: 1500, lasts: 2000, pull: 0.8, tint: "body" }),
    later(500, lightUp("source", 2.2, 5, 2600)),
  ]),
  "tensers-transformation": stage("aura", paint("#f2f4f8", "#9aa4b2", "#5c6674", "#2a3038"), [say("blade-swing", "source", 0.5), say("shield-block", "source", 0.45, { at: 700 }), say("heavy-thump", "source", 0.55, { at: 1500 })], [
    plate("armour", "metal", "source", 4000, { opensMs: 1200, tint: "edge", trim: "body", glow: 0.05 }),
    prop("sword", "metal", "hand", "palm", 1.15, 3000, { at: 900, turn: 0, motion: "open", opensMs: 350, tint: "body", trim: "dark" }),
    later(1500, leave("dust", "source", 1.6, 2000)),
    later(1500, toss("grain", "source", "ball", 30, 2.6, 0.04, { lasts: 800, pull: 8, tint: "dark" })),
    ...[700, 1500].map((at) => later(at, lightUp("source", 2.6, 4, 240))),
  ]),
  "time-stop": stage("aura", paint("#eef8ff", "#9cb8d0", "#8a8478", "#3c342c"), [say("weave-cut", "source", 0.55), say("ice-settle", "source", 0.45, { at: 700 }), say("heavy-thump", "source", 0.5, { at: 4700 })], [
    hangStill("shard", "stone", 14, 0.16, 1.2, 1.6, 0.1, { tint: "edge" }),
    hangStill("shard", "stone", 10, 0.1, 1.9, 1.4, 0, { tint: "dark" }),
    hangStill("orb", "glass", 14, 0.07, 1.5, 1.7, 0.2, { tint: "core", trim: "core", glow: 0.5 }),
    double("ghost", "source", "split", [1.1, 0.3, 0], 4000, { at: 500, count: 2, pose: "lag", spirit: "echo", opensMs: 800, glow: 0.7 }),
    lightUp("source", 2.2, 7, 4200),
    later(4500, toss("grain", "source", "ball", 90, 2.4, 0.04, { lasts: 1100, pull: 11, tint: "dark" })),
    later(4600, leave("dust", "source", 1.8, 1800, 300)),
  ]),
  "wish": stage("aura", paint("#ffffff", "#ffd4f6", "#6cdcfc", "#7a5e44"), [say("radiant-hit", "source", 0.55, { at: 600 }), say("step-gravel", "source", 0.7, { at: 900 }), say("arcane-hit", "source", 0.55, { at: 1900 })], [
    prop("star", "light", "source", "overhead", 1.1, 1900, { motion: "fall", opensMs: 700, lift: -0.15, tint: "core", trim: "edge", glow: 1 }),
    later(700, lightUp("source", 3.4, 9, 600)),
    ...ERASED.map(eraseShard),
    ...WRITTEN.map(writeRune),
    grow("flower", "source", 30, 0.45, 2.2, 2400, { at: 3300, sown: "patch", opensMs: 900, glow: 0.5 }),
    later(3300, burst("source", "swirl", 50, 1.8, { lasts: 1800, pull: -0.2, tint: "edge" })),
  ]),
};
