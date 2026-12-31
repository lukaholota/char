import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep, FigureStep, PropStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, paint, present, puff, say, toss, plate, double, overgrow, prop, drape, limb, summon, grow, lick } from "../presentation-parts";

const stage = (recipe: EffectRecipe, palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present(recipe, palette, [gather(0.14, 12), ...steps], sounds);
const hangStill = (form: "orb" | "shard", matter: "stone" | "glass", count: number, size: number, radius: number, tall: number, lift: number, more: Partial<PropStep> = {}) =>
  prop(form, matter, "source", "body", size, 4500, { count, radius, tall, lift, ends: "break", tint: "body", trim: "dark", ...more });
const RAIN = Array.from({ length: 12 }, (_, index) => ({ at: 700 + index * 250, radius: [0.6, 1.2, 1.8][index % 3], turn: index * 0.9 }));
const fallRain = ({ at, radius, turn }: (typeof RAIN)[number]) =>
  prop("shard", "glass", "source", "ground", 0.16, 900, { at, count: 12, radius, tall: 1, lift: 0.5, turn, points: "down", motion: "fall", opensMs: 900, tint: "core", trim: "core", glow: 0.45 });
const CLOUD_BANKS = [[2.8, 0.85, 2.45, 0, 0.1], [2.1, 0.65, 2.65, 2.2, 1], [1.9, 0.6, 2.35, -2, 1.1]] as const;
const gatherCloud = ([width, height, rise, turn, radius]: (typeof CLOUD_BANKS)[number]) =>
  drape("murk", "dome", "source", width, height, 4800, { rise, turn, radius, opacity: 0.95, tint: "edge", trim: "dark" });
const BLOWS = [{ at: 1300, turn: 1.2 }, { at: 2100, turn: -1.4 }, { at: 2900, turn: 0.4 }] as const;
const glanceOff = ({ at, turn }: (typeof BLOWS)[number]): EffectStep[] => [
  prop("arrow", "metal", "source", "body", 0.7, 900, { at: at - 250, turn, radius: 0.45, lift: 0.25, points: "in", motion: "close", opensMs: 250, ends: "break", tint: "dark", trim: "edge" }),
  toss("shard", "source", "ball", 18, 3.6, 0.05, { at, lasts: 700, pull: 9, tint: "core" }),
  later(at, lightUp("source", 2.6, 4, 180)),
];
const BREATH = [0, 1].flatMap((exhale) => [0, 0.14, 0.3, 0.48, 0.68].map((radius, step) => ({ at: 300 + exhale * 1700 + step * 170, radius, size: 0.07 + step * 0.02, lift: step % 2 ? -0.09 : -0.05 })));
const breatheOut = ({ at, radius, size, lift }: (typeof BREATH)[number]) =>
  prop("crescent", "glass", "source", "face", size, 1100, { at, radius, lift, points: "out", motion: "open", opensMs: 300, tint: "body", trim: "core", glow: 0.55 });
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });
const sign = (form: FigureStep["form"], stands: FigureStep["stands"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "source", size, lasts, { stands, ...more });

const PATH_TURN = 2.5;
const PATH_STRETCHES = [1.1, 2.55, 4, 5.45, 6.9].map((radius, index) => ({ radius, at: index * 420 }));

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
    ...[300, 1100, 1900].map((at) => burst("hand", "ball", 18, 0.8, { at, lasts: 900, pull: 0, size: 0.022, tint: "core" })),
    later(600, lightUp("hand", 2.4, 4, 2200)),
    overgrow("veins", "body", 0.25, 2800, { at: 900, place: "source", course: "up", glow: 0.8, opensMs: 1300 }),
    later(900, puff("murk", "source", 0.8, 2000, 500, { strength: 0.4 })),
  ]), castFrom: "palm" },
  // waits for volumes
  "control-weather": stage("aura", paint("#eef4ff", "#90aad0", "#4c5c84", "#161c2a"), [say("mist-out", "source", 0.5), say("thunder-hit", "source", 0.45, { at: 1600 })], [
    ...CLOUD_BANKS.map(gatherCloud),
    ...RAIN.map(fallRain),
    later(1600, lightUp("source", 2.6, 8, 180)),
  ]),
  "crown-of-stars": stage("aura", paint("#fffef2", "#bcccff", "#ffe89c", "#0e1236"), [say("radiant-hit", "source", 0.4), say("spirits-rise", "source", 0.35, { at: 500 })], [
    ...CROWN_STARS.flatMap(orbitStar),
    burst("source", "swirl", 70, 0.6, { lasts: 3800, pull: 0, size: 0.03, tint: "body" }),
  ]),
  "draconic-transformation": stage("aura", paint("#ffe2a4", "#b4562c", "#6a2414", "#1c0a08"), [say("heavy-thump", "source", 0.55, { at: 900 }), say("fire-gather", "source", 0.4)], [
    overgrow("scales", "body", 0.9, 4200, { place: "source", course: "up", glow: 0.3, opensMs: 1300 }),
    limb("wings", "hide", "source", 1.9, 3400, { at: 900, ahead: -0.3, opensMs: 1100 }),
    later(1500, lightUp("source", 2, 5, 700)),
  ]),
  etherealness: stage("body", paint("#ffffff", "#e6def4", "#a4ccc8", "#56566e"), [say("veil-fall", "source", 0.6), say("mist-out", "source", 0.4, { at: 500 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3600 },
    circle("wrap", "source", 0.55, 0, 4, 2600),
    later(300, puff("mist", "source", 1.3, 3000, 900, { strength: 0.5, swirl: 0.3 })),
    later(300, leave("ring", "source", 1.8, 2200, 1200)),
    burst("source", "rise", 40, 0.5, { at: 400, lasts: 2800, pull: -0.2, size: 0.03, tint: "core" }),
  ]),
  eyebite: stage("aura", paint("#8a6a9c", "#2a1038", "#24082e", "#040008"), [say("psychic-hit", "source", 0.5, { at: 400 }), say("necrotic-hit", "source", 0.4)], [
    overgrow("veins", "body", 0.75, 4400, { place: "source", course: "down", glow: 0.1, opensMs: 1800 }),
    puff("murk", "source", 0.45, 4200, 500, { strength: 0.45 }),
  ]),
  "find-the-path": stage("aura", paint("#fffce4", "#ffd44c", "#e48c1a", "#48300a"), [say("radiant-hit", "source", 0.35), say("step-stone", "source", 0.45, { at: 700 }), say("step-stone", "source", 0.45, { at: 1300 })], [
    ...PATH_STRETCHES.map(({ radius, at }) => drape("cloth", "plate", "source", 0.55, 1.35, 4600 - at, { at, radius, turn: PATH_TURN, motion: "rise", opacity: 0.55, tint: "body", trim: "core" })),
    later(300, burst("source", "fan", 50, 3.2, { lasts: 1600, pull: 0, size: 0.03, tint: "core" })),
    later(600, lightUp("source", 2, 5, 2600)),
  ]),
  "glibness": stage("aura", paint("#ffffff", "#dce6f4", "#96a8c4", "#283040"), [say("weave-hum", "source", 0.45), say("mock-voice", "source", 0.3)], [
    ...BREATH.map(breatheOut),
    later(300, lightUp("source", 1.4, 3, 2600)),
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
  "primordial-ward": stage("aura", paint("#f4f8ff", "#ff7c28", "#48b0ff", "#5a5048"), [say("fire-gather", "source", 0.4), say("frost-gather", "source", 0.4, { at: 1000 }), say("step-stone", "source", 0.5, { at: 2000 }), say("step-puddle", "source", 0.55, { at: 3400 }), say("weave-hold", "source", 0.55, { at: 4300 })], [
    lick("bright", "source", 18, 0.32, 0.2, 1200),
    lightUp("source", 2.2, 5, 1100),
    prop("shard", "glass", "source", "body", 0.22, 1400, { at: 1000, count: 16, radius: 0.32, tall: 1.3, points: "out", motion: "open", opensMs: 300, ends: "break", tint: "core", trim: "edge" }),
    toss("grain", "source", "swirl", 60, 1, 0.025, { at: 1000, lasts: 900, pull: 0, tint: "core" }),
    plate("slabs", "stone", "source", 1800, { at: 2000, opensMs: 500, tint: "dark", trim: "dark", ends: "break" }),
    toss("grain", "source", "rise", 70, 0.5, 0.04, { at: 3400, lasts: 1000, pull: 9, tint: "edge" }),
    ...[4300, 4450, 4600].flatMap((at): EffectStep[] => [burst("source", "ball", 30, 3, { at, lasts: 260, pull: 0, size: 0.022, tint: "core" }), later(at, lightUp("source", 2.4, 4, 100))]),
  ]),
  "shapechange": stage("body", paint("#fff0c8", "#b08a58", "#6a5638", "#1a130c"), [say("spirits-rise", "source", 0.5), say("weave-hum", "source", 0.4, { at: 400 }), say("heavy-thump", "source", 0.8, { at: 2100 })], [
    ...(["wolf", "snake", "beholder"] as const).map((form, index) => summon(form, "smoke", "source", [1.3, 1.5, 1.1][index], 2500, { at: index * 220, opensMs: 700, aside: [-1.5, 1.5, 0][index], ahead: [0.2, 0.2, -1.5][index], rise: index === 2 ? 0.7 : 0, turn: [-1.2, 1.2, 0][index], glow: 0.5 })),
    puff("mist", "source", 1.6, 3000, 600, { swirl: 3, strength: 0.6 }), toss("grain", "source", "swirl", 70, 3, 0.05, { at: 300, lasts: 1700, pull: -0.4, tint: "body" }),
    toss("grain", "source", "inward", 80, 2.2, 0.06, { at: 900, lasts: 1100, pull: 0, tint: "body" }),
    summon("ogre", "hide", "source", 2.75, 4300, { at: 1100, opensMs: 1100, glow: 0.1 }),
    ...[later(2100, lightUp("source", 2.4, 6, 700)), later(2100, leave("cracks", "source", 1.9, 3400, 160)), later(2100, leave("dust", "source", 2.2, 3200, 300))], toss("grain", "source", "ball", 50, 4.4, 0.08, { at: 2100, lasts: 900, pull: 10, tint: "dark" }),
  ]),
  "tashas-otherworldly-guise": stage("aura", paint("#fbf6ee", "#d6ccbc", "#8a7f70", "#2a2420"), [say("spirits-rise", "source", 0.45), say("radiant-hit", "source", 0.45, { at: 600 })], [
    limb("wings", "hide", "source", 1.7, 3600, { at: 400, ahead: -0.25, opensMs: 1300, glow: 0.15 }),
    toss("feather", "source", "fan", 16, 1.6, 0.11, { at: 1500, lasts: 2000, pull: 0.8, tint: "body" }),
    later(500, lightUp("source", 2.2, 5, 2600)),
  ]),
  "tensers-transformation": stage("aura", paint("#f2f4f8", "#9aa4b2", "#5c6674", "#2a3038"), [say("blade-swing", "source", 0.5), say("shield-block", "source", 0.45, { at: 700 }), say("heavy-thump", "source", 0.55, { at: 1500 })], [
    plate("armour", "metal", "source", 3800, { at: 200, opensMs: 1100, tint: "edge", trim: "body", glow: 0.05 }),
    prop("sword", "metal", "hand", "palm", 1.15, 3000, { at: 900, turn: 0, motion: "open", opensMs: 350, tint: "body", trim: "dark" }),
    later(1500, leave("dust", "source", 1.6, 2000)),
    later(1500, toss("grain", "source", "ball", 30, 2.6, 0.04, { lasts: 800, pull: 8, tint: "dark" })),
    ...[700, 1500].map((at) => later(at, lightUp("source", 2.6, 4, 240))),
  ]),
  "time-stop": stage("aura", paint("#eef8ff", "#9cb8d0", "#8a8478", "#3c342c"), [say("weave-cut", "source", 0.55), say("ice-settle", "source", 0.45, { at: 700 }), say("heavy-thump", "source", 0.5, { at: 4700 })], [
    hangStill("shard", "stone", 14, 0.16, 1.2, 1.6, 0.1, { tint: "edge" }),
    hangStill("shard", "stone", 10, 0.1, 1.9, 1.4, 0, { tint: "dark" }),
    hangStill("orb", "glass", 14, 0.07, 1.5, 1.7, 0.2, { tint: "core", trim: "core", glow: 0.5 }),
    double("ghost", "source", "split", [1.1, 0.3, 0], 4000, { at: 500, count: 3, pose: "lag", spirit: "echo", opensMs: 800, glow: 0.7 }),
    lightUp("source", 2.2, 7, 4200),
    later(4500, toss("grain", "source", "ball", 90, 2.4, 0.04, { lasts: 1100, pull: 11, tint: "dark" })),
    later(4600, leave("dust", "source", 1.8, 1800, 300)),
  ]),
  "wish": stage("aura", paint("#ffffff", "#ffd4f6", "#6cdcfc", "#7a5e44"), [say("radiant-hit", "source", 0.55, { at: 800 }), say("step-gravel", "source", 0.7, { at: 900 }), say("arcane-hit", "source", 0.55, { at: 2400 })], [
    prop("star", "light", "source", "chest", 0.55, 1900, { motion: "fall", opensMs: 800, tint: "core", trim: "edge", glow: 1 }),
    later(900, lightUp("source", 3.4, 9, 600)),
    later(900, leave("blown", "source", 2.8, 1200, 300)),
    grow("flower", "source", 30, 0.45, 2.2, 2600, { at: 3000, sown: "patch", opensMs: 900, glow: 0.5 }),
    later(3100, burst("source", "swirl", 50, 1.8, { lasts: 1800, pull: -0.2, tint: "edge" })),
  ]),
};
