import type { EffectPresentation, EffectStep } from "../effect-steps";
import { burst, cast, circle, gather, leave, lightUp, onHit, paint, present, puff, say, toss, drape, grow, prop, react, thread, wind, summon, pour, lick, overgrow, figure, limb } from "../presentation-parts";

const VITALITY = paint("#f2ffd9", "#a9e08a", "#4f9a58", "#1f3320");
const CRUSADE = paint("#fffdf0", "#ffe9a8", "#d9a94a", "#5a4620");
const TREMOR = paint("#e8dcc4", "#a8906a", "#6b563c", "#2c241a");
const HUT = paint("#f4fbff", "#bcd6e8", "#6f93b0", "#22303c");
const TRACKS = paint("#c9d1b4", "#7f8c68", "#56664a", "#232b1c");
const LEAVES = paint("#d5e6a8", "#6f9440", "#3f6b2c", "#1d2a12");
const SWORDS = paint("#ffffff", "#c9d2dc", "#76808c", "#23272d");
const VANISH = paint("#f3f0ff", "#9d93d8", "#55498f", "#1c1830");
const CLAP = paint("#ffffff", "#d4dde0", "#8a9aa0", "#2a3236");
const SNAKES = paint("#d6e88a", "#5f7a2c", "#3a4f1c", "#161e0c");
const WARDING = paint("#f4fbff", "#a9c98a", "#6d8894", "#2a363c");
const CISTERN = paint("#effbff", "#6cc7f0", "#2f7fc4", "#173049");
const UPHEAVAL = paint("#f0dcb8", "#b0875a", "#6e5030", "#2a1e12");
const GROWTH = paint("#dce8b0", "#64802f", "#34501f", "#101c0a");
const PURIFY = paint("#fff6d2", "#b9a35a", "#8a7a30", "#3a3318");
const FIREWORKS = paint("#fff0c2", "#ff8f2a", "#e0348a", "#6a5a52");
const SNOW = paint("#ffffff", "#dcefff", "#8fbfe8", "#5d7c90");
const CYCLE = paint("#d8ffb0", "#77803c", "#a8702a", "#4a3426");

/// Ширина кожної наступної оболонки стиснутого повітря, що розривається від долонь.
const SHOCK_SHELLS = [2, 3.6, 5.2];
/// Момент, кількість, зріст і радіус кожного кільця пагонів.
const GROWTH_RINGS = [[0, 10, 1.8, 1.3], [450, 16, 2.3, 2.9], [900, 24, 2.8, 4.8]] as const;

/// Мить, довжина, кількість, радіус і висота: леза розлітаються трьома нерівними ярусами.
const BLADES = [[0, 0.8, 3, 1.35, 0.1], [80, 0.55, 4, 0.95, -0.3], [160, 1.05, 2, 1.75, 0.45]] as const;
/// Мить, зсув убік і вперед, поворот і висота кожної змії.
const SERPENTS = [[0, 2.1, 0.6, 2.6, 0.9], [250, -1.7, 1.5, -2.2, 0.7], [500, -1.2, -1.9, -0.5, 1], [750, 1.4, -1.6, 0.9, 0.6]] as const;
/// Посуд і їжа перед заклиначем: форма, матерія, розмір, радіус і кут.
const MEAL = [["jug", "metal", 0.7, 1, -1.2], ["jug", "stone", 0.55, 1, 0.9], ["jug", "wood", 0.45, 0.7, 0.15]] as const;

export const HERO_AURAS_AND_BLASTS_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "arms-of-hadar": present("burst", paint("#a5a3b4", "#34323f", "#1b1a22", "#050507"), [
    gather(0.2, 16),
    ...[0, 1, 2, 3, 4].map((index) => limb("tentacles", "smoke", "center", 1.9, 2500, { at: index * 40, opensMs: 420, aside: Math.sin(index * 1.257) * 1.25, ahead: Math.cos(index * 1.257) * 1.25, turn: index * 1.257, glow: 0.5 })),
    leave("slick", "center", null, 2600, 250), leave("roots", "center", null, 2600, 250), toss("shard", "center", "rise", 60, 5, 0.14, { opensMs: 260, lasts: 900, pull: 9, tint: "edge" }),
    onHit(puff("murk", "targets", 0.7, 1300, 160, { strength: 0.8 })), onHit(thread("net", "targets", 4, 0.05, 1700, { at: 300, motion: "tighten", opensMs: 350, glow: 0.1 })),
  ], [say("necrotic-hit", "center", 0.8), say("weave-cut", "source", 0.5)]),
  "aura-of-vitality": present("aura", VITALITY, [
    ...[150, 850, 1550].flatMap((at): EffectStep[] => [
      lightUp("source", 1.4, 2.5, 380, { at }),
      burst("source", "ball", 14, 0.9, { at, lasts: 450, pull: 0, size: 0.05, tint: "core" }),
      thread("hand", "targets", 1, 0.035, 750, { at: at + 150, sag: 0.16, opensMs: 450, pulse: 1, glow: 0.8 }),
      onHit(lightUp("targets", 1.4, 2.5, 500, { at: at + 600 })),
    ]),
    toss("leaf", "source", "swirl", 13, 0.7, 0.09, { lasts: 2600, pull: -0.5, tint: "body" }),
    leave("light", "center", null, 2600, 700),
  ], [say("heal-breath", "source", 0.6), say("heal-breath", "targets", 0.45, { at: 700 })]),
  "crusaders-mantle": present("aura", CRUSADE, [
    wind("front", "source", 3, 5.5, 0.35, 1300, { to: 1, tint: "edge", opensMs: 800 }),
    drape("cloth", "upright", "targets", 1.1, 1.3, 1200, { at: 600, motion: "sweep", bend: 3.4, opacity: 0.45, tint: "edge", trim: "dark" }),
    ...(["source", "targets"] as const).map((place, index): EffectStep =>
      overgrow("whole", "weapon", 1, 4000 - index * 300, { at: 250 + index * 300, place, course: "up", glow: 1, opensMs: 900, matter: "metal" })),
    ...[800, 2100].map((at) => figure("glint", "targets", 0.46, 2000, { at, shift: [0.27, 0.22, -0.05], tint: "body" })),
  ], [say("radiant-hit", "source", 0.55), say("veil-fall", "center", 0.6, { at: 250 })]),
  "earth-tremor": present("burst", TREMOR, [
    gather(0.16, 12),
    leave("ring", "center", null, 900, 320),
    { ...leave("ring", "center", null, 900, 320), at: 330 },
    { kind: "crystals", from: "impact", at: 0, lasts: 1500, opensMs: 300, amount: 30, size: 0.45, matter: "stone" },
    toss("grain", "center", "rise", 45, 3.4, 0.21, { lasts: 900, pull: 12, tint: "edge" }),
    toss("grain", "center", "rise", 45, 3.2, 0.17, { at: 420, lasts: 900, pull: 12, tint: "edge" }),
    { kind: "crack", from: "impact", at: 0, lasts: 2800, course: "outward", ways: 5, meters: 2.6, width: 0.9, ember: 0 },
  ], [say("heavy-thump", "center", 0.85), say("step-gravel", "center", 0.7, { at: 330 })]),
  "leomunds-tiny-hut": present("zone", HUT, [
    gather(0.16, 14),
    { kind: "facet", from: "impact", at: 0, lasts: 4600, size: 2.4, isWhole: true },
    circle("sigil", "center", 2.6, 6, 1, 4200),
    leave("light", "center", 2.7, 4200, 900),
  ], [say("weave-hold", "center", 0.6), say("shield-glass", "center", 0.5, { at: 700 })], 240),
  "pass-without-trace": present("aura", TRACKS, [
    drape("cloth", "upright", "targets", 1.5, 2.1, 2400, { at: 500, motion: "sweep", bend: 3.4, opacity: 0.5, tint: "edge", trim: "dark" }),
    onHit(puff("mist", "targets", 1.6, 2600, 700, { at: 400, strength: 0.6, swirl: 0.4 })),
    onHit(puff("murk", "targets", 1.2, 2300, 600, { at: 700, strength: 0.35, swirl: -0.4 })),
    onHit(toss("leaf", "targets", "swirl", 9, 0.7, 0.09, { at: 600, lasts: 2100, pull: 0.2, tint: "edge" })),
    overgrow("whole", "body", 0.9, 3300, { place: "source", course: "up", glow: 0, opensMs: 8000, matter: "skin" }),
    onHit(overgrow("whole", "body", 0.9, 2800, { at: 500, course: "up", glow: 0, opensMs: 7000, matter: "skin" })),
    ...([[0.2, -0.55, 3400], [0.45, -1.1, 2600], [0.7, -1.65, 1800]] as const).flatMap(([side, ahead, lasts]): EffectStep[] => [
      figure("footprints", "source", 0.28, lasts, { at: 200, stands: "ground", shift: [side, ahead], tint: "dark" }),
      onHit(figure("footprints", "targets", 0.28, lasts, { at: 500, stands: "ground", shift: [side, -ahead], tint: "dark" })),
    ]),
    wind("front", "source", 2, 3.2, 0.4, 2600, { at: 700, to: 1, tint: "body", opensMs: 900 }),
  ], [say("step-gravel", "source", 0.55), say("mist-in", "center", 0.5, { at: 600 })]),
  "speak-with-plants": present("voice", LEAVES, [
    toss("leaf", "source", "inward", 34, 2.2, 0.15, { lasts: 1800, pull: 0, tint: "body" }),
    toss("leaf", "center", "swirl", 40, 0.5, 0.14, { at: 500, lasts: 2600, pull: -0.1, tint: "edge" }),
    grow("shoot", "center", 18, 1.2, 2.4, 3400, { at: 300, sown: "patch", opensMs: 1200, glow: 0.15 }),
    grow("flower", "center", 7, 0.8, 1.5, 2600, { at: 1100, sown: "patch", opensMs: 800, glow: 0.25 }),
    leave("roots", "center", 3.2, 3200, 900),
  ], [cast("weave-hum", 0.5), say("step-grass", "center", 0.6, { at: 400 })]),
  "sword-burst": present("burst", SWORDS, [
    gather(0.15, 12),
    ...BLADES.map(([at, size, count, radius, lift]) => prop("sword", "metal", "center", "body", size, 1600, { at, count, radius, lift, points: "out", motion: "spread", turns: 0.3, ends: "break", tint: "body", trim: "core", glow: 0.35, opensMs: 450 })),
    wind("front", "center", 1, 2, 0.24, 900, { at: 100, to: 1.1, tint: "core", opensMs: 400 }),
    leave("ring", "center", null, 700, 260),
    onHit({ kind: "slash", from: "impact", at: 120, lasts: 450, form: "thrust", size: 0.6 }),
  ], [say("blade-swing", "source", 0.8), say("blade-hit", "targets", 0.6, { when: "hit" })]),
  "thunder-step": present("burst", VANISH, [
    puff("mist", "center", 1.1, 1400, 120, { strength: 0.8, swirl: -2.5 }),
    circle("sigil", "center", 1.3, 0, 3, 1500),
    leave("ring", "center", null, 900, 300),
    { ...leave("ring", "center", 2.4, 700, 240), at: 260 },
    burst("center", "ball", 80, 12, { lasts: 650, pull: 0.5, size: 0.034, tint: "core" }),
    toss("grain", "center", "ball", 30, 7, 0.1, { lasts: 1000, pull: 10, tint: "dark" }),
    lightUp("center", 3, 8, 300),
  ], [say("mist-out", "center", 0.5), say("thunder-hit", "center", 0.9, { at: 60 }), say("heavy-thump", "center", 0.6, { at: 90 })]),
  thunderclap: present("burst", CLAP, [
    gather(0.3, 22, 500),
    prop("orb", "glass", "hand", "palm", 0.34, 900, { from: "start", motion: "close", opensMs: 500, ends: "break", tint: "core" }),
    { ...circle("palm", "hand", 0.3, 0, 3, 700), from: "start" },
    ...SHOCK_SHELLS.map((width, index) => drape("murk", "dome", "source", width, width * 0.25, 300, { at: index * 110, tint: "body", trim: "core", opacity: 0.35 })),
    leave("cracks", "source", 2.8, 1800, 200),
    burst("center", "ball", 90, 10, { lasts: 550, pull: 0, size: 0.032, tint: "core" }),
    toss("shard", "source", "ball", 45, 8, 0.18, { lasts: 700, pull: 3, tint: "core" }),
    toss("grain", "source", "fan", 50, 4, 0.1, { at: 30, lasts: 1100, pull: 9, tint: "edge" }),
    puff("mist", "center", null, 700, 200, { strength: 0.35, swirl: 0 }),
    lightUp("source", 3, 7, 260),
    react("flinch", 0.8, 300, { at: 30 }),
  ], [say("thunder-hit", "source", 0.9)], 520),
  "venomous-aura": present("aura", SNAKES, [
    gather(0.16, 14),
    ...SERPENTS.map(([at, aside, ahead, turn, tall]) => summon("snake", "hide", "center", tall * 1.6, 3800, { at, aside, ahead, turn, opensMs: 900, glow: 0 })),
    puff("mist", "center", null, 3800, 900, { strength: 0.3, swirl: 2.6 }),
    burst("center", "swirl", 60, 1.6, { lasts: 3000, pull: 0.3, tint: "body" }),
  ], [say("acid-hit", "center", 0.5), say("mist-out", "center", 0.5, { at: 300 })]),
  "warding-wind": present("aura", WARDING, [
    gather(0.16, 14),
    { kind: "vortex", from: "impact", at: 0, lasts: 3200, place: "source", turn: 1 },
    toss("leaf", "source", "swirl", 45, 3.4, 0.14, { lasts: 3400, pull: 0, tint: "body" }),
    toss("leaf", "source", "swirl", 25, 2.6, 0.12, { at: 600, lasts: 3000, pull: -0.3, tint: "edge" }),
    circle("wrap", "source", 0.85, 0, 3, 3000),
    leave("blown", "center", null, 2800, 700),
  ], [say("mist-out", "source", 0.55), say("blade-swing", "source", 0.45, { at: 350 })]),
  "create-or-destroy-water": present("zone", CISTERN, [
    gather(0.16, 14),
    prop("jug", "metal", "center", "ground", 1.7, 4400, { motion: "open", tint: "core", trim: "edge", opensMs: 500 }),
    pour("stream", "center", 1, 0.3, 2400, { at: 400, opensMs: 600, clear: 0.25, foam: 0.5, glow: 0.25 }),
    ...[1000, 1450, 1900].map((at) => pour("crown", "center", 5, 0.32, 800, { at, radius: 0.5, clear: 0.3, foam: 0.6 })),
    puff("mist", "center", 1.1, 2400, 800, { at: 1900, strength: 0.4, swirl: 0.8 }),
    toss("grain", "center", "rise", 36, 1.2, 0.05, { at: 2200, lasts: 1800, pull: -1.2, tint: "body" }),
    leave("pool", "center", 2, 4200, 900),
  ], [say("step-puddle", "center", 0.7, { at: 200 }), say("mist-out", "center", 0.45, { at: 1400 })], 240),
  "erupting-earth": present("burst", UPHEAVAL, [
    gather(0.2, 16),
    { kind: "crystals", from: "impact", at: 0, lasts: 2800, opensMs: 350, amount: 28, size: 1.25, matter: "stone" },
    toss("grain", "center", "rise", 90, 4.5, 0.14, { at: 150, lasts: 1500, pull: 9, tint: "body" }),
    toss("grain", "center", "rise", 50, 3, 0.1, { at: 650, lasts: 1700, pull: 9, tint: "edge" }),
    puff("murk", "center", 2.4, 2200, 600, { at: 200, strength: 0.25 }),
    leave("cracks", "center", null, 3200, 350),
  ], [say("heavy-thump", "center", 0.9), say("blunt-hit", "center", 0.7, { at: 450 })]),
  "plant-growth": present("zone", GROWTH, [
    gather(0.16, 14),
    ...GROWTH_RINGS.map(([at, amount, size, radius]) => grow("shoot", "center", amount, size, radius, 5200 - at, { at, opensMs: 800, glow: 0.35 })),
    ...GROWTH_RINGS.map(([at, , , radius]) => toss("grain", "center", "rise", 26, radius, 0.09, { at, lasts: 900, pull: 9, tint: "dark" })),
    { kind: "strands", from: "impact", at: 200, lasts: 5200, place: "center", form: "vines", amount: 18, width: 0.06 },
    toss("leaf", "center", "swirl", 70, 1.4, 0.17, { at: 300, lasts: 3400, pull: -0.2, tint: "body" }),
    leave("roots", "center", null, 5200, 1400),
  ], [say("weave-hum", "center", 0.55), say("step-grass", "center", 0.7, { at: 450 }), say("step-grass", "center", 0.6, { at: 900 })], 240),
  "purify-food-and-drink": present("zone", PURIFY, [
    ...MEAL.map(([form, matter, size, radius, turn]) => prop(form, matter, "center", "ground", size, 4200, { radius, turn, motion: "open", tint: "body", trim: "edge", opensMs: 400 })),
    puff("murk", "center", 1.1, 1900, 300, { at: 200, strength: 0.3, swirl: 2 }),
    toss("grain", "center", "rise", 60, 1.3, 0.09, { at: 500, lasts: 2000, pull: -1.2, tint: "dark" }),
    { ...leave("light", "center", null, 2200, 500), at: 1600 },
    burst("center", "rise", 40, 1.4, { at: 1700, lasts: 1500, pull: -0.6, size: 0.04, tint: "core" }),
  ], [say("mist-out", "center", 0.5, { at: 300 }), say("heal-breath", "center", 0.55, { at: 1600 })], 240),
  pyrotechnics: present("burst", FIREWORKS, [
    gather(0.2, 16),
    lick("bright", "center", 20, 0.75, 0.7, 900),
    puff("blaze", "center", 1, 900, 140, { strength: 0.9 }),
    burst("center", "rise", 70, 11, { lasts: 1500, pull: 9, size: 0.05, tint: "core" }),
    burst("center", "ball", 70, 8, { at: 200, lasts: 1100, pull: 4, size: 0.045, tint: "edge" }),
    burst("center", "rise", 60, 8, { at: 550, lasts: 1500, pull: 8, size: 0.045, tint: "body" }),
    puff("murk", "center", 2, 2800, 700, { at: 800, strength: 0.7, swirl: 1 }),
    lightUp("center", 3, 7, 500),
  ], [say("fire-burst", "center", 0.8), say("fire-embers", "center", 0.6, { at: 350 })]),
  "snillocs-snowball-swarm": present("burst", SNOW, [
    gather(0.2, 16),
    toss("grain", "center", "inward", 45, 5, 0.22, { lasts: 900, pull: 0, tint: "core" }),
    toss("grain", "center", "inward", 35, 5, 0.18, { at: 280, lasts: 900, pull: 0, tint: "body" }),
    puff("frost", "center", 1.3, 1200, 160, { at: 720, strength: 0.6 }),
    burst("center", "ball", 60, 6, { at: 720, pull: 5, size: 0.04, tint: "core" }),
    { ...leave("frost", "center", null, 2800, 350), at: 720 },
  ], [say("ice-settle", "center", 0.5), say("frost-blast", "center", 0.85, { at: 720 })]),
  "wither-and-bloom": present("burst", CYCLE, [
    gather(0.16, 14),
    leave("cracks", "center", 3, 4200, 600),
    grow("shoot", "center", 22, 1, 2.4, 3800, { sown: "patch", opensMs: 700, glow: 0 }),
    puff("murk", "center", 1.8, 2400, 900, { at: 700, strength: 0.15, swirl: 0.6 }),
    toss("leaf", "center", "swirl", 60, 0.6, 0.12, { at: 800, lasts: 2400, pull: 1.4, tint: "dark" }),
    onHit(grow("flower", "targets", 10, 0.7, 0.8, 3000, { at: 800, sown: "patch", opensMs: 900, glow: 0.35 })),
  ], [say("heal-breath", "center", 0.55), say("necrotic-hit", "center", 0.45, { at: 900 })]),
};
