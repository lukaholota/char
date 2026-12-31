import type { EffectPalette, EffectPresentation, EffectSound, EffectStep, VeilStep } from "../effect-steps";
import { burst, enchant, figure, fly, gather, leave, lightUp, onHit, paint, present, puff, say, tie, toss, drape, rift, circle, double, react } from "../presentation-parts";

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
    figure("star", "center", 0.85, 1500, { motion: "shatter", tint: "core" }),
    figure("shield", "targets", 0.55, 2500, { at: 700, stands: "chest", shift: [0, 0, 0.25], motion: "drop", tint: "body" }),
    { ...circle("sigil", "targets", 0.7, 6, 1, 2400), at: 800 },
  ]),
  "power-word-kill": afflict(paint("#22143c", "#07030f", "#f2f6ff", "#000000"), [say("weave-hum", "targets", 0.45), say("necrotic-hit", "targets", 0.75, { at: 650 }), say("body-fall", "targets", 0.55, { at: 1600 })], [
    figure("heart", "targets", 0.65, 350, { stands: "chest", motion: "swing", tint: "edge" }),
    lightUp("targets", 2.2, 3, 700),
    ...[500, 1000].map((at): EffectStep => ({ kind: "beam", from: "impact", at, lasts: 2600, path: "void", along: "targets", width: 0.38, branches: 0 })),
    figure("heart", "targets", 0.65, 1900, { at: 350, stands: "chest", motion: "shatter", tint: "edge" }),
    { ...leave("scorch", "targets", 1, 2200), at: 700 },
  ]),
  "power-word-stun": afflict(paint("#fbf7ff", "#b9a6ee", "#6650b0", "#1c1438"), [say("psychic-hit", "targets", 0.7), say("ice-settle", "targets", 0.4, { at: 350 })], [
    { kind: "syllables", from: "start", at: 40, lasts: 2900, count: 5 },
    { kind: "crystals", from: "impact", at: 0, lasts: 2800, opensMs: 180, amount: 18, size: 1.05, meters: 0.9 },
    toss("shard", "targets", "ball", 24, 2.2, 0.28, { lasts: 2800, pull: 0, tint: "body" }),
    { ...circle("crown", "targets", 0.46, 5, 2, 2600), at: 150 },
    figure("nerves", "targets", 0.9, 700),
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
  "soul-cage": afflict(paint("#f4fbff", "#c3d2e0", "#5fd8c0", "#1b2830"), [say("spirits-rise", "targets", 0.65), say("shield-glass", "targets", 0.5, { at: 450 })], [
    figure("flame", "targets", 0.42, 3000, { motion: "swing", tint: "edge" }),
    figure("cage", "targets", 0.55, 3000, { at: 350, shift: [0, 0, 1.8] }),
    puff("glow", "targets", 0.55, 1400, 500, { strength: 0.35 }),
    burst("targets", "rise", 20, 1.4, { lasts: 1000, pull: -0.5, tint: "edge" }),
  ]),
  "telepathy": enchant(paint("#fff0fb", "#ee78c8", "#5c7cf0", "#24123c"), [say("weave-hum", "targets", 0.55), say("arcane-hit", "targets", 0.4, { at: 850 })], [
    ...[-1, 1].map((side) => figure("wave", "targets", 0.42, 1300, { motion: "swing", shift: [side * 0.95, 0], tint: side < 0 ? "body" : "edge" })),
    figure("knot", "targets", 0.6, 2200, { at: 850, motion: "close" }),
    tie(0.12, 2200),
    leave("ring", "source", 2, 900), leave("ring", "targets", 2, 900),
  ]),
  "word-of-recall": enchant(paint("#fff5dc", "#f2a748", "#a8541c", "#38200c"), [say("door-open", "center", 0.45), say("weave-hold", "center", 0.45, { at: 500 }), say("door-close", "center", 0.6, { at: 1400 })], [
    figure("house", "center", 1.5, 3200, { stands: "ground", motion: "close" }),
    { ...circle("sigil", "center", 2.3, 4, 1, 3000), at: 250 },
    figure("house", "center", 0.45, 2400, { at: 500, motion: "close" }),
    coverBody(1600, 1300),
    { ...leave("light", "center", 2.3, 2400), at: 300 },
  ]),
  "contamination-immunity": touch(paint("#ffffff", "#b77be6", "#d8ecff", "#2c1440"), [say("shield-glass", "targets", 0.55), say("weave-hold", "targets", 0.35, { at: 500 })], [
    figure("bubble", "targets", 0.95, 2800, { stands: "chest", tint: "core" }),
    figure("bubble", "targets", 1.1, 2600, { at: 200, stands: "chest", tint: "edge" }),
    toss("grain", "targets", "ball", 30, 6, 0.18, { at: 350, lasts: 1500, pull: 4, tint: "body" }),
  ]),
  "mind-blank": enchant(paint("#ffffff", "#d3dde8", "#8496aa", "#27303c"), [say("shield-glass", "targets", 0.5, { at: 600 }), say("mist-out", "targets", 0.4, { at: 900 })], [
    ...[-1, 1].map((side) => figure("spiral", "targets", 0.5, 1150, { stands: "face", shift: [side * 0.65, 0, 0.1], motion: "shatter", tint: "core" })),
    figure("pane", "targets", 0.7, 2400, { at: 700, stands: "face", motion: "drop", tint: "core" }),
    { ...circle("crown", "targets", 0.4, 0, 2, 2000), at: 900 },
    { ...leave("slick", "targets", 1.1, 2200), at: 600 },
  ]),
  "plane-shift": enchant(paint("#fbf6e4", "#8b8c9c", "#4b4c5e", "#0c0d14"), [say("spark-gather", "targets", 0.5), say("mist-out", "targets", 0.55, { at: 1100 })], [
    puff("murk", "targets", 0.8, 1400, 500, { swirl: 3, strength: 0.4 }), toss("grain", "targets", "swirl", 60, 1.8, 0.025, { lasts: 2000, pull: -0.2, tint: "dark" }),
    rift("slit", "void", "targets", 1, 2.7, 3000, { at: 700, opensMs: 700, glow: 0.9 }), { ...lightUp("targets", 2.2, 6, 600), at: 900 }, toss("grain", "targets", "inward", 60, 2, 0.045, { at: 1300, lasts: 1500, pull: 0, tint: "dark" }),
    double("ghost", "targets", "split", [0, -1, 0.15], 1900, { at: 1300, size: 0.9, opensMs: 1300, glow: 0.7, spirit: "echo" }), react("vanish", 1, 2200, { at: 1400 }),
  ]),
  "power-word-heal": touch(paint("#fffdf4", "#ff8fa8", "#58c878", "#3a2430"), [say("weave-hum", "source", 0.45, { from: "start" }), say("heal-breath", "targets", 0.7, { at: 250 })], [
    { kind: "syllables", from: "start", at: 40, lasts: 1300, count: 0 },
    fly("straight", "orb", 0.22, 600, 7),
    coverBody(2200, 250, "hot"),
    figure("heart", "targets", 0.6, 2400, { at: 450, motion: "rise", tint: "body" }),
    ...(["body", "edge", "core"] as const).map((tint, index) => toss("petal", "targets", "swirl", 12, 1.2 + index * 0.3, 0.11, { at: 300 + index * 200, lasts: 2000, pull: -0.2, tint })),
    { ...circle("wrap", "targets", 0.5, 0, 3, 1800), at: 300 },
    lightUp("targets", 2, 3, 900),
  ]),
  "regenerate": touch(paint("#f6ffe8", "#5fd35a", "#1f8c48", "#0f3018"), [say("weave-hum", "targets", 0.45), say("heal-breath", "targets", 0.55, { at: 800 })], [
    figure("person", "targets", 0.95, 3000, { stands: "floor", tint: "core" }),
    coverBody(2200, 800, "hot"),
    { ...circle("wrap", "targets", 0.45, 0, 3, 1800), at: 800 },
    burst("targets", "rise", 34, 0.7, { at: 800, lasts: 1700, pull: -0.3, size: 0.03 }),
    { ...leave("roots", "targets", 1.1, 2400), at: 700 },
  ]),
  "resurrection": touch(paint("#fffef0", "#ffdc6a", "#e89428", "#54380c"), [say("spirits-rise", "targets", 0.6), say("radiant-hit", "targets", 0.65, { at: 800 })], [
    ...[0, 400].map((at) => toss("shard", "targets", "inward", 22, 3.4, 0.2, { at, lasts: 1200, pull: 0, tint: "body" })),
    burst("targets", "inward", 60, 4, { lasts: 1400, pull: 0, size: 0.04, tint: "core" }),
    figure("heart", "targets", 0.5, 2200, { at: 1000, stands: "chest", motion: "close", tint: "core" }),
    { ...lightUp("targets", 2.8, 4, 900), at: 1000 },
    { ...circle("wrap", "targets", 0.48, 0, 2, 1600), at: 850 },
    { ...leave("light", "targets", 1.2, 2000), at: 800 },
  ]),
  "sequester": enchant(paint("#e8ecf2", "#7d8a9c", "#3c4454", "#12161e"), [say("weave-hum", "targets", 0.35), say("veil-fall", "targets", 0.5, { at: 500 })], [
    figure("box", "targets", 0.7, 3600),
    coverBody(3600, 350),
    { kind: "seam", from: "impact", at: 600, lasts: 2600 },
    figure("hourglass", "targets", 0.45, 2600, { at: 200, tint: "core" }),
  ]),
  "siphon-contamination": present("curse", paint("#c79bf0", "#5c2288", "#2a0c48", "#08020e"), [
    gather(0.14, 12),
    ...[0, 180, 360].map((at, index) => fly("arc", "orb", 0.2, 600, 6, { at, minMs: 600, maxMs: 900, carries: { chip: "shard", size: 0.42 - index * 0.05 } })),
    { kind: "crystals", from: "impact", at: 0, lasts: 2600, opensMs: 700, amount: 16, size: 0.7, meters: 0.85, matter: "stone" },
    toss("shard", "targets", "swirl", 20, 1.6, 0.22, { at: 200, lasts: 2600, pull: -0.2, tint: "body" }),
    puff("murk", "targets", 0.8, 1800, 300, { at: 300, strength: 0.6, swirl: -1.2 }),
    figure("drop", "targets", 0.5, 2400, { at: 400, motion: "rise", tint: "core" }),
  ], [say("necrotic-hit", "targets", 0.5), say("ice-settle", "targets", 0.45, { at: 400 })]),
  "touch-of-death": present("curse", paint("#f0ffd0", "#4dff3a", "#16a018", "#04180a"), [
    gather(0.14, 12),
    ...[
      figure("wheel", "targets", 0.65, 900, { stands: "chest", tint: "body" }),
      figure("wheel", "targets", 0.65, 1700, { at: 850, stands: "chest", motion: "shatter", tint: "edge" }),
      { ...circle("sigil", "targets", 0.9, 5, 2, 2000), breaksAt: 900 },
      lightUp("targets", 2.2, 3, 800),
      puff("murk", "targets", 0.9, 1400, 500, { at: 1000, strength: 0.7, swirl: -0.6 }),
    ].map(onHit),
    SHRUG,
  ], [say("necrotic-hit", "targets", 0.75, { when: "hit" }), say("veil-fall", "targets", 0.4, { at: 850, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),
  "true-resurrection": touch(paint("#ffffff", "#9fc4ff", "#ffd768", "#16224a"), [say("spirits-rise", "targets", 0.65), say("shield-glass", "targets", 0.4, { at: 500 }), say("radiant-hit", "targets", 0.55, { at: 1300 })], [
    ...([[0, 1.55], [-0.75, 0.55], [0.75, 0.55], [-0.42, -0.1], [0.42, -0.1]] as const).map(([side, up], index) => figure("star", "targets", 0.24, 2800 - index * 150, { at: 100 + index * 150, stands: "floor", shift: [side, 0.1, up], tint: "core" })),
    figure("person", "targets", 0.9, 2300, { at: 950, stands: "floor", motion: "rise", tint: "body" }),
    coverBody(1500, 1500, "hot"),
    { ...leave("light", "targets", 1.4, 2600), at: 600 },
    { ...circle("sigil", "targets", 0.9, 7, 2, 2800), at: 0 },
  ]),
  "true-seeing": enchant(paint("#ffffff", "#7fe8ff", "#e0b040", "#0c2a38"), [say("weave-hum", "targets", 0.4), say("arcane-hit", "targets", 0.5, { at: 700 })], [
    figure("eye", "targets", 0.6, 3000),
    { ...circle("crown", "targets", 0.3, 0, 2, 2400), at: 300 },
    coverBody(2400, 700),
    { kind: "flash", from: "impact", at: 700, lasts: 600, place: "targets", strength: 1.6, meters: 2.5 },
  ]),
};
