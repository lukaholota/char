import type { EffectPalette, EffectPresentation, EffectSound, EffectStep } from "../effect-steps";
import { burst, double, fly, leave, lightUp, onHit, paint, present, puff, say, tie, toss, plate, prop, react, overgrow, thread, pour, limb, wind, flyBack, lick, whirl, enchant, gather } from "../presentation-parts";

const SHRUG = burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" });

/// Кидок порятунку вдався — чари зісковзують іскрами, а не лягають на ціль.
const afflict = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) =>
  enchant(palette, [...sounds.map((sound) => ({ ...sound, when: "hit" as const })), say("spell-pass", "targets", 0.35, { when: "miss" })], [...steps.map(onHit), SHRUG], "curse");

export const MIND_AND_BODY_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "aid": enchant(paint("#fff6da", "#f2bc48", "#a86c16", "#46300a"), [say("weave-hum", "targets", 0.35), say("heal-breath", "targets", 0.55, { at: 300 })], [
    fly("arc", "flame", 0.03, 320, 9),
    ...([["shoulders", 0], ["body", 450]] as const).map(([on, at]) => thread("knot", "targets", 5, 0.022, 1800, { at, on, radius: 0.2, motion: "tighten", opensMs: 700, glow: 1.5 })),
    react("lift", 0.45, 1200, { at: 1000 }),
    toss("grain", "targets", "rise", 26, 0.8, 0.045, { at: 900, lasts: 1300, pull: 0, tint: "body" }),
    lightUp("targets", 2.6, 2.4, 900, { at: 1100 }),
  ]),
  "air-bubble": enchant(paint("#ffffff", "#c8eef8", "#6fb6cc", "#17333c"), [say("mist-in", "targets", 0.5), say("shield-glass", "targets", 0.35, { at: 450 })], [
    fly("straight", "drops", 0.04, 250, 8),
    burst("targets", "inward", 16, 0.9, { lasts: 700, pull: 0, size: 0.016, tint: "core" }),
    pour("bubble", "targets", 1, 0.32, 3200, { on: "head", clear: 0.98, foam: 0, glow: 0.35, opensMs: 750 }),
    lightUp("targets", 1.2, 2, 500, { at: 450 }),
  ]),
  "animal-messenger": enchant(paint("#fff4e0", "#a87848", "#6b4426", "#2a180a"), [say("spell-pass", "targets", 0.45), say("weave-hum", "targets", 0.3, { at: 600 }), say("spell-pass", "targets", 0.45, { at: 1900 })], [
    limb("wings", "hide", "targets", 0.65, 1900, { rise: 1.15, aside: 0.35, ahead: 0.25, opensMs: 500, glow: 0.2 }),
    prop("page", "paper", "targets", "wrist", 0.16, 1500, { at: 500, motion: "close", opensMs: 400, tint: "core" }),
    toss("feather", "targets", "ball", 7, 0.8, 0.1, { at: 500, lasts: 1300, pull: 2.4, tint: "dark" }),
    limb("wings", "hide", "targets", 0.65, 1700, { at: 1900, rise: 2, aside: 0.7, opensMs: 300, glow: 0.2 }),
    toss("feather", "targets", "ball", 6, 1, 0.1, { at: 1900, lasts: 1400, pull: 2, tint: "body" }),
  ]),
  "bane": afflict(paint("#d8a890", "#7a2c1c", "#8a4a30", "#130706"), [say("weave-cut", "targets", 0.45), say("necrotic-hit", "targets", 0.45, { at: 450 })], [
    double("shadow", "targets", "split", [0, -0.3, 0.55], 2900, { pose: "lag", size: 1.05, opensMs: 900, glow: 0.5 }),
    overgrow("whole", "weapon", 1, 2900, { matter: "stone", at: 500, glow: 0.2, opensMs: 700 }),
    react("flinch", 0.8, 300, { at: 900 }),
    react("flinch", 0.8, 300, { at: 1500 }),
    react("shake", 0.5, 900, { at: 1900 }),
  ]),
  "beacon-of-hope": present("boon", paint("#fffef4", "#ffd966", "#f09a30", "#4c3a12"), [
    gather(0.18, 16),
    puff("shaft", "center", 0.8, 3600, 700, { from: "start", at: 110, tall: 4.2, lean: 0.6, strength: 1, swirl: 0 }),
    burst("center", "rise", 34, 1.6, { at: 300, lasts: 2800, pull: -0.5, size: 0.022, tint: "core" }),
    { ...leave("light", "center", 4, 2600, 900), at: 700 },
    puff("shaft", "targets", 0.32, 2400, 600, { at: 900, tall: 3, lean: 0.45, strength: 0.75, swirl: 0 }),
    lick("bright", "targets", 5, 0.08, 0.14, 1600, { at: 1000, on: "shoulders" }),
    lightUp("center", 3.5, 9, 1400, { at: 500 }),
    lightUp("targets", 2.2, 2.2, 900, { at: 900 }),
  ], [say("radiant-hit", "center", 0.55), say("weave-hold", "center", 0.45, { at: 500 })]),
  "blindness-deafness": afflict(paint("#948ca8", "#342e44", "#1c1828", "#08070c"), [say("veil-fall", "targets", 0.65)], [
    overgrow("blindfold", "body", 1, 3200, { course: "down", opensMs: 2000, glow: 0 }),
    react("flinch", 0.4, 300, { at: 200 }),
  ]),
  "cause-fear": afflict(paint("#5c4478", "#2a2036", "#0c0618", "#040106"), [say("necrotic-hit", "targets", 0.45), say("mock-voice", "targets", 0.35, { at: 450 })], [
    double("shadow", "targets", "loom", [0, -0.55, 0], 3000, { size: 1.8, opensMs: 1000, glow: 0.35 }),
    puff("murk", "targets", 0.6, 2400, 900, { at: 200, strength: 0.35, swirl: 0.2 }),
  ]),
  "command": afflict(paint("#fff6da", "#d8b262", "#8a6a34", "#2a1c0c"), [say("mock-sting", "targets", 0.35), say("heavy-thump", "targets", 0.6, { at: 650 })], [
    prop("band", "metal", "targets", "brow", 0.225, 3000, { count: 2, radius: 0.0485, lift: -0.012, motion: "close", opensMs: 700, turn: Math.PI / 2, tint: "body", trim: "edge" }),
    react("freeze", 0.4, 1800, { at: 650 }),
  ]),
  "corrupted-cure": enchant(paint("#fff0a0", "#f0a800", "#6418a8", "#190628"), [say("heal-breath", "targets", 0.5), say("necrotic-hit", "targets", 0.45, { at: 700 })], [
    burst("targets", "inward", 40, 1.3, { lasts: 700, pull: 0, size: 0.035, tint: "body" }),
    lightUp("targets", 2.4, 2.4, 700),
    react("lift", 0.3, 500, { at: 300 }),
    lick("black", "targets", 12, 0.2, 0.14, 1500, { at: 800, on: "body" }),
    toss("grain", "targets", "fan", 40, 1.4, 0.06, { at: 850, lasts: 1300, pull: 7, tint: "edge" }),
    react("flinch", 0.9, 300, { at: 850 }),
    react("shake", 0.7, 1100, { at: 1200 }),
    { ...leave("pool", "targets", 0.6, 1600, 500), at: 1300 },
  ], "curse"),
  "crown-of-madness": afflict(paint("#ffd8f4", "#d0409a", "#8c2470", "#1c0420"), [say("psychic-hit", "targets", 0.65), say("weave-hum", "targets", 0.35, { at: 450 })], [
    tie(0.045, 1000), toss("shard", "targets", "inward", 26, 1.6, 0.08, { lasts: 850, pull: 0, tint: "edge" }),
    prop("crown", "metal", "targets", "brow", 0.46, 3000, { motion: "close", opensMs: 900, tint: "edge", trim: "core", glow: 0.25, ends: "break" }),
    puff("glow", "targets", 0.8, 1500, 350, { at: 650, strength: 0.45 }), puff("murk", "targets", 0.75, 2000, 500, { at: 750, swirl: 2.4, strength: 0.6 }),
    burst("targets", "inward", 26, 1.1, { at: 800, lasts: 800, pull: 0, tint: "core", size: 0.022 }),
    lightUp("targets", 3, 4, 900, { at: 850 }), react("flinch", 0.5, 300, { at: 900 }),
  ]),
  "earthbind": afflict(paint("#fff2b8", "#e2a424", "#80560c", "#2a1a04"), [say("shield-block", "targets", 0.45, { at: 350 }), say("blunt-hit", "targets", 0.55, { at: 1100 })], [
    react("lift", 0.8, 1150),
    thread("rise", "targets", 6, 0.02, 2600, { at: 300, radius: 0.95, sag: 0, opensMs: 300, glow: 0.35 }),
    toss("grain", "targets", "ball", 26, 2.6, 0.06, { at: 1100, lasts: 1000, pull: 12, tint: "dark" }),
    react("flinch", 1, 300, { at: 1150 }),
    react("freeze", 1, 1200, { at: 1450 }),
  ]),
  "hold-person": afflict(paint("#fffbe0", "#cf8f22", "#a87408", "#33240a"), [say("shield-block", "targets", 0.5), say("weave-hold", "targets", 0.55, { at: 420 })], [
    plate("clamps", "metal", "targets", 3000, { opensMs: 700, trim: "edge", ends: "break" }),
    ...([[-0.45, 0.62, 0], [-0.02, 0.8, 260], [0.36, 0.74, 430]] as const).map(([lift, size, at]) => prop("ring", "metal", "targets", "body", size, 3000 - at, { at, lift, motion: "close", opensMs: 420, tint: "dark", trim: "edge", glow: 0.25, isCrossed: at === 260, ends: "break" })),
    ...[380, 640, 810].map((at) => toss("grain", "targets", "fan", 9, 2.4, 0.05, { at, lasts: 700, pull: 10, tint: "edge" })),
    toss("grain", "targets", "ball", 16, 2.2, 0.04, { at: 700, lasts: 800, pull: 10, tint: "edge" }),
    react("freeze", 1, 2600, { at: 700 }), lightUp("targets", 2, 3, 600, { at: 450 }),
    burst("targets", "ball", 14, 1.6, { at: 250, lasts: 350, size: 0.014, tint: "core" }),
  ]),
  "incite-greed": { ...present("curse", paint("#fff8c8", "#ffc21e", "#2fa878", "#2a2004"), [
    gather(0.1, 8),
    prop("coin", "metal", "hand", "palm", 0.14, 2400, { from: "start", motion: "spin", opensMs: 300, glow: 0.4 }),
    ...[
      prop("coin", "metal", "targets", "face", 0.2, 2600, { count: 3, radius: 0.4, tall: 0.35, turns: 0.2, opensMs: 500, glow: 0.3 }),
      prop("shard", "glass", "targets", "face", 0.15, 2400, { at: 350, count: 2, radius: 0.3, tall: 0.5, turns: -0.2, lift: -0.2, opensMs: 500, glow: 0.8, tint: "edge", trim: "core" }),
      react("freeze", 1, 700),
      react("lift", 0.3, 1400, { at: 800 }),
    ].map(onHit), SHRUG,
  ], [say("shield-glass", "source", 0.45, { from: "start" }), say("arcane-hit", "targets", 0.35, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]), castFrom: "palm" },
  "invigorate": enchant(paint("#ffe0c4", "#d8763a", "#8a3e14", "#2c1207"), [say("spark-gather", "targets", 0.45), say("heal-breath", "targets", 0.35, { at: 400 })], [
    burst("targets", "ball", 50, 2.2, { lasts: 1600, pull: 6, size: 0.075 }),
    { kind: "veil", from: "impact", at: 450, lasts: 2400 },
    burst("targets", "inward", 30, 1.4, { at: 500, lasts: 900, pull: 0, tint: "core", size: 0.05 }),
    { ...leave("ring", "targets", 0.9, 1100), at: 500 },
  ]),
  "levitate": enchant(paint("#f4f8ff", "#b8c8dc", "#7c8ca8", "#3a4050"), [say("mist-out", "targets", 0.35), say("weave-hum", "targets", 0.45, { at: 200 })], [
    react("lift", 1, 4000),
    toss("grain", "targets", "rise", 18, 1.1, 0.09, { lasts: 1500, pull: -0.4, tint: "dark" }),
    toss("grain", "targets", "rise", 14, 0.8, 0.06, { at: 350, lasts: 1600, pull: -0.3, tint: "edge" }),
    puff("mist", "targets", 0.8, 2000, 500, { swirl: 0.8, strength: 0.35 }),
    leave("dust", "targets", 1.1, 2400, 300),
  ]),
  "message": { ...present("cast", paint("#ffffff", "#a8c8ff", "#8890a0", "#2a2e38"), [
    gather(0.08, 8),
    fly("straight", "stream", 0.014, 800, 4, { minMs: 600, maxMs: 800 }),
    wind("rings", "targets", 1, 0.45, 0.06, 900, { turns: 0.8, opensMs: 500, tint: "core" }),
    thread("knot", "targets", 2, 0.005, 1100, { on: "head", radius: 0.12, glow: 1, opensMs: 300 }),
    react("flinch", 0.3, 300, { at: 150 }),
  ], [say("spell-pass", "source", 0.22)], 160), castFrom: "finger" },
  "motivational-speech": present("voice", paint("#fff0d8", "#f0b060", "#9c6434", "#2a1804"), [
    gather(0.12, 10),
    ...[0, 500].map((at) => wind("front", "source", 1, 3.5, 0.22, 800, { at, to: 0.7, opensMs: 600, tint: "body" })),
    toss("grain", "source", "fan", 34, 2.8, 0.05, { lasts: 1200, pull: 1.2, tint: "edge" }),
    react("lift", 0.3, 900, { at: 700 }),
    ...[700, 1200].map((at) => burst("targets", "rise", 14, 0.7, { at, lasts: 1300, pull: 1.3, size: 0.022, tint: "body" })),
    lick("bright", "targets", 6, 0.07, 0.17, 1500, { at: 800, on: "shoulders" }),
    lightUp("targets", 1.7, 2, 1100, { at: 800 }),
  ], [say("mock-voice", "source", 0.4, { from: "start" }), say("heavy-thump", "source", 0.3), say("shield-block", "targets", 0.4, { at: 800 })]),
  "prayer-of-healing": enchant(paint("#fffae0", "#ffd24a", "#ffb830", "#c07808"), [say("heal-breath", "targets", 0.55), say("heal-breath", "targets", 0.5, { at: 900 }), say("weave-hum", "targets", 0.25)], [
    puff("shaft", "targets", 0.6, 3200, 800, { tall: 4.5, lean: 0.7, strength: 0.55, swirl: 0 }),
    overgrow("veins", "body", 0.1, 2400, { at: 700, course: "down", glow: 1, opensMs: 900 }),
    burst("targets", "rise", 24, 0.6, { at: 600, lasts: 2000, pull: -0.4, size: 0.022, tint: "core" }),
    lightUp("targets", 1.7, 2, 2400, { at: 300 }),
  ]),
  "sanctuary": enchant(paint("#ffffff", "#f6e8b4", "#b49c5c", "#3a3216"), [say("shield-glass", "targets", 0.45), say("veil-fall", "targets", 0.3, { at: 300 })], [
    ...[-1, 1].map((side) => limb("palm", "spirit", "targets", 1.1, 3200, { rise: 0.45, aside: side * 0.55, ahead: 0.15, turn: side * 1.35, opensMs: 900, glow: 0.7 })),
    lightUp("targets", 1.2, 2, 1800, { at: 600 }),
  ]),
  "sending": { ...present("projectile", paint("#fff6e0", "#f0b45c", "#a8642c", "#2c1808"), [
    gather(0.1, 8),
    prop("page", "paper", "hand", "palm", 0.2, 1000, { from: "start", motion: "close", opensMs: 500 }),
    fly("arc", "dart", 0.07, 500, 8, { minMs: 500, maxMs: 700 }),
    onHit(toss("card", "targets", "ball", 2, 0.5, 0.11, { lasts: 1200, pull: 2.5, tint: "core" })),
    onHit(react("flinch", 0.3, 300, { at: 80 })),
    flyBack("straight", "dart", 0.02, 600, 5, 1, { at: 700, minMs: 600, maxMs: 800 }),
    wind("rings", "source", 1, 0.45, 0.07, 900, { at: 1500, turns: 0.5, opensMs: 500, tint: "core" }),
    SHRUG,
  ], [say("arcane-gather", "source", 0.45, { from: "start" }), say("missile-note", "targets", 0.5, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], 420), castFrom: "palm" },
  "speak-with-dead": enchant(paint("#eafff0", "#8fd8b0", "#5c7048", "#10160c"), [say("spirits-rise", "targets", 0.5), say("weave-hum", "targets", 0.3, { at: 900 })], [
    double("ghost", "targets", "split", [0, 0.15, 0.45], 2900, { spirit: "soul", pose: "lag", opensMs: 1200, glow: 0.9 }),
    ...[1200, 2100].map((at) => lick("bright", "targets", 4, 0.09, 0.04, 600, { at, on: "head" })),
    ...[1200, 2100].map((at) => puff("mist", "targets", 0.3, 800, 300, { at, strength: 0.6, swirl: 0.2 })),
    react("shake", 0.35, 800, { at: 1500 }),
  ]),
  "true-strike": present("boon", paint("#ffffff", "#ffeaa0", "#c89c30", "#3c3008"), [
    gather(0.08, 6),
    overgrow("islands", "weapon", 1, 2200, { place: "source", course: "up", glow: 1, opensMs: 450 }),
    double("ghost", "source", "split", [0, 1.8, 0], 900, { spirit: "echo", pose: "lag", opensMs: 350, glow: 0.9 }),
    react("flinch", 0.35, 250, { at: 350 }),
    burst("targets", "ball", 8, 1.8, { at: 350, lasts: 350, size: 0.02, tint: "core" }),
  ], [say("spark-gather", "source", 0.45, { from: "start" }), say("pierce-hit", "targets", 0.45, { at: 350 })], 170),
  "vortex-warp": afflict(paint("#c4d6ff", "#22347e", "#5a80e8", "#05081a"), [say("mist-out", "targets", 0.6), say("mist-in", "targets", 0.55, { at: 1300 })], [
    ...whirl("ash", "targets", 0.9, 1.7, 1500),
    wind("spiral", "targets", 3, 0.9, 0.06, 1100, { to: 0.6, turns: 1.2, opensMs: 800, tint: "edge" }),
    toss("grain", "targets", "inward", 30, 2.2, 0.07, { lasts: 900, pull: 0, tint: "dark" }),
    react("shake", 0.8, 600, { at: 200 }),
    react("vanish", 1, 1400, { at: 700, course: "up" }),
    lightUp("targets", 3.2, 2.4, 160, { at: 1100 }),
    toss("grain", "targets", "fan", 24, 2.6, 0.06, { at: 1800, lasts: 700, pull: 6, tint: "dark" }),
    wind("spiral", "targets", 3, 0.6, 0.06, 900, { at: 1700, to: 1.2, turns: 0.9, opensMs: 500, tint: "edge" }),
  ]),
  "water-breathing": enchant(paint("#eefcff", "#a8d4e8", "#c8545c", "#3c0e18"), [say("mist-in", "targets", 0.45), say("mist-out", "targets", 0.4, { at: 900 }), say("mist-in", "targets", 0.35, { at: 1800 })], [
    pour("runs", "targets", 12, 0.018, 3000, { on: "head", clear: 0.6, foam: 0.3 }),
    ...[-0.16, -0.21, -0.26].map((lift) => prop("crescent", "cloth", "targets", "face", 0.09, 2500, { at: 500, count: 2, radius: 0.11, lift, opensMs: 400, tint: "edge", trim: "dark" })),
    ...([[0.06, 0, 700], [0.07, 0.18, 1000], [0.09, 0.38, 1300], [0.06, 0.04, 1800], [0.08, 0.26, 2100]] as const).map(([size, lift, at]) => prop("orb", "glass", "targets", "face", size, 1000, { at, lift, opensMs: 200, glow: 0.6, tint: "core", ends: "break" })),
  ]),
};
