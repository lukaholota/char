import type { EffectPresentation, EffectStep, FigureStep } from "../effect-steps";
import { buildZone, burst, circle, drape, figure, gather, leave, lightUp, onHit, paint, PILLAR_FALLS, present, prop, puff, react, say, toss, swarm, double, pour, wind, grow, overgrow, rift, summon } from "../presentation-parts";

const DOWNPOUR = paint("#f4ffc0", "#a8d62f", "#54791a", "#2b3a0e");
const BEWILDER = paint("#fff2a8", "#e0913c", "#8a5a24", "#241a10");
const HAZE = paint("#e4c8ff", "#8a4fc8", "#4a2480", "#150a26");
const CURRENT = paint("#fffbe0", "#c9b48a", "#8a7352", "#3a2f22");
const SPORES = paint("#f3e2c0", "#b98a5a", "#6e6a2a", "#241f12");
const DAYBREAK = paint("#fffdf0", "#ffdf80", "#e89a3c", "#6a542a");
const TENTACLES = paint("#a890d8", "#2c2239", "#160f20", "#07040b");
const SEAM = paint("#e6e0ff", "#8f97c8", "#5a4fb0", "#1a1830");
const SWARM = paint("#9a8a52", "#46391a", "#2a2210", "#0a0803");
const SPEARS = paint("#ffffff", "#fff0b0", "#b98cff", "#3a2c60");
const WHIRLPOOL = paint("#effcff", "#2a8798", "#104a5e", "#051a26");
const NERVE = paint("#f8ffc8", "#c4f53a", "#6a9a1a", "#243208");
const SICKLY = paint("#f1ffc4", "#b7e04a", "#5f8a1c", "#26330c");
const TEMPEST = paint("#eef4ff", "#a9bcd8", "#5c6f94", "#28324a");
const BEDROCK = paint("#d9cbb4", "#6e5238", "#4a3421", "#21180f");
const GLOBE = paint("#e4fbff", "#4f9cf0", "#2458b8", "#0b1c48");
const WILDS = paint("#e6f0b0", "#6f9a3a", "#6e4a28", "#1c1a0c");

type Shift = readonly [number, number];
const drawFigures = (form: FigureStep["form"], shifts: readonly Shift[], size: number, lasts: number, more: Partial<FigureStep>, gapMs = 0): EffectStep[] =>
  shifts.map((shift, index) => figure(form, "center", size, lasts, { ...more, at: (more.at ?? 0) + index * gapMs, shift }));
/// Скоби шва: коли, на якій висоті й якої ширини.
const GATE_ASIDE = 1.2;
const ROOTS = [[200, 1.1, 0.9, 1.7], [350, 2.3, -1.4, 2], [500, 1.8, 2.6, 1.3], [800, 2.4, 1.9, 1.8], [1100, 1.3, -2.5, 1.5], [1400, 2.1, -0.2, 1.1], [1900, 1.5, -1.7, 2]] as const;
const CHAINS = [[700, 1], [1300, -1]] as const;
const LINKS = 8;
/// Гриби: коли виростає, де стоїть (убік і вперед) і який заввишки.
const MUSHROOMS = [[0, -2.3, 0.5, 0.7, 3], [500, 2.1, -1.3, -1.3, 2], [1000, 1.1, 2.2, 2.4, 2.5]] as const;
/// Заряди світляних списів: коли, скільки, як далеко від середини й завдовжки.
const SPEARFALL = [[0, 3, 1.1, 2], [450, 3, 2.4, 1.8], [900, 1, 0, 2], [1500, 4, 2.1, 1.9], [2200, 2, 1.6, 2], [2900, 3, 2.5, 1.8]] as const;
const PULSES = [500, 950, 1900, 2250, 3200, 3600] as const;
const FALL_MS = 480;
/// Момент, кількість, радіус і довжина крапель кожного заряду дощу.
const STREAKS = [[0, 9, 2.2, 0.55], [260, 5, 1, 0.45], [520, 12, 2.5, 0.6], [900, 7, 1.6, 0.5], [1300, 11, 2.3, 0.65], [1700, 4, 0.6, 0.4], [2100, 13, 2.45, 0.55], [2500, 8, 1.9, 0.6]] as const;
/// Момент, кількість і радіус сплесків там, де краплі дістали землі.
const PITS = [[450, 3, 1.1], [950, 5, 2.6], [1500, 4, 1.8], [2200, 7, 3.2]] as const;
const drawVortex = (place: "center" | "targets", turn: 1 | -1, lasts: number, at = 0): EffectStep => ({ kind: "vortex", from: "impact", at, lasts, place, turn });

export const ZONES_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "acid-rain": buildZone(DOWNPOUR, "acid-hit", [
    drape("murk", "plate", "center", 5, 5, 5000, { rise: 3.2, tint: "dark", trim: "edge", opacity: 0.3 }),
    ...STREAKS.map(([at, count, radius, size]) => prop("thorn", "glass", "center", "ground", size * 2, FALL_MS + 420, { at, count, radius, tall: 1.6, turns: 0.1, isCrossed: true, points: "down", motion: "fall", ends: "break", tint: "body", trim: "core", glow: 0.9, opensMs: FALL_MS })),
    ...PITS.map(([at, count, radius]) => pour("crown", "center", count, 0.35, 900, { at, radius, foam: 0.7, clear: 0.2 })),
    pour("pool", "targets", 1, 0.7, 3600, { at: 700, foam: 1, clear: 0.2, opensMs: 800 }),
    ...[600, 1400, 2200, 3000].map((at) => toss("grain", "center", "rise", 34, 0.15, 0.07, { at, lasts: 1100, pull: -0.3, tint: "core" })),
    puff("mist", "center", 2.4, 3000, 1200, { at: 900, strength: 0.1, swirl: 0.2 }),
    leave("scorch", "center", 3, 5000, 900),
    react("flinch", 0.5, 300, { at: 900 }),
  ]),
  confusion: buildZone(BEWILDER, "psychic-hit", [
    onHit(double("shadow", "targets", "split", [0.85, 0, 0], 3600, { pose: "lag", glow: 0.3, opensMs: 700 })),
    onHit(double("ghost", "targets", "split", [-0.8, 0.45, 0], 3400, { at: 300, pose: "lag", glow: 0.5, opensMs: 900 })),
    onHit(double("ghost", "targets", "split", [0.15, -0.75, 0.15], 3000, { at: 700, pose: "lag", glow: 0.3, opensMs: 800 })),
    onHit(wind("rings", "targets", 3, 0.45, 0.1, 3600, { to: 1.08, tint: "body", opensMs: 700 })),
    wind("spiral", "center", 3, 1.2, 0.1, 3600, { turns: 1.2, to: 1.2, tint: "edge" }),
    react("shake", 0.45, 1800, { at: 300 }),
    react("shake", 0.35, 1400, { at: 2200 }),
  ]),
  "conjure-the-deep-haze": buildZone(HAZE, "mist-out", [
    leave("cracks", "center", null, 6400, 300),
    leave("cracks", "targets", 2.6, 6400, 300),
    leave("light", "targets", 1.6, 5600, 600),
    burst("center", "rise", 70, 1.1, { at: 200, lasts: 2600, pull: -0.7, size: 0.05, tint: "body" }),
    burst("center", "rise", 50, 1, { at: 1400, lasts: 2600, pull: -0.6, size: 0.045, tint: "core" }),
    puff("murk", "center", null, 4800, 2000, { at: 500, strength: 0.13, swirl: 0.3 }),
    puff("mist", "center", null, 4400, 2400, { at: 1100, strength: 0.11, swirl: -0.4 }),
    lightUp("center", 1.2, 6, 1800),
  ]),
  "control-winds": buildZone(CURRENT, "blade-swing", [
    swarm("leaf", "center", 1000, 0.14, 4800, { course: "pass", height: 2.6, tint: "body", trim: "edge", opensMs: 700 }),
    ...[0, 900, 1800, 2700].map((at, index) => wind("front", "center", 3, 3.4 + (index % 2), 0.5, 2100, { at, to: index % 2 ? 0.7 : 1.1, tint: "core", opensMs: 800 })),
    wind("spiral", "center", 4, 1.3, 0.24, 4600, { turns: 1.2, to: 1.3, tint: "core" }),
    toss("shard", "center", "cone", 46, 9, 0.17, { opensMs: 1400, lasts: 2600, tint: "edge" }),
    toss("leaf", "center", "fan", 60, 8, 0.2, { at: 1300, opensMs: 1400, lasts: 2600, tint: "body" }),
    toss("grain", "center", "cone", 70, 8, 0.07, { at: 2200, opensMs: 1200, lasts: 2400, tint: "edge" }),
    drawVortex("center", 1, 3400),
    leave("blown", "center", 4.5, 3800, 900),
    react("shake", 0.5, 1600, { at: 900 }),
  ]),
  "corrupting-spores": buildZone(SPORES, "mist-out", [
    ...MUSHROOMS.flatMap(([at, aside, ahead, turn, tall], index): EffectStep[] => [
      summon("myconid", "hide", "center", tall, 2900 + index * 600 - at, { at, aside, ahead, turn, opensMs: 800, glow: 0.2 }),
      toss("grain", "center", "inward", 45, 1.2, 0.1, { at: at + 1200, lasts: 1500, pull: 0, tint: "core" }),
    ]),
    puff("murk", "center", 1.7, 2400, 800, { at: 1600, strength: 0.25, swirl: 0.8 }),
    puff("mist", "center", 3.2, 2600, 1000, { at: 2200, strength: 0.25, swirl: -0.8 }),
    burst("center", "swirl", 90, 0.8, { at: 1300, lasts: 3200, pull: 0, size: 0.04, tint: "core" }),
    onHit(overgrow("islands", "body", 0.4, 3000, { at: 1700, glow: 0.3 })),
    react("shake", 0.35, 900, { at: 1900 }),
  ]),
  dawn: present("pillar", DAYBREAK, [
    gather(0.18, 16),
    puff("pillar", "center", 3.2, 3400 + PILLAR_FALLS, PILLAR_FALLS, { from: "start", swirl: 0, strength: 0.2 }),
    puff("pillar", "center", 0.8, 3400 + PILLAR_FALLS, PILLAR_FALLS, { from: "start", swirl: 0, strength: 0.4 }),
    ...[200, 1000, 1800].map((at) => wind("rings", "center", 1, 1.3, 0.1, 1600, { at, to: 1.15, tint: "body", opensMs: 700 })),
    burst("center", "rise", 60, 2.2, { lasts: 2400, pull: -0.8 }),
    burst("center", "swirl", 80, 0.5, { lasts: 3200, pull: 1.4, size: 0.04, tint: "core" }),
    lightUp("center", 0.6, 6, 2400),
    leave("scorch", "center", 1.6, 3600, 900),
    react("flinch", 0.6, 300, { at: 200 }),
  ], [say("radiant-hit", "center", 0.8)], PILLAR_FALLS),
  "evards-black-tentacles": buildZone(TENTACLES, "necrotic-hit", [
    leave("slick", "center", null, 6200, 500),
    leave("pool", "center", 2.4, 5600, 700),
    { kind: "strands", from: "impact", at: 250, lasts: 5200, place: "center", form: "vines", amount: 46, width: 0.32 },
    ...drawFigures("bubble", [[-1.4, 0], [1.3, 0.6], [0.2, -1.3], [-0.4, 1.5]], 0.45, 1500, { at: 300, stands: "ground", motion: "rise", tint: "core" }, 650),
    onHit({ kind: "strands", from: "impact", at: 900, lasts: 4000, place: "center", form: "vines", amount: 6, width: 0.3 }),
  ]),
  "gate-seal": buildZone(SEAM, "weave-hold", [
    rift("slit", "void", "center", 1, 2.5, 3600, { aside: GATE_ASIDE, opensMs: 500, glow: 1 }),
    ...CHAINS.flatMap(([starts, slope]) => Array.from({ length: LINKS }, (_, index): EffectStep => {
      const along = index / (LINKS - 1) - 0.5, at = starts + index * 60;
      return prop("ring", "metal", "center", "ground", 0.3, 3500 - at, { at, radius: GATE_ASIDE + along * 1.3, turn: Math.PI / 2, lift: 1.15 + along * slope * 1.5 - 0.1 * Math.cos(along * Math.PI), points: index % 2 ? "out" : "up", tint: "edge", trim: "core", glow: 0.15, ends: "break", opensMs: 150 });
    })),
    { ...lightUp("center", 2.6, 6, 320), at: 3400 },
    rift("slit", "light", "center", 0.3, 2.1, 2200, { at: 3500, aside: GATE_ASIDE, opensMs: 300, glow: 0.6 }),
    burst("center", "inward", 60, 2.2, { at: 200, pull: 0, tint: "body" }),
  ]),
  "insect-plague": buildZone(SWARM, "spirits-rise", [
    puff("murk", "center", null, 5200, 700, { strength: 0.32, swirl: 3 }),
    swarm("insect", "center", 2000, 0.1, 5200, { whirls: 3, height: 2.6, tint: "dark", trim: "core", opensMs: 900 }),
  ]),
  "jallarzis-storm-of-radiance": buildZone(SPEARS, "radiant-hit", [
    puff("mist", "center", null, 4600, 800, { strength: 0.12, swirl: 3 }),
    wind("spiral", "center", 3, 1.3, 0.14, 4400, { turns: 1.2, to: 1.7, tint: "body" }),
    ...SPEARFALL.flatMap(([at, count, radius, size]): EffectStep[] => [
      prop("spear", "light", "center", "ground", size, 1600, { at, count, radius, motion: "fall", points: "down", isCrossed: true, ends: "break", glow: 1, tint: "core", trim: "body", opensMs: 380 }),
      { ...lightUp("center", 2, 6, 200), at: at + 380 },
      burst("center", "ball", 16, 3.5, { at: at + 380, lasts: 400, pull: 0, size: 0.06, tint: "core", chip: "shard" }),
    ]),
    react("flinch", 0.6, 300, { at: 500 }),
    react("shake", 0.45, 1200, { at: 1900 }),
  ]),
  maelstrom: buildZone(WHIRLPOOL, "step-puddle", [
    pour("pool", "center", 1, 2.3, 6200, { foam: 0.35, clear: 0.15, opensMs: 900 }),
    swarm("leaf", "center", 1300, 0.08, 5600, { meters: 2.6, height: 0.8, whirls: 2, tint: "core", trim: "body", opensMs: 900 }),
    wind("spiral", "center", 4, 1.3, 0.2, 5400, { turns: 1.2, to: 0.35, tint: "core" }),
    wind("rings", "center", 2, 1.3, 0.26, 5400, { to: 0.45, tint: "body" }),
    wind("rings", "center", 2, 0.75, 0.18, 5400, { to: 0.2, tint: "core" }),
    drawVortex("center", -1, 5400),
    ...([[600, 9, 1.5], [1700, 7, 2.2], [2800, 9, 1.7], [3900, 7, 2.1]] as const).map(([at, count, radius]) => pour("crown", "center", count, 0.45, 1400, { at, radius, foam: 1, clear: 0.3 })),
    toss("grain", "center", "swirl", 90, 1.7, 0.07, { lasts: 4600, pull: 0.15, tint: "core" }),
    react("shake", 0.45, 1800, { at: 700 }),
  ]),
  "nerve-gas": buildZone(NERVE, "acid-hit", [
    puff("mist", "center", null, 5400, 800, { strength: 0.4, swirl: 0.5 }),
    puff("murk", "center", 2.4, 4600, 900, { at: 400, strength: 0.3, swirl: -0.6 }),
    ...[0, 1100, 2200].map((at) => burst("center", "swirl", 60, 1.1, { at, lasts: 2600, pull: -0.2, size: 0.06, tint: "body" })),
    ...PULSES.flatMap((at, index): EffectStep[] => [
      { ...lightUp("center", 2, 6, 160), at },
      burst("center", "ball", 18, 4, { at, lasts: 260, pull: 0, size: 0.05, tint: "core", chip: "grain" }),
      onHit(double("ghost", "targets", "split", [index % 2 ? 0.35 : -0.35, 0, 0], 280, { at, glow: 0.6, opensMs: 80 })),
    ]),
    ...[500, 1900, 3200].map((at) => react("shake", 0.7, 420, { at })),
    leave("dust", "center", null, 5000, 900),
  ]),
  "sickening-radiance": buildZone(SICKLY, "radiant-hit", [
    puff("glow", "center", null, 5600, 1600, { strength: 0.09, swirl: 0.15 }),
    ...[0, 2200].map((at): EffectStep => ({ ...leave("ring", "center", null, 2000, 1500), at })),
    circle("sigil", "center", 6, 0, 2, 5200),
    burst("center", "inward", 70, 2, { lasts: 2000, pull: 0, size: 0.06, tint: "body" }),
    burst("center", "ball", 70, 4, { at: 1500, lasts: 2000, pull: 0, size: 0.05, tint: "core" }),
    leave("light", "center", null, 5400, 1800),
  ]),
  "storm-sphere": buildZone(TEMPEST, "spark-gather", [
    puff("mist", "center", null, 5200, 700, { strength: 0.6, swirl: 4 }),
    drawVortex("center", 1, 4800),
    burst("center", "swirl", 90, 4.5, { lasts: 4200, pull: 0, size: 0.03, tint: "body" }),
    { kind: "beam", from: "impact", at: 1200, lasts: 520, path: "jagged", along: "targets", width: 0.13, branches: 3 },
    burst("center", "cone", 70, 16, { at: 1200, lasts: 700, pull: 0, size: 0.05, tint: "core" }),
    { ...lightUp("center", 3.2, 8, 260), at: 1200 },
    { kind: "beam", from: "impact", at: 2700, lasts: 520, path: "jagged", along: "targets", width: 0.13, branches: 3 },
    onHit({ kind: "slash", from: "impact", at: 1250, lasts: 800, form: "arcs", size: 0.8 }),
  ]),
  "transmute-rock": buildZone(BEDROCK, "heavy-thump", [
    { kind: "crystals", from: "impact", at: 0, lasts: 2300, opensMs: 500, amount: 30, size: 1.2, matter: "stone" },
    leave("dust", "center", null, 5000, 1200),
    pour("pool", "center", 1, 2.3, 4600, { at: 1500, foam: 0.3, clear: 0.05, opensMs: 1100 }),
    ...([[1900, 5, 1.1], [2500, 3, 1.9], [3100, 6, 0.6], [3800, 4, 1.6]] as const).map(([at, count, radius]) => pour("crown", "center", count, 0.6, 1000, { at, radius, clear: 0.05 })),
    react("shake", 0.4, 900, { at: 300 }),
    react("shake", 0.3, 1200, { at: 2200 }),
  ]),
  "watery-sphere": buildZone(GLOBE, "weave-hum", [
    pour("bubble", "center", 1, 1.7, 5200, { clear: 0.2, foam: 0.4, opensMs: 700 }),
    onHit(pour("bubble", "targets", 1, 0.95, 4600, { at: 500, clear: 0.35, foam: 0.3, opensMs: 600 })),
    wind("rings", "center", 3, 1.3, 0.14, 5000, { to: 0.9, tint: "core" }),
    wind("spiral", "center", 3, 1.1, 0.1, 5000, { turns: 1.2, to: 1.1, tint: "body" }),
    toss("grain", "center", "swirl", 90, 3, 0.07, { lasts: 4400, pull: 0, tint: "core" }),
    ...[900, 2200, 3500].map((at) => pour("crown", "center", 9, 0.3, 1000, { at, radius: 1.7, foam: 1, clear: 0.3 })),
    leave("pool", "center", 2.4, 5200, 700),
  ]),
  "wrath-of-nature": buildZone(WILDS, "heavy-thump", [
    { kind: "crack", from: "impact", at: 0, lasts: 5000, course: "outward", ways: 8, meters: 3.6, width: 0.34, ember: 0 },
    leave("cracks", "center", null, 5000, 300),
    { kind: "crystals", from: "impact", at: 100, lasts: 3400, opensMs: 400, amount: 14, size: 0.9, matter: "stone", breaks: true },
    ...ROOTS.map(([at, radius, turn, size]) => prop("thorn", "wood", "center", "ground", size, 4700 - at, { at, radius, turn, motion: "open", points: "up", tint: "edge", trim: "dark", opensMs: 450 })),
    { kind: "strands", from: "impact", at: 600, lasts: 4600, place: "center", form: "thorns", amount: 80, width: 0.2 },
    onHit(grow("shoot", "targets", 30, 0.8, 1, 4000, { at: 900, sown: "patch", opensMs: 700, glow: 0 })),
    ...[500, 1700, 2900].map((at) => toss("shard", "center", "cone", 18, 5.5, 0.3, { at, lasts: 1500, pull: 2.2, tint: "edge" })),
    toss("leaf", "center", "swirl", 80, 3, 0.19, { at: 900, lasts: 4000, pull: 0.2, tint: "body" }),
    react("flinch", 0.7, 300, { at: 1300 }),
    react("flinch", 0.7, 300, { at: 2700 }),
  ]),
};
