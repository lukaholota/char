import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep } from "../effect-steps";
import { RADIANT, VIOLET, burst, double, figure, fly, gather, grow, inscribe, leave, lick, lightUp, limb, paint, pour, present, prop, puff, rift, say, thread, toss, drape, build } from "../presentation-parts";

const AIRGLASS = paint("#ffffff", "#bfe6ff", "#6fa0d0", "#16263a");
const SHARDFLESH = paint("#f2dcff", "#b35ce0", "#5fc878", "#1e0c2c");
const WATER = paint("#e9f8ff", "#2f9bd6", "#17628f", "#0c2a40");
const STARHELM = paint("#fff7d8", "#8ab8ff", "#d0a040", "#101838");
const FOLD = paint("#f4ecff", "#8f7cff", "#3fc0d8", "#140e30");
const BLUEPRINT = paint("#eaf6ff", "#4f9cff", "#c8924e", "#10203c");
const STRIDE = paint("#f2ffff", "#8fe0d0", "#8a9cb0", "#142628");
const HALLOWED = paint("#fffdf0", "#ffd870", "#d8922a", "#4a3a18");
const MIRAGE = paint("#fff2d0", "#6c9c48", "#5cc0a0", "#2c2418");
const STRONGBOX = paint("#fff0b0", "#d8a038", "#8a5a20", "#140c04");
const VELVET = paint("#d8b8ff", "#6a3aa8", "#3a1c60", "#08030e");
const MASONRY = paint("#f4eee0", "#b0a48c", "#7a6c58", "#2a241c");
const REAPER = paint("#e0d8f0", "#6a5a88", "#2a2040", "#07050c");
const QUIVER = paint("#f8ffd8", "#c8e060", "#8a9c30", "#242a0c");
const VINE = paint("#d8e89a", "#86a838", "#5a4420", "#1d2a12");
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
    figure("door", "source", 0.9, 2800, { stands: "floor", motion: "close" }),
    figure("door", "center", 0.9, 2800, { at: 250, stands: "floor", motion: "close" }),
    burst("source", "inward", 44, 1.5, { lasts: 1100, pull: 0, size: 0.045, tint: "edge" }),
    burst("center", "ball", 44, 3, { at: 500, lasts: 900, pull: 0, size: 0.045, tint: "core" }),
    puff("mist", "source", 1, 1400, 400, { strength: 0.4, swirl: 2 }),
    puff("mist", "center", 1, 1600, 400, { at: 300, strength: 0.4, swirl: -2 }),
    leave("ring", "center", 1.5, 1000, 700),
  ], "step"),
  fabricate: conjure(BLUEPRINT, [say("weave-hum", "center", 0.6), say("blunt-hit", "center", 0.7, { at: 1300 })], [
    { kind: "crystals", from: "impact", at: 0, lasts: 1700, opensMs: 300, amount: 16, size: 0.34, meters: 1.5, matter: "stone", breaks: true },
    toss("blade", "center", "swirl", 70, 2, 0.17, { lasts: 2000, pull: -0.5, tint: "edge" }),
    toss("grain", "center", "inward", 50, 1.4, 0.12, { at: 700, lasts: 1100, pull: 0, tint: "edge" }),
    build("door", "center", 1.3, 2.1, 3800, { at: 900, opensMs: 1500, glow: 0.7 }),
    { ...lightUp("center", 2.2, 5, 700), at: 2300 },
    leave("dust", "center", 1.8, 3900, 700),
  ]),
  "far-step": conjure(STRIDE, [say("step-stone", "source", 0.7), say("spell-pass", "center", 0.7, { at: 380 })], [
    rift("slit", "light", "source", 0.9, 2.2, 1100, { opensMs: 300 }),
    rift("slit", "void", "center", 1.1, 2.4, 1900, { at: 380, opensMs: 350 }),
    ...(["source", "center"] as const).flatMap((place, index): EffectStep[] => [
      { ...puff("mist", place, 0.7, 900, 200, { strength: 0.9, swirl: 2.5 }), at: index * 380 },
      { kind: "vortex", from: "impact", at: index * 380, lasts: 900, place, turn: index ? -1 : 1 },
      burst(place, "inward", 30, 1, { at: index * 380, lasts: 700, pull: 0, size: 0.04, tint: "core" }),
    ]),
    double("ghost", "center", "split", [0, -0.6, 0], 2700, { at: 700, opensMs: 600, glow: 0.7 }),
    { kind: "veil", from: "impact", at: 250, lasts: 1100 },
  ], "step"),
  "grasping-vine": conjure(VINE, [say("blade-swing", "source", 0.7), say("step-grass", "center", 0.7, { at: 250 })], [
    leave("roots", "center", 2.6, 3600, 500),
    { kind: "beam", from: "impact", at: 0, lasts: 1100, path: "vine", along: "targets", width: 0.2, branches: 2 },
    thread("rise", "center", 5, 0.1, 1700, { radius: 1.5, sag: -0.45, opensMs: 450, glow: 0 }),
    thread("rise", "center", 5, 0.1, 1500, { at: 1650, radius: 1.5, sag: -0.45, motion: "pull", opensMs: 60, glow: 0 }),
    grow("shoot", "center", 12, 0.6, 1, 3400, { opensMs: 450 }),
    toss("leaf", "center", "ball", 30, 3, 0.16, { at: 450, lasts: 1400, pull: 4 }),
    toss("grain", "center", "ball", 24, 3, 0.08, { at: 450, lasts: 1000, pull: 10, tint: "dark" }),
  ]),
  hallow: conjure(HALLOWED, [say("heal-breath", "center", 0.7), say("weave-hold", "center", 0.6, { at: 500 })], [
    leave("light", "center", 3.2, 5200, 1700),
    lick("bright", "center", 24, 0.24, 2.6, 4600, { at: 500 }),
    grow("flower", "center", 30, 0.24, 2.6, 4800, { at: 700 }),
    burst("center", "rise", 60, 1, { at: 600, lasts: 3200, pull: -0.4, size: 0.04, tint: "core" }),
    puff("glow", "center", 3, 4200, 1400, { at: 300, strength: 0.18 }),
    { ...lightUp("center", 2.4, 8, 2600), at: 900 },
  ], "touch"),
  "hallucinatory-terrain": conjure(MIRAGE, [say("mist-in", "center", 0.7), say("weave-hum", "center", 0.5, { at: 700 })], [
    drape("weave", "upright", "center", 4.6, 2.4, 1900, { motion: "sweep", opacity: 0.55, tint: "edge", trim: "core" }),
    { kind: "crystals", from: "impact", at: 600, lasts: 3900, opensMs: 900, amount: 8, size: 0.95, meters: 2.8, matter: "stone" },
    grow("shoot", "center", 16, 1.5, 2.6, 3900, { at: 900, opensMs: 1200 }),
    grow("flower", "center", 20, 0.28, 2.2, 3500, { at: 1300 }),
    puff("mist", "center", 2.8, 3400, 1100, { strength: 0.25, swirl: 0.2 }),
    leave("blown", "center", 2.8, 3200, 1100),
  ]),
  "holy-weapon": conjure(RADIANT, [say("arcane-gather", "source", 0.5, { from: "start" }), say("radiant-hit", "center", 0.8, { at: 800 })], [
    prop("sword", "metal", "hand", "palm", 2, 3400, { motion: "open", tint: "body", trim: "core", glow: 0.9, lift: -0.15 }),
    lick("bright", "hand", 24, 0.32, 0.07, 2600, { at: 700 }),
    leave("light", "source", 3.2, 3600, 700),
    burst("source", "rise", 40, 1.2, { at: 1100, lasts: 2000, pull: -0.4, size: 0.04, tint: "core" }),
    burst("hand", "inward", 56, 1, { at: 150, lasts: 900, pull: 0, size: 0.05, tint: "core" }),
    { ...lightUp("source", 2.8, 5, 900), at: 900 },
  ], "touch"),
  "leomunds-secret-chest": conjure(STRONGBOX, [say("door-open", "center", 0.6), say("door-close", "center", 0.8, { at: 1300 })], [
    rift("arch", "void", "center", 1.1, 1.4, 2400, { opensMs: 600 }),
    toss("coin", "center", "inward", 70, 1.3, 0.1, { at: 400, lasts: 1500, pull: 0, tint: "core" }),
    toss("shard", "center", "inward", 24, 1.1, 0.08, { at: 700, lasts: 1100, pull: 0, tint: "body" }),
    { ...burst("center", "inward", 34, 1, { lasts: 800, pull: 0, size: 0.045 }), at: 2000 },
    { ...lightUp("center", 2, 4, 600), at: 2300 },
    leave("pool", "center", 1.4, 3400, 700),
  ], "touch"),
  "mordenkainens-private-sanctum": conjure(VELVET, [say("veil-fall", "center", 0.75), say("weave-hold", "center", 0.5, { at: 600 })], [
    drape("cloth", "upright", "center", 2.3, 2.4, 4600, { count: 8, radius: 2.8, motion: "rise", opacity: 1, tint: "body", trim: "dark" }),
    drape("cloth", "upright", "center", 2.3, 2.2, 3700, { at: 900, count: 8, radius: 3, turn: Math.PI / 8, motion: "rise", opacity: 1, tint: "edge", trim: "core" }),
    puff("murk", "center", 2.6, 4400, 900, { strength: 0.45, swirl: 0.2 }),
    leave("pool", "center", 2.8, 4400, 900),
  ]),
  passwall: conjure(MASONRY, [say("step-gravel", "center", 0.8), say("heavy-thump", "center", 0.6, { at: 600 })], [
    ...[1.15, 0.85, 0.55].map((size, index) => figure("pane", "center", size, 3600 - index * 350, { at: index * 350, stands: "floor", shift: [0, index * 0.45, (1.15 - size) * 1.05], tint: index === 1 ? "body" : "core" })),
    ...[0, 350, 700].map((at) => toss("grain", "center", "ball", 22, 3, 0.13, { at, lasts: 900, pull: 10, tint: "edge" })),
    { kind: "crystals", from: "impact", at: 0, lasts: 2400, opensMs: 800, amount: 14, size: 0.55, meters: 1.5, matter: "stone", breaks: true },
    leave("dust", "center", 2, 3600, 600),
  ]),
  "spirit-of-death": conjure(REAPER, [say("spirits-rise", "center", 0.75), say("blade-swing", "center", 0.7, { at: 1100 })], [
    double("shadow", "center", "split", [0, 0, 0], 3500, { at: 700, opensMs: 1300, size: 1.35, glow: 0.7 }),
    puff("murk", "center", 1.4, 4200, 900, { strength: 0.45, swirl: 2.4 }),
    burst("center", "inward", 60, 1, { at: 500, lasts: 1500, pull: 0, size: 0.1, tint: "edge" }),
    { ...lightUp("center", 1.6, 4, 1800), at: 900 },
    leave("pool", "center", 1.8, 4200, 900),
  ], "summon"),
  "stone-shape": conjure(MASONRY, [say("step-stone", "center", 0.8), say("blunt-hit", "center", 0.6, { at: 700 })], [
    drape("rock", "dome", "center", 1.4, 0.9, 1900, { motion: "fade", opacity: 1, tint: "body", trim: "dark" }),
    ...([-1, 1] as const).map((side) => limb("grasp", "spirit", "center", 1.2, 2400, { at: 150, aside: side * 0.75, turn: side * -0.9, rise: 0.25, opensMs: 800, glow: 0.7 })),
    build("wall", "center", 1.6, 1.2, 3600, { at: 1600, opensMs: 1100, glow: 0.5 }),
    toss("grain", "center", "inward", 50, 1, 0.1, { at: 700, lasts: 1400, pull: 3, tint: "body" }),
    toss("grain", "center", "rise", 34, 3, 0.1, { at: 1600, lasts: 1000, pull: 9, tint: "core" }),
    leave("cracks", "center", 1.4, 4200, 800),
  ], "touch"),
  "swift-quiver": conjure(QUIVER, [say("arrow-loose", "center", 0.7), say("arrow-loose", "center", 0.6, { at: 350 }), say("arrow-loose", "center", 0.5, { at: 700 })], [
    ...[0, 1, 2].flatMap((index) => [
      prop("arrow", "wood", "center", "chest", 0.9, 3400 - index * 350, { at: index * 350, lift: index * 0.28, points: "along", motion: "open", tint: "edge", trim: "core", ends: "break" }),
      prop("arrow", "light", "center", "chest", 0.9, 2900 - index * 350, { at: index * 350 + 300, lift: index * 0.28 + 0.1, points: "along", motion: "close", tint: "core", trim: "body", glow: 0.9 }),
    ]),
    ...[0, 1, 2].map((index) => toss("feather", "center", "fan", 9, 2.6, 0.12, { at: index * 350, lasts: 900, tint: "core" })),
  ], "touch"),
  "teleportation-circle": conjure(CHALK, [say("step-gravel", "center", 0.6), say("weave-hum", "center", 0.5, { at: 1500 }), say("arcane-hit", "center", 0.8, { at: 2300 })], [
    inscribe("circle", "chalk", "center", 2.3, 4400, { drawMs: 1500, lightsMs: 900, glow: 0.8 }),
    { ...lightUp("center", 1.6, 4, 1300), at: 1700 },
  ]),
};
