import type { EffectPalette, EffectPresentation, EffectSound, EffectStep, VeilStep } from "../effect-steps";
import { burst, circle, fly, leave, lightUp, onHit, paint, present, puff, say, tie, toss, react, overgrow, lick, flyBack, prop, wind, thread, rift, double, build, summon, limb, shine, gather, enchant, pour } from "../presentation-parts";

const SHRUG = burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" });

const afflict = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) =>
  enchant(palette, [...sounds.map((sound) => ({ ...sound, when: "hit" as const })), say("spell-pass", "targets", 0.35, { when: "miss" })], [...steps.map(onHit), SHRUG], "curse");

const touch = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present("touch", palette, [gather(0.14, 12), ...steps], sounds);

const coverBody = (lasts: number, at = 0, coat?: VeilStep["coat"]): VeilStep => ({ kind: "veil", from: "impact", at, lasts, coat });

export const MIND_AND_TOUCH_HIGH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "divine-word": present("curse", paint("#fffef2", "#ffeaa0", "#c8891a", "#4a3608"), [
    gather(0.2, 16),
    lick("bright", "source", 6, 0.11, 0.03, 600, { from: "start", at: 150, on: "head" }),
    { ...leave("ring", "source", 5, 800, 600), from: "start", at: 200 },
    burst("source", "ball", 90, 9, { from: "start", at: 200, lasts: 600, pull: 0, size: 0.045, tint: "core" }),
    lightUp("source", 4, 7, 600, { from: "start", at: 200 }),
    onHit(lick("bright", "targets", 14, 0.28, 0.2, 800, { on: "body" })),
    onHit(leave("ring", "targets", 1.7, 800, 350)),
    onHit(toss("grain", "targets", "fan", 45, 3, 0.06, { lasts: 1400, pull: 2, tint: "edge" })),
    onHit(burst("targets", "ball", 50, 4, { lasts: 700, pull: 5, size: 0.045, tint: "core" })),
    onHit(leave("dust", "targets", 1.2, 1800, 300)),
    onHit(react("flinch", 1, 350)),
    onHit(react("sink", 0.35, 1900, { at: 500 })),
    onHit(lightUp("targets", 3.2, 3, 450)), SHRUG,
  ], [say("radiant-hit", "source", 0.8, { from: "start", at: 200 }), say("thunder-hit", "targets", 0.55, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),
  "heal": enchant(paint("#fffbe4", "#ffcf45", "#ee9d18", "#5c4a1e"), [say("heal-breath", "targets", 0.75), say("radiant-hit", "targets", 0.35, { at: 500 })], [
    coverBody(2600, 100, "hot"),
    { ...circle("wrap", "targets", 0.52, 0, 5, 2200), at: 100 },
    puff("glow", "targets", 1.15, 2400, 900, { strength: 0.45, swirl: 0.1 }),
    { ...leave("light", "targets", 1.2, 2400), at: 100 }, lightUp("targets", 2.2, 3.5, 1500),
  ]),
  "imprisonment": afflict(paint("#b49cff", "#75757e", "#4a4a54", "#17171c"), [say("shield-block", "targets", 0.55, { at: 250 }), say("door-close", "targets", 0.7, { at: 900 }), say("weave-hold", "targets", 0.4, { at: 1100 })], [
    { kind: "crack", from: "impact", at: 0, lasts: 3000, course: "converge", ways: 6, meters: 1.3, width: 0.04, ember: 0 },
    thread("rise", "targets", 6, 0.024, 2900, { at: 150, radius: 0.75, sag: 0.1, opensMs: 600, glow: 0.1 }),
    react("freeze", 1, 3600, { at: 300 }),
    build("tower", "targets", 0.7, 2.1, 3200, { at: 900, matter: "stone", opensMs: 1400, glow: 0.3 }),
    toss("grain", "targets", "fan", 24, 1.6, 0.06, { at: 2200, lasts: 800, pull: 7, tint: "dark" }),
  ]),
  "mass-heal": present("boon", paint("#fff9da", "#ffc62e", "#d98a0c", "#57400f"), [
    gather(0.22, 20),
    fly("arc", "orb", 0.24, 750, 8),
    fly("wander", "orb", 0.1, 800, 7, { at: 110 }),
    fly("wander", "dart", 0.05, 700, 9, { at: 220 }),
    tie(0.22, 1500),
    leave("pool", "source", 1.6, 2400),
    { ...circle("wrap", "targets", 0.44, 0, 2, 1800), at: 100 },
    burst("targets", "rise", 24, 1, { lasts: 1400, pull: -0.3, size: 0.03, tint: "core" }),
  ], [say("heal-breath", "source", 0.7, { from: "start", at: 60 }), say("spirits-rise", "targets", 0.35), say("radiant-hit", "targets", 0.35, { at: 200 })]),
  "mass-polymorph": afflict(paint("#f4e6cc", "#8c6a48", "#54402c", "#1c120a"), [say("veil-fall", "targets", 0.55), say("mist-out", "targets", 0.45, { at: 300 }), say("arcane-hit", "targets", 0.4, { at: 800 })], [
    wind("front", "center", 1, 5, 0.5, 900, { to: 1, opensMs: 700, tint: "body" }),
    react("vanish", 1, 3000, { at: 300, course: "down" }),
    ...[300, 2800].map((at) => toss("grain", "targets", "ball", 26, 1.4, 0.06, { at, lasts: 700, pull: 3, tint: "edge" })),
    summon("wolf", "hide", "targets", 1.2, 2450, { at: 750, opensMs: 350, glow: 0 }),
    leave("dust", "targets", 1.2, 2800, 700),
  ]),
  "power-word-fortify": enchant(paint("#f2fbff", "#63b7ff", "#2668c4", "#0e2444"), [say("radiant-hit", "center", 0.45), say("shield-glass", "targets", 0.55, { at: 750 }), say("shield-block", "targets", 0.45, { at: 900 })], [
    lightUp("center", 3, 4, 300),
    prop("rune", "light", "targets", "overhead", 0.62, 900, { motion: "open", opensMs: 250, ends: "break", tint: "core", trim: "body", glow: 1 }),
    toss("shard", "targets", "ball", 14, 2, 0.07, { at: 800, lasts: 600, pull: 4, tint: "core" }),
    prop("shield", "metal", "targets", "body", 0.52, 2800, { at: 800, count: 4, radius: 0.62, turns: 0.14, motion: "spread", opensMs: 450, glow: 0.25, tint: "body", trim: "core" }),
    react("flinch", 0.4, 300, { at: 800 }),
    lightUp("targets", 2, 2.4, 800, { at: 900 }),
  ]),
  "power-word-kill": afflict(paint("#e4e0da", "#8d8883", "#57534f", "#131110"), [say("weave-hum", "targets", 0.3), say("necrotic-hit", "targets", 0.55, { at: 750 }), say("body-fall", "targets", 0.6, { at: 1800 })], [
    react("freeze", 1, 750),
    overgrow("whole", "body", 0.95, 2600, { at: 650, course: "up", glow: 0, opensMs: 1100 }),
    lick("black", "targets", 7, 0.26, 0.05, 900, { at: 1150, on: "head" }),
    react("flinch", 1, 300, { at: 1800 }),
  ]),
  "power-word-stun": afflict(paint("#fbf7ff", "#b9a6ee", "#6650b0", "#1c1438"), [say("psychic-hit", "targets", 0.7), say("ice-settle", "targets", 0.4, { at: 350 })], [
    lightUp("targets", 3, 2.4, 200),
    react("flinch", 1, 250),
    react("freeze", 1, 3000, { at: 250 }),
    prop("sunder", "light", "targets", "overhead", 0.7, 3000, { opensMs: 180, motion: "open", ends: "break", tint: "body", trim: "core", glow: 0.9 }),
    prop("shard", "glass", "targets", "overhead", 0.2, 2800, { at: 150, count: 7, radius: 0.55, tall: 0.6, lift: -0.15, points: "out", motion: "open", opensMs: 200, ends: "break", glow: 0.5 }),
  ]),
  "sacrament-of-the-falling-fire": enchant(paint("#fff0c2", "#ff7a1c", "#c22a06", "#2c1c14"), [say("fire-gather", "center", 0.4), say("fire-embers", "center", 0.5, { at: 900 }), say("necrotic-hit", "targets", 0.4, { at: 1300 })], [
    ...[0, 450].map((at, volley) => prop("shard", "glass", "targets", "chest", 0.55, 1100, { at, count: 3, radius: 0.42, lift: 0.3, turn: volley, motion: "fall", opensMs: 700, points: "down", glow: 1, tint: "body", trim: "core", ends: "break" })),
    ...[900, 1350].map((at) => burst("targets", "ball", 26, 2.6, { at, lasts: 650, pull: 5, size: 0.035, tint: "body" })),
    { kind: "crack", from: "impact", at: 950, lasts: 2200, course: "outward", ways: 5, meters: 0.9, width: 0.035, ember: 1 },
    lick("bright", "center", 14, 0.35, 0.8, 1800, { at: 1000 }),
    { ...leave("scorch", "center", 1.7, 2600, 250), at: 1000 },
    lightUp("center", 3.6, 7, 700, { at: 900 }),
    lightUp("targets", 2.4, 2, 500, { at: 1100 }),
  ]),
  "scatter": afflict(paint("#f0f4ee", "#8fa4a0", "#41585a", "#121c1e"), [say("mist-out", "targets", 0.55), say("spell-pass", "targets", 0.45, { at: 450 }), say("mist-in", "targets", 0.45, { at: 1600 })], [
    rift("slit", "void", "targets", 0.3, 1.7, 1100, { opensMs: 350, glow: 1.5 }),
    react("shake", 0.5, 450),
    react("vanish", 1, 1800, { at: 250 }),
    rift("slit", "void", "targets", 0.3, 1.6, 1000, { at: 1650, turn: 0.5, opensMs: 300, glow: 1.5 }),
    react("flinch", 0.7, 350, { at: 2200 }),
    { ...leave("dust", "targets", 1.2, 1500, 300), at: 2100 },
  ]),
  "soul-cage": { ...afflict(paint("#f4fbff", "#c3d2e0", "#5fd8c0", "#1b2830"), [say("spirits-rise", "targets", 0.65), say("shield-glass", "targets", 0.5, { at: 450 })], [
    react("flinch", 0.8, 300),
    flyBack("arc", "flame", 0.09, 700, 5, 1, { minMs: 600, maxMs: 900 }),
    prop("cage", "metal", "hand", "palm", 0.36, 2600, { at: 500, motion: "open", opensMs: 300, tint: "core", trim: "body", glow: 0.35 }),
    prop("orb", "ghost", "hand", "palm", 0.11, 2100, { at: 900, lift: 0.14, motion: "hang", opensMs: 300, tint: "edge", trim: "core", glow: 1 }),
    lick("bright", "hand", 9, 0.16, 0.025, 2000, { at: 900 }),
    react("freeze", 1, 2000, { at: 350 }),
  ]), castFrom: "palm" },
  "telepathy": enchant(paint("#ffffff", "#bcd8f4", "#7c98c4", "#1c2840"), [say("weave-hum", "targets", 0.55), say("psychic-hit", "targets", 0.3, { at: 700 })], [
    thread("links", "source", 1, 0.007, 3200, { on: "head", sag: 0.04, opensMs: 600, glow: 1.2, pulse: 2 }),
    ...(["source", "targets"] as const).map((place) => react("glance", 0.4, 2600, { at: 300, place, course: "down" })),
  ]),
  "word-of-recall": enchant(paint("#fff5dc", "#f2a748", "#a8541c", "#38200c"), [say("door-open", "center", 0.45), say("weave-hold", "center", 0.45, { at: 500 }), say("door-close", "center", 0.6, { at: 1400 })], [
    fly("arc", "flame", 0.025, 350, 8, { gapMs: 450, minMs: 250, maxMs: 350 }),
    rift("arch", "light", "center", 1.5, 2.4, 3900, { opensMs: 800, glow: 0.9 }),
    leave("light", "center", 2.2, 3900, 800),
    lightUp("targets", 2.6, 2.2, 900),
    burst("targets", "rise", 14, 0.5, { at: 500, lasts: 1200, pull: -0.2, size: 0.024, tint: "core" }),
    react("vanish", 1, 1900, { at: 500 }),
  ]),
  "contamination-immunity": touch(paint("#ffffff", "#dcebff", "#a352d8", "#3a2058"), [say("shield-glass", "targets", 0.55), say("weave-hold", "targets", 0.35, { at: 500 })], [
    pour("bubble", "targets", 1, 0.74, 3400, { clear: 0.98, glow: 0.25, opensMs: 600 }),
    ...[500, 1200, 1900].flatMap((at, wave) => [
      prop("shard", "light", "targets", "body", 0.24, 950, { at, turn: wave * 0.8, count: 6, radius: 0.95, tall: 0.9, points: "in", motion: "close", opensMs: 450, ends: "break", tint: "edge", trim: "dark", glow: 0.6 }),
      lightUp("targets", 1.4, 1.6, 260, { at: at + 450 }),
    ]),
  ]),
  "mind-blank": enchant(paint("#ffffff", "#d3dde8", "#7f9cc4", "#3a4c66"), [say("shield-glass", "targets", 0.5, { at: 800 }), say("mist-out", "targets", 0.4, { at: 2700 })], [
    ...[1010, 1430, 1850, 2270, 2690].map((lasts, index) => prop("rune", "light", "targets", "brow", 0.27, lasts, { turn: ((index + 0.5) * Math.PI * 2) / 5, radius: 0.48, opensMs: 200, ends: "break", tint: "edge", trim: "body", glow: 0.9 })),
    prop("lens", "glass", "targets", "brow", 0.66, 2300, { at: 800, turn: 0, radius: 0.6, turns: 0.48, motion: "hang", opensMs: 200, tint: "core", trim: "body", glow: 0.55 }),
    lightUp("targets", 1.6, 2, 600, { at: 2700 }),
  ]),
  "plane-shift": enchant(paint("#fbf6e4", "#8b8c9c", "#4b4c5e", "#0c0d14"), [say("spark-gather", "targets", 0.5), say("mist-out", "targets", 0.55, { at: 1100 })], [
    puff("murk", "targets", 0.8, 1400, 500, { swirl: 3, strength: 0.4 }), toss("grain", "targets", "swirl", 60, 1.8, 0.025, { lasts: 2000, pull: -0.2, tint: "dark" }),
    rift("slit", "void", "targets", 1, 2.7, 3000, { at: 700, opensMs: 700, glow: 0.9 }), { ...lightUp("targets", 2.2, 6, 600), at: 900 }, toss("grain", "targets", "inward", 60, 2, 0.045, { at: 1300, lasts: 1500, pull: 0, tint: "dark" }),
    double("ghost", "targets", "split", [0, -1, 0.15], 1900, { at: 1300, size: 0.9, opensMs: 1300, glow: 0.7, spirit: "echo" }), react("vanish", 1, 2200, { at: 1400 }),
  ]),
  "power-word-heal": touch(paint("#fffdf4", "#ffd888", "#e89850", "#5a1410"), [say("weave-hum", "source", 0.45, { from: "start" }), say("heal-breath", "targets", 0.7, { at: 250 })], [
    fly("straight", "flame", 0.06, 500, 9),
    ...shine("targets", 0.85, 6, 2600),
    react("flinch", 0.35, 300),
    overgrow("veins", "body", 0.5, 1900, { at: 200, glow: 0.8, opensMs: 150 }),
    react("lift", 0.4, 1800, { at: 500 }),
    toss("grain", "targets", "rise", 50, 1.6, 0.055, { at: 500, lasts: 1600, pull: 1, tint: "edge" }),
    burst("targets", "rise", 60, 1.1, { at: 700, lasts: 1700, pull: -0.3, size: 0.03, tint: "core" }),
    { ...leave("dust", "targets", 1.8, 1900, 700), at: 500 },
    lightUp("targets", 3.6, 4, 900, { at: 700 }),
  ]),
  "regenerate": touch(paint("#f6ffe8", "#7ee070", "#c8644c", "#57261a"), [say("weave-hum", "targets", 0.45), say("heal-breath", "targets", 0.55, { at: 800 })], [
    thread("net", "targets", 7, 0.012, 2800, { glow: 1.2, opensMs: 600 }),
    overgrow("veins", "body", 0.9, 3100, { course: "up", glow: 1, opensMs: 2000 }),
    ...[900, 1500, 2100].map((at) => lightUp("targets", 1.7, 2, 300, { at })),
    burst("targets", "rise", 16, 0.6, { at: 1100, lasts: 1500, pull: -0.3, size: 0.022 }),
  ]),
  "resurrection": touch(paint("#fffdf0", "#ffdc78", "#d8912e", "#4c360e"), [say("spirits-rise", "targets", 0.6), say("heal-breath", "targets", 0.6, { at: 1100 })], [
    { kind: "spirits", from: "impact", at: 0, lasts: 1900, count: 5 },
    burst("targets", "inward", 46, 1.5, { lasts: 1300, pull: 0, size: 0.022, tint: "core" }),
    puff("glow", "targets", 0.6, 1500, 900, { at: 500, strength: 0.45, swirl: -0.5 }),
    ...[1100, 1450].map((at) => lightUp("targets", 2.4, 3, 260, { at })),
    react("lift", 0.55, 1700, { at: 1100 }),
  ]),
  "sequester": enchant(paint("#e8ecf2", "#7d8a9c", "#3c4454", "#12161e"), [say("weave-hum", "targets", 0.35), say("veil-fall", "targets", 0.5, { at: 500 })], [
    react("freeze", 1, 2200),
    ...[0.9, -0.9].map((aside) => double("ghost", "targets", "join", [aside, 0, 0], 1900, { at: 200, opensMs: 1500, glow: 0.8 })),
    prop("dial", "metal", "targets", "overhead", 0.42, 3000, { at: 300, motion: "open", opensMs: 500, tint: "body", trim: "core", glow: 0.5 }),
    double("ghost", "targets", "split", [0, 0, 0], 2000, { at: 2000, pose: "still", opensMs: 300, glow: 0.9 }),
    react("vanish", 1, 2300, { at: 2200 }),
  ]),
  "siphon-contamination": { ...present("curse", paint("#c79bf0", "#7a34ac", "#4a1c74", "#160626"), [
    gather(0.14, 12),
    { kind: "crystals", from: "impact", at: 0, lasts: 1500, opensMs: 250, amount: 14, size: 0.6, meters: 0.8, matter: "stone", breaks: true },
    ...[0, 180, 360, 540].map((at, index) => flyBack("straight", "dart", 0.012, 200, 4, 1, { at, minMs: 900, maxMs: 1000, carries: { chip: "shard", size: 0.4 - index * 0.03 } })),
    onHit(react("shake", 0.7, 900)),
    onHit(prop("shard", "shadow", "hand", "palm", 0.17, 1700, { at: 1000, count: 5, radius: 0.13, turns: 0.5, tall: 0.14, opensMs: 300, ends: "break", tint: "body", trim: "edge", glow: 0.7 })),
    SHRUG,
  ], [say("necrotic-hit", "targets", 0.5), say("ice-settle", "targets", 0.45, { at: 400 })]), castFrom: "palm" },
  "touch-of-death": { ...present("curse", paint("#dfe6da", "#565c54", "#aeb4a8", "#030303"), [
    gather(0.06, 6, 260),
    lick("black", "hand", 5, 0.07, 0.02, 650, { from: "start" }),
    ...[
      overgrow("whole", "body", 0.75, 3000, { course: "up", glow: 0, opensMs: 900 }),
      overgrow("veins", "body", 0.6, 2900, { at: 100, course: "hand", glow: 0, opensMs: 1100 }),
      lightUp("targets", 2.6, 2.6, 700, { at: 100 }),
      react("flinch", 0.7, 300, { at: 100 }),
      flyBack("arc", "void", 0.05, 600, 4, 1, { at: 900, minMs: 700, maxMs: 900 }),
      puff("murk", "targets", 0.5, 1400, 500, { at: 900, strength: 0.5, swirl: 1.2 }),
      { ...leave("scorch", "targets", 0.9, 2000, 400), at: 900 },
      react("flinch", 1, 700, { at: 1400 }),
      react("shake", 0.5, 900, { at: 2100 }),
    ].map(onHit), SHRUG,
  ], [say("necrotic-hit", "targets", 0.7, { when: "hit" }), say("veil-fall", "targets", 0.35, { at: 900, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]), castFrom: "finger" },
  "true-resurrection": touch(paint("#ffffff", "#9fc4ff", "#ffd768", "#16224a"), [say("spirits-rise", "targets", 0.65), say("shield-glass", "targets", 0.4, { at: 500 }), say("radiant-hit", "targets", 0.55, { at: 1700 })], [
    burst("targets", "inward", 70, 1.5, { lasts: 900, pull: 0, size: 0.03, tint: "core" }),
    limb("skeleton", "spirit", "targets", 1.8, 2400, { at: 250, opensMs: 900, glow: 0.8 }),
    ...shine("targets", 0.55, 8, 2600, { at: 900 }),
    double("ghost", "targets", "join", [0, -0.9, 0.9], 1500, { at: 1200, spirit: "soul", opensMs: 1200, glow: 0.9 }),
    react("lift", 0.7, 1200, { at: 1900 }),
    lightUp("targets", 3.4, 4, 800, { at: 2200 }),
  ]),
  "true-seeing": enchant(paint("#ffffff", "#f0c050", "#8fdcff", "#2a1c06"), [say("spirits-rise", "targets", 0.4), say("radiant-hit", "targets", 0.4, { at: 700 })], [
    prop("lens", "glass", "targets", "face", 0.46, 3000, { motion: "open", opensMs: 500, tint: "core", trim: "body", glow: 0.7 }),
    prop("orb", "shadow", "targets", "face", 0.11, 2700, { at: 300, motion: "open", opensMs: 400, tint: "dark", trim: "body", glow: 0.4 }),
    double("ghost", "targets", "join", [0.75, 0, 0], 2100, { at: 700, opensMs: 900, glow: 1 }),
    react("flinch", 0.3, 250, { at: 800 }),
    lightUp("targets", 2.2, 3.5, 700, { at: 800 }),
  ]),
};
