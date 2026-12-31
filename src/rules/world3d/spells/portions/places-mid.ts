import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep } from "../effect-steps";
import { RADIANT, VIOLET, burst, double, figure, fly, gather, grow, inscribe, leave, lick, lightUp, limb, paint, pour, present, prop, puff, rift, say, thread, toss, drape, build, react, FOREST, circle, fume, shine } from "../presentation-parts";

const AIRGLASS = paint("#ffffff", "#bfe6ff", "#6fa0d0", "#16263a");
const SHARDFLESH = paint("#f2dcff", "#b35ce0", "#5fc878", "#1e0c2c");
const WATER = paint("#e9f8ff", "#2f9bd6", "#17628f", "#0c2a40");
const STARHELM = paint("#fff7d8", "#8ab8ff", "#d0a040", "#101838");
const FOLD = paint("#fbf3dc", "#8a93a8", "#4b5468", "#0c0f18");
const TIMBER = paint("#fff0d0", "#b88a54", "#6e4a28", "#20140a");
const STRIDE = paint("#f2ffff", "#8fe0d0", "#8a9cb0", "#142628");
const HALLOWED = paint("#fffdf0", "#ffd870", "#d8922a", "#4a3a18");
const MIRAGE = paint("#fff2d0", "#6c9c48", "#5cc0a0", "#2c2418");
const STRONGBOX = paint("#fff0b0", "#d8a038", "#8a5a20", "#140c04");
const HUSH = paint("#c4c8ce", "#6c727c", "#484e58", "#1c2026");
const MASONRY = paint("#f4eee0", "#b0a48c", "#7a6c58", "#2a241c");
const REAPER = paint("#e0d8f0", "#6a5a88", "#2a2040", "#07050c");
const QUIVER = paint("#e8e2d0", "#8a6238", "#b8b2a4", "#241a10");
const VINE = paint("#e4e6a0", "#709c84", "#54702a", "#2a200e");
const CHALK = paint("#fbf6ea", "#d8dce4", "#8fa4d8", "#1c2440");

const FORCE = paint("#f2f6fc", "#a6bfe0", "#7d9cc4", "#2e3038");
const conjure = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[], recipe: EffectRecipe = "zone") => present(recipe, palette, [gather(0.15, 12), ...steps], sounds);

export const PLACES_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "arcane-eye": conjure(AIRGLASS, [say("spell-pass", "center", 0.6), say("weave-cut", "center", 0.5, { at: 2100 })], [
    fly("wander", "orb", 0.1, 420, 9),
    ...([[0, -0.4, 650], [750, -0.4, 750], [1650, 0.45, 1700]] as const).map(([at, aside, lasts]) => rift("slit", "light", "center", 0.42, 0.7, lasts, { at, aside, rise: 1.35, opensMs: 250 })),
    { kind: "vortex", from: "impact", at: 0, lasts: 3400, place: "center", turn: 1 },
    burst("center", "swirl", 40, 1.2, { lasts: 1600, pull: 0, size: 0.03, tint: "body" }),
    burst("center", "inward", 40, 1, { at: 2900, lasts: 700, pull: 0, size: 0.04, tint: "core" }),
  ]),
  "bigbys-hand": conjure(FORCE, [say("arcane-gather", "source", 0.5, { from: "start" }), say("force-hit", "center", 0.8, { at: 1100 })], [
    limb("palm", "spirit", "center", 2.6, 4600, { opensMs: 1200, glow: 0.5 }),
    { ...lightUp("center", 2.2, 6, 600), at: 1050 },
    { ...toss("grain", "center", "ball", 40, 4, 0.05, { lasts: 900, pull: 7, tint: "dark" }), at: 1100 },
    { ...leave("dust", "center", 2, 3600, 500), at: 900 },
    { ...burst("center", "rise", 40, 2.4, { lasts: 1400, pull: -0.4, size: 0.03 }), at: 1050 },
  ]),
  "contaminated-hands": conjure(SHARDFLESH, [say("frost-gather", "center", 0.6), say("shield-glass", "center", 0.7, { at: 700 })], [
    { kind: "crystals", from: "impact", at: 0, lasts: 3900, opensMs: 600, amount: 18, size: 0.55, meters: 1.5 },
    toss("shard", "center", "swirl", 80, 1.8, 0.14, { lasts: 2200, pull: -0.9, tint: "core" }),
    ...([[-0.95, 0.5, 500], [0.95, -0.5, 650]] as const).map(([aside, turn, at]) => limb("grasp", "spirit", "center", 2.1, 3300, { at, aside, turn, rise: 0.15, opensMs: 900, glow: 0.7 })),
    puff("glow", "center", 1.6, 2600, 700, { at: 500, strength: 0.2 }),
    { ...lightUp("center", 2.4, 5, 1400), at: 1300 },
  ]),
  "control-water": conjure(WATER, [say("step-puddle", "center", 0.75), say("mist-in", "center", 0.6, { at: 300 })], [
    pour("stream", "center", 1, 0.1, 1400, { clear: 0.5, foam: 0.4 }),
    ...([[0.7, 4, 0.55], [1.7, 5, 0.65], [2.8, 6, 0.7]] as const).map(([radius, amount, size], wave) => pour("crown", "center", amount, size, 1500, { at: 300 + wave * 450, radius, foam: 0.6 })),
    pour("jets", "center", 7, 0.35, 1800, { at: 900, radius: 2.2, foam: 0.5 }),
    pour("pool", "center", 1, 3, 4200, { at: 300, opensMs: 1500, foam: 0.3 }),
    burst("center", "fan", 60, 4, { at: 300, lasts: 1500, pull: 8, size: 0.05, tint: "core" }),
    leave("slick", "center", 3, 4200, 700),
  ]),
  "create-spelljamming-helm": conjure(STARHELM, [say("weave-hum", "center", 0.6), say("arcane-hit", "center", 0.7, { at: 900 })], [
    burst("center", "swirl", 110, 2.4, { lasts: 2400, pull: -0.3, size: 0.05, tint: "core" }),
    burst("center", "inward", 90, 2.2, { at: 500, lasts: 1300, pull: 0, size: 0.065, tint: "body" }),
    thread("coil", "center", 3, 0.035, 3000, { at: 600, radius: 0.42, tall: 1.25, motion: "tighten", opensMs: 900, glow: 1 }),
    { ...lightUp("center", 2.4, 5, 2000), at: 900 },
    leave("light", "center", 1.3, 3400, 700),
  ], "touch"),
  creation: conjure(VIOLET, [say("weave-hum", "center", 0.65), say("arcane-hit", "center", 0.7, { at: 1000 })], [
    { kind: "beam", from: "impact", at: 0, lasts: 1500, path: "woven", along: "targets", width: 0.06, branches: 0 },
    thread("coil", "center", 3, 0.022, 2100, { radius: 0.45, tall: 1.15, motion: "tighten", opensMs: 800, glow: 1 }),
    prop("jug", "light", "center", "ground", 0.95, 1100, { at: 600, motion: "open", opensMs: 600, tint: "body", trim: "core", glow: 0.9 }),
    prop("jug", "stone", "center", "ground", 0.95, 2800, { at: 1600, motion: "open", opensMs: 100, tint: "edge", trim: "body", ends: "break" }),
    { ...lightUp("center", 2, 5, 600), at: 1600 },
    toss("grain", "center", "ball", 30, 2, 0.05, { at: 1650, lasts: 900, pull: 8, tint: "body" }),
  ]),
  "dimension-door": conjure(FOLD, [say("door-open", "source", 0.75), say("door-close", "center", 0.7, { at: 600 })], [
    rift("arch", "passage", "source", 1.15, 2.2, 3000, { opensMs: 400, glow: 1.2 }), rift("arch", "passage", "center", 1.15, 2.2, 3600, { at: 300, opensMs: 450, glow: 1.2 }),
    burst("source", "inward", 44, 1.5, { lasts: 1100, pull: 0, size: 0.045, tint: "edge" }),
    puff("mist", "source", 1, 1400, 400, { strength: 0.4, swirl: 2 }), puff("mist", "center", 1, 1600, 400, { at: 300, strength: 0.4, swirl: -2 }),
    { ...lightUp("center", 2.2, 5, 600), at: 600 }, { ...leave("dust", "center", 1.5, 2600, 300), at: 600 },
  ], "step"),
  fabricate: conjure(TIMBER, [say("weave-hum", "center", 0.6), say("blunt-hit", "center", 0.7, { at: 1300 })], [
    { kind: "crystals", from: "impact", at: 0, lasts: 1500, opensMs: 300, amount: 10, size: 0.3, meters: 1.2, matter: "stone", breaks: true },
    toss("blade", "center", "inward", 40, 1.6, 0.45, { lasts: 1500, pull: 0, tint: "edge" }),
    toss("grain", "center", "inward", 60, 1.4, 0.12, { at: 600, lasts: 1100, pull: 0, tint: "core" }),
    prop("page", "wood", "center", "chest", 0.8, 1500, { at: 200, count: 6, radius: 0.35, tall: 0.8, motion: "close", tint: "body", trim: "body", ends: "break" }),
    prop("shield", "wood", "center", "ground", 1.5, 3000, { at: 1500, lift: 0.25, motion: "open", opensMs: 500, tint: "body", trim: "dark", glow: 0.25 }),
    { ...lightUp("center", 2.2, 5, 700), at: 2300 },
    leave("dust", "center", 1.8, 3900, 700),
  ]),
  "far-step": conjure(STRIDE, [say("step-stone", "source", 0.7), say("spell-pass", "center", 0.7, { at: 380 })], [
    rift("slit", "light", "source", 0.9, 2.2, 1100, { from: "start", opensMs: 300 }),
    rift("slit", "void", "center", 1.1, 2.4, 1900, { opensMs: 350 }),
    react("vanish", 1, 1200, { from: "start", at: 150, place: "source" }),
    ...(["source", "center"] as const).flatMap((place, index): EffectStep[] => {
      const moment = { from: index ? "impact" : "start" } as const;
      return [
        { ...puff("mist", place, 0.7, 900, 200, { strength: 0.9, swirl: 2.5 }), ...moment },
        { kind: "vortex", at: 0, lasts: 900, place, turn: index ? -1 : 1, ...moment },
        burst(place, "inward", 30, 1, { ...moment, lasts: 700, pull: 0, size: 0.04, tint: "core" }),
      ];
    }),
  ], "step"),
  "grasping-vine": conjure(VINE, [say("blade-swing", "source", 0.7), say("step-grass", "center", 0.7, { at: 250 })], [
    leave("cracks", "center", 1.6, 3900, 300),
    toss("shard", "center", "ball", 30, 3.2, 0.11, { lasts: 1100, pull: 10, tint: "dark" }),
    thread("rise", "center", 2, 0.045, 3700, { radius: 1.7, sag: -0.35, tall: 0.9, opensMs: 500, glow: 0.12 }),
    grow("bramble", "center", 6, 1.15, 0.6, 3900, { at: 250, opensMs: 800, glow: 0 }),
    grow("shoot", "center", 8, 0.35, 0.7, 3800, { opensMs: 450, glow: 0.1 }),
    toss("leaf", "center", "swirl", 24, 0.8, 0.07, { at: 700, lasts: 2400, pull: 0.3, tint: "edge" }),
    react("flinch", -2.5, 300, { at: 900 }),
    react("shake", 0.7, 800, { at: 1300 }),
    react("flinch", -3, 300, { at: 2200 }),
  ]),
  hallow: conjure(HALLOWED, [say("heal-breath", "center", 0.7), say("weave-hold", "center", 0.6, { at: 500 })], [
    ...shine("center", 2.4, 9, 5200),
    lick("bright", "center", 24, 0.24, 2.6, 4600, { at: 500 }),
    grow("flower", "center", 30, 0.24, 2.6, 4800, { at: 700 }),
    burst("center", "rise", 60, 1, { at: 600, lasts: 3200, pull: -0.4, size: 0.04, tint: "core" }),
  ], "touch"),
  "hallucinatory-terrain": conjure(MIRAGE, [say("mist-in", "center", 0.7), say("weave-hum", "center", 0.5, { at: 700 })], [
    { kind: "crystals", from: "impact", at: 600, lasts: 3900, opensMs: 900, amount: 8, size: 0.95, meters: 2.8, matter: "stone" },
    grow("shoot", "center", 16, 1.5, 2.6, 3900, { at: 900, opensMs: 1200 }),
    grow("flower", "center", 20, 0.28, 2.2, 3500, { at: 1300 }),
    fume("center", 3, 0.9, 3800, { strength: 0.7 }),
  ]),
  "holy-weapon": present("touch", RADIANT, [
    prop("sword", "metal", "hand", "palm", 1, 3600, { motion: "open", tint: "body", trim: "core", glow: 1, lift: -0.13 }),
    { ...lightUp("hand", 2.2, 4, 2800), at: 500 },
  ], [say("arcane-gather", "source", 0.5, { from: "start" }), say("radiant-hit", "center", 0.8, { at: 800 })]),
  "leomunds-secret-chest": conjure(STRONGBOX, [say("door-open", "center", 0.6), say("door-close", "center", 0.8, { at: 1300 })], [
    rift("arch", "void", "center", 1.1, 1.4, 2400, { opensMs: 600 }),
    toss("coin", "center", "inward", 70, 1.3, 0.1, { at: 400, lasts: 1500, pull: 0, tint: "core" }),
    toss("shard", "center", "inward", 24, 1.1, 0.08, { at: 700, lasts: 1100, pull: 0, tint: "body" }),
    { ...burst("center", "inward", 34, 1, { lasts: 800, pull: 0, size: 0.045 }), at: 2000 },
    { ...lightUp("center", 2, 4, 600), at: 2300 },
    leave("pool", "center", 1.4, 3400, 700),
  ], "touch"),
  "mordenkainens-private-sanctum": conjure(HUSH, [say("veil-fall", "center", 0.75), say("weave-hold", "center", 0.5, { at: 600 })], [
    drape("murk", "upright", "center", 17.6, 2.3, 5200, { motion: "rise", bend: 6.28, opacity: 0.92, tint: "body", trim: "dark" }),
    drape("murk", "upright", "center", 16.3, 1.5, 4900, { at: 300, motion: "rise", bend: 6.28, opacity: 0.7, tint: "core", trim: "dark" }),
    leave("dust", "center", 2.8, 5200, 1200),
  ]),
  "passwall": conjure(MASONRY, [say("step-gravel", "center", 0.7), say("heavy-thump", "center", 0.6, { at: 600 }), say("heavy-thump", "center", 0.8, { at: 1700 })], [
    build("wall", "center", 3.4, 2.6, 5600, { opensMs: 1000, glow: 0 }), rift("arch", "light", "center", 1.5, 2.1, 4000, { at: 1300, onWall: 0.42, opensMs: 900, glow: 0.7 }),
    ...[1200, 1500, 1800].map((at, index) => toss("shard", "center", "ball", 26, 2.6 + index, 0.2 - index * 0.03, { at, lasts: 1300, pull: 11, tint: index === 1 ? "edge" : "body" })),
    ...[0, 1200, 1700].map((at) => toss("grain", "center", "ball", 40, 2.4, 0.07, { at, lasts: 1100, pull: 8, tint: "edge" })), puff("mist", "center", 1.8, 1800, 300, { at: 1300, swirl: 0.2, strength: 0.9 }), leave("dust", "center", 2.4, 5000, 700),
  ]),
  "spirit-of-death": conjure(REAPER, [say("spirits-rise", "center", 0.75), say("blade-swing", "center", 0.7, { at: 1100 })], [
    double("shadow", "center", "split", [0, 0, 0], 3500, { at: 700, opensMs: 1300, size: 1.35, glow: 0.7 }),
    puff("murk", "center", 1.4, 4200, 900, { strength: 0.45, swirl: 2.4 }),
    burst("center", "inward", 60, 1, { at: 500, lasts: 1500, pull: 0, size: 0.1, tint: "edge" }),
    { ...lightUp("center", 1.6, 4, 1800), at: 900 },
    leave("pool", "center", 1.8, 4200, 900),
  ], "summon"),
  "stone-shape": conjure(MASONRY, [say("step-stone", "center", 0.8), say("blunt-hit", "center", 0.6, { at: 700 })], [
    pour("pool", "center", 1, 0.9, 3200, { opensMs: 900, clear: 0, foam: 0, glow: 0 }),
    build("wall", "center", 1.9, 1.2, 4400, { at: 400, opensMs: 2400, glow: 0 }),
    ...[800, 1900].map((at) => toss("grain", "center", "rise", 34, 1.6, 0.08, { at, lasts: 1300, pull: 6, tint: "body" })),
    puff("mist", "center", 1.3, 2400, 600, { at: 1400, strength: 0.5, swirl: 0.2 }),
    leave("dust", "center", 1.6, 4200, 800),
  ], "touch"),
  "swift-quiver": conjure(QUIVER, [400, 1300, 2200].map((at) => say("arrow-loose", "center", 0.6, { at })), [
    ...([[0.6, 0.08], [0.53, 0.18], [0.46, 0.12]] as const).map(([radius, lift]) => prop("arrow", "wood", "source", "behind", 0.75, 4200, { radius, lift, points: "down", motion: "open", tint: "body", trim: "core" })),
    ...[400, 1300, 2200].flatMap((at) => [
      prop("arrow", "wood", "source", "behind", 0.9, 900, { at, radius: 0.55, lift: 0.85, motion: "open", opensMs: 350, tint: "core", trim: "body", glow: 0.35 }),
      prop("arrow", "wood", "hand", "palm", 0.9, 900, { at: at + 500, points: "out", motion: "open", opensMs: 200, tint: "core", trim: "body", glow: 0.35 }),
    ]),
  ], "touch"),
  "teleportation-circle": conjure(CHALK, [say("step-gravel", "center", 0.6), say("weave-hum", "center", 0.5, { at: 1500 }), say("arcane-hit", "center", 0.8, { at: 2300 })], [
    inscribe("circle", "chalk", "center", 2.3, 4400, { drawMs: 1500, lightsMs: 900, glow: 0.8 }),
    { ...lightUp("center", 1.6, 4, 1300), at: 1700 },
  ]),
};
