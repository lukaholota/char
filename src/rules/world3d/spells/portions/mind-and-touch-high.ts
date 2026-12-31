import type { EffectPalette, EffectPresentation, EffectSound, EffectStep, VeilStep } from "../effect-steps";
import { burst, circle, enchant, figure, fly, gather, leave, lightUp, onHit, paint, present, puff, say, tie, toss, drape, react, overgrow, lick, flyBack, prop, wind, thread, grow, rift, double } from "../presentation-parts";

const SHRUG = burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" });

const afflict = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) =>
  enchant(palette, [...sounds.map((sound) => ({ ...sound, when: "hit" as const })), say("spell-pass", "targets", 0.35, { when: "miss" })], [...steps.map(onHit), SHRUG], "curse");

const touch = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present("touch", palette, [gather(0.14, 12), ...steps], sounds);

const coverBody = (lasts: number, at = 0, coat?: VeilStep["coat"]): VeilStep => ({ kind: "veil", from: "impact", at, lasts, coat });

const spreadHolyCircles = () => [1, 1.9, 2.8].map((radius, index) => ({ ...circle("sigil", "source", radius, 0, 1, 2300 - index * 250), from: "start" as const, at: 200 + index * 260 }));

const ringWithHolySigns = () => [0, 1, 2, 3, 4, 5].map((index) => {
  const angle = (index / 6) * Math.PI * 2;
  return figure(index % 2 ? "halo" : "cross", "source", 0.24, 2400 - (index % 2) * 300, { from: "start", at: 250 + (index % 2) * 300, stands: "face", shift: [Math.cos(angle) * 1.25, Math.sin(angle) * 1.25], tint: "core" });
});

export const MIND_AND_TOUCH_HIGH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "divine-word": present("curse", paint("#fffef2", "#ffd45a", "#c8891a", "#4a3608"), [
    gather(0.2, 16),
    { kind: "syllables", from: "start", at: 40, lasts: 1400, count: 0 },
    ...spreadHolyCircles(), ...ringWithHolySigns(),
    onHit({ kind: "slash", from: "impact", at: 0, lasts: 1500, form: "sun", size: 0.8 }),
    onHit(lightUp("targets", 2.2, 3, 500)), SHRUG,
  ], [say("radiant-hit", "source", 0.8, { from: "start", at: 200 }), say("thunder-hit", "targets", 0.45, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),
  "heal": enchant(paint("#fffbe4", "#ffcf45", "#ee9d18", "#5c4a1e"), [say("heal-breath", "targets", 0.75), say("radiant-hit", "targets", 0.35, { at: 500 })], [
    coverBody(2600, 100, "hot"),
    { ...circle("wrap", "targets", 0.52, 0, 5, 2200), at: 100 },
    puff("glow", "targets", 1.15, 2400, 900, { strength: 0.45, swirl: 0.1 }),
    { ...leave("light", "targets", 1.2, 2400), at: 100 }, lightUp("targets", 2.2, 3.5, 1500),
  ]),
  "imprisonment": afflict(paint("#f3ecff", "#8f7ad8", "#453582", "#141028"), [say("shield-block", "targets", 0.55, { at: 250 }), say("door-close", "targets", 0.7, { at: 900 }), say("weave-hold", "targets", 0.4, { at: 1100 })], [
    { ...circle("sigil", "targets", 1.05, 4, 2, 3000), at: 0 },
    drape("pane", "upright", "targets", 1.3, 1.9, 3000, { at: 250, motion: "close", count: 4, radius: 0.65, turn: 0.785, opacity: 0.3 }),
    drape("pane", "plate", "targets", 1.3, 1.3, 2500, { at: 750, rise: 1.9, turn: 0.785, opacity: 0.3 }),
    figure("lock", "targets", 0.55, 2200, { at: 900, stands: "chest", shift: [0, 1], motion: "close", tint: "core" }),
    { ...leave("maze", "targets", 1.15, 2800), at: 200 },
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
  "mass-polymorph": afflict(paint("#d9c8ff", "#5a3f8c", "#2c1d4d", "#0a0614"), [say("veil-fall", "targets", 0.55), say("mist-out", "targets", 0.45, { at: 500 }), say("arcane-hit", "targets", 0.4, { at: 900 })], [
    { ...leave("ring", "center", 4.5, 900, 700) },
    coverBody(2200, 150),
    puff("murk", "targets", 0.85, 1900, 400, { swirl: 2.6, strength: 0.6 }),
    ...(["bird", "fish", "serpent", "paw"] as const).map((form, index) => figure(form, "center", 0.68, 2200, { at: 300 + index * 220, stands: "floor", shift: [[-1.5, 0], [-1, -1.2], [0.25, -1.35], [0.15, 1.6]][index] as [number, number], tint: "core", motion: "swing" })),
  ]),
  "power-word-fortify": enchant(paint("#f2fbff", "#63b7ff", "#2668c4", "#0e2444"), [say("radiant-hit", "center", 0.45), say("shield-glass", "targets", 0.55, { at: 750 }), say("shield-block", "targets", 0.45, { at: 900 })], [
    { kind: "syllables", from: "start", at: 40, lasts: 900, count: 3 },
    lightUp("center", 3, 4, 300),
    prop("shield", "metal", "targets", "chest", 0.62, 1700, { at: 250, motion: "fall", opensMs: 450, glow: 0.3 }),
    react("flinch", 0.5, 300, { at: 750 }),
    toss("grain", "targets", "fan", 18, 1.8, 0.05, { at: 750, lasts: 800, pull: 7, tint: "dark" }),
    puff("glow", "targets", 0.8, 1400, 400, { at: 1400, strength: 0.4 }),
    lightUp("targets", 2, 2.4, 800, { at: 1400 }),
  ]),
  "power-word-kill": afflict(paint("#e4e0da", "#8d8883", "#57534f", "#131110"), [say("weave-hum", "targets", 0.3), say("necrotic-hit", "targets", 0.55, { at: 750 }), say("body-fall", "targets", 0.6, { at: 1800 })], [
    react("freeze", 1, 750),
    overgrow("whole", "body", 0.95, 2600, { at: 650, course: "up", glow: 0, opensMs: 1100 }),
    lick("black", "targets", 7, 0.26, 0.05, 900, { at: 1150, on: "head" }),
    react("flinch", 1, 300, { at: 1800 }),
  ]),
  "power-word-stun": afflict(paint("#fbf7ff", "#b9a6ee", "#6650b0", "#1c1438"), [say("psychic-hit", "targets", 0.7), say("ice-settle", "targets", 0.4, { at: 350 })], [
    { kind: "syllables", from: "start", at: 40, lasts: 500, count: 1 },
    lightUp("targets", 3, 2.4, 200),
    react("flinch", 1, 250),
    react("freeze", 1, 3000, { at: 250 }),
    prop("shard", "glass", "targets", "brow", 0.1, 2800, { count: 4, radius: 0.34, at: 150, opensMs: 200, ends: "break", glow: 0.5 }),
    { kind: "crack", from: "impact", at: 0, lasts: 2600, course: "converge", ways: 5, meters: 1.1, width: 0.03, ember: 0 },
  ]),
  "sacrament-of-the-falling-fire": enchant(paint("#fff8d0", "#ff9a3c", "#c4481c", "#46304e"), [say("fire-gather", "center", 0.4), say("fire-embers", "center", 0.5, { at: 700 }), say("heal-breath", "targets", 0.45, { at: 900 })], [
    puff("mist", "center", 2.6, 3200, 500, { strength: 0.6, swirl: 0.8 }),
    figure("star", "center", 0.9, 3000, { stands: "floor", shift: [0, 0, 0.5], motion: "drop", tint: "core" }),
    { ...circle("sigil", "center", 2.2, 8, 2, 2600), at: 500 },
    { ...leave("light", "center", 2.4, 2400), at: 600 }, { ...lightUp("center", 3, 6, 1200), at: 600 },
    burst("targets", "rise", 30, 0.8, { at: 900, lasts: 1500, pull: -0.4, tint: "body" }),
  ]),
  "scatter": afflict(paint("#e4fffb", "#3fd2c4", "#1c7a8c", "#08242c"), [say("mist-out", "targets", 0.55), say("spell-pass", "targets", 0.45, { at: 450 }), say("mist-in", "targets", 0.45, { at: 1000 })], [
    coverBody(1900, 100),
    ...[0, 1100].flatMap((at, turn) => [-1, 1].map((side) => figure("person", "targets", 0.7, 1300, { at, stands: "floor", shift: [side * 0.85, 0], tint: (side < 0) === (turn === 0) ? "body" : "core" }))),
    { kind: "vortex", from: "impact", at: 0, lasts: 1100, place: "targets", turn: 1 },
    { kind: "vortex", from: "impact", at: 800, lasts: 1100, place: "targets", turn: -1 },
    { kind: "seam", from: "impact", at: 250, lasts: 1900 },
  ]),
  "soul-cage": { ...afflict(paint("#f4fbff", "#c3d2e0", "#5fd8c0", "#1b2830"), [say("spirits-rise", "targets", 0.65), say("shield-glass", "targets", 0.5, { at: 450 })], [
    react("flinch", 0.8, 300),
    flyBack("arc", "flame", 0.09, 700, 5, 1, { minMs: 600, maxMs: 900 }),
    prop("jug", "glass", "hand", "palm", 0.2, 2200, { at: 700, opensMs: 300, glow: 0.3 }),
    lick("bright", "hand", 9, 0.11, 0.025, 2000, { at: 900 }),
    react("freeze", 1, 2000, { at: 350 }),
  ]), castFrom: "palm" },
  "telepathy": enchant(paint("#fff0fb", "#e08ac8", "#6c6ce0", "#201438"), [say("weave-hum", "targets", 0.55), say("arcane-hit", "targets", 0.4, { at: 700 })], [
    ...[0, 160].map((at) => fly("wander", "flame", 0.035, 750, 5, { at, minMs: 600, maxMs: 800 })),
    ...[0, 160].map((at) => flyBack("wander", "flame", 0.035, 750, 5, 1, { at, minMs: 600, maxMs: 800 })),
    lightUp("source", 1.8, 2, 700, { at: 500 }), lightUp("targets", 1.8, 2, 900),
    react("freeze", 1, 1500),
  ]),
  "word-of-recall": enchant(paint("#fff5dc", "#f2a748", "#a8541c", "#38200c"), [say("door-open", "center", 0.45), say("weave-hold", "center", 0.45, { at: 500 }), say("door-close", "center", 0.6, { at: 1400 })], [
    figure("house", "center", 1.5, 3200, { stands: "ground", motion: "close" }),
    { ...circle("sigil", "center", 2.3, 4, 1, 3000), at: 250 },
    figure("house", "center", 0.45, 2400, { at: 500, motion: "close" }),
    coverBody(1600, 1300),
    { ...leave("light", "center", 2.3, 2400), at: 300 },
  ]),
  "contamination-immunity": touch(paint("#ffffff", "#b77be6", "#8c5cc0", "#3a2058"), [say("shield-glass", "targets", 0.55), say("weave-hold", "targets", 0.35, { at: 500 })], [
    overgrow("whole", "body", 0.55, 2900, { course: "up", glow: 0.8, opensMs: 800 }),
    toss("grain", "targets", "inward", 34, 2.6, 0.07, { lasts: 600, pull: 0, tint: "body" }),
    ...[650, 1250].map((at) => toss("grain", "targets", "ball", 26, 3.6, 0.07, { at, lasts: 700, pull: 3, tint: "body" })),
    ...[650, 1250].map((at) => lightUp("targets", 1.6, 1.6, 260, { at })),
  ]),
  "mind-blank": enchant(paint("#ffffff", "#d3dde8", "#aebfd4", "#66788e"), [say("shield-glass", "targets", 0.5, { at: 600 }), say("mist-out", "targets", 0.4, { at: 900 })], [
    lick("black", "targets", 12, 0.13, 0.22, 1000, { on: "head" }),
    overgrow("whole", "body", 0.5, 2800, { at: 500, course: "down", glow: 0.9, opensMs: 1300 }),
    burst("targets", "fan", 16, 1.8, { at: 900, lasts: 800, pull: 3, size: 0.018, tint: "dark" }),
    lightUp("targets", 1.6, 2, 600, { at: 700 }),
  ]),
  "plane-shift": enchant(paint("#fbf6e4", "#8b8c9c", "#4b4c5e", "#0c0d14"), [say("spark-gather", "targets", 0.5), say("mist-out", "targets", 0.55, { at: 1100 })], [
    puff("murk", "targets", 0.8, 1400, 500, { swirl: 3, strength: 0.4 }), toss("grain", "targets", "swirl", 60, 1.8, 0.025, { lasts: 2000, pull: -0.2, tint: "dark" }),
    rift("slit", "void", "targets", 1, 2.7, 3000, { at: 700, opensMs: 700, glow: 0.9 }), { ...lightUp("targets", 2.2, 6, 600), at: 900 }, toss("grain", "targets", "inward", 60, 2, 0.045, { at: 1300, lasts: 1500, pull: 0, tint: "dark" }),
    double("ghost", "targets", "split", [0, -1, 0.15], 1900, { at: 1300, size: 0.9, opensMs: 1300, glow: 0.7, spirit: "echo" }),
  ]),
  "power-word-heal": touch(paint("#fffdf4", "#ff8fa8", "#d87860", "#6a3026"), [say("weave-hum", "source", 0.45, { from: "start" }), say("heal-breath", "targets", 0.7, { at: 250 })], [
    { kind: "syllables", from: "start", at: 40, lasts: 1300, count: 0 },
    fly("straight", "flame", 0.06, 500, 9),
    react("flinch", 0.35, 300),
    overgrow("whole", "body", 0.5, 2200, { course: "up", glow: 1, opensMs: 600 }),
    grow("flower", "targets", 16, 0.16, 0.6, 2600, { at: 250, opensMs: 700 }),
    toss("petal", "targets", "swirl", 14, 1.2, 0.08, { at: 500, lasts: 1800, pull: -0.2, tint: "body" }),
    lightUp("targets", 2.2, 3, 900),
  ]),
  "regenerate": touch(paint("#f6ffe8", "#7ee070", "#c8644c", "#57261a"), [say("weave-hum", "targets", 0.45), say("heal-breath", "targets", 0.55, { at: 800 })], [
    thread("net", "targets", 6, 0.009, 1900, { glow: 1.1, opensMs: 700 }),
    overgrow("whole", "body", 0.45, 2400, { at: 800, course: "up", glow: 0.5, opensMs: 900 }),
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
    react("freeze", 1, 4000),
    wind("rings", "targets", 2, 0.75, 0.09, 1500, { to: 0.5, turns: 0.3, opensMs: 900 }),
    coverBody(3600, 700),
    burst("targets", "ball", 26, 0.35, { at: 300, lasts: 3200, pull: 0, size: 0.018, tint: "core" }),
  ]),
  "siphon-contamination": { ...present("curse", paint("#c79bf0", "#7a34ac", "#4a1c74", "#160626"), [
    gather(0.14, 12),
    ...[0, 180, 360].map((at, index) => flyBack("arc", "void", 0.09, 600, 5, 1, { at, minMs: 700, maxMs: 900, carries: { chip: "shard", size: 0.34 - index * 0.04 } })),
    { kind: "crystals", from: "impact", at: 0, lasts: 1300, opensMs: 250, amount: 14, size: 0.6, meters: 0.8, matter: "stone", breaks: true },
    onHit(react("shake", 0.7, 900)),
    onHit(overgrow("veins", "body", 0.55, 2000, { at: 800, place: "source", course: "up", opensMs: 800 })),
    onHit(lick("black", "hand", 10, 0.12, 0.04, 1200, { at: 800 })),
    SHRUG,
  ], [say("necrotic-hit", "targets", 0.5), say("ice-settle", "targets", 0.45, { at: 400 })]), castFrom: "palm" },
  "touch-of-death": { ...present("curse", paint("#d9e0b4", "#82954a", "#37421c", "#0b0e07"), [
    gather(0.06, 6, 260),
    ...[
      lick("bright", "hand", 4, 0.05, 0.02, 650, { from: "start" }),
      overgrow("veins", "body", 0.35, 2700, { at: 80, glow: 0.2, opensMs: 1600 }),
      react("flinch", 0.5, 300, { at: 100 }),
      react("shake", 0.4, 900, { at: 900 }),
      toss("grain", "targets", "ball", 16, 0.7, 0.028, { at: 1100, lasts: 1300, pull: 8, tint: "dark" }),
      puff("murk", "targets", 0.5, 1100, 500, { at: 1300, strength: 0.25, swirl: -0.4 }),
      lightUp("targets", 1.2, 2, 300),
    ].map(onHit), SHRUG,
  ], [say("necrotic-hit", "targets", 0.7, { when: "hit" }), say("veil-fall", "targets", 0.35, { at: 900, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]), castFrom: "finger" },
  "true-resurrection": touch(paint("#ffffff", "#9fc4ff", "#ffd768", "#16224a"), [say("spirits-rise", "targets", 0.65), say("shield-glass", "targets", 0.4, { at: 500 }), say("radiant-hit", "targets", 0.55, { at: 1300 })], [
    ...([[0, 1.55], [-0.75, 0.55], [0.75, 0.55], [-0.42, -0.1], [0.42, -0.1]] as const).map(([side, up], index) => figure("star", "targets", 0.24, 2800 - index * 150, { at: 100 + index * 150, stands: "floor", shift: [side, 0.1, up], tint: "core" })),
    figure("person", "targets", 0.9, 2300, { at: 950, stands: "floor", motion: "rise", tint: "body" }),
    coverBody(1500, 1500, "hot"),
    { ...leave("light", "targets", 1.4, 2600), at: 600 },
    { ...circle("sigil", "targets", 0.9, 7, 2, 2800), at: 0 },
  ]),
  "true-seeing": enchant(paint("#ffffff", "#bfefff", "#e0b040", "#0c2a38"), [say("weave-hum", "targets", 0.4), say("arcane-hit", "targets", 0.5, { at: 700 })], [
    puff("murk", "targets", 1.1, 1100, 300, { strength: 0.55, swirl: 0.3 }),
    wind("front", "targets", 1, 2.6, 0.3, 900, { at: 800, to: 1, opensMs: 600 }),
    burst("targets", "ball", 18, 1.2, { at: 800, lasts: 900, pull: 0, size: 0.016, tint: "core" }),
    lick("bright", "targets", 6, 0.1, 0.07, 1900, { at: 700, on: "head" }),
    react("flinch", 0.3, 250, { at: 800 }),
    lightUp("targets", 2.2, 3.5, 700, { at: 800 }),
  ]),
};
