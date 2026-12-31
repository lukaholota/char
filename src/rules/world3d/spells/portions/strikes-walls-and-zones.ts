import { burst, buildFan, buildShot, buildZone, fly, leave, lightUp, onHit, paint, puff, say, toss, prop, react, wind, drape, overgrow, fume } from "../presentation-parts";
import type { EffectPresentation } from "../effect-steps";

const SAND = paint("#f1dcae", "#c99a4e", "#8a6430", "#4a3616");
const WATER = paint("#e9f8ff", "#2f9bd6", "#17628f", "#0c2a40");
const GALE = paint("#f4fbff", "#9fd0e8", "#7f9c33", "#8a6a2a");
const BARRAGE = paint("#dce2ea", "#7c8898", "#4c5666", "#1a212c");
const KNIVES = paint("#f4f8ff", "#9fb0c4", "#5b6b80", "#1a212c");
const PATTERN = paint("#e0a020", "#b01458", "#0c7482", "#342498");
const SLEET = paint("#f2fbff", "#a8cde6", "#5f93bd", "#3c556c");
const MUSTARD = paint("#c9c6a6", "#868a60", "#5a5c3e", "#2e2b20");
const VENOM = paint("#e4ffb0", "#4fd62c", "#1f7a1a", "#061004");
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
    ...([[0, "body", 1.9, 0.65], [Math.PI, "edge", 1.7, 0.5]] as const).map(([turn, tint, height, opacity], index) => drape("cloth", "upright", "center", 4.8, height, 4400 - index * 120, { at: index * 120, motion: "fall", radius: 0.14, turn, tint, trim: tint, opacity })),
    toss("grain", "center", "rise", 70, 3.5, 0.04, { at: 1600, lasts: 2400, pull: 9, tint: "core" }),
    puff("mist", "center", 1.6, 4400, 600, { strength: 0.4, swirl: 0.5 }),
    burst("center", "rise", 60, 6, { at: 200, lasts: 1600, pull: 9, size: 0.05, tint: "core" }),
    leave("slick", "center", 2.6, 4600, 600),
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
    ...(["body", "edge", "dark"] as const).flatMap((tint, index) => [0, 260].map((late) =>
      wind("rings", "center", 4, 1.3 - index * 0.15, 0.3, 3200 - late, { at: index * 120 + late, to: 0.4 + index * 0.25, turns: 0.2 + index * 0.05, tint, opensMs: 500 }))),
    ...([["body", 0.25, 1.55], ["edge", 0.75, 1.45], ["dark", 1.25, 1.35]] as const).map(([tint, rise, around], index) =>
      drape("cloth", "upright", "center", around * 1.7, 0.36, 3200 - index * 150, { at: index * 150, count: 3, bend: 1.7, rise, turn: index * 1.05, opacity: 0.95, tint, trim: "core" })),
    react("freeze", 1, 3000, { at: 500 }),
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
  "poison-needle": buildShot(VENOM, fly("straight", "shaft", 0.04, 280, 30), "arrow-loose", [
    onHit(prop("thorn", "metal", "targets", "chest", 1.1, 2400, { radius: 0.3, points: "in", opensMs: 120, ends: "break", tint: "core", trim: "edge", glow: 0.35 })),
    onHit({ kind: "slash", from: "impact", at: 0, lasts: 500, form: "thrust", size: 0.32 }),
    onHit(puff("murk", "targets", 0.22, 1400, 300, { at: 500, strength: 0.8, swirl: 0 })),
    onHit(overgrow("veins", "body", 0.22, 1950, { at: 250, course: "spots", glow: 0.5 })),
    onHit(toss("grain", "targets", "ball", 3, 0.7, 0.22, { lasts: 3400, pull: 0, tint: "dark" })),
    onHit(react("flinch", 0.6, 300)),
  ], [say("pierce-hit", "targets", 0.7, { when: "hit" })]),
  "starry-wisp": buildShot(WISP, fly("arc", "orb", 0.17, 620, 15, { maxMs: 700 }), "missile-note", [
    onHit(prop("star", "glass", "targets", "chest", 0.7, 3400, { motion: "swing", opensMs: 200, ends: "break", tint: "body", trim: "core", glow: 0.7 })),
    onHit(puff("glow", "targets", 0.7, 3000, 220, { strength: 0.45 })),
    onHit(burst("targets", "ball", 30, 3.4, { pull: 1, size: 0.024, tint: "core" })),
  ], [say("radiant-hit", "targets", 0.7, { when: "hit" })]),
};
