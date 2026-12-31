import type { EffectPresentation, EffectStep, FigureStep } from "../effect-steps";
import { burst, cast, circle, figure, gather, leave, lightUp, onHit, paint, present, puff, say, speak, toss, drape, grow, prop, react } from "../presentation-parts";

const HADAR = paint("#b497e0", "#3a2752", "#1a0f28", "#06030a");
const VITALITY = paint("#f2ffd9", "#a9e08a", "#4f9a58", "#1f3320");
const CRUSADE = paint("#fffdf0", "#ffe9a8", "#d9a94a", "#5a4620");
const TREMOR = paint("#e8dcc4", "#a8906a", "#6b563c", "#2c241a");
const HUT = paint("#f4fbff", "#bcd6e8", "#6f93b0", "#22303c");
const TRACKS = paint("#f0ead8", "#bfb89a", "#6f7d5d", "#2a2a1c");
const LEAVES = paint("#e9ffc2", "#8ccf55", "#3f7d2c", "#1d2a12");
const SWORDS = paint("#ffffff", "#c9d2dc", "#76808c", "#23272d");
const VANISH = paint("#f3f0ff", "#9d93d8", "#55498f", "#1c1830");
const CLAP = paint("#ffffff", "#d4dde0", "#8a9aa0", "#2a3236");
const SNAKES = paint("#eaff9a", "#93c23f", "#4c7324", "#1d2a10");
const WARDING = paint("#f4fbff", "#a9c98a", "#6d8894", "#2a363c");
const CISTERN = paint("#effbff", "#6cc7f0", "#2f7fc4", "#173049");
const UPHEAVAL = paint("#f0dcb8", "#b0875a", "#6e5030", "#2a1e12");
const GROWTH = paint("#f6ffd0", "#a8d84a", "#4f8a2a", "#14240c");
const PURIFY = paint("#fff6d2", "#b9a35a", "#8a7a30", "#3a3318");
const FIREWORKS = paint("#fff0c2", "#ff8f2a", "#e0348a", "#6a5a52");
const SNOW = paint("#ffffff", "#dcefff", "#8fbfe8", "#5d7c90");
const CYCLE = paint("#d8ffb0", "#e47fb0", "#a8702a", "#4a3426");

type Shift = readonly [number, number];
const listRingShifts = (count: number, radius: number, start = 0): readonly Shift[] => Array.from({ length: count }, (_, index) => {
  const turn = start + (index / count) * Math.PI * 2;
  return [Math.cos(turn) * radius, Math.sin(turn) * radius];
});
/// Ширина кожної наступної оболонки стиснутого повітря, що розривається від долонь.
const SHOCK_SHELLS = [2, 3.6, 5.2];
/// Момент, кількість, зріст і радіус кожного кільця пагонів.
const GROWTH_RINGS = [[0, 10, 1.8, 1.3], [450, 16, 2.3, 2.9], [900, 24, 2.8, 4.8]] as const;
const drawRingOfFigures = (form: FigureStep["form"], shifts: readonly Shift[], size: number, lasts: number, more: Partial<FigureStep>): EffectStep[] =>
  shifts.map((shift) => figure(form, "center", size, lasts, { ...more, shift }));

export const HERO_AURAS_AND_BLASTS_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "arms-of-hadar": present("burst", HADAR, [
    gather(0.2, 16),
    { kind: "strands", from: "impact", at: 0, lasts: 2400, place: "center", form: "vines", amount: 26, width: 0.16 },
    leave("roots", "center", null, 2600, 250),
    toss("shard", "center", "rise", 60, 5, 0.14, { opensMs: 260, lasts: 900, pull: 9, tint: "edge" }),
    onHit(puff("murk", "targets", 0.7, 1300, 160, { strength: 0.8 })),
  ], [say("necrotic-hit", "center", 0.8), say("weave-cut", "source", 0.5)]),
  "aura-of-vitality": present("aura", VITALITY, [
    figure("heart", "source", 0.6, 2800, { tint: "core" }),
    ...[150, 750, 1350].flatMap((at): EffectStep[] => [
      { ...circle("sigil", "source", 1.1, 0, 0, 550), at },
      { kind: "beam", from: "impact", at, lasts: 420, path: "woven", along: "targets", width: 0.05, branches: 0 },
      figure("heart", "targets", 0.34, 1000, { at: at + 250, stands: "chest", tint: "body" }),
    ]),
    burst("source", "ball", 30, 3, { at: 150, pull: 0, tint: "core" }),
    leave("light", "center", null, 2600, 700),
  ], [say("heal-breath", "source", 0.6), say("heal-breath", "targets", 0.45, { at: 700 })]),
  "crusaders-mantle": present("aura", CRUSADE, [
    gather(0.16, 14),
    ...(["source", "targets"] as const).map((place, index) => figure("banner", place, 0.75, 3200, { at: index * 250, stands: "chest", motion: "swing", shift: [0.4, 1], tint: "body" })),
    circle("sigil", "center", 2.2, 4, 2, 2600),
    burst("center", "rise", 60, 1.1, { opensMs: 700, lasts: 1900, pull: -0.3, tint: "core" }),
    leave("light", "center", null, 3000, 900),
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
    ...([[-0.55, -0.3], [-1.1, -1], [-1.7, -1.7]] as const).map((shift, index) => figure("footprints", "source", 0.58, 2900 - index * 300, { at: index * 260, stands: "ground", motion: "shatter", shift, tint: "core" })),
    figure("footprints", "targets", 0.5, 2600, { at: 500, stands: "ground", motion: "shatter", shift: [-0.5, -0.6], tint: "core" }),
    puff("murk", "center", 2.4, 2800, 1100, { at: 500, strength: 0.3, swirl: 0.3 }),
    toss("grain", "center", "swirl", 60, 0.4, 0.06, { at: 400, lasts: 2600, pull: 0.5, tint: "body" }),
    leave("blown", "center", 2.6, 3200, 900),
  ], [say("step-gravel", "source", 0.55), say("mist-in", "center", 0.5, { at: 600 })]),
  "speak-with-plants": speak(LEAVES, 4, [cast("weave-hum", 0.5), say("step-grass", "center", 0.6, { at: 400 })], [
    toss("leaf", "source", "inward", 34, 2.2, 0.15, { lasts: 1800, pull: 0, tint: "body" }),
    toss("leaf", "center", "swirl", 40, 0.5, 0.14, { at: 500, lasts: 2600, pull: -0.1, tint: "edge" }),
    ...drawRingOfFigures("sprout", listRingShifts(5, 1.7, 0.3), 0.45, 2800, { at: 300, stands: "floor", motion: "swing" }),
    leave("roots", "center", 3.2, 3200, 900),
  ]),
  "sword-burst": present("burst", SWORDS, [
    gather(0.15, 12),
    ...drawRingOfFigures("sword", listRingShifts(6, 1.25), 0.45, 1900, { stands: "chest", motion: "rise" }),
    figure("rays", "center", 1.55, 900, { at: 150, tint: "core" }),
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
    ...drawRingOfFigures("serpent", listRingShifts(5, 2.3, 0.6), 0.55, 4200, { stands: "floor", motion: "swing", tint: "core" }),
    puff("mist", "center", null, 3800, 900, { strength: 0.4, swirl: 2.6 }),
    circle("sigil", "center", 2.9, 0, 2, 3600),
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
    figure("cup", "center", 0.8, 4200, { stands: "floor", motion: "rise", tint: "core" }),
    ...[150, 450, 750].map((at, index) => figure("drop", "center", 0.4, 1700, { at, motion: "drop", shift: [(index - 1) * 0.3, 0] })),
    burst("center", "inward", 50, 1.6, { lasts: 1300, pull: 0, size: 0.04 }),
    puff("mist", "center", 1.1, 2200, 800, { at: 1400, strength: 0.5, swirl: 0.8 }),
    toss("grain", "center", "rise", 36, 1.2, 0.07, { at: 1400, lasts: 2000, pull: -1.2, tint: "body" }),
    leave("pool", "center", 1.4, 4200, 900),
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
    figure("cup", "center", 0.65, 4200, { stands: "floor", shift: [-0.75, 0], tint: "core" }),
    figure("bread", "center", 0.65, 4200, { stands: "floor", shift: [0.75, 0], tint: "core" }),
    puff("mist", "center", 1.2, 1700, 300, { at: 200, strength: 0.8, swirl: 2 }),
    toss("grain", "center", "rise", 50, 1.3, 0.12, { at: 300, lasts: 2200, pull: -1.2, tint: "edge" }),
    { ...leave("light", "center", null, 2200, 500), at: 1600 },
    figure("star", "center", 0.45, 2200, { at: 1700, motion: "turn", tint: "core" }),
    burst("center", "rise", 40, 1.4, { at: 1700, lasts: 1500, pull: -0.6, size: 0.04, tint: "core" }),
  ], [say("mist-out", "center", 0.5, { at: 300 }), say("heal-breath", "center", 0.55, { at: 1600 })], 240),
  pyrotechnics: present("burst", FIREWORKS, [
    gather(0.2, 16),
    figure("rays", "center", 1.8, 1100, { tint: "body" }),
    puff("blaze", "center", 1, 900, 140, { strength: 0.9 }),
    burst("center", "rise", 70, 11, { lasts: 1500, pull: 9, size: 0.05, tint: "core" }),
    burst("center", "ball", 70, 8, { at: 200, lasts: 1100, pull: 4, size: 0.045, tint: "edge" }),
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
    figure("sprout", "center", 0.6, 3800, { stands: "floor", motion: "rise", tint: "core" }),
    ...([[-1.5, -0.3], [-0.9, 0.9], [-1, -1.3]] as const).map((shift, index) => figure("flower", "center", 0.62, 3400, { at: 250 + index * 200, stands: "floor", motion: "rise", shift, tint: "body" })),
    ...([[1.5, -0.3], [0.9, 0.9], [1, -1.3]] as const).map((shift, index) => figure("flower", "center", 0.62, 2800, { at: 250 + index * 200, stands: "floor", motion: "shatter", shift, tint: "edge" })),
    toss("petal", "center", "rise", 30, 1.4, 0.11, { at: 700, lasts: 2000, pull: -0.3, tint: "body" }),
    toss("leaf", "center", "swirl", 30, 0.6, 0.11, { at: 900, lasts: 2200, pull: 0.8, tint: "dark" }),
  ], [say("heal-breath", "center", 0.55), say("necrotic-hit", "center", 0.45, { at: 900 })]),
};
