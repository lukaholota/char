import type { EffectPresentation, EffectRecipe, EffectSound, EffectStep, SlashStep } from "../effect-steps";
import { burst, circle, figure, fly, gather, grow, leave, lightUp, paint, present, puff, rune, say, toss, prop, FLAME, ACID } from "../presentation-parts";

const stage = (recipe: EffectRecipe, palette: EffectPresentation["palette"], steps: readonly EffectStep[], sounds: readonly EffectSound[]) =>
  present(recipe, palette, [gather(0.12, 10), ...steps], sounds);
const hear = (name: string, gain: number, at = 0) => say(name, "center", gain, { at });
const sweep = (form: SlashStep["form"], size: number, at: number, lasts: number): SlashStep => ({ kind: "slash", from: "impact", at, lasts, form, size });

const LOCK_METAL = { turn: 0, motion: "open", opensMs: 220 } as const;
const WISPS = [
  { turn: -1.2, radius: 1.3, lift: 0.2, turns: 0.2, size: 0.4, flashAt: 300 },
  { turn: 0.5, radius: 0.9, lift: 1.35, turns: -0.24, size: 0.32, flashAt: 1000 },
  { turn: 1.9, radius: 1.7, lift: -0.3, turns: 0.15, size: 0.46, flashAt: 1700 },
  { turn: 3.6, radius: 1.2, lift: 0.8, turns: -0.18, size: 0.36, flashAt: 2600 },
] as const;
const floatWisp = ({ turn, radius, lift, turns, size, flashAt }: (typeof WISPS)[number]): EffectStep[] => {
  const orbit = (at: number, ball: number, lasts: number, tint: "core" | "body") =>
    prop("orb", "light", "center", "body", ball, lasts, { at, turn: turn + turns * Math.PI * 2 * (at / 1000), radius, lift, turns, tint, trim: "body", glow: 1, motion: "open", opensMs: 300 });
  return [orbit(0, size, 5600, "body"), orbit(flashAt, size * 1.4, 900, "core"), { ...lightUp("center", 2.4, 5, 320), at: flashAt }];
};

export const OBJECTS_AND_PLACES_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "alarm": stage("zone", paint("#fffbe8", "#e8d8a0", "#9a8650", "#3a331f"), [
    circle("sigil", "center", 1.7, 8, 1, 5600),
    figure("bell", "center", 0.55, 2900, { at: 350, motion: "swing", stands: "floor" }),
    lightUp("center", 1.4, 4, 260),
  ], [hear("weave-hold", 0.5), hear("shield-glass", 0.45, 450)]),

  "arcane-lock": stage("touch", paint("#fff0c8", "#8d97a6", "#4a505e", "#121016"), [
    prop("shield", "metal", "center", "body", 0.85, 4200, { ...LOCK_METAL, lift: 0.15, tint: "body", trim: "edge", glow: 0.15 }),
    prop("ring", "metal", "center", "body", 0.6, 4200, { turn: Math.PI, radius: 0.03, lift: 0.64, points: "out", motion: "fall", opensMs: 560, tint: "edge", trim: "body" }),
    prop("orb", "metal", "center", "body", 0.15, 4000, { ...LOCK_METAL, at: 200, radius: 0.15, lift: 0.24, tint: "dark", trim: "dark" }),
    prop("shard", "metal", "center", "body", 0.24, 4000, { ...LOCK_METAL, at: 200, radius: 0.15, lift: 0.11, points: "down", tint: "dark", trim: "dark" }),
    burst("center", "inward", 60, 1, { at: 200, lasts: 900, pull: 0, size: 0.03, tint: "core" }),
    { ...lightUp("center", 3, 4, 500), at: 620 },
    burst("center", "ball", 40, 2.4, { at: 620, lasts: 900, pull: 3, size: 0.03, tint: "core" }),
  ], [hear("weave-hum", 0.45), hear("door-close", 0.7, 550)]),

  "catapult": present("projectile", paint("#a58862", "#8a6c48", "#5e4a32", "#2c2218"), [
    gather(0.2, 14),
    fly("straight", "shaft", 0.25, 520, 9, { minMs: 500, maxMs: 800, carries: { chip: "grain", size: 0.4 } }),
    puff("murk", "source", 0.35, 600, 160, { from: "flight", swirl: 1.4, strength: 0.25 }),
    leave("dust", "source", 1.3, 1400, 200),
    { ...puff("murk", "targets", 0.9, 900, 160, { strength: 0.65 }), when: "hit" },
    { ...leave("dust", "targets", 1.4, 1600, 180), when: "hit" },
    { ...toss("grain", "targets", "ball", 9, 3, 0.16, { lasts: 1300, pull: 6, tint: "edge" }), when: "hit" },
    { ...sweep("blow", 0.6, 0, 260), when: "hit" },
    burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" }),
  ], [
    { name: "arrow-loose", from: "flight", at: 0, gain: 0.7, place: "source" },
    say("blunt-hit", "targets", 0.85, { when: "hit" }),
    say("spell-pass", "targets", 0.4, { when: "miss" }),
  ], 170),
  "clairvoyance": stage("zone", paint("#f2f8ff", "#a9c4e4", "#3a5f9a", "#1c2638"), [
    puff("mist", "center", 1, 4600, 600, { swirl: 1.6, strength: 0.5 }),
    figure("ear", "center", 0.75, 3800, { at: 500 }),
    { ...circle("crown", "center", 0.5, 0, 1, 2600), at: 1200 },
  ], [hear("mist-in", 0.6), hear("weave-hum", 0.4, 500)]),
  "continual-flame": stage("touch", paint("#fffbe0", "#ffcf5a", "#e8821e", "#6a4a1c"), [
    figure("flame", "center", 0.65, 6000, { stands: "floor" }),
    puff("glow", "center", 0.55, 6000, 700, { swirl: 0, strength: 0.55 }),
    leave("light", "center", 1.2, 6000),
    lightUp("center", 1.6, 3.5, 1600),
  ], [hear("radiant-hit", 0.35)]),

  "control-flames": stage("zone", FLAME, [
    puff("blaze", "center", 0.7, 4200, 400, { strength: 0.75 }),
    figure("fist", "source", 0.55, 4000, { motion: "swing" }),
    figure("flame", "center", 0.65, 4000, { motion: "swing", stands: "overhead" }),
  ], [hear("fire-gather", 0.4), hear("fire-embers", 0.45, 500)]),
  "cordon-of-arrows": stage("zone", paint("#fff4d8", "#d9b26a", "#8a5a2a", "#2e2014"), [
    circle("sigil", "center", 1.2, 4, 1, 5400),
    toss("feather", "center", "swirl", 26, 0.3, 0.18, { lasts: 6000, pull: 0 }),
    figure("arrow", "center", 0.6, 4800, { motion: "drop", stands: "floor" }),
  ], [hear("arrow-loose", 0.5), hear("pierce-hit", 0.55, 340)]),

  "create-food-and-water": stage("zone", paint("#fff6d0", "#e8a040", "#c87420", "#4a2e14"), [
    circle("sigil", "center", 0.9, 4, 1, 4600),
    burst("center", "swirl", 60, 0.8, { pull: 0, size: 0.022, lasts: 2400, tint: "core" }),
    figure("bread", "center", 0.75, 3800, { at: 500, stands: "chest" }),
    figure("jug", "center", 0.65, 3400, { at: 900, stands: "overhead" }),
  ], [hear("arcane-gather", 0.45), hear("heal-breath", 0.5, 700)]),
  "dancing-lights": stage("zone", paint("#fffbe6", "#ffe58a", "#7ec8ff", "#2a2c48"), [
    puff("glow", "center", 0.5, 5600, 600, { swirl: 0.4, strength: 0.2 }),
    burst("center", "swirl", 24, 0.6, { pull: -0.15, size: 0.03, lasts: 5200, tint: "core" }),
    ...WISPS.flatMap(floatWisp),
  ], [hear("missile-note", 0.45, 250), hear("missile-note", 0.35, 950), hear("missile-note", 0.45, 1650)]),
  "distort-value": stage("touch", paint("#fff2b8", "#d9a52e", "#3f9a82", "#1f3a30"), [
    figure("coin", "center", 0.65, 3400, { motion: "turn", stands: "floor" }),
    toss("grain", "center", "swirl", 18, 1.2, 0.14, { at: 250, lasts: 1500, pull: 0, tint: "edge" }),
    figure("glint", "center", 0.45, 500, { at: 1000 }),
    toss("coin", "center", "swirl", 12, 1.6, 0.08, { at: 1300, lasts: 1900, pull: 0 }),
    lightUp("center", 2, 3, 300),
    figure("glint", "center", 0.45, 600, { at: 2100 }),
  ], [hear("shield-glass", 0.3, 1000), hear("acid-hit", 0.25, 250)]),

  "druidcraft": { ...present("summon", paint("#fff2b8", "#6d9450", "#efc3d6", "#3a2a18"), [
    grow("flower", "hand", 1, 0.16, 0, 4600, { opensMs: 2300, glow: 0.12 }),
    lightUp("hand", 1.6, 3, 2400),
    { ...lightUp("hand", 2.6, 3, 3000), at: 1700 },
    burst("hand", "ball", 14, 0.12, { at: 1700, lasts: 2400, pull: -0.04, size: 0.011, tint: "core" }),
  ], [say("step-grass", "source", 0.5), say("heal-breath", "source", 0.35, { at: 1500 })]), castFrom: "palm" },
  "elemental-weapon": stage("touch", paint("#fff4d0", "#ff8a3a", "#3ab8e8", "#1a2030"), [
    figure("sword", "center", 0.8, 3600, { stands: "floor" }),
    toss("shard", "center", "swirl", 16, 1.4, 0.2, { at: 450, lasts: 3200, pull: -0.2, tint: "edge" }),
    ...[500, 1500].map((at) => burst("center", "swirl", 40, 2.2, { at, pull: -0.5, lasts: 1700, size: 0.05 })),
    figure("glint", "center", 0.4, 2200, { at: 800 }),
    lightUp("center", 2.2, 3.5, 700),
  ], [hear("blade-swing", 0.6), hear("spark-hit", 0.45, 500)]),
  "elementalism": stage("zone", paint("#ffffff", "#3fa9ff", "#ff6a10", "#8a5a22"), [
    figure("hand", "source", 0.7, 3200),
    figure("flame", "source", 0.55, 900, { motion: "swing" }),
    toss("petal", "source", "swirl", 20, 2, 0.14, { lasts: 1100, pull: -0.6, tint: "edge" }),
    figure("drop", "source", 0.55, 900, { at: 700, motion: "drop" }),
    toss("petal", "source", "swirl", 20, 1.4, 0.12, { at: 700, lasts: 1100, pull: 1 }),
    figure("spiral", "source", 0.55, 900, { at: 1400, motion: "turn" }),
    burst("source", "swirl", 18, 4, { at: 1400, pull: 0, size: 0.05, tint: "core" }),
    figure("mountain", "source", 0.55, 1400, { at: 2100, motion: "drop" }),
    toss("grain", "source", "swirl", 14, 0.8, 0.16, { at: 2100, lasts: 1200, tint: "dark", pull: 0 }),
  ], [say("fire-gather", "source", 0.35), say("frost-gather", "source", 0.3, { at: 700 }), say("step-stone", "source", 0.5, { at: 2100 })]),
  "fetid-blade": stage("touch", ACID, [
    figure("sword", "center", 0.8, 3800, { stands: "floor" }),
    toss("grain", "center", "swirl", 22, 0.5, 0.11, { lasts: 4200, pull: -0.3 }),
    figure("drop", "center", 0.36, 2600, { at: 700, stands: "overhead" }),
    leave("pool", "center", 0.7, 3200, 900),
  ], [hear("acid-hit", 0.55), hear("blade-swing", 0.3)]),
  "flame-arrows": stage("touch", FLAME, [
    figure("arrow", "center", 0.6, 3800, { stands: "floor" }),
    figure("arrow", "center", 0.5, 3300, { at: 500, stands: "overhead" }),
    figure("arrow", "center", 0.8, 2800, { at: 1000, stands: "chest" }),
    ...[500, 1000, 1500].flatMap((at) => [
      toss("shard", "center", "swirl", 4, 0.4, 0.2, { at, lasts: 2800, pull: -0.15 }),
      burst("center", "swirl", 22, 1.2, { at, pull: -0.8, lasts: 1400, size: 0.05 }),
      { ...lightUp("center", 2, 3, 260), at },
    ]),
  ], [hear("fire-hit", 0.35, 500), hear("fire-hit", 0.45, 1000), hear("fire-hit", 0.55, 1500)]),
  "flaming-sphere": present("zone", FLAME, [
    gather(0.16, 14),
    fly("straight", "flame", 0.42, 600, 7, { minMs: 500, maxMs: 900 }),
    puff("blaze", "center", null, 5200, 350, { swirl: 3, strength: 1 }),
    { kind: "vortex", from: "impact", at: 0, lasts: 4200, place: "center", turn: 1 },
    burst("center", "swirl", 60, 3.2, { pull: 0, size: 0.045, lasts: 4200 }),
    leave("scorch", "center", null, 6500),
    lightUp("center", 3, 7, 2400),
  ], [
    { name: "fire-launch", from: "flight", at: 0, gain: 0.6, place: "source" },
    hear("fire-burst", 0.7),
    hear("fire-embers", 0.5, 500),
  ]),

  "galders-tower": stage("zone", paint("#fff6da", "#d8b474", "#6a86b0", "#28303e"), [
    figure("compass", "center", 0.55, 2200, { motion: "turn", stands: "overhead" }),
    circle("sigil", "center", 1.6, 4, 1, 5600),
    { ...circle("wrap", "center", 1.1, 4, 3, 4600), at: 800 },
    figure("tower", "center", 1.1, 4200, { at: 1200, stands: "floor" }),
  ], [hear("weave-hum", 0.45), hear("heavy-thump", 0.45, 800), hear("heavy-thump", 0.6, 1200)]),

  "goodberry": stage("touch", paint("#ffd9dd", "#e0203c", "#4f8f35", "#2a0a10"), [
    puff("glow", "center", 0.55, 3800, 600, { strength: 0.6 }),
    toss("leaf", "center", "swirl", 12, 0.25, 0.22, { lasts: 6000, pull: 0, tint: "edge" }),
    toss("grain", "center", "swirl", 18, 0.3, 0.2, { at: 700, lasts: 6000, pull: -0.04 }),
    figure("sprout", "center", 0.45, 3400, { at: 400, stands: "chest" }),
  ], [hear("step-grass", 0.6), hear("heal-breath", 0.45, 700)]),
  "identify": stage("touch", paint("#ffffff", "#8fe0ec", "#3a8aa8", "#142830"), [
    figure("lens", "center", 0.7, 3600, { stands: "floor" }),
    ...[500, 1200, 1900].map((at) => ({ ...circle("wrap", "center", 0.65, 0, 1, 1300), at })),
    { ...circle("crown", "center", 0.45, 12, 2, 2000), at: 2000 },
  ], [hear("missile-note", 0.4, 500), hear("missile-note", 0.45, 1200), hear("missile-note", 0.5, 1900)]),

  "illusory-script": stage("touch", paint("#f6ecff", "#b58cff", "#3fc8b8", "#1e1430"), [
    figure("scroll", "center", 0.8, 4200, { stands: "floor", motion: "swing" }),
    { kind: "syllables", from: "impact", at: 500, lasts: 2800, count: 7 },
    burst("center", "swirl", 30, 1.4, { at: 900, pull: 0, lasts: 1500, size: 0.02, tint: "edge" }),
    rune("palm", "center", 0.6, 3, 2),
  ], [hear("veil-fall", 0.55), hear("weave-hum", 0.35, 1100)]),

  "immovable-object": stage("touch", paint("#ffffff", "#a9bccf", "#566a80", "#1a222c"), [
    figure("anchor", "center", 0.55, 4400, { motion: "drop", stands: "floor" }),
    sweep("sun", 0.95, 350, 4000),
    figure("box", "center", 0.5, 4200, { at: 200 }),
    leave("ring", "center", 1.4, 700),
  ], [hear("door-close", 0.5, 340), hear("shield-block", 0.6, 380)]),

  "jims-glowing-coin": present("projectile", paint("#fffbe0", "#ffd23a", "#e09a10", "#5a4410"), [
    gather(0.1, 8),
    fly("wander", "dart", 0.05, 300, 9, { minMs: 450, maxMs: 800, carries: { chip: "coin", size: 0.26 } }),
    figure("coin", "center", 0.4, 2800, { motion: "turn", stands: "overhead" }),
    sweep("sun", 0.85, 100, 700),
    sweep("sun", 0.6, 900, 900),
    lightUp("center", 3, 5, 500),
    burst("center", "ball", 10, 2.4, { pull: 3, size: 0.09, lasts: 1300, tint: "core" }),
  ], [
    { name: "arrow-loose", from: "flight", at: 0, gain: 0.35, place: "source" },
    hear("shield-glass", 0.55),
    hear("missile-note", 0.45, 900),
  ]),

  "knock": present("projectile", paint("#fdf6ff", "#b49bff", "#6a52d8", "#1c1636"), [
    gather(0.2, 16),
    fly("straight", "void", 0.2, 260, 34),
    burst("center", "inward", 40, 1, { pull: 0, lasts: 750, size: 0.03 }),
    figure("lock", "center", 0.7, 2800, { motion: "shatter", stands: "floor" }),
    sweep("blow", 0.9, 1000, 350),
    burst("center", "ball", 30, 5, { at: 1000, size: 0.03, tint: "core" }),
    { ...leave("ring", "center", 1.8, 650), at: 1000 },
    { ...lightUp("center", 3, 5, 280), at: 1000 },
  ], [
    { name: "arcane-gather", from: "start", at: 0, gain: 0.4, place: "source" },
    hear("heavy-thump", 0.7),
    hear("door-open", 0.8, 1000),
  ]),
};
