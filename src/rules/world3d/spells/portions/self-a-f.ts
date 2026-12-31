import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep, FigureStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, overgrow, paint, plate, present, prop, puff, react, say, thread, toss, drape, grow, inscribe, lick, limb, pour, double, wind } from "../presentation-parts";
import { SHAFT_FALLS_MS } from "../effect-timing";

const stage = (recipe: EffectRecipe, palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present(recipe, palette, [gather(0.14, 12), ...steps], sounds);
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });
const sign = (form: FigureStep["form"], size: number, lasts: number, stands: FigureStep["stands"], motion: FigureStep["motion"] = "rise") => figure(form, "source", size, lasts, { stands, motion });

export const SELF_A_F_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "alter-self": stage("body", paint("#f2fffb", "#3fe0c0", "#c85ad0", "#10282c"), [say("weave-hum", "source", 0.45), say("veil-fall", "source", 0.4, { at: 250 })], [
    { kind: "veil", from: "start", at: 150, lasts: 2400, coat: "rime" }, later(200, { kind: "seam", from: "start", at: 0, lasts: 2200 }),
    ...[0, 800].map((at) => drape("weave", "upright", "source", 2.8, 0.4, 1400, { at, motion: "sweep", bend: 6.28, opacity: 0.9, trim: at ? "edge" : "core" })),
    burst("source", "swirl", 24, 1.1, { at: 200, lasts: 1500, pull: -0.2, size: 0.03, tint: "edge" }),
  ]),
  "arcane-vigor": stage("body", paint("#fff0c0", "#f0a020", "#b86408", "#3a2404"), [say("heal-breath", "source", 0.55), say("arcane-gather", "source", 0.4, { at: 420 })], [
    circle("wrap", "source", 0.46, 0, 4, 900), later(520, circle("wrap", "source", 0.62, 0, 4, 1100)), later(1100, circle("wrap", "source", 0.78, 0, 4, 1100)),
    burst("source", "rise", 40, 1.4, { lasts: 1500, pull: -0.6, size: 0.032 }), lightUp("source", 1.6, 4, 900),
  ]),
  "armor-of-agathys": stage("aura", paint("#f4fdff", "#a9dcf8", "#3f86d8", "#24445c"), [say("frost-gather", "source", 0.6), say("ice-settle", "source", 0.55, { at: 420 }), say("shield-glass", "source", 0.35, { at: 320 })], [
    toss("shard", "source", "inward", 42, 2.2, 0.11, { lasts: 700, pull: 0, tint: "body" }),
    plate("armour", "stone", "source", 2800, { at: 150, opensMs: 900, ends: "break", trim: "core", glow: 0.12 }),
    prop("shard", "glass", "source", "body", 0.46, 2500, { at: 450, count: 9, radius: 0.32, tall: 0.16, points: "out", motion: "open", lift: 0.55, ends: "break", opensMs: 500, tint: "body", trim: "core", glow: 0.5 }),
    prop("shard", "stone", "source", "body", 0.36, 2350, { at: 600, count: 6, radius: 0.27, points: "up", motion: "open", lift: 0.74, ends: "break", opensMs: 450, tint: "core", glow: 0.2 }),
    prop("shard", "glass", "source", "wrist", 0.24, 2300, { at: 700, count: 7, radius: 0.08, tall: 0.22, points: "out", motion: "open", ends: "break", opensMs: 450, tint: "body", trim: "core", glow: 0.5 }),
    overgrow("islands", "body", 0.6, 2800, { place: "source", course: "down", glow: 0.25, opensMs: 800 }),
    puff("mist", "source", 0.9, 2600, 800, { at: 500, swirl: 0.15, strength: 0.4 }),
    burst("source", "swirl", 70, 0.6, { at: 700, lasts: 1900, pull: 1.3, size: 0.03, tint: "core" }),
    later(400, leave("frost", "source", 1.8, 2800, 350)),
  ]),
  "ashardalons-stride": stage("aura", paint("#fff2c0", "#ff7418", "#c22a06", "#3a1a0a"), [say("fire-launch", "source", 0.5), say("step-stone", "source", 0.45, { at: 300 }), say("fire-embers", "source", 0.45, { at: 600 })], [
    lick("bright", "source", 24, 0.62, 0.36, 2600, { on: "feet" }),
    overgrow("veins", "body", 0.6, 2400, { place: "source", course: "up", glow: 1.8, opensMs: 500 }),
    ...[0, 420, 840].flatMap((at, step) => [
      prop("crescent", "light", "source", "ground", 1.2 + step * 0.25, 900, { at, count: 2, radius: 0.6 + step * 0.4, turn: Math.PI / 2, motion: "spread", opensMs: 500, ends: "break", tint: "body", glow: 1 }),
      toss("grain", "source", "fan", 14, 3, 0.07, { at, lasts: 800, pull: 6, tint: "dark" }),
    ]),
    burst("source", "rise", 46, 1.1, { at: 300, lasts: 2000, pull: -0.7, size: 0.035, tint: "core" }),
    lightUp("source", 2, 4, 1800),
    leave("scorch", "source", 1.3, 3000, 300),
  ]),
  "augury": stage("aura", paint("#fffaee", "#d9c8a0", "#8a7a5a", "#2a2233"), [say("step-stone", "source", 0.55), say("step-wood", "source", 0.45, { at: 220 }), say("weave-hum", "source", 0.4, { at: 900 })], [
    prop("bone", "bone", "source", "ground", 0.5, 3200, { count: 7, radius: 0.75, motion: "fall", opensMs: 650, points: "along", tint: "body", glow: 0.15 }),
    toss("grain", "source", "ball", 30, 2.6, 0.06, { at: 600, lasts: 900, pull: 9, tint: "dark" }),
    puff("mist", "source", 1.4, 2000, 600, { at: 800, strength: 0.35 }),
    later(900, lightUp("source", 1.5, 3, 900)),
    burst("source", "rise", 24, 0.7, { at: 1700, lasts: 1500, pull: -0.3, size: 0.026, tint: "core" }),
  ]),
  "blade-ward": stage("aura", paint("#ffffff", "#cdd8e8", "#5a6c88", "#1c222c"), [say("blade-swing", "source", 0.45), say("shield-block", "source", 0.65, { at: 520 })], [
    overgrow("islands", "body", 0.65, 2400, { place: "source", glow: 1.2, opensMs: 350 }),
    prop("sword", "shadow", "source", "chest", 1.1, 900, { turn: Math.PI / 2, radius: 0.55, motion: "close", opensMs: 400, points: "in", ends: "break", tint: "dark" }),
    later(520, toss("shard", "source", "fan", 26, 4.2, 0.09, { lasts: 800, pull: 7, tint: "core" })),
    later(520, burst("source", "ball", 30, 3.6, { lasts: 500, size: 0.03, tint: "core" })),
    later(520, lightUp("source", 2.4, 4, 350)),
  ]),
  "blinding-smite": stage("aura", paint("#ffffff", "#fbfcff", "#c8ccf0", "#4a4c60"), [say("blade-hit", "source", 0.55), say("radiant-hit", "source", 0.65, { at: 160 })], [
    prop("sword", "light", "hand", "palm", 1, 900, { motion: "open", opensMs: 150, ends: "break", tint: "body", glow: 1 }),
    later(150, prop("shard", "light", "targets", "body", 0.95, 900, { count: 14, radius: 0.85, tall: 1.3, points: "out", motion: "spread", opensMs: 250, ends: "break", lift: 0.35, tint: "core", glow: 1 })),
    later(150, puff("glow", "targets", 0.9, 700, 120, { strength: 0.45 })),
    later(150, lightUp("targets", 3, 9, 600)),
    later(450, burst("targets", "swirl", 40, 0.8, { lasts: 2000, pull: 0.6, size: 0.03, tint: "core" })),
  ]),
  "blink": stage("step", paint("#eef2ff", "#7f9cff", "#8a4fd8", "#141030"), [say("mist-out", "source", 0.55), say("mist-in", "source", 0.5, { at: 1100 })], [
    ...[0, 900].map((at) => later(at, circle("wrap", "source", 0.4, 0, 3, 800))), ...[450, 1350].map((at) => later(at, circle("wrap", "hand", 0.4, 6, 3, 800))),
    { kind: "veil", from: "start", at: 300, lasts: 1500 }, puff("mist", "source", 0.75, 1900, 500, { at: 200, swirl: 1.4, strength: 0.4 }),
  ]),
  "blur": stage("body", paint("#ffffff", "#d8c8f4", "#8fb4d8", "#2c2840"), [say("veil-fall", "source", 0.5), say("spell-pass", "source", 0.35, { at: 380 })], [
    { kind: "vortex", from: "impact", at: 0, lasts: 2400, place: "source", turn: 1 }, { kind: "vortex", from: "impact", at: 300, lasts: 2100, place: "source", turn: -1 },
    puff("mist", "source", 0.85, 2400, 500, { swirl: 3, strength: 0.65 }), circle("wrap", "source", 0.34, 0, 4, 2200),
  ]),
  "borrowed-knowledge": stage("aura", paint("#fffdf0", "#e8c878", "#8a6a2a", "#10302c"), [say("veil-fall", "source", 0.4), say("arcane-hit", "source", 0.45, { at: 900 })], [
    limb("palm", "spirit", "source", 0.85, 2800, { rise: 1.85, opensMs: 800, glow: 0.6 }),
    toss("grain", "source", "inward", 50, 1.6, 0.06, { at: 300, lasts: 1600, pull: 0, tint: "core" }),
    later(1150, overgrow("veins", "body", 0.5, 2000, { place: "source", course: "down", glow: 1.4, opensMs: 800 })),
    later(1150, lightUp("hand", 1.6, 3, 700)),
  ]),
  "branding-smite": stage("aura", paint("#fff4cc", "#ffc828", "#d04c08", "#3c1c04"), [say("blade-hit", "source", 0.55), say("fire-hit", "source", 0.5, { at: 420 }), say("fire-embers", "source", 0.4, { at: 700 })], [
    prop("sword", "metal", "hand", "palm", 1, 900, { motion: "open", opensMs: 200, ends: "break", tint: "body", trim: "edge", glow: 0.9 }),
    later(350, overgrow("islands", "body", 0.6, 2700, { glow: 2.2, opensMs: 350 })),
    later(600, leave("scorch", "targets", 1.2, 2400, 300)),
    later(560, burst("targets", "ball", 44, 3.2, { lasts: 600, size: 0.035, tint: "core" })),
    later(600, puff("murk", "targets", 0.7, 1900, 700, { swirl: 0.8, strength: 0.35 })),
    later(600, toss("grain", "targets", "rise", 20, 1.1, 0.05, { lasts: 1700, pull: -0.4, tint: "body" })),
    later(560, react("flinch", 0.7)),
  ]),
  "caustic-grip": stage("aura", paint("#f4ffb0", "#9ee01c", "#4c7a0c", "#1c2c06"), [say("acid-hit", "source", 0.6), say("weave-hold", "source", 0.3, { at: 350 })], [
    pour("runs", "hand", 5, 0.02, 2400, { radius: 0.08, clear: 0.3, glow: 0.5, foam: 0.6 }),
    limb("grasp", "spirit", "targets", 1.9, 2500, { at: 200, rise: 0.1, opensMs: 800, glow: 0.5 }),
    later(700, thread("net", "targets", 4, 0.03, 2200, { radius: 0.5, motion: "tighten", opensMs: 500, sag: 0.12, glow: 0.8 })),
    later(800, pour("runs", "targets", 8, 0.028, 2100, { radius: 0.3, clear: 0.2, foam: 0.9, glow: 0.3 })),
    later(900, toss("grain", "targets", "ball", 30, 2, 0.07, { lasts: 1000, pull: 9, tint: "body" })),
    later(900, puff("murk", "targets", 0.8, 1800, 600, { swirl: 0.4, strength: 0.35 })),
    later(800, leave("slick", "targets", 1, 2400, 400)),
  ]),
  "comprehend-languages": stage("aura", paint("#fffaf0", "#f0d890", "#a8864a", "#24243c"), [say("mock-voice", "source", 0.35), say("weave-hum", "source", 0.45, { at: 900 })], [
    ...[0, 350, 700].map((at) => later(at, toss("grain", "source", "inward", 34, 2.2, 0.07, { lasts: 700, pull: 0, tint: "body" }))),
    prop("rune", "light", "source", "body", 0.14, 1800, { at: 600, count: 6, radius: 0.8, tall: 0.9, turns: 0.5, motion: "close", opensMs: 1400, tint: "core", glow: 1 }),
    later(1500, overgrow("veins", "body", 0.35, 1800, { place: "source", course: "down", glow: 1.5, opensMs: 500 })),
    later(1400, lightUp("source", 1.3, 3, 900)),
  ]),
  "detect-evil-and-good": stage("aura", paint("#fff6c8", "#ffd040", "#6a3a86", "#1c0c28"), [say("radiant-hit", "source", 0.4), say("necrotic-hit", "source", 0.35, { at: 450 })], [
    overgrow("veins", "body", 0.15, 2600, { place: "source", course: "up", glow: 1.4, opensMs: 600 }),
    ...([[0, 0.7], [240, 1.4], [480, 2.1], [720, 2.7]] as const).flatMap(([at, reach]) => [
      drape("cloth", "upright", "source", reach * 2, 0.5, 800, { at, bend: 2, rise: 0.25, opacity: 0.6, tint: "body", trim: "core" }),
      drape("cloth", "upright", "source", reach * 2, 0.5, 800, { at: at + 450, bend: 2, rise: 0.25, turn: Math.PI, opacity: 0.85, tint: "edge", trim: "edge" }),
    ]),
    burst("source", "ball", 30, 4.4, { lasts: 1800, pull: 1, size: 0.04, tint: "body" }),
    burst("source", "ball", 30, 4.4, { at: 450, lasts: 1800, pull: 1, size: 0.04, tint: "edge" }),
    lightUp("source", 1.4, 4, 700),
  ]),
  "detect-poison-and-disease": stage("aura", paint("#f6ffd8", "#b4c832", "#6a5a1c", "#242008"), [say("ice-settle", "source", 0.45), say("acid-hit", "source", 0.3, { at: 700 })], [
    overgrow("veins", "body", 0.4, 2700, { place: "source", course: "down", glow: 1.4, opensMs: 700 }),
    later(300, toss("grain", "source", "rise", 60, 0.7, 0.07, { lasts: 2200, pull: -0.2, tint: "body" })),
    burst("source", "swirl", 90, 3.2, { at: 200, lasts: 2200, pull: 0, size: 0.1, tint: "body" }),
    later(600, puff("murk", "source", 0.9, 1800, 700, { swirl: 0.5, strength: 0.25 })),
    later(300, leave("dust", "source", 1.8, 2600, 700)),
  ]),
  "detect-thoughts": stage("aura", paint("#fdf0ff", "#e890d0", "#9a5ac8", "#2a1430"), [say("psychic-hit", "source", 0.35, { at: 720 }), say("weave-hum", "source", 0.5)], [
    ...[0, 900].flatMap((round) => ([[0, 1.5, 0.9], [220, 1, 0.7], [440, 0.55, 0.55], [660, 0.18, 0.42]] as const).map(([at, radius, width]) =>
      drape("cloth", "upright", "source", width, 0.42, 620, { at: round + at, count: 3, radius, rise: 1.46, turn: round ? 1.05 : 0, motion: "close", bend: 1.4, opacity: 0.55, tint: "body", trim: "core" }))),
    ...[500, 1450].map((at) => prop("shard", "glass", "source", "brow", 0.16, 900, { at, count: 4, radius: 0.24, points: "out", motion: "close", glow: 1, tint: "core", trim: "core", opensMs: 300 })),
    later(900, lightUp("source", 1.3, 3, 600)),
  ]),
  "disguise-self": stage("aura", paint("#ffffff", "#d8d2c4", "#2f6a52", "#201c18"), [say("veil-fall", "source", 0.6), say("mist-in", "source", 0.3, { at: 500 })], [
    drape("cloth", "upright", "source", 2.9, 2.1, 1300, { motion: "fall", bend: 6.28, opacity: 0.95, trim: "edge" }),
    overgrow("whole", "body", 1, 2400, { at: 450, place: "source", course: "down", glow: 0, opensMs: 1100 }),
    burst("source", "rise", 26, 0.9, { at: 1300, lasts: 1100, pull: -0.3, size: 0.03, tint: "core" }),
  ]),
  "divine-favor": stage("aura", paint("#fffbe0", "#ffcc30", "#c88a10", "#4a3404"), [say("shield-glass", "source", 0.35), say("radiant-hit", "source", 0.4, { at: 900 })], [
    prop("sword", "metal", "hand", "palm", 1.5, 3000, { turn: 0, motion: "open", opensMs: 250, tint: "body", trim: "core", glow: 0.75 }),
    lick("bright", "hand", 14, 0.26, 0.05, 2600),
    ...[0.22, 0.4, 0.58, 0.76, 0.94].map((lift, index) => prop("rune", "light", "hand", "palm", 0.24, 2700 - index * 220, { at: 300 + index * 220, turn: 0, radius: 0.18, lift, motion: "open", opensMs: 200, tint: "core", glow: 1 })),
    later(1400, burst("hand", "rise", 36, 1, { lasts: 1500, pull: -0.5, size: 0.028, tint: "core" })),
    later(1400, lightUp("hand", 2.4, 4, 900)),
  ]),
  "divine-smite": present("aura", paint("#ffffff", "#ffe46a", "#f0a818", "#c8901a"), [
    gather(0.14, 12),
    prop("sword", "light", "hand", "palm", 1.3, 1500, { from: "start", lift: -0.25, motion: "open", opensMs: 200, ends: "break", tint: "body", trim: "edge", glow: 1 }),
    lick("bright", "hand", 10, 0.32, 0.06, 900, { from: "start" }),
    lightUp("hand", 3, 5, 700, { from: "start" }),
    { kind: "slash", from: "impact", at: -SHAFT_FALLS_MS, lasts: 900 + SHAFT_FALLS_MS, form: "shaft", size: 1.2, when: "hit" },
    drape("cloth", "upright", "targets", 0.5, 3.4, 1100, { motion: "fall", count: 7, radius: 0.34, opacity: 0.6, tint: "body", trim: "core" }),
    lightUp("targets", 2.4, 7, 500),
    { kind: "crack", from: "impact", at: 0, lasts: 3000, course: "outward", ways: 8, meters: 1.9, width: 0.1, ember: 1 },
    leave("light", "targets", 1.5, 2400, 200),
    burst("targets", "ball", 110, 7, { lasts: 900, pull: 8, size: 0.04, tint: "core" }),
    toss("shard", "targets", "ball", 24, 5, 0.1, { lasts: 1200, pull: 10, tint: "body" }),
    toss("grain", "targets", "ball", 22, 3.6, 0.09, { lasts: 950, pull: 12, tint: "dark" }),
    burst("targets", "rise", 30, 1.2, { at: 600, lasts: 1500, pull: -0.5, size: 0.03, tint: "core" }),
  ], [say("lightning-crack", "source", 0.6), say("blade-hit", "source", 0.5, { at: 120 }), say("radiant-hit", "source", 0.55, { at: 200 })], 650),
  "encode-thoughts": stage("aura", paint("#f2faff", "#a8dcea", "#5a7ea0", "#142438"), [say("weave-cut", "source", 0.35), say("psychic-hit", "source", 0.35, { at: 1200 })], [
    overgrow("veins", "body", 0.3, 2800, { place: "source", course: "down", glow: 1.6, opensMs: 600 }),
    later(200, pour("runs", "hand", 6, 0.03, 2800, { radius: 0.08, clear: 0.6, glow: 0.8 })),
    burst("source", "swirl", 30, 1, { at: 200, lasts: 1500, pull: 0.5, size: 0.02, tint: "body" }),
    later(1300, prop("shard", "glass", "hand", "palm", 0.3, 2000, { motion: "close", opensMs: 400, tint: "body", trim: "core", glow: 0.9 })),
    later(1300, toss("grain", "hand", "inward", 26, 1.4, 0.04, { lasts: 700, pull: 0, tint: "core" })),
    later(1500, lightUp("hand", 1.8, 3, 900)),
  ]),
  "ensnaring-strike": stage("aura", paint("#eaf6b8", "#5c8a22", "#6a4424", "#16200a"), [say("pierce-hit", "source", 0.55), say("step-grass", "source", 0.6, { at: 180 })], [
    leave("cracks", "targets", 1.3, 3000, 200),
    toss("grain", "targets", "ball", 30, 3, 0.09, { lasts: 900, pull: 10, tint: "dark" }),
    prop("thorn", "wood", "targets", "ground", 1.15, 3000, { count: 7, radius: 0.6, points: "up", motion: "open", opensMs: 450, ends: "break", trim: "core", glow: 0.15 }),
    ...([[200, -0.55, 0.42], [500, -0.1, 0.38], [800, 0.36, 0.34], [1000, 0.68, 0.27]] as const).map(([at, lift, radius]) =>
      prop("thorn", "wood", "targets", "body", 0.72, 3000 - at, { at, lift, radius, count: 6, turns: 0.12, points: "along", motion: "close", opensMs: 450, ends: "break", trim: "core", glow: 0.2 })),
    prop("thorn", "wood", "targets", "body", 0.2, 2100, { at: 900, count: 16, radius: 0.46, tall: 1, points: "out", motion: "close", ends: "break", tint: "edge", trim: "core", glow: 0.5 }),
    prop("thorn", "wood", "targets", "ground", 0.6, 3000, { count: 12, radius: 0.85, points: "out", motion: "open", opensMs: 350, ends: "break", tint: "edge", trim: "body" }),
    react("shake", 0.5, 900, { at: 700 }),
  ]),
  "expeditious-retreat": stage("aura", paint("#f4ffff", "#9ae0d8", "#d8c060", "#0c2c30"), [say("step-stone", "source", 0.5), say("step-stone", "source", 0.45, { at: 260 }), say("spell-pass", "source", 0.5, { at: 520 })], [
    puff("mist", "source", 1.1, 1400, 200, { swirl: 1.6, strength: 0.25 }),
    ...[0, 260, 520].map((at) => toss("shard", "source", "fan", 10, 3.8, 0.11, { at, lasts: 700, pull: 8, tint: "dark" })),
    leave("dust", "source", 2.2, 1900, 250),
    ...[0, 260, 520].map((at) => toss("grain", "source", "fan", 14, 3.4, 0.08, { at, lasts: 700, pull: 7, tint: "dark" })),
    overgrow("veins", "body", 0.55, 2400, { place: "source", course: "up", glow: 1.8, opensMs: 600 }),
    burst("source", "fan", 26, 4.6, { at: 700, lasts: 800, size: 0.022, tint: "core" }),
  ]),
  "false-life": stage("aura", paint("#eafff8", "#7fc8c0", "#3f7a98", "#0e2428"), [say("heal-breath", "source", 0.45), say("ice-settle", "source", 0.45, { at: 900 })], [
    double("ghost", "source", "join", [0.9, 0.3, 0], 1700, { opensMs: 1200, glow: 0.8 }),
    burst("source", "inward", 44, 1.6, { lasts: 1100, pull: 0, size: 0.03, tint: "core" }),
    later(1100, overgrow("veins", "body", 0.7, 2400, { place: "source", glow: 1.3, opensMs: 900 })),
    later(1100, puff("glow", "source", 0.6, 2000, 600, { swirl: 0.3, strength: 0.4 })),
    later(1400, leave("frost", "source", 0.9, 2000, 500)),
  ]),
  "find-traps": stage("aura", paint("#fff4e0", "#ff8c3a", "#a8301c", "#2c0c08"), [say("weave-hold", "source", 0.35), say("mock-sting", "source", 0.4, { at: 900 })], [
    overgrow("veins", "body", 0.35, 2600, { place: "source", course: "down", glow: 1.5, opensMs: 600 }),
    ...[0, 420].map((at) => later(at, leave("ring", "source", 6, 1400, 900))),
    later(500, prop("shard", "stone", "source", "ground", 0.18, 2500, { count: 16, radius: 2.4, points: "up", motion: "tremble", opensMs: 300, ends: "break", tint: "body", trim: "edge", glow: 0.6 })),
    later(500, toss("grain", "source", "rise", 40, 1.2, 0.05, { lasts: 1800, pull: -0.3, tint: "core" })),
    later(700, lightUp("source", 1.6, 5, 700)),
  ]),
  "flame-blade": stage("aura", paint("#fff6c8", "#ff8418", "#c83204", "#3c1402"), [say("fire-gather", "source", 0.5), say("blade-swing", "source", 0.45, { at: 500 }), say("fire-embers", "source", 0.5, { at: 800 })], [
    prop("dagger", "metal", "hand", "palm", 0.42, 3200, { turn: 0, motion: "open", opensMs: 250, tint: "dark", trim: "edge", glow: 0.2 }),
    later(350, prop("crescent", "light", "hand", "palm", 1.15, 2900, { turn: 0, lift: 0.2, motion: "open", opensMs: 700, ends: "break", tint: "body", glow: 1 })),
    later(350, lick("bright", "hand", 24, 0.3, 0.1, 2800)),
    later(800, burst("hand", "rise", 40, 1.3, { lasts: 1600, pull: -0.8, size: 0.028, tint: "core" })),
    later(350, lightUp("hand", 2.4, 5, 2400)),
    later(1000, toss("shard", "hand", "fan", 18, 2.4, 0.06, { lasts: 900, pull: 6, tint: "body" })),
  ]),
};
