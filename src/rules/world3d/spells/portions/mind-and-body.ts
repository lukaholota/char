import type { EffectPalette, EffectPresentation, EffectSound, EffectStep } from "../effect-steps";
import { burst, circle, double, enchant, fly, gather, leave, lightUp, onHit, paint, present, puff, say, tie, toss, plate, prop, react, overgrow, thread, pour, limb, wind, flyBack, lick, whirl, shine, summon } from "../presentation-parts";

const SHRUG = burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" });

/// Кидок порятунку вдався — чари зісковзують іскрами, а не лягають на ціль.
const afflict = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) =>
  enchant(palette, [...sounds.map((sound) => ({ ...sound, when: "hit" as const })), say("spell-pass", "targets", 0.35, { when: "miss" })], [...steps.map(onHit), SHRUG], "curse");

export const MIND_AND_BODY_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "aid": enchant(paint("#fff6da", "#f2bc48", "#a86c16", "#46300a"), [say("weave-hum", "targets", 0.35), say("heal-breath", "targets", 0.55, { at: 300 })], [
    fly("arc", "flame", 0.05, 320, 9),
    prop("orb", "light", "targets", "chest", 0.24, 1100, { motion: "close", opensMs: 900, glow: 1, tint: "core", trim: "body" }),
    lightUp("targets", 2.2, 2.5, 1100, { at: 700 }),
    lick("bright", "targets", 7, 0.09, 0.14, 1100, { at: 800, on: "shoulders" }),
    react("lift", 0.3, 800, { at: 900 }),
  ]),
  "air-bubble": enchant(paint("#ffffff", "#c8eef8", "#6fb6cc", "#17333c"), [say("mist-in", "targets", 0.5), say("shield-glass", "targets", 0.35, { at: 450 })], [
    fly("straight", "drops", 0.05, 250, 8),
    pour("bubble", "targets", 1, 0.36, 3200, { on: "head", clear: 0.94, foam: 0.06, glow: 0.25, opensMs: 750 }),
    lightUp("targets", 1.2, 2, 500, { at: 450 }),
  ]),
  "animal-messenger": enchant(paint("#fff4e0", "#d8a868", "#84552c", "#2a180a"), [say("weave-hum", "targets", 0.45), say("spell-pass", "targets", 0.45, { at: 1300 })], [
    fly("wander", "orb", 0.035, 450, 6, { minMs: 420 }),
    summon("rat", "hide", "targets", 0.55, 2800, { aside: 0.75, ahead: 0.2, opensMs: 700, glow: 0.2 }),
    toss("feather", "targets", "ball", 9, 1.1, 0.11, { at: 800, lasts: 1500, pull: 2.2, tint: "core" }),
    lightUp("targets", 1.6, 2, 700, { at: 500 }),
  ]),
  "bane": afflict(paint("#d8a890", "#7a2c1c", "#8a4a30", "#130706"), [say("weave-cut", "targets", 0.45), say("necrotic-hit", "targets", 0.45, { at: 450 })], [
    double("shadow", "targets", "split", [0.2, -0.65, -0.1], 2800, { pose: "lag", size: 1.15, opensMs: 800, glow: 0.7 }),
    overgrow("whole", "weapon", 1, 2800, { matter: "stone", at: 300, glow: 0.2, opensMs: 700 }),
    pour("runs", "targets", 8, 0.02, 2400, { at: 500, on: "shoulders", clear: 0, opensMs: 800 }),
    react("flinch", 0.45, 300, { at: 700 }),
    react("shake", 0.45, 900, { at: 1300 }),
  ]),
  "beacon-of-hope": present("boon", paint("#fffef4", "#ffd966", "#f09a30", "#4c3a12"), [
    gather(0.18, 16),
    ...shine("center", 0.8, 10, 3600, { from: "start", at: 110 }),
    prop("orb", "light", "center", "overhead", 0.9, 3000, { at: 500, glow: 1, opensMs: 700, tint: "core", trim: "body" }),
    lightUp("center", 3.5, 9, 1400, { at: 900 }),
    lightUp("targets", 2.2, 2.2, 900, { at: 900 }),
    burst("targets", "rise", 16, 0.8, { at: 900, lasts: 1800, pull: -0.4, size: 0.022, tint: "body" }),
  ], [say("radiant-hit", "center", 0.55), say("weave-hold", "center", 0.45, { at: 500 })]),
  "blindness-deafness": afflict(paint("#3a3648", "#121018", "#08070c", "#020203"), [say("veil-fall", "targets", 0.65)], [
    lick("black", "targets", 14, 0.13, 0.07, 3000, { on: "head" }),
    pour("runs", "targets", 7, 0.014, 2400, { at: 650, on: "head", clear: 0 }),
    react("flinch", 0.5, 300, { at: 600 }),
    react("shake", 0.4, 800, { at: 1000 }),
  ]),
  "cause-fear": afflict(paint("#5c4478", "#2a2036", "#0c0618", "#040106"), [say("necrotic-hit", "targets", 0.45), say("mock-voice", "targets", 0.35, { at: 450 })], [
    double("shadow", "targets", "loom", [0, -0.55, 0], 3000, { size: 1.8, opensMs: 1000, glow: 0.35 }),
    puff("murk", "targets", 0.6, 2400, 900, { at: 200, strength: 0.35, swirl: 0.2 }),
  ]),
  "command": afflict(paint("#fff6dc", "#e8c070", "#8c6428", "#2a1a06"), [say("mock-sting", "targets", 0.35), say("heavy-thump", "targets", 0.6, { at: 320 })], [
    wind("front", "source", 1, 3.2, 0.22, 750, { opensMs: 420, to: 0.95 }),
    react("flinch", 0.8, 300, { at: 200 }),
    react("freeze", 1, 1500, { at: 500 }),
    toss("grain", "targets", "fan", 26, 3, 0.04, { at: 320, lasts: 800, pull: 9, tint: "dark" }),
    { ...leave("dust", "targets", 0.9, 2000), at: 320 },
    lightUp("targets", 1.8, 2, 320, { at: 320 }),
  ]),
  "corrupted-cure": enchant(paint("#fff0a0", "#f0a800", "#6418a8", "#190628"), [say("heal-breath", "targets", 0.5), say("necrotic-hit", "targets", 0.45, { at: 700 })], [
    puff("glow", "targets", 0.55, 1100, 250, { strength: 0.6 }),
    burst("targets", "inward", 24, 1.3, { lasts: 700, pull: 0, size: 0.03, tint: "body" }),
    lightUp("targets", 2.2, 2.4, 700),
    overgrow("islands", "body", 0.35, 2300, { at: 800, opensMs: 1000, glow: 0.9 }),
    react("flinch", 0.6, 300, { at: 850 }),
    react("shake", 0.5, 800, { at: 1300 }),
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
    { ...leave("cracks", "targets", 1.2, 2600, 200), at: 1100 },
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
    prop("shard", "glass", "hand", "palm", 0.18, 2800, { from: "start", motion: "open", opensMs: 350, glow: 0.8, trim: "core" }),
    lightUp("source", 2, 2.5, 2200, { from: "start", at: 200 }),
    ...[0, 260, 520].map((at) => flyBack("wander", "flame", 0.025, 450, 6, 1, { at })),
    onHit(react("freeze", 1, 2000)),
    SHRUG,
  ], [say("shield-glass", "source", 0.45, { from: "start" }), say("arcane-hit", "targets", 0.35, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]), castFrom: "palm" },
  "invigorate": enchant(paint("#ffe0c4", "#d8763a", "#8a3e14", "#2c1207"), [say("spark-gather", "targets", 0.45), say("heal-breath", "targets", 0.35, { at: 400 })], [
    burst("targets", "ball", 50, 2.2, { lasts: 1600, pull: 6, size: 0.075 }),
    { kind: "veil", from: "impact", at: 450, lasts: 2400 },
    burst("targets", "inward", 30, 1.4, { at: 500, lasts: 900, pull: 0, tint: "core", size: 0.05 }),
    { ...leave("ring", "targets", 0.9, 1100), at: 500 },
  ]),
  "levitate": enchant(paint("#f4f8ff", "#b8c8dc", "#7c8ca8", "#3a4050"), [say("mist-out", "targets", 0.35), say("weave-hum", "targets", 0.45, { at: 200 })], [
    ...[0, 450, 900].map((at) => toss("grain", "targets", "rise", 28, 1.2, 0.15, { at, lasts: 1900, pull: -1.1, tint: "core" })),
    ...[0, 600, 1200].map((at) => ({ ...circle("wrap", "targets", 0.55, 0, 4, 1300), at })),
    puff("mist", "targets", 0.7, 2600, 900, { swirl: 0.6, strength: 0.5 }),
    leave("dust", "targets", 1.1, 3000, 300),
  ]),
  "message": { ...present("cast", paint("#ffffff", "#a8c8ff", "#8890a0", "#2a2e38"), [
    gather(0.08, 8),
    fly("wander", "orb", 0.05, 600, 4, { minMs: 500, maxMs: 700 }),
    thread("hand", "targets", 2, 0.014, 1900, { sag: 0.18, opensMs: 500, pulse: 1, glow: 1 }),
    puff("glow", "targets", 0.35, 900, 250, { strength: 0.6, swirl: 2 }),
    lightUp("targets", 1.4, 1.6, 500),
    react("flinch", 0.3, 300, { at: 550 }),
  ], [say("spell-pass", "source", 0.22)], 160), castFrom: "finger" },
  "motivational-speech": present("voice", paint("#fff6d0", "#f0a020", "#8c4c0c", "#2a1804"), [
    ...[0, 450, 900].map((at) => wind("front", "source", 1, 3.5, 0.3, 700, { at, to: 0.6, opensMs: 500, tint: "body" })),
    ...[0, 450, 900].map((at, beat) => lightUp("targets", 1 + beat * 0.7, 1.6 + beat * 0.4, 320, { at: at + 150 })),
    overgrow("whole", "weapon", 1, 2300, { matter: "metal", at: 500, glow: 1, opensMs: 700 }),
    react("flinch", 0.3, 250, { at: 600 }),
    react("lift", 0.3, 500, { at: 1150 }),
    toss("grain", "targets", "fan", 14, 1.4, 0.045, { at: 1650, lasts: 700, pull: 6, tint: "dark" }),
  ], [say("mock-voice", "source", 0.4, { from: "start" }), say("heavy-thump", "source", 0.3), say("heavy-thump", "source", 0.3, { at: 500 }), say("shield-block", "targets", 0.4, { at: 1100 })]),
  "prayer-of-healing": enchant(paint("#fffae0", "#ffd24a", "#c88a14", "#4a3608"), [say("heal-breath", "targets", 0.55), say("heal-breath", "targets", 0.5, { at: 900 }), say("weave-hum", "targets", 0.25)], [
    pour("runs", "targets", 10, 0.022, 3200, { on: "shoulders", clear: 0.35, glow: 0.85, opensMs: 1100 }),
    pour("pool", "targets", 1, 0.6, 2600, { at: 900, clear: 0.55, glow: 0.6, opensMs: 900 }),
    ...[0, 900, 1800].map((at) => lightUp("targets", 1.9, 2, 600, { at })),
    burst("targets", "rise", 16, 0.5, { at: 1800, lasts: 1500, pull: -0.3, size: 0.02, tint: "core" }),
  ]),
  "sanctuary": enchant(paint("#ffffff", "#f6e8b4", "#b49c5c", "#3a3216"), [say("shield-glass", "targets", 0.45), say("veil-fall", "targets", 0.3, { at: 300 })], [
    ...[-1, 1].map((side) => limb("palm", "spirit", "targets", 0.85, 3200, { rise: 1.65, aside: side * 0.34, turn: side * -0.7, opensMs: 900, glow: 0.6 })),
    burst("targets", "ball", 22, 0.5, { at: 700, lasts: 2000, pull: 1.6, size: 0.022, tint: "core" }),
    lightUp("targets", 1.6, 2.5, 2200, { at: 500 }),
  ]),
  "sending": { ...present("projectile", paint("#fff6e0", "#f0b45c", "#a8642c", "#2c1808"), [
    gather(0.1, 8),
    prop("page", "paper", "hand", "palm", 0.16, 900, { from: "start", motion: "open", opensMs: 250, ends: "break" }),
    lick("bright", "hand", 8, 0.11, 0.03, 500, { from: "start", at: 420 }),
    fly("arc", "flame", 0.05, 550, 13, { minMs: 420 }),
    onHit(burst("targets", "rise", 18, 1.6, { lasts: 900, pull: -0.6, size: 0.022, tint: "core" })),
    onHit(react("flinch", 0.3, 300, { at: 80 })),
    onHit(toss("card", "targets", "ball", 3, 0.6, 0.07, { lasts: 1500, pull: 2.5, tint: "core" })),
    SHRUG,
  ], [say("arcane-gather", "source", 0.45, { from: "start" }), say("missile-note", "targets", 0.5, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], 420), castFrom: "palm" },
  "speak-with-dead": enchant(paint("#eafff0", "#8fd8b0", "#5c7048", "#10160c"), [say("spirits-rise", "targets", 0.5), say("weave-hum", "targets", 0.3, { at: 900 })], [
    puff("murk", "targets", 0.9, 3000, 800, { strength: 0.45, swirl: 0.3 }),
    double("ghost", "targets", "split", [0, 0.35, 0.75], 2700, { at: 300, spirit: "soul", pose: "lag", opensMs: 1100, glow: 0.9 }),
    lightUp("targets", 1.4, 2.5, 1800, { at: 800 }),
    react("shake", 0.35, 800, { at: 1500 }),
  ]),
  "true-strike": present("boon", paint("#ffffff", "#ffeaa0", "#c89c30", "#3c3008"), [
    gather(0.08, 6),
    overgrow("islands", "weapon", 1, 2200, { place: "source", course: "up", glow: 1, opensMs: 450 }),
    lightUp("source", 1.4, 1.6, 350, { from: "start", at: 100 }),
    burst("targets", "inward", 14, 0.7, { lasts: 500, pull: 0, size: 0.018, tint: "core" }),
    lightUp("targets", 2.2, 1.5, 220, { at: 450 }),
    burst("targets", "ball", 8, 1.8, { at: 450, lasts: 350, size: 0.02, tint: "core" }),
  ], [say("spark-gather", "source", 0.45, { from: "start" }), say("pierce-hit", "targets", 0.45, { at: 450 })], 170),
  "vortex-warp": afflict(paint("#e4fff8", "#38d4c0", "#5c48d0", "#0a1428"), [say("mist-out", "targets", 0.6), say("mist-in", "targets", 0.55, { at: 1300 })], [
    ...whirl("sand", "targets", 0.7, 2.4, 2200),
    { kind: "vortex", from: "impact", at: 0, lasts: 1200, place: "targets", turn: 1 },
    react("lift", 0.8, 1000, { at: 200 }),
    { kind: "veil", from: "impact", at: 600, lasts: 1500 },
    { kind: "vortex", from: "impact", at: 1200, lasts: 1100, place: "targets", turn: -1 },
    wind("spiral", "targets", 3, 0.7, 0.14, 1100, { at: 1200, to: 1.1, turns: 0.9, opensMs: 800, tint: "edge" }),
  ]),
  "water-breathing": enchant(paint("#eefcff", "#a8d4e8", "#4c88ac", "#14303f"), [say("mist-in", "targets", 0.45), say("mist-out", "targets", 0.4, { at: 900 }), say("mist-in", "targets", 0.35, { at: 1800 })], [
    pour("runs", "targets", 12, 0.016, 3000, { on: "head", clear: 0.8, foam: 0.25 }),
    ...[250, 1150, 2050].map((at) => pour("bubble", "targets", 1, 0.3, 750, { at, on: "head", clear: 0.75, foam: 1, opensMs: 450 })),
  ]),
};
