import { burst, buildFan, buildShot, buildZone, fly, leave, lightUp, onHit, paint, puff, say, toss, prop, react, wind, overgrow, fume, pour } from "../presentation-parts";
import type { EffectPresentation } from "../effect-steps";

const SAND = paint("#f1dcae", "#c99a4e", "#8a6430", "#4a3616");
const WATER = paint("#e4f3f6", "#2b7f9f", "#17566f", "#0b2836");
const GALE = paint("#f4fbff", "#9fd0e8", "#7f9c33", "#8a6a2a");
const BARRAGE = paint("#dce2ea", "#7c8898", "#4c5666", "#1a212c");
const KNIVES = paint("#f4f8ff", "#9fb0c4", "#5b6b80", "#1a212c");
const PATTERN = paint("#c0902c", "#96264e", "#1a6e74", "#43347e");
const SLEET = paint("#f2fbff", "#a8cde6", "#5f93bd", "#3c556c");
const MUSTARD = paint("#c9c6a6", "#868a60", "#5a5c3e", "#2e2b20");
const VENOM = paint("#e4ffb0", "#4fd62c", "#1f7a1a", "#061004");
const SLIVER = paint("#6f8f5c", "#2f5222", "#1e3a16", "#0e1c0a");
const WISP = paint("#ffffff", "#ffeea0", "#7fa6ff", "#1c2448");

export const STRIKES_WALLS_AND_ZONES_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "wall-of-sand": buildZone(SAND, "mist-out", [
    puff("murk", "center", 1.8, 4600, 600, { strength: 0.5, swirl: 1.2 }),
    toss("grain", "center", "rise", 70, 9, 0.2, { lasts: 2400, pull: 9, tint: "edge" }),
    toss("grain", "center", "rise", 70, 2, 0.16, { at: 300, lasts: 3400, pull: -2.5, tint: "body" }),
    toss("grain", "center", "rise", 60, 8, 0.18, { at: 1600, lasts: 2400, pull: 9, tint: "core" }),
    leave("blown", "center", 2.2, 4600, 600),
  ]),
  "wall-of-water": buildZone(WATER, "step-puddle", [
    pour("breaker", "center", 1, 2.4, 5000, { radius: 3.1, opensMs: 700, clear: 0.45, foam: 0.7 }),
    toss("grain", "center", "rise", 70, 3.5, 0.04, { at: 1600, lasts: 2400, pull: 9, tint: "core" }),
    puff("mist", "center", 1.6, 4400, 600, { strength: 0.15, swirl: 0.5 }),
    burst("center", "rise", 60, 6, { at: 200, lasts: 1600, pull: 9, size: 0.05, tint: "core" }),
    { ...leave("slick", "center", 2.6, 2600, 500), at: 3900 },
  ]),
  "wind-wall": buildZone(GALE, "blade-swing", [
    puff("mist", "center", 1.6, 4200, 500, { strength: 0.9, swirl: 2.4 }),
    toss("leaf", "center", "rise", 40, 8, 0.2, { lasts: 3600, pull: -0.5, tint: "edge" }),
    toss("leaf", "center", "fan", 34, 7, 0.18, { at: 800, lasts: 3200, pull: -0.3, tint: "dark" }),
    burst("center", "rise", 70, 10, { lasts: 1600, pull: -1.6, size: 0.035, tint: "core" }),
    burst("center", "rise", 50, 8, { at: 1100, lasts: 1600, pull: -1.6, size: 0.03, tint: "core" }),
    leave("blown", "center", 2, 4200, 500),
  ]),
  "conjure-barrage": buildFan(BARRAGE, [say("arrow-loose", "source", 0.8, { from: "start" }), say("pierce-hit", "center", 0.7, { at: 850 })], [
    prop("arrow", "wood", "hand", "palm", 1.2, 900, { from: "start", opensMs: 300, ends: "break", tint: "body", trim: "core", glow: 0.45 }),
    toss("blade", "center", "cone", 70, 14, 0.3, { at: 800, opensMs: 600, lasts: 1900, tint: "body" }),
    toss("shard", "center", "cone", 70, 14, 0.2, { at: 950, opensMs: 600, lasts: 1900 }),
    burst("center", "cone", 50, 14, { at: 800, opensMs: 550, lasts: 1200, size: 0.05, tint: "core" }),
    toss("blade", "center", "cone", 24, 12, 0.24, { at: 1700, opensMs: 500, lasts: 1400, tint: "edge" }),
    leave("blown", "center", null, 2600, 700),
    onHit({ kind: "slash", from: "impact", at: 1100, lasts: 500, form: "thrust", size: 0.7 }),
    burst("center", "inward", 60, 1, { at: 400, lasts: 3400, pull: 0, size: 0.09, tint: "edge" }),
  ]),
  "cloud-of-daggers": buildZone(KNIVES, "blade-swing", [
    wind("spiral", "center", 2, 1.05, 0.24, 3800, { to: 1, turns: 1.1, opensMs: 500, tint: "edge" }),
    prop("dagger", "metal", "center", "body", 0.84, 3600, { at: 200, count: 13, radius: 0.98, tall: 1.5, turns: 0.7, isCrossed: true, points: "along", motion: "spread", opensMs: 500, tint: "body", trim: "dark", ends: "break" }),
    prop("dagger", "metal", "center", "body", 0.62, 3200, { at: 500, count: 9, radius: 0.5, tall: 1.9, turns: -1, points: "along", motion: "spread", opensMs: 450, tint: "body", trim: "dark", ends: "break" }),
    burst("center", "swirl", 44, 3.2, { at: 300, lasts: 3300, pull: 0, size: 0.02, tint: "core" }), toss("grain", "center", "swirl", 26, 2.2, 0.05, { at: 500, lasts: 2400, pull: 1.5, tint: "dark" }),
    leave("dust", "center", 1.5, 4600, 600), lightUp("center", 2, 4, 700),
    onHit(burst("targets", "fan", 24, 4, { at: 500, lasts: 380, size: 0.018, tint: "core" })),
    react("flinch", 0.5, 300, { at: 500 }),
  ]),
  "hypnotic-pattern": buildZone(PATTERN, "weave-hum", [
    wind("silk", "targets", 4, 0.9, 0.3, 4200, { to: 0.8, turns: 0.22, tint: "body", opensMs: 900 }),
    wind("silk", "targets", 2, 1.15, 0.24, 4000, { at: 200, to: 0.6, turns: 0.2, tint: "edge", opensMs: 900 }),
    wind("silk", "center", 3, 1.3, 0.3, 4200, { to: 0.7, turns: 0.2, tint: "core", opensMs: 900 }),
    react("freeze", 1, 3200, { at: 800 }),
  ]),
  "sleet-storm": buildZone(SLEET, "frost-blast", [
    puff("pillar", "center", 1.8, 5400, 240, { from: "start", strength: 0.12, swirl: 0 }),
    ...[300, 1400, 2500, 3600].map((at) => toss("shard", "center", "swirl", 70, 0.2, 0.28, { at, lasts: 2000, pull: 4, tint: "core" })),
    leave("frost", "center", null, 6400, 1900),
  ]),
  "stinking-cloud": buildZone(MUSTARD, "acid-hit", [
    fume("center", null, 2.1, 5800, { form: "seethe", opensMs: 1500, strength: 1.1 }),
    react("shake", 0.35, 1200, { at: 1500 }),
  ]),
  "poison-needle": buildShot(SLIVER, [fly("straight", "shaft", 0.024, 160, 11, { minMs: 420 })], "arrow-loose", [
    onHit(prop("pointer", "metal", "targets", "body", 0.65, 3400, { points: "in", radius: 0.32, turn: -0.8, lift: 0.45, opensMs: 60, tint: "dark", trim: "core", glow: 0 })),
    onHit(react("flinch", 0.45, 300)),
    onHit(overgrow("veins", "body", 0.34, 3200, { at: 150, glow: 0, course: "down", opensMs: 1200 })),
    onHit(pour("runs", "targets", 2, 0.04, 2600, { at: 500, on: "body", clear: 0.1, opensMs: 1200 })),
    onHit(react("shake", 0.45, 1600, { at: 900 })),
  ], [say("pierce-hit", "targets", 0.7, { when: "hit" })]),
  "starry-wisp": buildShot(WISP, fly("arc", "orb", 0.17, 620, 15, { maxMs: 700 }), "missile-note", [
    onHit(prop("star", "glass", "targets", "chest", 0.7, 3400, { motion: "swing", opensMs: 200, ends: "break", tint: "body", trim: "core", glow: 0.7 })),
    onHit(puff("glow", "targets", 0.7, 3000, 220, { strength: 0.45 })),
    onHit(burst("targets", "ball", 30, 3.4, { pull: 1, size: 0.024, tint: "core" })),
  ], [say("radiant-hit", "targets", 0.7, { when: "hit" })]),
};
