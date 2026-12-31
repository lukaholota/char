import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep } from "../effect-steps";
import { ARCANE, FOREST, RADIANT, VIOLET, burst, circle, figure, fly, gather, leave, lightUp, paint, present, puff, say, toss } from "../presentation-parts";

const AIRGLASS = paint("#ffffff", "#bfe6ff", "#6fa0d0", "#16263a");
const SHARDFLESH = paint("#f2dcff", "#b35ce0", "#5fc878", "#1e0c2c");
const WATER = paint("#e9f8ff", "#2f9bd6", "#17628f", "#0c2a40");
const STARHELM = paint("#fff7d8", "#8ab8ff", "#d0a040", "#101838");
const FOLD = paint("#f4ecff", "#8f7cff", "#3fc0d8", "#140e30");
const BLUEPRINT = paint("#eaf6ff", "#4f9cff", "#c8924e", "#10203c");
const STRIDE = paint("#f2ffff", "#8fe0d0", "#8a9cb0", "#142628");
const HALLOWED = paint("#fffdf0", "#ffd870", "#d8922a", "#4a3a18");
const MIRAGE = paint("#fff2d0", "#ffb46a", "#5cc0a0", "#2c2418");
const STRONGBOX = paint("#fff0b0", "#d8a038", "#8a5a20", "#140c04");
const VELVET = paint("#d8b8ff", "#6a3aa8", "#3a1c60", "#08030e");
const MASONRY = paint("#f4eee0", "#b0a48c", "#7a6c58", "#2a241c");
const REAPER = paint("#e0d8f0", "#6a5a88", "#2a2040", "#07050c");
const QUIVER = paint("#f8ffd8", "#c8e060", "#8a9c30", "#242a0c");
const CHALK = paint("#ffffff", "#dce6f4", "#8fa4d8", "#1c2440");

const conjure = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[], recipe: EffectRecipe = "zone") => present(recipe, palette, [gather(0.15, 12), ...steps], sounds);
const findRingShift = (index: number, count: number, radius: number): readonly [number, number] => {
  const turn = (index / count) * Math.PI * 2 + Math.PI / 2;
  return [-Math.cos(turn) * radius, Math.sin(turn) * radius];
};

export const PLACES_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "arcane-eye": conjure(AIRGLASS, [say("spell-pass", "center", 0.6), say("weave-cut", "center", 0.5, { at: 2100 })], [
    fly("wander", "orb", 0.16, 260, 9),
    figure("eye", "center", 0.75, 3800),
    figure("bubble", "center", 0.9, 3400, { motion: "turn", tint: "edge" }),
    burst("center", "swirl", 40, 1.2, { lasts: 1600, pull: 0, size: 0.04, tint: "body" }),
    burst("center", "inward", 40, 1, { at: 2000, lasts: 900, pull: 0, size: 0.05, tint: "core" }),
    { ...leave("ring", "center", 1.6, 900, 700), at: 2100 },
  ]),
  "bigbys-hand": conjure(ARCANE, [say("arcane-gather", "source", 0.5, { from: "start" }), say("force-hit", "center", 0.8, { at: 850 })], [
    figure("fist", "center", 0.85, 1500, { stands: "chest", tint: "core" }),
    figure("hand", "center", 1.9, 3600, { at: 800 }),
    { ...lightUp("center", 2.2, 6, 600), at: 800 },
    { ...leave("dust", "center", 2, 3000, 500), at: 900 },
    { ...burst("center", "rise", 40, 2.4, { lasts: 1400, pull: -0.4, size: 0.05 }), at: 800 },
  ]),
  "contaminated-hands": conjure(SHARDFLESH, [say("frost-gather", "center", 0.6), say("shield-glass", "center", 0.7, { at: 700 })], [
    { kind: "crystals", from: "impact", at: 0, lasts: 3600, opensMs: 700, amount: 14, size: 0.6, meters: 1.6 },
    toss("shard", "center", "swirl", 60, 1.4, 0.2, { lasts: 2200, pull: -0.8, tint: "core" }),
    ...([[-1.5, "body", 500], [1.5, "edge", 750]] as const).flatMap(([side, tint, at]) => [
      figure("fist", "center", 1.35, 3200, { at, stands: "floor", shift: [side, 0], motion: "close", tint }),
      figure("gem", "center", 0.5, 3000, { at: at + 250, stands: "floor", shift: [side, 0], tint: "core" }),
    ]),
    puff("glow", "center", 1.8, 3000, 700, { strength: 0.3 }),
  ]),
  "control-water": conjure(WATER, [say("step-puddle", "center", 0.75), say("mist-in", "center", 0.6, { at: 300 })], [
    { kind: "beam", from: "impact", at: 0, lasts: 2400, path: "woven", along: "targets", width: 0.16, branches: 0 },
    circle("palm", "hand", 0.4, 0, 2, 1200),
    ...[-1.5, 0, 1.5].map((side, index) => figure("wave", "center", 0.8, 3400, { at: index * 260, stands: "floor", motion: "swing", shift: [side, side * 0.3] })),
    burst("center", "fan", 60, 4, { at: 300, lasts: 1500, pull: 8, size: 0.05, tint: "core" }),
    leave("slick", "center", 2.6, 4200, 700),
  ]),
  "create-spelljamming-helm": conjure(STARHELM, [say("weave-hum", "center", 0.6), say("arcane-hit", "center", 0.7, { at: 900 })], [
    figure("box", "center", 0.5, 4000, { tint: "core" }),
    ...([[-1.2, 0.5], [1.15, 0.7], [-0.9, -0.5], [1, -0.4], [0, 1.4]] as const).map((shift, index) => figure("star", "center", 0.3, 3000, { at: index * 110, shift })),
    burst("center", "inward", 60, 1, { at: 500, lasts: 900, pull: 0, size: 0.055, tint: "core" }),
    figure("wheel", "center", 0.7, 3200, { at: 900, motion: "swing" }),
    leave("light", "center", 1.3, 3400, 700),
  ], "touch"),
  creation: conjure(VIOLET, [say("weave-hum", "center", 0.65), say("arcane-hit", "center", 0.7, { at: 1000 })], [
    { kind: "beam", from: "impact", at: 0, lasts: 1500, path: "woven", along: "targets", width: 0.06, branches: 0 },
    figure("box", "center", 0.65, 1500, { tint: "body" }),
    circle("wrap", "center", 0.62, 6, 5, 1500),
    figure("barrel", "center", 1.15, 2800, { at: 1000, tint: "core" }),
    { ...lightUp("center", 2, 5, 500), at: 1000 },
    leave("light", "center", 1.3, 3400, 700),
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
    circle("sigil", "center", 1.6, 4, 2, 3400),
    figure("box", "center", 0.75, 2200, { tint: "body" }),
    toss("blade", "center", "swirl", 60, 1.8, 0.16, { lasts: 1800, pull: -0.3, tint: "edge" }),
    toss("grain", "center", "inward", 40, 1, 0.12, { at: 800, lasts: 900, pull: 0, tint: "edge" }),
    figure("house", "center", 0.8, 2600, { at: 1300, stands: "floor", tint: "core" }),
    leave("dust", "center", 1.6, 3400, 700),
  ]),
  "far-step": conjure(STRIDE, [say("step-stone", "source", 0.7), say("spell-pass", "center", 0.7, { at: 380 })], [
    ...(["source", "center"] as const).flatMap((place, index): EffectStep[] => [
      { ...puff("mist", place, 0.7, 900, 200, { strength: 0.9, swirl: 2.5 }), at: index * 380 },
      { kind: "vortex", from: "impact", at: index * 380, lasts: 900, place, turn: index ? -1 : 1 },
      { ...circle("wrap", place, 0.55, 4, 4, 900), at: index * 380 },
      figure("footprints", place, 0.75, 2400, { at: index * 380, stands: "ground", tint: "core" }),
      burst(place, "inward", 30, 1, { at: index * 380, lasts: 700, pull: 0, size: 0.04, tint: "core" }),
    ]),
    { kind: "veil", from: "impact", at: 250, lasts: 1100 },
  ], "step"),
  "grasping-vine": conjure(FOREST, [say("blade-swing", "source", 0.7), say("step-grass", "center", 0.7, { at: 250 })], [
    { kind: "beam", from: "impact", at: 0, lasts: 1100, path: "vine", along: "targets", width: 0.2, branches: 2 },
    figure("hook", "center", 0.6, 1300, { stands: "chest", motion: "swing", tint: "core" }),
    figure("spiral", "source", 0.5, 2000, { at: 900, stands: "chest", motion: "turn", tint: "body" }),
    toss("leaf", "center", "ball", 30, 3, 0.16, { lasts: 1400, pull: 4 }),
    leave("roots", "center", 1.8, 3600, 500),
  ]),
  hallow: conjure(HALLOWED, [say("heal-breath", "center", 0.7), say("weave-hold", "center", 0.6, { at: 500 })], [
    circle("sigil", "center", 3, 4, 2, 5000),
    { ...circle("sigil", "center", 1.8, 6, 2, 4500), at: 500 },
    ...Array.from({ length: 6 }, (_, index) => figure("flower", "center", 0.65, 4200 - index * 180, { at: 300 + index * 180, stands: "ground", shift: findRingShift(index, 6, 2.4), tint: "core" })),
    burst("center", "rise", 50, 1, { at: 600, lasts: 2800, pull: -0.4, size: 0.04, tint: "core" }),
    leave("light", "center", 3.2, 5000, 1700),
  ], "touch"),
  "hallucinatory-terrain": conjure(MIRAGE, [say("mist-in", "center", 0.7), say("weave-hum", "center", 0.5, { at: 700 })], [
    ...[-2.6, -1.3, 0, 1.3, 2.6].map((side, index) => figure("wave", "center", 0.65, 1500, { at: index * 200, stands: "floor", motion: "swing", shift: [side, 0], tint: "body" })),
    figure("mountain", "center", 1.2, 3000, { at: 900, stands: "floor", shift: [-1.1, 1.3], tint: "edge" }),
    figure("tree", "center", 0.9, 3000, { at: 1150, stands: "floor", shift: [1.3, 0.3], tint: "edge" }),
    puff("mist", "center", 2.8, 3400, 1100, { strength: 0.25, swirl: 0.2 }),
    leave("blown", "center", 2.8, 3200, 1100),
  ]),
  "holy-weapon": conjure(RADIANT, [say("arcane-gather", "source", 0.5, { from: "start" }), say("radiant-hit", "center", 0.8, { at: 800 })], [
    figure("sword", "center", 0.75, 3200, { stands: "chest", tint: "core" }),
    burst("center", "inward", 56, 1, { at: 150, lasts: 900, pull: 0, size: 0.05, tint: "core" }),
    figure("star", "center", 0.24, 2400, { at: 800, tint: "core" }),
    figure("glint", "center", 0.9, 2600, { at: 900 }),
    { ...lightUp("center", 2.8, 5, 700), at: 800 },
    { ...circle("wrap", "center", 0.45, 0, 2, 1200), at: 700 },
  ], "touch"),
  "leomunds-secret-chest": conjure(STRONGBOX, [say("door-open", "center", 0.6), say("door-close", "center", 0.8, { at: 1300 })], [
    figure("box", "center", 0.55, 3200, { tint: "core" }),
    figure("box", "center", 1.15, 3000, { at: 300, tint: "body" }),
    figure("lock", "center", 0.5, 2200, { at: 1300, motion: "close", tint: "core" }),
    { ...burst("center", "inward", 34, 1, { lasts: 800, pull: 0, size: 0.045 }), at: 1300 },
    leave("pool", "center", 1.4, 3400, 700),
  ], "touch"),
  "mordenkainens-private-sanctum": conjure(VELVET, [say("veil-fall", "center", 0.75), say("weave-hold", "center", 0.5, { at: 600 })], [
    ...([[-2.2, 0], [0, 2.2], [2.2, 0], [0, -2.2]] as const).map((shift, index) => figure("banner", "center", 1, 4400, { at: index * 180, stands: "floor", motion: "drop", shift, tint: "body" })),
    circle("sigil", "center", 2.6, 4, 1, 4600),
    puff("murk", "center", 2.6, 4400, 900, { strength: 0.75, swirl: 0.2 }),
    leave("pool", "center", 2.8, 4400, 900),
  ]),
  passwall: conjure(MASONRY, [say("step-gravel", "center", 0.8), say("heavy-thump", "center", 0.6, { at: 600 })], [
    ...[1.15, 0.85, 0.55].map((size, index) => figure("pane", "center", size, 3600 - index * 350, { at: index * 350, stands: "floor", shift: [0, index * 0.45, (1.15 - size) * 1.05], tint: index === 1 ? "body" : "core" })),
    ...[0, 350, 700].map((at) => toss("grain", "center", "ball", 22, 3, 0.13, { at, lasts: 900, pull: 10, tint: "edge" })),
    { kind: "crystals", from: "impact", at: 0, lasts: 2400, opensMs: 800, amount: 14, size: 0.55, meters: 1.5, matter: "stone", breaks: true },
    leave("dust", "center", 2, 3600, 600),
  ]),
  "spirit-of-death": conjure(REAPER, [say("spirits-rise", "center", 0.75), say("blade-swing", "center", 0.7, { at: 1100 })], [
    puff("murk", "center", 1.2, 4200, 900, { strength: 0.6, swirl: 2.4 }),
    burst("center", "inward", 60, 1, { lasts: 1500, pull: 0, size: 0.1, tint: "edge" }),
    figure("person", "center", 1, 3500, { at: 500, stands: "floor", tint: "core" }),
    figure("skull", "center", 0.45, 3400, { at: 700, stands: "overhead", tint: "core" }),
    figure("sword", "center", 1.3, 3200, { at: 950, stands: "floor", shift: [1.35, 0], tint: "core" }),
    figure("moon", "center", 0.7, 3200, { at: 1100, stands: "floor", shift: [0.95, 0, 1.75], tint: "core" }),
    leave("pool", "center", 1.5, 4200, 900),
  ], "summon"),
  "stone-shape": conjure(MASONRY, [say("step-stone", "center", 0.8), say("blunt-hit", "center", 0.6, { at: 700 })], [
    figure("hand", "center", 1.25, 2200),
    ...[-0.75, -0.25, 0.25, 0.75].map((side, index) => figure("spiral", "center", 0.2, 3200, { at: 350 + index * 120, stands: "ground", shift: [side, -0.85], tint: "core" })),
    figure("bricks", "center", 0.7, 1600, { at: 200, stands: "floor", tint: "body" }),
    figure("arch", "center", 0.9, 2200, { at: 1700, stands: "floor", tint: "core" }),
    toss("grain", "center", "inward", 50, 1, 0.1, { lasts: 1400, pull: 3, tint: "body" }),
    toss("grain", "center", "rise", 34, 3, 0.1, { at: 700, lasts: 1000, pull: 9, tint: "core" }),
    leave("cracks", "center", 1.4, 3600, 800),
  ], "touch"),
  "swift-quiver": conjure(QUIVER, [say("arrow-loose", "center", 0.7), say("arrow-loose", "center", 0.6, { at: 350 }), say("arrow-loose", "center", 0.5, { at: 700 })], [
    figure("bow", "center", 0.55, 3200, { stands: "chest", shift: [-0.75, 0], tint: "body" }),
    ...[0, 1, 2].map((index) => figure("arrow", "center", 0.42, 2900 - index * 250, { at: index * 350, stands: "chest", shift: [0.4 + index * 0.42, index * 0.2], tint: "core" })),
    ...[0, 1, 2].map((index) => toss("feather", "center", "fan", 9, 2.6, 0.12, { at: index * 350, lasts: 900, tint: "core" })),
    circle("wrap", "center", 0.45, 0, 2, 1400),
  ], "touch"),
  "teleportation-circle": conjure(CHALK, [say("step-gravel", "center", 0.6), say("weave-hum", "center", 0.5, { at: 500 }), say("arcane-hit", "center", 0.8, { at: 1600 })], [
    ...(["star", "key", "compass", "spiral", "moon", "eye", "arrow", "knot"] as const).map((name, index) => figure(name === "eye" ? "gem" : name, "center", 0.34, 4200 - index * 180, { at: index * 180, stands: "ground", shift: findRingShift(index, 8, 1.9), tint: "core" })),
    { ...circle("sigil", "center", 2.5, 0, 0, 3000), at: 1500 },
    { ...circle("sigil", "center", 1.3, 3, 2, 3000), at: 1600 },
    { ...leave("light", "center", 2.6, 2800, 500), at: 1600 },
    { ...lightUp("center", 2.8, 7, 600), at: 1600 },
    { ...burst("center", "rise", 60, 2, { lasts: 1400, pull: -0.5, size: 0.045, tint: "core" }), at: 1600 },
  ]),
};
