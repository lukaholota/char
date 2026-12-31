import type { EffectPalette, EffectPresentation, EffectSound, EffectStep } from "../effect-steps";
import { burst, circle, double, enchant, figure, fly, gather, leave, lightUp, onHit, paint, present, puff, say, speak, tie, toss, plate, prop, react, overgrow, thread, pour, limb, wind } from "../presentation-parts";

const SHRUG = burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" });

/// Кидок порятунку вдався — чари зісковзують іскрами, а не лягають на ціль.
const afflict = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) =>
  enchant(palette, [...sounds.map((sound) => ({ ...sound, when: "hit" as const })), say("spell-pass", "targets", 0.35, { when: "miss" })], [...steps.map(onHit), SHRUG], "curse");

export const MIND_AND_BODY_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "aid": enchant(paint("#fff6da", "#f2bc48", "#a86c16", "#46300a"), [say("weave-hum", "targets", 0.35), say("heal-breath", "targets", 0.55, { at: 300 })], [
    fly("arc", "flame", 0.05, 320, 9),
    burst("targets", "inward", 24, 0.9, { lasts: 700, pull: 0, size: 0.028, tint: "core" }),
    lightUp("targets", 2, 2.5, 1100, { at: 200 }),
    overgrow("whole", "body", 0.2, 1900, { at: 300, glow: 0.9, opensMs: 700 }),
    react("lift", 0.3, 800, { at: 500 }),
  ]),
  "air-bubble": enchant(paint("#ffffff", "#c4ecf6", "#6fb6cc", "#17333c"), [say("mist-in", "targets", 0.5), say("shield-glass", "targets", 0.35, { at: 250 })], [
    figure("bubble", "targets", 0.55, 2900, { stands: "face", motion: "swing" }),
    puff("glow", "targets", 0.62, 2600, 500, { strength: 0.5, swirl: 1.6 }),
    toss("grain", "targets", "swirl", 7, 1.2, 0.05, { at: 300, lasts: 2200, pull: 0, tint: "core" }),
  ]),
  "animal-messenger": enchant(paint("#fff4e4", "#e84830", "#a02a1c", "#2c0c08"), [say("weave-hum", "targets", 0.45), say("spell-pass", "targets", 0.45, { at: 900 })], [
    figure("coin", "targets", 0.46, 1300, { motion: "drop" }),
    figure("wings", "targets", 0.75, 2400, { at: 800 }), figure("bird", "targets", 0.65, 2200, { at: 900 }),
    toss("feather", "targets", "ball", 10, 1.2, 0.11, { at: 900, lasts: 1600, pull: 1.4, tint: "core" }),
  ]),
  "bane": afflict(paint("#e8c8b8", "#a04838", "#5c201c", "#1c0807"), [say("weave-cut", "targets", 0.45), say("necrotic-hit", "targets", 0.45, { at: 350 })], [
    figure("scales", "targets", 0.6, 2800, { motion: "swing" }),
    toss("shard", "targets", "ball", 9, 0.9, 0.05, { at: 500, lasts: 1500, pull: 9, tint: "dark" }),
    { ...leave("dust", "targets", 0.9, 1800), at: 600 },
  ]),
  "beacon-of-hope": present("boon", paint("#fffef4", "#ffd966", "#f09a30", "#4c3a12"), [
    gather(0.18, 16),
    { kind: "slash", from: "start", at: 110, lasts: 2800, form: "shaft", size: 0.6, when: "hit" },
    figure("lantern", "center", 1.2, 3400), figure("rays", "center", 1.6, 2200, { at: 700 }),
    leave("light", "center", 3, 3000, 900), lightUp("center", 3, 4, 1800),
  ], [say("radiant-hit", "center", 0.55), say("weave-hold", "center", 0.45, { at: 500 })]),
  "blindness-deafness": afflict(paint("#3a3648", "#121018", "#08070c", "#020203"), [say("veil-fall", "targets", 0.65)], [
    thread("coil", "targets", 6, 0.035, 3200, { on: "head", radius: 0.14, motion: "tighten", opensMs: 650, sag: 0, glow: 0 }),
    pour("runs", "targets", 7, 0.012, 2400, { at: 650, on: "head", clear: 0 }),
    react("flinch", 0.5, 300, { at: 600 }),
    react("shake", 0.4, 800, { at: 1000 }),
  ]),
  "cause-fear": afflict(paint("#5c4478", "#2a2036", "#0c0618", "#040106"), [say("necrotic-hit", "targets", 0.45), say("mock-voice", "targets", 0.35, { at: 450 })], [
    double("shadow", "targets", "loom", [0, -0.55, 0], 3000, { size: 1.8, opensMs: 1000, glow: 0.35 }),
    puff("murk", "targets", 0.6, 2400, 900, { at: 200, strength: 0.35, swirl: 0.2 }),
  ]),
  "command": afflict(paint("#fff6dc", "#e8c070", "#8c6428", "#2a1a06"), [say("mock-sting", "targets", 0.35), say("heavy-thump", "targets", 0.6, { at: 320 })], [
    { kind: "syllables", from: "start", at: 40, lasts: 800, count: 1 },
    wind("front", "source", 1, 3.2, 0.22, 750, { opensMs: 420, to: 0.95 }),
    react("flinch", 0.8, 300, { at: 200 }),
    react("freeze", 1, 1500, { at: 500 }),
    toss("grain", "targets", "fan", 26, 3, 0.04, { at: 320, lasts: 800, pull: 9, tint: "dark" }),
    { ...leave("dust", "targets", 0.9, 2000), at: 320 },
    lightUp("targets", 1.8, 2, 320, { at: 320 }),
  ]),
  "corrupted-cure": enchant(paint("#fff0a0", "#f0a800", "#6418a8", "#190628"), [say("heal-breath", "targets", 0.5), say("necrotic-hit", "targets", 0.45, { at: 700 })], [
    figure("cross", "targets", 0.55, 2600, { stands: "chest" }), circle("palm", "targets", 0.5, 4, 2, 2600), { kind: "seam", from: "impact", at: 150, lasts: 2400 },
    { kind: "slash", from: "impact", at: 800, lasts: 1900, form: "arcs", size: 0.75 },
    { ...leave("cracks", "targets", 1.4, 2600, 900), at: 800 },
    burst("targets", "fan", 18, 1.6, { at: 800, lasts: 1400, pull: 4, size: 0.05, tint: "edge" }),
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
  "incite-greed": afflict(paint("#fff8c8", "#ffc21e", "#2fa878", "#2a2004"), [say("shield-glass", "targets", 0.45), say("arcane-hit", "targets", 0.35, { at: 500 })], [
    figure("gem", "targets", 0.55, 2800),
    figure("coin", "targets", 0.3, 2600, { at: 450, motion: "turn", stands: "chest" }),
    toss("coin", "targets", "swirl", 22, 1.5, 0.09, { lasts: 2600, pull: 0, tint: "body" }),
    leave("light", "targets", 0.9, 2200),
  ]),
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
  "message": present("cast", paint("#ffffff", "#cbd4e4", "#8390aa", "#242a38"), [
    gather(0.1, 6),
    tie(0.018, 1100),
    figure("ear", "targets", 0.34, 1700, { at: 150 }),
  ], [say("spell-pass", "source", 0.22)], 160),
  "motivational-speech": speak(paint("#fff6d0", "#f0a020", "#8c4c0c", "#2a1804"), 5, [say("mock-voice", "source", 0.4, { from: "start" }), say("heavy-thump", "source", 0.3), say("heavy-thump", "source", 0.3, { at: 400 }), say("heavy-thump", "source", 0.3, { at: 800 })], [
    figure("banner", "source", 0.85, 3000, { motion: "swing" }),
    ...[0, 400, 800].map((at) => ({ ...leave("ring", "source", 2.2, 700), at })),
    ...[0, 400, 800].map((at) => ({ ...circle("wrap", "targets", 0.48, 3, 1, 1600 - at), at })),
  ]),
  "prayer-of-healing": enchant(paint("#fffae0", "#ffd24a", "#c88a14", "#4a3608"), [say("heal-breath", "targets", 0.55), say("heal-breath", "targets", 0.5, { at: 900 }), say("weave-hum", "targets", 0.25)], [
    figure("arch", "center", 1, 2800, { stands: "floor" }),
    ...[0, 900].map((at) => ({ ...circle("wrap", "targets", 0.55, 0, 3, 1300), at })),
    ...[0, 900].map((at) => burst("targets", "rise", 22, 0.8, { at, lasts: 1100, pull: -0.5, size: 0.03, tint: "core" })),
    { ...leave("light", "targets", 1, 2200), at: 200 },
  ]),
  "sanctuary": enchant(paint("#ffffff", "#f6e8b4", "#b49c5c", "#3a3216"), [say("shield-glass", "targets", 0.45), say("veil-fall", "targets", 0.3, { at: 300 })], [
    ...[-1, 1].map((side) => limb("palm", "spirit", "targets", 0.85, 3200, { rise: 1.65, aside: side * 0.34, turn: side * -0.7, opensMs: 900, glow: 0.6 })),
    burst("targets", "ball", 22, 0.5, { at: 700, lasts: 2000, pull: 1.6, size: 0.022, tint: "core" }),
    lightUp("targets", 1.6, 2.5, 2200, { at: 500 }),
  ]),
  "sending": present("projectile", paint("#f0fffc", "#5ce0d0", "#2a7ca8", "#08222c"), [
    gather(0.34, 36, 400),
    { kind: "syllables", from: "start", at: 40, lasts: 700, count: 2 },
    fly("arc", "orb", 0.14, 800, 16, { minMs: 420 }),
    onHit(figure("star", "targets", 0.32, 1600)),
    onHit(burst("targets", "rise", 24, 4.2, { lasts: 1100, pull: -2.5, tint: "core", size: 0.065 })),
    SHRUG,
  ], [say("arcane-gather", "source", 0.45, { from: "start" }), say("missile-note", "targets", 0.55, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], 420),
  "speak-with-dead": enchant(paint("#fff4b8", "#ffa830", "#5c7048", "#10160c"), [say("spirits-rise", "targets", 0.5), say("fire-gather", "targets", 0.3, { at: 600 })], [
    figure("skull", "targets", 0.6, 3000, { stands: "face" }),
    burst("targets", "inward", 24, 1.2, { at: 500, lasts: 700, pull: 0, tint: "core" }), { ...lightUp("targets", 1.6, 3, 1600), at: 800 },
    puff("murk", "targets", 0.9, 2600, 800, { strength: 0.45, swirl: 0.3 }),
  ]),
  "true-strike": present("boon", paint("#ffffff", "#fff0b0", "#d8b040", "#443608"), [
    gather(0.17, 14),
    figure("eye", "source", 0.55, 1600, { from: "start" }), figure("glint", "source", 0.45, 1800),
    fly("straight", "shaft", 0.045, 900, 70),
    figure("arrow", "targets", 0.36, 1600, { stands: "chest", motion: "drop" }),
  ], [say("spark-gather", "source", 0.45, { from: "start" }), say("pierce-hit", "targets", 0.45)], 170),
  "vortex-warp": afflict(paint("#e4fff8", "#38d4c0", "#5c48d0", "#0a1428"), [say("mist-out", "targets", 0.6), say("mist-in", "targets", 0.55, { at: 1100 })], [
    { kind: "vortex", from: "impact", at: 0, lasts: 1100, place: "targets", turn: 1 },
    { kind: "veil", from: "impact", at: 150, lasts: 2000 },
    { kind: "vortex", from: "impact", at: 1100, lasts: 1300, place: "targets", turn: -1 },
    figure("spiral", "targets", 0.55, 2400, { motion: "turn" }),
    leave("ring", "targets", 1.1, 900),
  ]),
  "water-breathing": enchant(paint("#ffffff", "#c8d8e8", "#6c9cbc", "#1c3448"), [say("mist-in", "targets", 0.45), say("mist-out", "targets", 0.4, { at: 700 }), say("mist-in", "targets", 0.35, { at: 1400 })], [
    figure("bubble", "targets", 0.24, 2000, { stands: "chest" }),
    figure("bubble", "targets", 0.4, 2000, { at: 600, stands: "face" }),
    figure("bubble", "targets", 0.3, 1900, { at: 1200 }),
    ...[0, 1400].map((at) => toss("grain", "targets", "rise", 14, 0.9, 0.07, { at, lasts: 1200, pull: -0.6, tint: "core" })),
    { ...leave("ring", "targets", 0.9, 1400), at: 700 },
  ]),
};
