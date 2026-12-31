import type { EffectPresentation, PropStep, VeilStep } from "../effect-steps";
import { burst, cast, circle, enchant, figure, gather, leave, lightUp, onHit, paint, pour, present, puff, say, speak, toss, double, lick, limb, overgrow, prop, react, thread, drape } from "../presentation-parts";

const placeEyes = (matter: PropStep["matter"], place: PropStep["place"], at: number, lasts: number, tint: PropStep["tint"], size = 0.065, forward = 0.12) =>
  [0.36, -0.36].map((turn) => prop("orb", matter, place, "brow", size, lasts, { at, radius: forward, lift: -0.085, turn, motion: "open", opensMs: 250, tint, trim: tint, glow: matter === "light" ? 1 : 0 }));
const coat = (lasts: number, kind?: VeilStep["coat"], at = 0): VeilStep => ({ kind: "veil", from: "impact", at, lasts, coat: kind });

export const TOUCH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  barkskin: present("ward", paint("#c49060", "#6c3c14", "#4c2a0c", "#1c1004"), [
    gather(0.14, 12),
    coat(2600, "hot", 150),
    circle("wrap", "targets", 0.42, 6, 4, 2200),
    toss("grain", "targets", "rise", 22, 0.5, 0.16, { tint: "body", pull: -0.3, at: 150, lasts: 2600 }),
    toss("shard", "targets", "swirl", 16, 0.35, 0.18, { tint: "edge", pull: -0.15, at: 400, lasts: 2400 }),
  ], [cast("step-wood", 0.5), say("shield-block", "targets", 0.45, { at: 300 })]),

  "beast-bond": present("touch", paint("#fff0d0", "#fa9030", "#a8621c", "#3a220e"), [
    gather(0.12, 10),
    thread("hand", "targets", 3, 0.03, 1700, { sag: 0.12, opensMs: 350, pulse: 1, glow: 0.9 }),
    thread("hand", "targets", 3, 0.03, 1700, { at: 1100, sag: 0.12, opensMs: 150, pulse: -1, glow: 0.9 }),
    puff("glow", "targets", 0.35, 1400, 300, { at: 1800, strength: 0.55, swirl: 0 }),
    lightUp("targets", 1.6, 2.5, 700, { at: 2100 }),
  ], [cast("heavy-thump", 0.35), say("heavy-thump", "targets", 0.3, { at: 450 }), say("spirits-rise", "targets", 0.35)]),

  "beast-sense": present("touch", paint("#eef2ea", "#f0a818", "#8a6410", "#120c02"), [
    gather(0.12, 10),
    thread("hand", "targets", 2, 0.008, 2600, { sag: 0.2, opensMs: 500, pulse: -1 }),
    ...placeEyes("bone", "source", 200, 1100, "core"),
    ...(["source", "targets"] as const).flatMap((place) => [
      ...placeEyes("light", place, 1000, 2100, "body"),
      ...placeEyes("shadow", place, 1100, 2000, "dark", 0.06, 0.155),
    ]),
  ], [cast("weave-hum", 0.45), say("mist-in", "source", 0.45, { at: 850 })]),

  "bestow-curse": present("curse", paint("#c06070", "#60081c", "#260610", "#0a0206"), [
    gather(0.16, 14),
    onHit(double("shadow", "source", "lie", [0, 0.01, 0], 3200, { size: 1.25, opensMs: 900, glow: 0.3 })),
    onHit(limb("grasp", "smoke", "targets", 0.9, 2000, { at: 900, rise: 0.35, ahead: 0.25, turn: Math.PI, opensMs: 500 })),
    onHit(overgrow("whole", "body", 0.3, 2200, { at: 1200, course: "up", opensMs: 900, glow: 0.2 })),
    onHit(react("flinch", 0.6, 300, { at: 1200 })),
    { ...burst("targets", "fan", 14, 2.2, { tint: "edge", lasts: 500 }), when: "miss" },
  ], [cast("mock-voice", 0.4), say("heavy-thump", "targets", 0.55, { at: 900, when: "hit" }), say("necrotic-hit", "targets", 0.55, { at: 900, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),

  ceremony: enchant(paint("#fffdf0", "#ffc848", "#5f8c34", "#3a3410"), [cast("weave-hum", 0.45), say("heal-breath", "targets", 0.4)], [
    ...(["source", "targets"] as const).flatMap((place) => [
      puff("pillar", place, 1.2, 3400, 180, { from: "start", strength: 0.3, swirl: 0 }),
      toss("leaf", place, "rise", 16, 1.4, 0.07, { tint: "edge", lasts: 3000, pull: 0.9 }),
    ]),
    lightUp("targets", 1.3, 3, 900, { at: 600 }),
  ]),

  darkvision: enchant(paint("#d8fff0", "#2a3052", "#4a5578", "#080a14"), [cast("mist-in", 0.4), say("missile-note", "targets", 0.35, { at: 1000 })], [
    burst("targets", "inward", 120, 1.6, { lasts: 1300, pull: -0.3, size: 0.06, tint: "body" }),
    ...placeEyes("light", "targets", 1100, 2300, "core"),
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
    double("ghost", "targets", "split", [0, 0.8, 0], 2600, { opensMs: 350, glow: 0.7 }),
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
    toss("grain", "targets", "ball", 22, 1.6, 0.07, { at: 250, lasts: 800, pull: 8, tint: "edge" }),
    leave("dust", "targets", 1.2, 2400, 300),
  ], [cast("step-gravel", 0.45), say("step-stone", "targets", 0.45, { at: 450 })]),

  nondetection: enchant(paint("#e8ecf4", "#98a2b8", "#505870", "#14161e"), [cast("mist-in", 0.35), say("veil-fall", "targets", 0.45, { at: 900 })], [
    puff("mist", "targets", 1.1, 2800, 600, { strength: 0.3, swirl: 0.8 }),
    coat(1900, undefined, 900),
    toss("grain", "targets", "fan", 16, 0.8, 0.06, { at: 1300, pull: 6, lasts: 1300, tint: "core" }),
  ]),

  "nystuls-magic-aura": enchant(paint("#f0fff8", "#58d0b8", "#e8a030", "#182430"), [cast("arcane-gather", 0.4), say("arcane-hit", "targets", 0.45)], [
    puff("glow", "targets", 0.8, 1700, 400, { strength: 0.25, swirl: 0 }),
    drape("murk", "upright", "targets", 2.8, 1.95, 1700, { bend: 6.2831, opacity: 0.55, tint: "body", trim: "body" }),
    drape("cloth", "upright", "targets", 3.1, 2, 2300, { at: 1100, motion: "fall", bend: 6.2831, opacity: 0.35, tint: "edge", trim: "edge" }),
  ]),

  "protection-from-energy": present("ward", paint("#ffffff", "#c8e860", "#6a8c20", "#1c240a"), [
    gather(0.15, 14),
    overgrow("whole", "body", 0.3, 2800, { course: "up", opensMs: 600, glow: 0.9 }),
    burst("targets", "inward", 60, 4, { at: 800, lasts: 500, pull: 0, size: 0.06, tint: "core" }),
    toss("shard", "targets", "swirl", 34, 1.6, 0.06, { at: 1200, lasts: 700, pull: 0, tint: "core" }),
    react("flinch", 0.3, 300, { at: 1200 }),
    lightUp("targets", 1.8, 3, 350, { at: 1200 }),
    toss("grain", "targets", "fan", 40, 1.6, 0.05, { at: 1600, lasts: 1200, pull: 9, tint: "body" }),
    { ...leave("scorch", "targets", 1.2, 1600), at: 1600 },
  ], [cast("weave-hum", 0.45), say("shield-glass", "targets", 0.55, { at: 1200 })]),

  "protection-from-poison": enchant(paint("#f4ffff", "#3c6a14", "#4f9a1c", "#0c3038"), [cast("heal-breath", 0.45), say("acid-hit", "targets", 0.25, { at: 900 })], [
    pour("stream", "targets", 1, 0.05, 1300, { opensMs: 350, clear: 0.9, foam: 0.3, glow: 0.3 }),
    pour("runs", "targets", 10, 0.022, 2200, { at: 900, opensMs: 600, clear: 0.05 }),
    toss("grain", "targets", "fan", 30, 0.8, 0.05, { at: 1500, lasts: 1300, pull: 7, tint: "body" }),
    { ...pour("pool", "targets", 1, 0.4, 1700, { opensMs: 600, clear: 0.1 }), at: 1600 },
  ]),

  "purge-contamination": enchant(paint("#ffffff", "#d8f0ff", "#c040b0", "#2a0c28"), [cast("frost-gather", 0.35), say("ice-settle", "targets", 0.55, { at: 400 })], [
    coat(2400),
    toss("shard", "targets", "ball", 9, 5, 0.3, { tint: "edge", at: 500, lasts: 2000, pull: 4 }),
    leave("light", "targets", 1, 2400),
    puff("glow", "targets", 0.8, 1800, 600, { strength: 0.3 }),
  ]),

  "remove-curse": enchant(paint("#fff6e0", "#2a1a22", "#ffc860", "#0a0408"), [cast("weave-cut", 0.5), say("shield-glass", "targets", 0.55, { at: 950 })], [
    overgrow("whole", "body", 1, 1700, { matter: "stone", opensMs: 350, glow: 0.5 }),
    overgrow("veins", "body", 0.6, 1600, { at: 500, opensMs: 500, glow: 1 }),
    lightUp("targets", 1.8, 3, 700, { at: 900 }),
    toss("shard", "targets", "ball", 22, 1.8, 0.12, { at: 1350, tint: "dark", pull: 9, lasts: 1200 }),
    toss("grain", "targets", "ball", 50, 1.4, 0.05, { at: 1450, tint: "body", pull: 3, lasts: 1300 }),
    burst("targets", "rise", 26, 0.8, { at: 1500, lasts: 1300, pull: -0.3, tint: "core" }),
    { ...leave("dust", "targets", 1, 1700), at: 1500 },
  ]),

  resistance: enchant(paint("#f0fff4", "#8cc8a0", "#3c7c58", "#0a2818"), [cast("shield-block", 0.35), say("thunder-hit", "targets", 0.3, { at: 900 })], [
    burst("targets", "inward", 50, 2, { lasts: 700, pull: 0, size: 0.035, tint: "core" }),
    overgrow("veins", "body", 0.4, 2100, { at: 300, course: "up", opensMs: 600, glow: 1 }),
    burst("targets", "fan", 34, 4.5, { at: 900, lasts: 550, pull: 1, size: 0.05, tint: "core" }),
    lightUp("targets", 1.8, 3, 300, { at: 900 }),
  ]),

  revivify: present("touch", paint("#fffdf0", "#ffd070", "#e8602c", "#4a1810"), [
    gather(0.1, 8, 500),
    puff("glow", "targets", 0.3, 900, 300, { strength: 0.35, swirl: 0 }),
    puff("glow", "targets", 0.7, 1300, 150, { at: 800, strength: 0.8, swirl: 0 }),
    { ...lightUp("targets", 3.2, 6, 450), at: 800 },
    burst("targets", "ball", 34, 3, { at: 800, lasts: 600, tint: "body" }),
    lick("bright", "targets", 18, 0.24, 0.3, 1600, { at: 950, on: "body" }),
    overgrow("veins", "body", 0.45, 1800, { at: 900, course: "up", opensMs: 700, glow: 1 }),
  ], [cast("heal-breath", 0.35), say("heavy-thump", "targets", 0.6, { at: 800 }), say("radiant-hit", "targets", 0.65, { at: 800 })]),

  "shocking-grasp": present("touch", paint("#f0fbff", "#18b0ff", "#1060c8", "#061a30"), [
    gather(0.14, 16),
    burst("hand", "ball", 16, 1.2, { from: "start", tint: "core", lasts: 250 }),
    onHit({ kind: "beam", from: "impact", at: 0, lasts: 420, path: "jagged", along: "targets", width: 0.07, branches: 2 }),
    onHit({ kind: "beam", from: "impact", at: 500, lasts: 600, path: "jagged", along: "targets", width: 0.05, branches: 1 }),
    onHit(overgrow("veins", "body", 0.45, 1900, { opensMs: 800, glow: 1 })),
    onHit(react("shake", 0.9, 1100)),
    onHit({ kind: "slash", from: "impact", at: 100, lasts: 900, form: "arcs", size: 0.5 }),
    onHit(burst("targets", "ball", 18, 3, { tint: "core" })),
    onHit(lightUp("targets", 2.2, 4, 350)),
    { ...burst("targets", "fan", 12, 2.6, { lasts: 350, tint: "core" }), when: "miss" },
  ], [cast("arcane-gather", 0.3), say("lightning-crack", "targets", 0.6, { when: "hit" }), say("spark-hit", "targets", 0.6, { at: 500, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),

  "spare-the-dying": present("touch", paint("#f0fff4", "#58e0a0", "#1c8860", "#06281c"), [
    gather(0.1, 8),
    thread("hand", "targets", 1, 0.02, 2600, { sag: 0.1, opensMs: 350, pulse: 1, glow: 0.8 }),
    ...[400, 1500].map((at) => puff("glow", "targets", 0.35, 750, 150, { at, strength: 0.7, swirl: 0 })),
    ...[400, 700, 1500, 1800].map((at) => lightUp("targets", 1.2, 2.5, 250, { at })),
    overgrow("veins", "body", 0.35, 2000, { at: 1000, opensMs: 900, glow: 0.9 }),
  ], [cast("wound-thud", 0.3), say("heal-breath", "targets", 0.45, { at: 1100 })]),

  "spider-climb": present("step", paint("#ffffff", "#d8d4c8", "#8a8478", "#1e1a18"), [
    thread("hand", "targets", 6, 0.016, 1400, { sag: 0.05, opensMs: 350, glow: 0.8 }),
    thread("ground", "targets", 8, 0.022, 2100, { at: 500, on: "body", radius: 0.8, sag: 0.03, opensMs: 500, snaps: true, glow: 0.8 }),
    thread("ground", "targets", 14, 0.024, 2500, { at: 700, on: "feet", radius: 1, sag: 0.02, opensMs: 500, snaps: true, glow: 0.8 }),
  ], [cast("step-puddle", 0.45), say("weave-hold", "targets", 0.4, { at: 500 })]),

  tongues: speak(paint("#fff4d8", "#ffa860", "#60b8c8", "#20282c"), 5, [cast("mock-voice", 0.35), say("missile-note", "targets", 0.4, { at: 300 })], [
    figure("lips", "targets", 0.55, 2600),
    circle("crown", "targets", 0.45, 0, 1, 600),
    { ...circle("crown", "targets", 0.6, 0, 1, 600), at: 450 },
    { ...circle("crown", "targets", 0.75, 0, 1, 900), at: 900 },
    toss("card", "targets", "swirl", 14, 1.1, 0.1, { tint: "edge", lasts: 2200, pull: -0.1 }),
  ]),

  "warding-bond": present("ward", paint("#ffffff", "#d0dcea", "#8898b0", "#202830"), [
    circle("wrap", "source", 0.6, 0, 1, 2800),
    circle("wrap", "targets", 0.6, 0, 1, 2800),
    { kind: "beam", from: "impact", at: 350, lasts: 500, path: "woven", along: "targets", width: 0.07, branches: 0 },
    { kind: "beam", from: "impact", at: 1300, lasts: 500, path: "woven", along: "targets", width: 0.07, branches: 0 },
  ], [cast("shield-glass", 0.45), say("weave-hold", "targets", 0.45, { at: 350 }), say("weave-hum", "source", 0.3, { at: 1300 })]),
};
