import type { EffectPresentation, PropStep, VeilStep } from "../effect-steps";
import { burst, cast, circle, enchant, figure, fly, gather, inscribe, leave, lightUp, onHit, paint, pour, present, puff, say, speak, toss, tie, double, lick, limb, overgrow, prop, react, thread, wind } from "../presentation-parts";

const beat = (index: number, lift: number, at: number, lasts: number, more: Partial<PropStep>) =>
  prop("orb", "light", "targets", "chest", 0.075, lasts, { at, lift, radius: Math.abs(index - 7.5) * 0.068, turn: index < 7.5 ? -Math.PI / 2 : Math.PI / 2, ...more });
const coat = (lasts: number, kind?: VeilStep["coat"], at = 0): VeilStep => ({ kind: "veil", from: "impact", at, lasts, coat: kind });

export const TOUCH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  barkskin: present("ward", paint("#c49060", "#6c3c14", "#4c2a0c", "#1c1004"), [
    gather(0.14, 12),
    coat(2600, "hot", 150),
    circle("wrap", "targets", 0.42, 6, 4, 2200),
    toss("grain", "targets", "rise", 22, 0.5, 0.16, { tint: "body", pull: -0.3, at: 150, lasts: 2600 }),
    toss("shard", "targets", "swirl", 16, 0.35, 0.18, { tint: "edge", pull: -0.15, at: 400, lasts: 2400 }),
  ], [cast("step-wood", 0.5), say("shield-block", "targets", 0.45, { at: 300 })]),

  "beast-bond": present("touch", paint("#fff0d0", "#f0a040", "#a8621c", "#3a220e"), [
    gather(0.12, 10),
    thread("hand", "targets", 3, 0.03, 1300, { sag: 0.12, opensMs: 350, pulse: 1, glow: 0.9 }),
    thread("hand", "targets", 3, 0.03, 1500, { at: 900, sag: 0.12, opensMs: 150, pulse: -1, glow: 0.9 }),
    inscribe("paw", "chalk", "targets", 0.75, 2600, { at: 450, drawMs: 600, lightsMs: 600, glow: 0.9 }),
    lightUp("targets", 1.8, 2.5, 350, { at: 450 }),
    lightUp("source", 1.8, 2.5, 350, { at: 1500 }),
    overgrow("veins", "body", 0.25, 1500, { at: 450, opensMs: 600, glow: 0.8 }),
    burst("targets", "ball", 22, 1.8, { at: 450, tint: "core", size: 0.035 }),
    burst("hand", "ball", 16, 1.4, { at: 1500, tint: "core", size: 0.03 }),
  ], [cast("heavy-thump", 0.35), say("heavy-thump", "targets", 0.3, { at: 450 }), say("spirits-rise", "targets", 0.35)]),

  "beast-sense": present("touch", paint("#fff2b0", "#e8a820", "#8a6410", "#120c02"), [
    gather(0.12, 10),
    thread("hand", "targets", 2, 0.008, 1500, { sag: 0.1, opensMs: 500, pulse: -1 }),
    prop("lens", "glass", "source", "brow", 0.19, 2600, { at: 250, radius: 0.15, lift: -0.085, turn: 0.25, motion: "open", opensMs: 500, tint: "core", trim: "edge", glow: 0.4 }),
    prop("orb", "light", "source", "brow", 0.08, 2000, { at: 850, radius: 0.15, lift: -0.085, turn: 0.25, motion: "open", opensMs: 400, tint: "body", glow: 0.7 }),
    prop("shard", "shadow", "source", "brow", 0.16, 1900, { at: 950, radius: 0.2, lift: -0.085, turn: 0.25, motion: "open", opensMs: 400, tint: "dark", trim: "dark" }),
    ...[0.33, -0.33].map((turn) => prop("shard", "light", "targets", "brow", 0.06, 2000, { at: 500, radius: 0.13, lift: -0.08, turn, motion: "open", opensMs: 300, tint: "body", trim: "body", glow: 1 })),
  ], [cast("weave-hum", 0.45), say("mist-in", "source", 0.45, { at: 850 })]),

  "bestow-curse": present("curse", paint("#c06070", "#4a0c1c", "#260610", "#0a0206"), [
    gather(0.16, 14),
    double("shadow", "targets", "lie", [0, 0.2, 0], 2800, { opensMs: 500, glow: 0.2 }),
    onHit(prop("seal", "stone", "targets", "ground", 0.6, 2300, { radius: 0.3, points: "out", motion: "fall", opensMs: 450, tint: "body", trim: "core", glow: 0.5 })),
    onHit(inscribe("seal", "wax", "targets", 0.95, 2400, { at: 450, drawMs: 300, lightsMs: 500, glow: 0.7 })),
    onHit(toss("grain", "targets", "ball", 30, 2.6, 0.07, { tint: "edge", at: 450, lasts: 900, pull: 9 })),
    onHit(puff("murk", "targets", 0.9, 1500, 350, { at: 450, swirl: -1.2, strength: 0.35 })),
    onHit(react("flinch", 0.6)),
    { ...burst("targets", "fan", 14, 2.2, { tint: "edge", lasts: 500 }), when: "miss" },
  ], [cast("mock-voice", 0.4), say("heavy-thump", "targets", 0.55, { at: 450, when: "hit" }), say("necrotic-hit", "targets", 0.55, { at: 450, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),

  ceremony: enchant(paint("#fffdf0", "#ffc848", "#5f8c34", "#3a3410"), [cast("weave-hum", 0.45), say("heal-breath", "targets", 0.4)], [
    prop("coin", "metal", "source", "chest", 0.26, 3200, { radius: 0.001, turn: 0, motion: "open", opensMs: 500, tint: "body", trim: "core", glow: 1 }),
    prop("thorn", "wood", "source", "chest", 0.26, 2900, { at: 300, count: 16, radius: 0.28, turns: 0.3, points: "along", motion: "close", opensMs: 1500, isCrossed: true, tint: "edge", trim: "edge" }),
    toss("leaf", "source", "swirl", 14, 0.5, 0.05, { at: 700, tint: "edge", lasts: 2200, pull: -0.1 }),
    burst("source", "rise", 20, 0.6, { at: 1700, lasts: 1300, pull: -0.3, tint: "core" }),
    lightUp("source", 1.3, 3, 900, { at: 1700 }),
  ]),

  darkvision: enchant(paint("#f2ff9c", "#232a44", "#4a5578", "#080a14"), [cast("mist-in", 0.4), say("missile-note", "targets", 0.35, { at: 1000 })], [
    thread("rise", "targets", 8, 0.006, 1400, { on: "head", radius: 1.1, sag: 0.14, motion: "pull", opensMs: 800 }),
    burst("targets", "inward", 120, 1.8, { lasts: 1200, pull: -0.5, size: 0.07, tint: "body" }),
    ...[0.36, -0.36].map((turn) => prop("crescent", "light", "targets", "brow", 0.11, 2600, { at: 900, radius: 0.12, lift: -0.085, turn, motion: "open", opensMs: 250, tint: "core", trim: "core", glow: 1 })),
  ]),

  "feign-death": enchant(paint("#fff8e4", "#e4d8b4", "#d8cca8", "#968c70"), [cast("mist-out", 0.45), say("ice-settle", "targets", 0.35, { at: 500 })], [
    burst("targets", "rise", 9, 0.5, { lasts: 1400, pull: 0.4, size: 0.035, tint: "core" }),
    overgrow("whole", "body", 0.8, 3600, { course: "down", opensMs: 1500, glow: 0.15 }),
    prop("mask", "bone", "targets", "brow", 0.27, 2600, { radius: 0.12, lift: -0.08, at: 700, motion: "fall", opensMs: 600, tint: "core", trim: "edge" }),
    double("ghost", "targets", "split", [0.5, 0, 1.1], 2400, { at: 800, opensMs: 1500, glow: 0.6 }),
    leave("dust", "targets", 0.9, 2600),
  ]),

  "gaseous-form": present("step", paint("#f4fbff", "#bcd0dc", "#7e98ac", "#3a4854"), [
    gather(0.16, 14),
    { kind: "vortex", from: "impact", at: 0, lasts: 2800, place: "targets", turn: 1 },
    coat(2800),
    puff("mist", "targets", 1.2, 2900, 900, { swirl: 0.5, strength: 0.55 }),
  ], [cast("mist-out", 0.55), say("mist-in", "targets", 0.4, { at: 1500 })]),

  "gentle-repose": enchant(paint("#ffd9a0", "#e89a20", "#c0662c", "#4a2a08"), [cast("weave-hold", 0.4), say("shield-glass", "targets", 0.35)], [
    toss("coin", "targets", "swirl", 2, 0.25, 0.18, { tint: "edge", pull: 0, lasts: 4200 }),
    puff("glow", "targets", 1.1, 2800, 500, { swirl: 0, strength: 0.32 }),
    coat(2800, "rime"),
    leave("light", "targets", 0.9, 2800),
  ]),

  "gift-of-alacrity": enchant(paint("#fff6d8", "#f0b838", "#8a6418", "#2a1e08"), [cast("arrow-loose", 0.35), say("missile-note", "targets", 0.45)], [
    inscribe("circle", "chalk", "targets", 1.1, 2800, { drawMs: 400, glow: 0.6 }),
    prop("pointer", "metal", "targets", "ground", 1.15, 2400, { at: 200, turns: 0.55, points: "out", lift: 0.12, motion: "open", opensMs: 250, tint: "body", trim: "core", glow: 0.6 }),
    double("ghost", "targets", "split", [0, 0.8, 0], 1300, { at: 1500, opensMs: 350, glow: 0.7 }),
    burst("targets", "rise", 26, 2.2, { at: 1500, tint: "core", pull: -0.5 }),
  ]),

  heroism: enchant(paint("#fff2cc", "#ffb640", "#d07a18", "#3a2208"), [cast("fire-gather", 0.35), say("radiant-hit", "targets", 0.5, { at: 300 })], [
    double("ghost", "targets", "loom", [0, -0.5, 0], 3000, { size: 1.4, opensMs: 1000, glow: 0.45 }),
    ...[500, 1400].map((at) => burst("targets", "rise", 44, 0.9, { at, lasts: 1500, pull: -0.35, size: 0.06, tint: "body" })),
    lightUp("targets", 1.4, 3, 1800),
  ]),

  "inflict-wounds": present("touch", paint("#e0b0a8", "#8a1424", "#4e1c28", "#10060a"), [
    gather(0.15, 14),
    lick("black", "hand", 9, 0.13, 0.02, 700, { from: "start" }),
    onHit(limb("grasp", "smoke", "targets", 0.85, 2100, { rise: 0.75, ahead: 0.25, turn: Math.PI, opensMs: 450 })),
    onHit(overgrow("veins", "body", 0.3, 2400, { at: 150, opensMs: 1400, glow: 0.9 })),
    onHit(react("flinch", 0.7)),
    onHit(leave("cracks", "targets", 2, 2600, 500)),
    onHit(puff("murk", "targets", 0.6, 1100, 250, { swirl: -1, strength: 0.4 })),
    { ...burst("targets", "fan", 10, 2.4, { tint: "edge", lasts: 400 }), when: "miss" },
  ], [cast("eldritch-launch", 0.35), say("necrotic-hit", "targets", 0.75, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),

  jump: present("step", paint("#fbffd0", "#c8f040", "#78a818", "#24300a"), [
    circle("sigil", "targets", 1.3, 0, 0, 550),
    { ...circle("sigil", "targets", 0.95, 0, 0, 550), at: 250 },
    { ...circle("sigil", "targets", 0.6, 0, 0, 800), at: 500 },
    { ...circle("wrap", "targets", 0.5, 0, 4, 1500), at: 1100 },
    { ...leave("ring", "targets", 1.7, 1000, 350), at: 1100 },
    burst("targets", "rise", 34, 3.6, { at: 1100, lasts: 900, pull: -1, size: 0.035, tint: "core" }),
    toss("grain", "targets", "ball", 24, 2.6, 0.09, { at: 1100, lasts: 800, pull: 8, tint: "edge" }),
  ], [cast("weave-hum", 0.4), say("heavy-thump", "targets", 0.45, { at: 1100 })]),

  "lesser-restoration": present("touch", paint("#fffef0", "#d8f4d8", "#e8c860", "#171020"), [
    gather(0.12, 10),
    thread("hand", "targets", 3, 0.016, 2300, { motion: "pull", sag: 0.06, opensMs: 600, glow: 1.2 }),
    prop("thorn", "bone", "targets", "chest", 0.6, 1600, { at: 700, motion: "open", opensMs: 600, ends: "break", tint: "dark", trim: "dark" }),
    toss("shard", "targets", "ball", 10, 1.2, 0.09, { at: 2250, lasts: 900, pull: 8, tint: "dark" }),
    burst("targets", "rise", 22, 0.7, { at: 1900, lasts: 1200, pull: -0.3, tint: "core" }),
    lightUp("targets", 1.2, 2.5, 700, { at: 2250 }),
  ], [cast("weave-cut", 0.4), say("heal-breath", "targets", 0.55, { at: 1900 })]),

  longstrider: present("step", paint("#fff4c8", "#ffb830", "#b86c10", "#3a2606"), [
    ...[0, 450].map((at, index) => double("ghost", "targets", "split", [0, 0.8 + index * 0.6, 0], 1500, { at, opensMs: 450, glow: 0.5 })),
    thread("ground", "targets", 4, 0.06, 2400, { at: 200, on: "feet", radius: 1.6, sag: 0, motion: "grow", opensMs: 800, glow: 1.2 }),
    toss("grain", "targets", "ball", 22, 1.6, 0.07, { at: 250, lasts: 800, pull: 8, tint: "edge" }),
    leave("dust", "targets", 1.2, 2400, 300),
  ], [cast("step-gravel", 0.45), say("step-stone", "targets", 0.45, { at: 450 })]),

  nondetection: enchant(paint("#e8ecf4", "#98a2b8", "#505870", "#14161e"), [cast("mist-in", 0.35), say("veil-fall", "targets", 0.45, { at: 900 })], [
    puff("mist", "targets", 1.1, 2800, 600, { strength: 0.3, swirl: 0.8 }),
    prop("lens", "glass", "targets", "body", 0.46, 2300, { radius: 0.62, lift: 0.45, turn: -0.5, turns: 0.32, motion: "open", opensMs: 350, tint: "core", trim: "core", glow: 0.6 }),
    prop("orb", "shadow", "targets", "body", 0.2, 2300, { radius: 0.66, lift: 0.45, turn: -0.5, turns: 0.32, motion: "open", opensMs: 350, tint: "dark", trim: "dark" }),
    coat(1900, undefined, 900),
    toss("grain", "targets", "fan", 16, 0.8, 0.06, { at: 1300, pull: 6, lasts: 1300, tint: "core" }),
  ]),

  "nystuls-magic-aura": enchant(paint("#f0fff8", "#58d0b8", "#e8a030", "#182430"), [cast("arcane-gather", 0.4), say("arcane-hit", "targets", 0.45)], [
    prop("dial", "metal", "targets", "chest", 0.4, 3200, { radius: 0.001, turn: 0, motion: "spin", opensMs: 400, tint: "body", trim: "edge", glow: 0.5 }),
    prop("rune", "light", "targets", "chest", 0.14, 1500, { at: 200, count: 8, radius: 0.34, tall: 0.45, turns: 0.3, motion: "spread", opensMs: 500, tint: "body", trim: "body", glow: 0.8 }),
    prop("chevron", "light", "targets", "chest", 0.16, 1700, { at: 1500, count: 8, radius: 0.34, tall: 0.45, turns: -0.3, motion: "spread", opensMs: 500, tint: "edge", trim: "edge", glow: 0.8 }),
    puff("glow", "targets", 0.7, 1500, 300, { strength: 0.25 }),
    toss("petal", "targets", "swirl", 14, 0.8, 0.07, { tint: "edge", lasts: 1600, at: 1500 }),
  ]),

  "protection-from-energy": present("ward", paint("#ffffff", "#c8e860", "#6a8c20", "#1c240a"), [
    gather(0.15, 14),
    thread("rings", "targets", 1, 0.035, 3000, { radius: 0.8, on: "body", opensMs: 500, glow: 1 }),
    burst("targets", "inward", 60, 4, { at: 350, lasts: 600, pull: 0, size: 0.06, tint: "body" }),
    puff("glow", "targets", 1, 1200, 250, { at: 850, strength: 0.5, swirl: 1.6 }),
    burst("targets", "fan", 45, 4.5, { at: 900, lasts: 800, pull: 3, size: 0.05, tint: "body" }),
    lightUp("targets", 1.8, 3, 350, { at: 900 }),
    leave("scorch", "targets", 1.4, 2000),
  ], [cast("weave-hum", 0.45), say("shield-glass", "targets", 0.55, { at: 850 })]),

  "protection-from-poison": enchant(paint("#f4ffff", "#9ad8e8", "#4f9a1c", "#0c3038"), [cast("heal-breath", 0.45), say("acid-hit", "targets", 0.25, { at: 900 })], [
    pour("stream", "targets", 1, 0.05, 1300, { opensMs: 350, clear: 0.7, foam: 0.3, glow: 0.3 }),
    pour("runs", "targets", 8, 0.02, 2200, { at: 450, opensMs: 600, clear: 0.7, glow: 0.3 }),
    prop("orb", "glass", "targets", "body", 0.16, 1500, { at: 900, count: 9, radius: 0.75, tall: 1.2, motion: "spread", opensMs: 1200, tint: "edge", trim: "edge", glow: 0.3 }),
    toss("grain", "targets", "ball", 24, 1.2, 0.09, { at: 2300, tint: "edge", pull: 9, lasts: 1100 }),
  ]),

  "purge-contamination": enchant(paint("#ffffff", "#d8f0ff", "#c040b0", "#2a0c28"), [cast("frost-gather", 0.35), say("ice-settle", "targets", 0.55, { at: 400 })], [
    coat(2400),
    toss("shard", "targets", "ball", 9, 5, 0.3, { tint: "edge", at: 500, lasts: 2000, pull: 4 }),
    leave("light", "targets", 1, 2400),
    puff("glow", "targets", 0.8, 1800, 600, { strength: 0.3 }),
  ]),

  "remove-curse": enchant(paint("#fff6e0", "#e0b860", "#1c0c14", "#0a0408"), [cast("weave-cut", 0.5), say("shield-glass", "targets", 0.55, { at: 950 })], [
    prop("seal", "stone", "targets", "chest", 0.6, 1100, { motion: "tremble", opensMs: 250, ends: "break", tint: "edge", trim: "body", glow: 0.8 }),
    burst("targets", "ball", 24, 2.2, { at: 1100, lasts: 500, tint: "core" }),
    toss("shard", "targets", "ball", 22, 2.4, 0.14, { at: 1100, tint: "edge", pull: 9, lasts: 1300 }),
    lightUp("targets", 1.6, 3, 600, { at: 1100 }),
    burst("targets", "rise", 26, 0.8, { at: 1300, lasts: 1300, pull: -0.3, tint: "core" }),
    leave("light", "targets", 1, 1800),
  ]),

  resistance: enchant(paint("#f0fff4", "#8cc8a0", "#3c7c58", "#0a2818"), [cast("shield-block", 0.35), say("thunder-hit", "targets", 0.3, { at: 650 })], [
    prop("shield", "wood", "targets", "chest", 0.7, 1900, { radius: 0.001, turn: 0.35, motion: "open", opensMs: 300, tint: "edge", trim: "body" }),
    thread("rings", "targets", 2, 0.035, 800, { at: 150, radius: 1.5, on: "body", motion: "tighten", opensMs: 550, glow: 1 }),
    burst("targets", "ball", 34, 4.5, { at: 700, lasts: 550, pull: 1, size: 0.05, tint: "core" }),
    lightUp("targets", 1.8, 3, 300, { at: 700 }),
    { ...leave("ring", "targets", 1.7, 900, 450), at: 700 },
  ]),

  revivify: present("touch", paint("#fffdf0", "#ffd070", "#e8602c", "#4a1810"), [
    gather(0.1, 8, 500),
    prop("orb", "light", "targets", "chest", 0.13, 900, { motion: "tremble", opensMs: 300, tint: "edge", glow: 0.25 }),
    prop("orb", "light", "targets", "chest", 0.22, 1500, { at: 800, motion: "open", opensMs: 200, tint: "core", glow: 1 }),
    { ...lightUp("targets", 3.2, 6, 450), at: 800 },
    { kind: "slash", from: "impact", at: 800, lasts: 900, form: "sun", size: 0.9 },
    { ...leave("ring", "targets", 1.8, 900, 300), at: 800 },
    burst("targets", "ball", 34, 3, { at: 800, lasts: 600, tint: "body" }),
    lick("bright", "targets", 18, 0.24, 0.3, 1600, { at: 950, on: "body" }),
    overgrow("veins", "body", 0.3, 1800, { at: 900, course: "up", opensMs: 700, glow: 1 }),
  ], [cast("heal-breath", 0.35), say("heavy-thump", "targets", 0.6, { at: 800 }), say("radiant-hit", "targets", 0.65, { at: 800 })]),

  "shocking-grasp": present("touch", paint("#f0fbff", "#18b0ff", "#1060c8", "#061a30"), [
    gather(0.14, 16),
    burst("hand", "ball", 16, 1.2, { from: "start", tint: "core", lasts: 250 }),
    onHit({ kind: "beam", from: "impact", at: 0, lasts: 420, path: "jagged", along: "targets", width: 0.07, branches: 2 }),
    onHit({ kind: "beam", from: "impact", at: 500, lasts: 600, path: "jagged", along: "targets", width: 0.05, branches: 1 }),
    onHit(overgrow("veins", "body", 0.35, 1900, { opensMs: 800, glow: 1 })),
    onHit(react("shake", 0.9, 1100)),
    onHit({ kind: "slash", from: "impact", at: 100, lasts: 900, form: "arcs", size: 0.5 }),
    onHit(burst("targets", "ball", 18, 3, { tint: "core" })),
    onHit(lightUp("targets", 2.2, 4, 350)),
    { ...burst("targets", "fan", 12, 2.6, { lasts: 350, tint: "core" }), when: "miss" },
  ], [cast("arcane-gather", 0.3), say("lightning-crack", "targets", 0.6, { when: "hit" }), say("spark-hit", "targets", 0.6, { at: 500, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),

  "spare-the-dying": present("touch", paint("#f0fff4", "#58e0a0", "#1c8860", "#06281c"), [
    gather(0.1, 8),
    ...[0, 0.02, -0.03, 0.15, -0.1, 0.05, 0, -0.03, 0.09, -0.05, 0, 0.03, -0.13, 0.1, -0.02, 0].map((lift, index) => beat(index, lift, 0, 1100, { motion: "tremble", tint: "edge", glow: 0.4 })),
    ...[0, 0, 0.05, 0.24, -0.11, 0, 0, 0, 0, 0, 0.05, 0.24, -0.11, 0, 0, 0].map((lift, index) => beat(index, lift, 1100, 1900, { motion: "open", opensMs: 100 + index * 45, tint: "body", glow: 1 })),
    lightUp("targets", 1.2, 2.5, 400, { at: 1400 }),
    lightUp("targets", 1.2, 2.5, 400, { at: 2200 }),
    leave("light", "targets", 1, 1900),
  ], [cast("wound-thud", 0.3), say("heal-breath", "targets", 0.45, { at: 1100 })]),

  "spider-climb": present("step", paint("#ffffff", "#d8d4c8", "#8a8478", "#1e1a18"), [
    thread("hand", "targets", 6, 0.016, 1400, { sag: 0.05, opensMs: 350, glow: 0.8 }),
    thread("ground", "targets", 8, 0.022, 2100, { at: 500, on: "body", radius: 0.8, sag: 0.03, opensMs: 500, snaps: true, glow: 0.8 }),
    thread("ground", "targets", 14, 0.024, 2500, { at: 700, on: "feet", radius: 1, sag: 0.02, opensMs: 500, snaps: true, glow: 0.8 }),
  ], [cast("step-puddle", 0.45), say("weave-hold", "targets", 0.4, { at: 500 })]),

  tongues: speak(paint("#fff4d8", "#f0a050", "#4c9cac", "#20282c"), 3, [cast("mock-voice", 0.35), say("missile-note", "targets", 0.4, { at: 300 })], [
    ...(["body", "edge", "core"] as const).map((tint, index) => wind("spiral", "targets", 1, 0.55 + index * 0.08, 0.07, 2600, { at: index * 260, tint, to: 1.02, turns: 1.1, opensMs: 900 })),
    ...(["rune", "chevron", "crescent", "star"] as const).map((form, index) => prop(form, "light", "targets", "face", 0.09, 1600, { at: 200 + index * 150, radius: 0.34, lift: -0.04, turn: -0.9 + index * 0.6, motion: "close", opensMs: 900, tint: "core", glow: 0.8 })),
    burst("targets", "fan", 20, 1.4, { at: 1300, pull: 1, size: 0.03, tint: "core" }),
  ]),

  "warding-bond": present("ward", paint("#ffffff", "#d0dcea", "#8898b0", "#202830"), [
    circle("wrap", "source", 0.6, 0, 1, 2800),
    circle("wrap", "targets", 0.6, 0, 1, 2800),
    { kind: "beam", from: "impact", at: 350, lasts: 500, path: "woven", along: "targets", width: 0.07, branches: 0 },
    { kind: "beam", from: "impact", at: 1300, lasts: 500, path: "woven", along: "targets", width: 0.07, branches: 0 },
  ], [cast("shield-glass", 0.45), say("weave-hold", "targets", 0.45, { at: 350 }), say("weave-hum", "source", 0.3, { at: 1300 })]),
};
