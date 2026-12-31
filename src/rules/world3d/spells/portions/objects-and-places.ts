import type { EffectPresentation, EffectRecipe, EffectSound, EffectStep, PropStep, SlashStep } from "../effect-steps";
import { burst, circle, drape, figure, fly, gather, grow, inscribe, leave, lick, lightUp, limb, paint, pour, present, puff, say, thread, toss, prop, FLAME, ACID, rune, build } from "../presentation-parts";

const stage = (recipe: EffectRecipe, palette: EffectPresentation["palette"], steps: readonly EffectStep[], sounds: readonly EffectSound[]) =>
  present(recipe, palette, [gather(0.12, 10), ...steps], sounds);
const hear = (name: string, gain: number, at = 0) => say(name, "center", gain, { at });
const sweep = (form: SlashStep["form"], size: number, at: number, lasts: number): SlashStep => ({ kind: "slash", from: "impact", at, lasts, form, size });

const clampBand = (at: number, rise: number) => drape("rock", "upright", "center", 1.25, 0.11, 3600 - at, { at, rise, motion: "close", opacity: 1, tint: "body", trim: "core" });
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

const FLAME_GESTURES = [
  { at: 100, inHand: 0.14, onGround: 0.45, reach: 0.3 },
  { at: 1400, inHand: 0.3, onGround: 1.1, reach: 0.9 },
  { at: 2700, inHand: 0.1, onGround: 0.35, reach: 0.2 },
] as const;

const VALUE_TURNS = [
  { at: 0, matter: "stone", tint: "edge", lasts: 1500 },
  { at: 1200, matter: "metal", tint: "body", lasts: 1500 },
  { at: 2400, matter: "stone", tint: "edge", lasts: 1500 },
  { at: 3600, matter: "metal", tint: "body", lasts: 2000 },
] as const;

const BLADE_METERS = 0.95;
const climbBlade = (form: "shard" | "orb", matter: "glass", size: number, tint: "body" | "edge", look: Partial<PropStep>) =>
  [0.3, 0.42, 0.54, 0.66, 0.78].map((height, step) =>
    prop(form, matter, "hand", "palm", size, 3600 - step * 350, { at: 500 + step * 350, lift: height * BLADE_METERS - size / 2, radius: 0.04, turn: Math.PI / 2, tint, trim: "core", opensMs: 250, ...look }));

const QUIVER_ARROWS = [{ turn: 0.2, size: 0.92 }, { turn: 2.7, size: 0.84 }, { turn: 1.4, size: 1 }, { turn: 4.1, size: 0.88 }, { turn: 5.3, size: 0.96 }] as const;

const BERRIES = [
  { turn: 0.3, radius: 0.03, lift: 0.07, size: 0.08 },
  { turn: 2.4, radius: 0.06, lift: 0.04, size: 0.072 },
  { turn: 4.2, radius: 0.05, lift: 0.1, size: 0.066 },
  { turn: 1.3, radius: 0.08, lift: 0.02, size: 0.076 },
  { turn: 5.4, radius: 0.07, lift: 0.08, size: 0.068 },
] as const;

export const OBJECTS_AND_PLACES_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "alarm": stage("zone", paint("#fffbe8", "#e8d8a0", "#9a8650", "#3a331f"), [
    thread("rings", "center", 1, 0.014, 5600, { tall: 0.36, radius: 1.5, sag: 0, glow: 0.8, opensMs: 900 }),
    prop("bell", "metal", "center", "ground", 0.24, 1900, { at: 700, radius: 1.5, turn: 0.5, lift: 0.1, motion: "tremble" }),
    prop("bell", "metal", "center", "ground", 0.24, 3200, { at: 2400, radius: 1.5, turn: 0.5, lift: 0.1, opensMs: 150 }),
    { ...lightUp("center", 1.4, 4, 260), at: 900 },
  ], [hear("weave-hold", 0.5), hear("shield-glass", 0.45, 900)]),

  "arcane-lock": present("touch", paint("#ffe6a8", "#8d97a6", "#4a505e", "#121016"), [
    gather(0.12, 10),
    thread("hand", "center", 1, 0.012, 1700, { pulse: 1, glow: 1, opensMs: 300 }),
    thread("rise", "center", 1, 0.018, 3450, { at: 150, tall: 2.25, radius: 0.1, sag: 0, pulse: 1, glow: 1.3, opensMs: 600 }),
    clampBand(500, 0.4), clampBand(850, 1), clampBand(1200, 1.6),
    { ...lightUp("center", 3, 4, 450), at: 1700 },
    toss("grain", "center", "ball", 26, 2.6, 0.03, { at: 1700, lasts: 900, pull: 6, tint: "dark" }),
    { ...leave("dust", "center", 1, 1900, 300), at: 1700 },
  ], [hear("weave-hum", 0.45), hear("door-close", 0.7, 1600)]),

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
    puff("mist", "center", 1.3, 2200, 500, { swirl: 2.4, strength: 0.6 }),
    toss("grain", "center", "inward", 60, 1.4, 0.02, { lasts: 1400, pull: 0, tint: "core" }),
    limb("eye", "smoke", "center", 0.6, 4200, { at: 700, rise: 1.2, opensMs: 1200, glow: 0.6 }),
    { ...lightUp("center", 1.6, 4, 500), at: 2000 },
  ], [hear("mist-in", 0.6), hear("weave-hum", 0.4, 500)]),
  "continual-flame": stage("touch", paint("#fffbe0", "#ffcf5a", "#e8821e", "#6a4a1c"), [
    lick("bright", "center", 24, 0.42, 0.015, 6000),
    lick("bright", "center", 24, 0.24, 0.01, 6000),
    leave("light", "center", 1.2, 6000),
    lightUp("center", 1.8, 4, 5200),
  ], [hear("radiant-hit", 0.35)]),

  "control-flames": { ...stage("zone", FLAME, [
    ...FLAME_GESTURES.flatMap(({ at, inHand, onGround, reach }) => [
      lick("bright", "hand", 14, inHand, 0.05, 1100, { at }),
      lick("bright", "center", 24, onGround, reach, 1100, { at }),
      { ...lightUp("center", 2.4, 5, 700), at },
    ]),
    leave("scorch", "center", 0.9, 4200),
  ], [hear("fire-gather", 0.4), hear("fire-embers", 0.45, 500)]), castFrom: "palm" },
  "cordon-of-arrows": stage("zone", paint("#fff4d8", "#d9b26a", "#8a5a2a", "#2e2014"), [
    prop("arrow", "wood", "center", "ground", 0.95, 1300, { count: 4, radius: 1.2, turn: 0.4, lift: -0.08, points: "down", motion: "fall", opensMs: 320 }),
    prop("arrow", "wood", "center", "ground", 0.95, 4600, { at: 1000, count: 4, radius: 1.2, turn: 0.4, lift: -0.08, points: "down", motion: "tremble", opensMs: 100 }),
    toss("grain", "center", "ball", 40, 3, 0.025, { at: 320, lasts: 700, pull: 6, tint: "dark" }),
    { ...leave("dust", "center", 1.5, 3600, 300), at: 320 },
  ], [hear("arrow-loose", 0.5), hear("pierce-hit", 0.55, 340)]),

  // waits for a loaf of bread form
  "create-food-and-water": stage("zone", paint("#fff6d0", "#e8a040", "#c87420", "#4a2e14"), [
    toss("grain", "center", "inward", 80, 1.6, 0.022, { lasts: 1500, pull: 0, tint: "core" }),
    { ...lightUp("center", 2.6, 4, 600), at: 700 },
    prop("jug", "stone", "center", "ground", 0.62, 4600, { at: 800, radius: 0.3, turn: 1.4, motion: "open", opensMs: 500 }),
    prop("jug", "stone", "center", "ground", 0.44, 4300, { at: 1100, radius: 0.4, turn: -1.2, motion: "open", opensMs: 500 }),
    pour("crown", "center", 1, 0.2, 1000, { at: 1700, clear: 0.8, foam: 0.4 }),
    pour("pool", "center", 1, 0.6, 3400, { at: 1800, opensMs: 900, clear: 0.8 }),
  ], [hear("arcane-gather", 0.45), hear("heal-breath", 0.5, 700)]),
  "dancing-lights": stage("zone", paint("#fffbe6", "#ffe58a", "#7ec8ff", "#2a2c48"), [
    puff("glow", "center", 0.5, 5600, 600, { swirl: 0.4, strength: 0.2 }),
    burst("center", "swirl", 24, 0.6, { pull: -0.15, size: 0.03, lasts: 5200, tint: "core" }),
    ...WISPS.flatMap(floatWisp),
  ], [hear("missile-note", 0.45, 250), hear("missile-note", 0.35, 950), hear("missile-note", 0.45, 1650)]),
  "distort-value": stage("touch", paint("#fff2b8", "#d9a52e", "#3f9a82", "#1f3a30"), [
    ...VALUE_TURNS.flatMap(({ at, matter, tint, lasts }) => [
      prop("jug", matter, "hand", "palm", 0.3, lasts, { at, tint, trim: "dark", opensMs: 250 }),
      burst("hand", "ball", 14, 0.7, { at, lasts: 500, pull: 0, size: 0.012, tint: "core" }),
      { ...lightUp("hand", 2, 3, 300), at },
    ]),
  ], [hear("shield-glass", 0.3, 1000), hear("acid-hit", 0.25, 250)]),

  "druidcraft": { ...present("summon", paint("#fff2b8", "#6d9450", "#efc3d6", "#3a2a18"), [
    grow("flower", "hand", 1, 0.16, 0, 4600, { opensMs: 2300, glow: 0.12 }),
    lightUp("hand", 1.6, 3, 2400),
    { ...lightUp("hand", 2.6, 3, 3000), at: 1700 },
    burst("hand", "ball", 14, 0.12, { at: 1700, lasts: 2400, pull: -0.04, size: 0.011, tint: "core" }),
  ], [say("step-grass", "source", 0.5), say("heal-breath", "source", 0.35, { at: 1500 })]), castFrom: "palm" },
  "elemental-weapon": stage("touch", paint("#fff4d0", "#ff8a3a", "#3ab8e8", "#1a2030"), [
    prop("sword", "metal", "hand", "palm", BLADE_METERS, 4400, { tint: "dark", trim: "body" }),
    ...climbBlade("shard", "glass", 0.14, "edge", { points: "out", glow: 0.9 }),
    { ...lightUp("hand", 2.2, 3.5, 2600), at: 600 },
    burst("hand", "rise", 30, 0.6, { at: 1600, lasts: 2200, pull: -0.3, size: 0.012, tint: "edge" }),
  ], [hear("blade-swing", 0.6), hear("spark-hit", 0.45, 500)]),
  "elementalism": { ...stage("zone", paint("#ffffff", "#3fa9ff", "#ff6a10", "#8a5a22"), [
    lick("bright", "hand", 16, 0.18, 0.03, 1100),
    pour("crown", "hand", 1, 0.15, 1100, { at: 1100, clear: 0.7, foam: 0.6 }),
    prop("orb", "glass", "hand", "palm", 0.11, 1100, { at: 1100, tint: "body", trim: "core", motion: "tremble", opensMs: 200 }),
    puff("mist", "hand", 0.45, 1100, 250, { at: 2200, swirl: 5, strength: 0.6 }),
    toss("grain", "hand", "swirl", 40, 1.1, 0.012, { at: 2200, lasts: 1000, pull: -0.3, tint: "core" }),
    prop("shard", "stone", "hand", "palm", 0.09, 1500, { at: 3300, count: 4, radius: 0.08, tall: 0.1, turns: 0.5, tint: "dark", motion: "spread", opensMs: 300, ends: "break" }),
    toss("grain", "hand", "ball", 24, 0.8, 0.015, { at: 3300, lasts: 900, pull: 5, tint: "dark" }),
  ], [say("fire-gather", "source", 0.35), say("frost-gather", "source", 0.3, { at: 1100 }), say("step-stone", "source", 0.5, { at: 3300 })]), castFrom: "palm" },
  "fetid-blade": stage("touch", ACID, [
    prop("sword", "metal", "hand", "palm", BLADE_METERS, 4400, { tint: "dark", trim: "edge" }),
    ...climbBlade("orb", "glass", 0.065, "body", { glow: 0.5, motion: "tremble" }),
    toss("grain", "hand", "rise", 40, 0.4, 0.016, { at: 300, lasts: 3800, pull: -0.25, tint: "body" }),
    { ...lightUp("hand", 1.4, 2.5, 2600), at: 600 },
  ], [hear("acid-hit", 0.55), hear("blade-swing", 0.3)]),
  // waits for a quiver form
  "flame-arrows": stage("touch", FLAME, [
    ...QUIVER_ARROWS.flatMap(({ turn, size }, index) => [
      prop("arrow", "wood", "center", "ground", size, 5200, { turn, radius: 0.14, motion: "open", opensMs: 250 }),
      prop("shard", "light", "center", "ground", 0.14, 3900 - index * 320, { at: 800 + index * 320, turn, radius: 0.14, lift: size * 0.93 - 0.05, tint: "body", trim: "core", glow: 1, motion: "tremble", opensMs: 150 }),
      { ...lightUp("center", 1.6, 2.5, 220), at: 800 + index * 320 },
    ]),
    burst("center", "rise", 50, 0.7, { at: 1400, lasts: 3200, pull: -0.6, size: 0.014, tint: "body" }),
  ], [hear("fire-hit", 0.35, 800), hear("fire-hit", 0.45, 1450), hear("fire-hit", 0.55, 2100)]),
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

  "galders-tower": stage("zone", paint("#ffc870", "#a89d89", "#4a5561", "#4a3524"), [
    build("keep", "center", 2.1, 4.9, 6000, { opensMs: 2600, glow: 0 }),
    ...[900, 1400, 1900, 2400].map((at) => toss("grain", "center", "ball", 34, 3.4, 0.08, { at, lasts: 900, pull: 9, tint: "body" })), leave("dust", "center", 2.4, 4400, 500),
    { ...lightUp("center", 1.8, 5, 1600), at: 2700 },
  ], [hear("weave-hum", 0.45), hear("heavy-thump", 0.45, 900), hear("heavy-thump", 0.5, 1700), hear("heavy-thump", 0.65, 2500)]),

  "goodberry": { ...stage("touch", paint("#ffd9dd", "#e0203c", "#4f8f35", "#2a0a10"), [
    grow("shoot", "hand", 1, 0.17, 0, 6000, { opensMs: 1500, glow: 0.05 }),
    ...BERRIES.flatMap(({ turn, radius, lift, size }, index) => [
      prop("orb", "glass", "hand", "palm", 0.06, 1500, { at: 600 + index * 130, turn, radius, lift, tint: "edge", motion: "open", opensMs: 500 }),
      prop("orb", "glass", "hand", "palm", size, 3800 - index * 130, { at: 2000 + index * 130, turn, radius, lift, tint: "body", trim: "core", glow: 0.35, motion: "open", opensMs: 600 }),
    ]),
    { ...lightUp("hand", 1.4, 2, 2400), at: 2200 },
  ], [hear("step-grass", 0.6), hear("heal-breath", 0.45, 700)]), castFrom: "palm" },
  "identify": stage("touch", paint("#ffffff", "#8fe0ec", "#3a8aa8", "#142830"), [
    prop("jug", "metal", "hand", "palm", 0.22, 4600, { tint: "edge", trim: "dark" }),
    ...[{ at: 600, tall: 1.2, radius: 0.13 }, { at: 1300, tall: 1.34, radius: 0.18 }, { at: 2000, tall: 1.5, radius: 0.24 }].flatMap(({ at, tall, radius }) => [
      thread("rings", "hand", 1, 0.007, 4200 - at, { at, tall, radius, sag: 0, glow: 1.2, opensMs: 600 }),
      { ...lightUp("hand", 1.2, 2, 260), at },
    ]),
  ], [hear("missile-note", 0.4, 600), hear("missile-note", 0.45, 1300), hear("missile-note", 0.5, 2000)]),

  // waits for writing on a held page
  "illusory-script": stage("touch", paint("#f6ecff", "#b58cff", "#3fc8b8", "#1e1430"), [
    inscribe("script", "chalk", "center", 0.85, 2300, { drawMs: 1100, glow: 0.2 }),
    inscribe("script", "carved", "center", 0.85, 2900, { at: 2100, drawMs: 900, lightsMs: 800, glow: 0.9 }),
    burst("center", "swirl", 40, 1.2, { at: 1900, pull: 0, lasts: 900, size: 0.016, tint: "body" }),
    { ...lightUp("center", 1.8, 3, 500), at: 2100 },
  ], [hear("veil-fall", 0.55), hear("weave-hum", 0.35, 1100)]),

  "immovable-object": stage("touch", paint("#ffffff", "#a9bccf", "#566a80", "#1a222c"), [
    prop("sword", "metal", "center", "body", 1.1, 4600, { lift: 0.25, points: "along", motion: "open", opensMs: 200 }),
    thread("ground", "center", 6, 0.012, 4300, { at: 300, tall: 1.15, radius: 1.05, sag: 0, glow: 1.2, opensMs: 220 }),
    { ...lightUp("center", 2.4, 4, 300), at: 340 },
    toss("grain", "center", "ball", 30, 2, 0.02, { at: 340, lasts: 3800, pull: 0, tint: "dark" }),
  ], [hear("door-close", 0.5, 340), hear("shield-block", 0.6, 380)]),

  "jims-glowing-coin": present("projectile", paint("#fffbe0", "#ffd23a", "#e09a10", "#5a4410"), [
    gather(0.1, 8),
    fly("wander", "dart", 0.05, 300, 9, { minMs: 450, maxMs: 800, carries: { chip: "coin", size: 0.26 } }),
    prop("coin", "metal", "center", "body", 0.3, 3000, { lift: 0.55, motion: "spin", opensMs: 100, glow: 0.7 }),
    ...[200, 650, 1100, 1550, 2100].flatMap((at) => [
      burst("center", "ball", 10, 3.4, { at, lasts: 320, pull: 0, size: 0.028, tint: "core" }),
      { ...lightUp("center", 3, 5, 220), at },
    ]),
  ], [
    { name: "arrow-loose", from: "flight", at: 0, gain: 0.35, place: "source" },
    hear("shield-glass", 0.55),
    hear("missile-note", 0.45, 900),
  ]),

  "knock": present("projectile", paint("#fdf6ff", "#b49bff", "#6a52d8", "#1c1636"), [
    gather(0.2, 16),
    fly("straight", "dart", 0.06, 260, 34),
    burst("center", "inward", 70, 1.4, { pull: 0, lasts: 800, size: 0.025 }),
    thread("rise", "center", 1, 0.016, 1200, { tall: 2.25, radius: 0.1, sag: 0, glow: 1.2, opensMs: 300, snaps: true }),
    prop("shard", "metal", "center", "body", 0.14, 1700, { at: 1000, count: 6, radius: 0.35, tall: 0.3, lift: 0.1, points: "out", motion: "spread", opensMs: 200, ends: "break", tint: "edge" }),
    { ...sweep("blow", 0.9, 1000, 350) },
    toss("grain", "center", "ball", 40, 4, 0.03, { at: 1000, lasts: 1100, pull: 6, tint: "dark" }),
    { ...leave("dust", "center", 1.2, 1900, 300), at: 1000 },
    { ...lightUp("center", 3, 5, 280), at: 1000 },
  ], [
    { name: "arcane-gather", from: "start", at: 0, gain: 0.4, place: "source" },
    hear("heavy-thump", 0.7),
    hear("door-open", 0.8, 1000),
  ]),
};
