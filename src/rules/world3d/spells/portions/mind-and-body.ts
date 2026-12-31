import type { EffectPalette, EffectPresentation, EffectSound, EffectStep } from "../effect-steps";
import { burst, circle, enchant, figure, fly, gather, leave, lightUp, onHit, paint, present, puff, say, speak, tie, toss, plate, prop, react } from "../presentation-parts";

const SHRUG = burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" });

/// Кидок порятунку вдався — чари зісковзують іскрами, а не лягають на ціль.
const afflict = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) =>
  enchant(palette, [...sounds.map((sound) => ({ ...sound, when: "hit" as const })), say("spell-pass", "targets", 0.35, { when: "miss" })], [...steps.map(onHit), SHRUG], "curse");

export const MIND_AND_BODY_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "aid": enchant(paint("#fff8d8", "#e8b83a", "#9a6c10", "#3a2a08"), [say("shield-block", "targets", 0.4), say("heal-breath", "targets", 0.45, { at: 200 })], [
    figure("shield", "targets", 0.55, 2600, { stands: "chest", motion: "close" }),
    { ...circle("wrap", "targets", 0.42, 0, 4, 2400), at: 450 }, { ...leave("light", "targets", 0.9, 2000), at: 450 },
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
  "blindness-deafness": afflict(paint("#948ca8", "#342e44", "#1c1828", "#08070c"), [say("veil-fall", "targets", 0.65)], [
    figure("eye", "targets", 0.55, 2000),
    figure("bubble", "targets", 0.6, 2300, { at: 400, stands: "face", motion: "close" }),
    ...[0.72, 0.52, 0.32].map((radius, index) => ({ ...circle("crown", "targets", radius, 0, 1, 2400 - index * 300), at: index * 380 })),
    puff("murk", "targets", 0.55, 1900, 600, { at: 800, strength: 0.6, swirl: 0.2 }),
  ]),
  "cause-fear": afflict(paint("#5c4478", "#140a26", "#0c0618", "#040106"), [say("necrotic-hit", "targets", 0.45), say("mock-voice", "targets", 0.35, { at: 450 })], [
    puff("murk", "targets", 1.3, 2600, 1100, { strength: 0.8, swirl: 0.25 }),
    figure("wings", "targets", 1.5, 2800, { at: 150 }),
    puff("murk", "targets", 0.8, 2400, 900, { at: 300, strength: 0.8, swirl: -0.2 }),
    leave("scorch", "targets", 1.5, 2600, 1000),
  ]),
  "command": afflict(paint("#fff6da", "#f0a82c", "#9c560c", "#2a1704"), [say("mock-sting", "targets", 0.35), say("heavy-thump", "targets", 0.55, { at: 340 })], [
    { kind: "syllables", from: "start", at: 40, lasts: 800, count: 1 },
    figure("scroll", "targets", 0.6, 1900, { motion: "drop" }),
    { ...circle("sigil", "targets", 0.75, 4, 1, 2000), at: 340 }, { ...leave("ring", "targets", 1.3, 600), at: 340 },
    burst("targets", "fan", 16, 3.4, { at: 340, lasts: 420, tint: "core" }),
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
  "earthbind": afflict(paint("#fff2b8", "#e6a520", "#86590c", "#2c1c04"), [say("shield-block", "targets", 0.45), say("blunt-hit", "targets", 0.5, { at: 550 })], [
    figure("wings", "targets", 0.85, 1900),
    figure("chain", "targets", 0.6, 2500, { at: 300, stands: "floor" }), figure("anchor", "targets", 0.42, 2200, { at: 600, motion: "drop", stands: "chest" }),
    leave("cracks", "targets", 1.2, 2600, 250), toss("grain", "targets", "ball", 20, 2.4, 0.06, { at: 500, lasts: 1000, pull: 12, tint: "dark" }),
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
  "sanctuary": enchant(paint("#ffffff", "#f4e6b0", "#b8a060", "#3c3418"), [say("shield-glass", "targets", 0.5), say("veil-fall", "targets", 0.3, { at: 300 })], [
    figure("house", "targets", 0.8, 3000, { motion: "close" }),
    puff("glow", "targets", 1, 2400, 600, { at: 300, strength: 0.3 }),
    { ...circle("sigil", "targets", 0.7, 0, 0, 2600), at: 300 },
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
