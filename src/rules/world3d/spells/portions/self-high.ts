import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep, FigureStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, paint, present, puff, say, speak, toss, plate, double, overgrow, pour, prop, drape, limb, wind, thread, inscribe, summon } from "../presentation-parts";

const stage = (recipe: EffectRecipe, palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present(recipe, palette, [gather(0.14, 12), ...steps], sounds);
const freezeInAir = (form: "shard" | "orb", size: number, count: number, radius: number, tall: number, turn: number) =>
  prop(form, form === "orb" ? "glass" : "stone", "center", "body", size, 4400, { count, radius, tall, turn, lift: 0.2, points: "out", motion: "spread", opensMs: 650, ends: "break", tint: form === "orb" ? "core" : "body" });
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });
const sign = (form: FigureStep["form"], stands: FigureStep["stands"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "source", size, lasts, { stands, ...more });

const PATH_TURN = 1.9;
const PATH_STRETCHES = [{ radius: 1.1, at: 0 }, { radius: 2.55, at: 420 }, { radius: 4, at: 840 }] as const;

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
  "contaminated-power": { ...stage("body", paint("#f4ffb8", "#b4e434", "#8c32b4", "#160a22"), [say("necrotic-hit", "source", 0.4), say("weave-hum", "source", 0.45, { at: 500 })], [
    prop("shard", "glass", "hand", "palm", 0.18, 3600, { motion: "tremble", tint: "body", trim: "core", glow: 0.9 }),
    ...[300, 1100, 1900].map((at) => burst("hand", "ball", 18, 0.8, { at, lasts: 900, pull: 0, size: 0.022, tint: "core" })),
    later(600, lightUp("hand", 2.4, 4, 2200)),
    overgrow("veins", "body", 0.25, 2800, { at: 900, place: "source", course: "up", glow: 0.8, opensMs: 1300 }),
    later(900, puff("murk", "source", 0.8, 2000, 500, { strength: 0.4 })),
  ]), castFrom: "palm" },
  // waits for volumes
  "control-weather": stage("aura", paint("#eef4ff", "#90aad0", "#4c5c84", "#161c2a"), [say("mist-out", "source", 0.5), say("thunder-hit", "source", 0.45, { at: 1600 })], [
    puff("mist", "source", 3.6, 2300, 800, { strength: 0.55, swirl: 2 }),
    later(1800, puff("mist", "source", 3.2, 2400, 800, { strength: 0.55, swirl: -2 })),
    wind("spiral", "source", 2, 0.9, 0.16, 2000, { tint: "core", to: 1.7, turns: 1.2, opensMs: 700 }),
    wind("spiral", "source", 2, 1.3, 0.16, 2200, { at: 1800, tint: "body", to: 2, turns: 0.3, opensMs: 700 }),
    { kind: "vortex", from: "impact", at: 0, lasts: 1600, place: "source", turn: 1 },
    { kind: "vortex", from: "impact", at: 1600, lasts: 1600, place: "source", turn: -1 },
    later(1600, lightUp("source", 2.6, 8, 180)),
  ]),
  "crown-of-stars": stage("aura", paint("#fffef2", "#bcccff", "#ffe89c", "#0e1236"), [say("radiant-hit", "source", 0.4), say("spirits-rise", "source", 0.35, { at: 500 })], [
    ...CROWN_STARS.flatMap(orbitStar),
    burst("source", "swirl", 70, 0.6, { lasts: 3800, pull: 0, size: 0.03, tint: "body" }),
  ]),
  "draconic-transformation": stage("body", paint("#ffe2a4", "#dc642c", "#8c2010", "#280a06"), [say("heavy-thump", "source", 0.55, { at: 900 }), say("fire-gather", "source", 0.4)], [
    overgrow("islands", "body", 0.35, 4000, { matter: "stone", place: "source", course: "up", glow: 0.35, opensMs: 1300 }),
    toss("shard", "source", "rise", 36, 1.6, 0.08, { lasts: 1400, pull: 1, tint: "body" }),
    limb("wings", "hide", "source", 2.6, 3200, { at: 900, rise: 0.55, ahead: -0.35, opensMs: 1100 }),
    later(1500, leave("blown", "source", 2.4, 2200)),
    later(1500, lightUp("source", 2, 5, 700)),
  ]),
  etherealness: stage("body", paint("#ffffff", "#e6def4", "#a4ccc8", "#56566e"), [say("veil-fall", "source", 0.6), say("mist-out", "source", 0.4, { at: 500 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3600 },
    circle("wrap", "source", 0.55, 0, 4, 2600),
    later(300, puff("mist", "source", 1.3, 3000, 900, { strength: 0.5, swirl: 0.3 })),
    later(300, leave("ring", "source", 1.8, 2200, 1200)),
    burst("source", "rise", 40, 0.5, { at: 400, lasts: 2800, pull: -0.2, size: 0.03, tint: "core" }),
  ]),
  eyebite: stage("aura", paint("#8a6a9c", "#3a1a4e", "#24082e", "#040008"), [say("psychic-hit", "source", 0.5, { at: 400 }), say("necrotic-hit", "source", 0.4)], [
    puff("murk", "source", 0.45, 4200, 500, { strength: 0.45 }),
    overgrow("veins", "body", 0.25, 3400, { at: 300, place: "source", course: "down", glow: 0.5 }),
    burst("source", "rise", 40, 0.5, { at: 200, lasts: 3800, pull: -0.3, size: 0.035, tint: "body" }),
    leave("pool", "source", 0.9, 3400, 900),
  ]),
  "find-the-path": stage("aura", paint("#fffce4", "#ffd44c", "#e48c1a", "#48300a"), [say("radiant-hit", "source", 0.35), say("step-stone", "source", 0.45, { at: 700 }), say("step-stone", "source", 0.45, { at: 1300 })], [
    ...PATH_STRETCHES.flatMap(({ radius, at }) => [
      drape("cloth", "plate", "source", 0.55, 1.35, 4600 - at, { at, radius, turn: PATH_TURN, motion: "rise", opacity: 0.55, tint: "body", trim: "core" }),
    ]),
    later(300, burst("source", "fan", 50, 3.2, { lasts: 1600, pull: 0, size: 0.03, tint: "core" })),
    leave("light", "source", 0.9, 3200),
    later(600, lightUp("source", 2, 5, 2600)),
  ]),
  "glibness": speak(paint("#ffffff", "#e0e8f4", "#96a8c4", "#283040"), 5, [say("weave-hum", "source", 0.45), say("mock-voice", "source", 0.3)], [
    thread("ground", "source", 1, 0.014, 3400, { on: "head", radius: 1.5, sag: 0.04, opensMs: 1100, pulse: 1, glow: 1 }),
    thread("ground", "source", 1, 0.008, 3000, { at: 500, on: "head", radius: 1.3, sag: 0.06, opensMs: 1100, pulse: 1, glow: 0.8 }),
    later(300, lightUp("source", 1.4, 3, 2400)),
    burst("source", "rise", 20, 0.3, { at: 900, lasts: 2200, pull: -0.1, size: 0.014, tint: "core" }),
  ]),
  "investiture-of-stone": stage("ward", paint("#ece4d2", "#96928a", "#625c52", "#282016"), [say("heavy-thump", "source", 0.6, { at: 500 }), say("step-stone", "source", 0.45), say("heavy-thump", "source", 0.5, { at: 1300 })], [
    leave("cracks", "source", 1.5, 4200, 260), toss("shard", "source", "rise", 16, 2.6, 0.13, { lasts: 1000, pull: 5, tint: "edge" }),
    plate("slabs", "stone", "source", 4200, { opensMs: 1400, ends: "break" }),
    later(200, puff("mist", "source", 1.1, 1800, 500, { swirl: 0.8, strength: 0.4 })),
    ...[450, 900, 1350].map((at) => later(at, toss("grain", "source", "ball", 20, 2.4, 0.06, { pull: 10, lasts: 900, tint: "edge" }))),
    later(300, leave("dust", "source", 1.8, 3400, 600)), later(1300, lightUp("source", 2.6, 4, 700)),
  ]),
  "invulnerability": stage("ward", paint("#ffffff", "#c4f0f8", "#60b4d4", "#0c2630"), [say("shield-glass", "source", 0.5), say("shield-block", "source", 0.55, { at: 1300 }), say("shield-block", "source", 0.55, { at: 2500 })], [
    { kind: "facet", from: "impact", at: 0, lasts: 4000, size: 1.35, isWhole: true },
    burst("source", "inward", 40, 1.6, { lasts: 700, pull: 0, size: 0.03, tint: "core" }),
    ...[1300, 2500].flatMap((at): EffectStep[] => [
      toss("shard", "source", "ball", 26, 3.6, 0.07, { at, lasts: 700, pull: 9, tint: "edge" }),
      later(at, lightUp("source", 2.6, 4, 180)),
    ]),
  ]),
  "magic-jar": { ...stage("aura", paint("#eafff6", "#6cdcac", "#4c3c94", "#0a1816"), [say("spirits-rise", "source", 0.5), say("shield-glass", "source", 0.35, { at: 1100 })], [
    prop("jug", "glass", "hand", "palm", 0.34, 4400, { motion: "open", opensMs: 500, tint: "body", trim: "edge" }),
    prop("mask", "light", "hand", "palm", 0.15, 3200, { at: 1100, lift: 0.07, motion: "open", opensMs: 1400, tint: "core", trim: "body", glow: 0.9 }),
    burst("hand", "inward", 30, 0.9, { at: 300, lasts: 1200, pull: 0, size: 0.022, tint: "body" }),
    later(1100, lightUp("hand", 1.4, 3, 2600)),
  ]), castFrom: "palm" },
  "primordial-ward": stage("ward", paint("#f4f8ff", "#ff7c28", "#48b0ff", "#3c7c34"), [say("fire-gather", "source", 0.4), say("frost-gather", "source", 0.4, { at: 300 }), say("weave-hold", "source", 0.55, { at: 1200 })], [
    ...(["body", "edge", "dark", "core"] as const).map((tint, index) =>
      drape("weave", "upright", "source", 1.8, 0.3, 2600 - index * 200, { at: index * 200, motion: "close", bend: 2.4, turn: index * Math.PI / 2, rise: 0.2 + index * 0.4, tint, trim: tint, opacity: 0.85 })),
    later(1400, { kind: "facet", from: "impact", at: 0, lasts: 2200, size: 1.15, isWhole: true }),
    later(1400, lightUp("source", 2.4, 5, 500)),
    later(1400, leave("ring", "source", 1.5, 1600)),
  ]),
  "shapechange": stage("body", paint("#fff0c8", "#b08a58", "#6a5638", "#1a130c"), [say("spirits-rise", "source", 0.5), say("weave-hum", "source", 0.4, { at: 400 }), say("heavy-thump", "source", 0.8, { at: 2100 })], [
    ...(["wolf", "snake", "beholder"] as const).map((form, index) => summon(form, "smoke", "source", [1.3, 1.5, 1.1][index], 2500, { at: index * 220, opensMs: 700, aside: [-1.5, 1.5, 0][index], ahead: [0.2, 0.2, -1.5][index], rise: index === 2 ? 0.7 : 0, turn: [-1.2, 1.2, 0][index], glow: 0.5 })),
    puff("mist", "source", 1.6, 3000, 600, { swirl: 3, strength: 0.6 }), toss("grain", "source", "swirl", 70, 3, 0.05, { at: 300, lasts: 1700, pull: -0.4, tint: "body" }),
    toss("grain", "source", "inward", 80, 2.2, 0.06, { at: 900, lasts: 1100, pull: 0, tint: "body" }),
    summon("ogre", "hide", "source", 2.75, 4300, { at: 1100, opensMs: 1100, glow: 0.1 }),
    ...[later(2100, lightUp("source", 2.4, 6, 700)), later(2100, leave("cracks", "source", 1.9, 3400, 160)), later(2100, leave("dust", "source", 2.2, 3200, 300))], toss("grain", "source", "ball", 50, 4.4, 0.08, { at: 2100, lasts: 900, pull: 10, tint: "dark" }),
  ]),
  "tashas-otherworldly-guise": stage("body", paint("#fff6ff", "#ff94d0", "#9c4ce4", "#1a0830"), [say("spirits-rise", "source", 0.45), say("radiant-hit", "source", 0.45, { at: 600 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3400 },
    limb("wings", "spirit", "source", 2.4, 3400, { at: 500, rise: 0.45, ahead: -0.35, opensMs: 1300, glow: 0.7 }),
    toss("feather", "source", "fan", 28, 1.8, 0.11, { at: 1500, lasts: 2000, pull: 0.8, tint: "core" }),
    later(500, lightUp("source", 2.2, 5, 2600)),
  ]),
  "tensers-transformation": stage("body", paint("#f2f6ff", "#94acff", "#c43c30", "#0e1630"), [say("blade-swing", "source", 0.5), say("shield-block", "source", 0.45, { at: 700 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3200, coat: "hot" },
    overgrow("veins", "body", 0.35, 3600, { place: "source", course: "up", glow: 1, opensMs: 900 }),
    ...[900, 1600].map((at) => later(at, lightUp("source", 2.6, 4, 220))),
    later(900, toss("grain", "source", "ball", 26, 2.6, 0.04, { lasts: 700, pull: 8, tint: "dark" })),
    later(900, leave("blown", "source", 1.8, 2200)),
  ]),
  "time-stop": stage("aura", paint("#e8eef4", "#a4a8ac", "#6a6660", "#1c1a18"), [say("weave-cut", "source", 0.55), say("ice-settle", "source", 0.45, { at: 700 })], [
    freezeInAir("shard", 0.11, 11, 1.1, 1.7, 0.3),
    freezeInAir("shard", 0.07, 16, 1.9, 2.1, 0.1),
    freezeInAir("shard", 0.15, 7, 2.5, 1.5, 0.7),
    freezeInAir("orb", 0.06, 13, 1.5, 1.9, 0.5),
    toss("grain", "source", "ball", 80, 4.6, 0.035, { lasts: 9000, pull: 0, tint: "dark" }),
    leave("dust", "source", 2.8, 4400, 650),
    lightUp("source", 2.2, 7, 4200),
  ]),
  "wish": stage("aura", paint("#ffffff", "#ffd4f6", "#6cdcfc", "#120e3c"), [say("radiant-hit", "source", 0.55, { at: 900 }), say("arcane-hit", "source", 0.55, { at: 1700 })], [
    inscribe("circle", "chalk", "source", 2.4, 1100, { drawMs: 300, glow: 0.2 }),
    prop("star", "light", "source", "ground", 0.7, 2600, { motion: "fall", opensMs: 900, tint: "core", trim: "edge", glow: 1 }),
    later(900, toss("grain", "source", "ball", 70, 4.2, 0.04, { lasts: 1000, pull: 3, tint: "body" })),
    later(900, lightUp("source", 3.4, 9, 600)),
    later(900, leave("blown", "source", 2.8, 1200, 300)),
    inscribe("seal", "carved", "source", 2.6, 2600, { at: 1700, drawMs: 1300, glow: 1 }),
    later(1700, { kind: "weave", from: "impact", at: 0, lasts: 2000 }),
    later(1700, burst("source", "swirl", 50, 1.8, { lasts: 1800, pull: -0.2, tint: "edge" })),
  ]),
};
