import type { EffectPresentation, EffectStep, FigureStep } from "../effect-steps";
import { buildZone, burst, circle, drape, figure, gather, leave, lightUp, onHit, paint, PILLAR_FALLS, present, prop, puff, react, say, toss, swarm } from "../presentation-parts";

const DOWNPOUR = paint("#f4ffc0", "#a8d62f", "#54791a", "#2b3a0e");
const BEWILDER = paint("#fff2a8", "#e0913c", "#8a5a24", "#241a10");
const HAZE = paint("#e4c8ff", "#8a4fc8", "#4a2480", "#150a26");
const CURRENT = paint("#fffbe0", "#e6d98a", "#8fb0b8", "#2c3a3e");
const SPORES = paint("#f3e2c0", "#b98a5a", "#6e6a2a", "#241f12");
const DAYBREAK = paint("#fffdf0", "#ffdf80", "#e89a3c", "#6a542a");
const TENTACLES = paint("#a890d8", "#2c2239", "#160f20", "#07040b");
const SEAM = paint("#e6e0ff", "#7f9cff", "#5a3fb0", "#140f30");
const SWARM = paint("#9a8a52", "#46391a", "#2a2210", "#0a0803");
const SPEARS = paint("#ffffff", "#fff0b0", "#b98cff", "#3a2c60");
const WHIRLPOOL = paint("#effcff", "#3fb6c8", "#17627a", "#051a26");
const NERVE = paint("#f8ffc8", "#c4f53a", "#6a9a1a", "#243208");
const SICKLY = paint("#f1ffc4", "#b7e04a", "#5f8a1c", "#26330c");
const TEMPEST = paint("#eef4ff", "#a9bcd8", "#5c6f94", "#28324a");
const BEDROCK = paint("#e4e6ea", "#7d8088", "#6b4a30", "#21180f");
const GLOBE = paint("#e4fbff", "#4f9cf0", "#2458b8", "#0b1c48");
const WILDS = paint("#e6f0b0", "#6f9a3a", "#6e4a28", "#1c1a0c");

type Shift = readonly [number, number];
const drawFigures = (form: FigureStep["form"], shifts: readonly Shift[], size: number, lasts: number, more: Partial<FigureStep>, gapMs = 0): EffectStep[] =>
  shifts.map((shift, index) => figure(form, "center", size, lasts, { ...more, at: (more.at ?? 0) + index * gapMs, shift }));
/// Момент і радіус кожного кільця крапель: врозкид, щоб читалося як дощ, а не як хвиля від середини.
const ACID_WAVES = [[0, 2], [350, 0.9], [700, 2.5], [1150, 1.4], [1600, 2.3], [2100, 0.6]] as const;
const FALL_MS = 520;
/// Однаковий поворот у крапель і кілець пари — кожна крапля влучає у своє кільце.
const rainDrops = ([at, radius]: readonly [number, number], index: number): EffectStep[] => {
  const spread = { count: 5, radius, turn: index * 1.3 };
  return [
    prop("shard", "glass", "center", "ground", 0.6, FALL_MS + 380, { ...spread, at, points: "down", motion: "fall", ends: "break", tint: "body", trim: "core", glow: 0.7, opensMs: FALL_MS }),
    drape("murk", "upright", "center", 1.8, 0.2, 350, { ...spread, at: at + FALL_MS, bend: 2 * Math.PI, tint: "body", trim: "core", opacity: 0.9 }),
    drape("murk", "upright", "center", 3.4, 0.45, 900, { ...spread, at: at + FALL_MS + 150, motion: "rise", bend: 2 * Math.PI, tint: "core", trim: "core", opacity: 0.45 }),
  ];
};
const drawVortex = (place: "center" | "targets", turn: 1 | -1, lasts: number, at = 0): EffectStep => ({ kind: "vortex", from: "impact", at, lasts, place, turn });

export const ZONES_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "acid-rain": buildZone(DOWNPOUR, "acid-hit", [
    ...ACID_WAVES.flatMap(rainDrops),
    ...[0, 900, 1800].map((at, index) => prop("spear", "glass", "center", "ground", 0.9, 900, { at: at + 200, count: 14, radius: 2.5 - index * 0.4, tall: 1.6, turns: 0.3, points: "down", motion: "fall", ends: "break", tint: "body", trim: "core", glow: 1, opensMs: FALL_MS })),
    ...[500, 1200, 2100].map((at) => burst("center", "swirl", 55, 0.35, { at, lasts: 1500, pull: -1.2, size: 0.04, tint: "body" })),
    puff("mist", "center", 2.2, 3200, 1200, { at: 700, strength: 0.25, swirl: 0.2 }),
    leave("slick", "center", null, 5200, 900),
    react("flinch", 0.5, 300, { at: 900 }),
  ]),
  confusion: buildZone(BEWILDER, "psychic-hit", [
    prop("chevron", "metal", "targets", "overhead", 0.75, 3800, { count: 3, radius: 0.6, points: "out", motion: "spread", turns: 0.55, isCrossed: true, ends: "break", tint: "body", trim: "edge", glow: 0.2, when: "hit" }),
    prop("shard", "wood", "targets", "overhead", 0.7, 3800, { at: 150, count: 3, radius: 1, points: "along", turns: -0.8, isCrossed: true, ends: "break", tint: "edge", when: "hit" }),
    prop("chevron", "metal", "center", "overhead", 1.3, 3600, { at: 200, count: 5, radius: 2, points: "out", motion: "spread", turns: -0.35, isCrossed: true, ends: "break", tint: "body", trim: "edge", glow: 0.2 }),
    toss("shard", "center", "swirl", 40, -2.4, 0.09, { lasts: 3000, pull: 0, tint: "edge" }),
    react("shake", 0.35, 1800, { at: 300 }),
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
    ...drawFigures("wave", [[-2.8, -1.2], [-1.4, -0.4], [0, 0.4], [1.4, 1.2], [2.8, 2]], 0.8, 3400, { stands: "chest", motion: "rise", tint: "core" }, 240),
    circle("sigil", "center", 2.7, 0, 3, 4000),
    toss("petal", "center", "swirl", 110, 1.6, 0.22, { lasts: 4200, pull: -0.1, tint: "body" }),
    toss("grain", "center", "cone", 70, 9, 0.12, { at: 300, opensMs: 1400, lasts: 2600, tint: "core" }),
    drawVortex("center", 1, 3400),
    leave("blown", "center", 4.5, 3800, 900),
  ]),
  "corrupting-spores": buildZone(SPORES, "mist-out", [
    ...drawFigures("mushroom", [[-1.5, -0.3], [1.5, -0.3], [0, 1.4]], 0.65, 4600, { stands: "floor", motion: "rise", tint: "core" }),
    ...([[[-1.5, -0.3], 600], [[1.5, -0.3], 1200], [[0, 1.4], 1800]] as const).flatMap(([shift, at]): EffectStep[] => [
      figure("spiral", "center", 0.45, 1700, { at, stands: "face", motion: "rise", shift, tint: "core" }),
      figure("spiral", "center", 0.32, 1600, { at: at + 250, stands: "overhead", motion: "rise", shift: [shift[0] * 1.3, shift[1]], tint: "core" }),
    ]),
    puff("murk", "center", 1.1, 2200, 700, { at: 700, strength: 0.4, swirl: 0.8 }),
    puff("mist", "center", 1.3, 2400, 800, { at: 1700, strength: 0.4, swirl: -0.8 }),
    toss("grain", "center", "rise", 50, 1.4, 0.05, { at: 900, lasts: 2400, pull: -0.3, tint: "core" }),
  ]),
  dawn: present("pillar", DAYBREAK, [
    gather(0.18, 16),
    puff("pillar", "center", 1.1, 3400 + PILLAR_FALLS, PILLAR_FALLS, { from: "start", swirl: 0, strength: 0.7 }),
    { kind: "slash", from: "start", at: 0, lasts: 3200, form: "shaft", size: 1.6 },
    burst("center", "rise", 50, 2.2, { lasts: 2400, pull: -0.8 }),
    lightUp("center", 0.7, 6, 900),
    circle("sigil", "center", 3.2, 8, 2, 3200),
    burst("center", "swirl", 80, 0.5, { lasts: 3200, pull: 1.4, size: 0.04, tint: "core" }),
    figure("rays", "center", 2.6, 2400, { at: 250, tint: "core" }),
    leave("light", "center", null, 3600, 900),
    onHit({ kind: "slash", from: "impact", at: 200, lasts: 1200, form: "sun", size: 0.6 }),
  ], [say("radiant-hit", "center", 0.8)], PILLAR_FALLS),
  "evards-black-tentacles": buildZone(TENTACLES, "necrotic-hit", [
    leave("slick", "center", null, 6200, 500),
    leave("pool", "center", 2.4, 5600, 700),
    { kind: "strands", from: "impact", at: 250, lasts: 5200, place: "center", form: "vines", amount: 46, width: 0.32 },
    ...drawFigures("bubble", [[-1.4, 0], [1.3, 0.6], [0.2, -1.3], [-0.4, 1.5]], 0.45, 1500, { at: 300, stands: "ground", motion: "rise", tint: "core" }, 650),
    onHit({ kind: "strands", from: "impact", at: 900, lasts: 4000, place: "center", form: "vines", amount: 6, width: 0.3 }),
  ]),
  "gate-seal": buildZone(SEAM, "weave-hold", [
    figure("ladder", "center", 2.2, 4600, { stands: "ground", motion: "close", tint: "core" }),
    leave("cracks", "center", null, 4600, 250),
    { kind: "beam", from: "impact", at: 0, lasts: 900, path: "jagged", along: "volume", width: 0.07, branches: 0 },
    figure("lock", "center", 0.45, 3200, { at: 1300, motion: "drop", tint: "core" }),
    circle("sigil", "center", 1.9, 4, 2, 4200),
    burst("center", "inward", 60, 2.2, { at: 200, pull: 0, tint: "body" }),
    leave("light", "center", 2, 3800, 700),
  ]),
  "insect-plague": buildZone(SWARM, "spirits-rise", [
    puff("murk", "center", null, 5200, 700, { strength: 0.32, swirl: 3 }),
    swarm("insect", "center", 2000, 0.1, 5200, { whirls: 3, height: 2.6, tint: "dark", trim: "core", opensMs: 900 }),
  ]),
  "jallarzis-storm-of-radiance": buildZone(SPEARS, "radiant-hit", [
    puff("pillar", "targets", 0.45, 3800, 240, { from: "start", strength: 0.75, swirl: 0 }),
    puff("glow", "center", null, 4400, 900, { strength: 0.1, swirl: 3 }),
    ...[0, 650, 1300, 1950].map((at) => burst("center", "swirl", 50, 0.2, { at, lasts: 1100, pull: 9, size: 0.08, tint: "core" })),
    ...drawFigures("star", [[-1.3, 0.3], [1.1, -0.8], [0.2, 1.3], [-0.4, -1.2], [1.5, 0.8]], 0.4, 1500, { stands: "floor", motion: "drop", tint: "body" }, 320),
    circle("sigil", "center", 2.2, 6, 2, 4400),
    onHit({ kind: "slash", from: "start", at: 150, lasts: 900, form: "shaft", size: 0.9 }),
    ...[200, 1100, 2000].map((at): EffectStep => ({ ...lightUp("center", 2.2, 6, 220), at })),
  ]),
  maelstrom: buildZone(WHIRLPOOL, "step-puddle", [
    leave("pool", "center", null, 6400, 900),
    figure("spiral", "center", 2.6, 5600, { stands: "ground", motion: "turn", tint: "core" }),
    puff("murk", "center", 1.3, 5200, 700, { strength: 0.8, swirl: -3 }),
    drawVortex("center", -1, 4800),
    burst("center", "swirl", 140, 1.7, { lasts: 4600, pull: 0.15, size: 0.05, tint: "core" }),
    circle("sigil", "center", 1.5, 0, 2, 5000),
    ...[0, 900].map((at): EffectStep => ({ ...leave("ring", "center", null, 1600, 1400), at })),
  ]),
  "nerve-gas": buildZone(NERVE, "acid-hit", [
    puff("mist", "center", null, 5400, 800, { strength: 0.25, swirl: 0.5 }),
    ...[500, 950, 1900, 2250, 3200].flatMap((at): EffectStep[] => [
      { ...lightUp("center", 4, 6, 160), at },
      burst("center", "ball", 24, 4, { at, lasts: 260, pull: 0, size: 0.03, tint: "core" }),
    ]),
    figure("nerves", "targets", 1.3, 3200, { at: 500, tint: "core" }),
    figure("nerves", "center", 1.9, 3000, { at: 950, tint: "body" }),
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
    { kind: "crystals", from: "impact", at: 0, lasts: 3400, opensMs: 600, amount: 36, size: 1.6, matter: "stone" },
    ...drawFigures("gem", [[-1.8, 0], [1.8, 0.4], [0, 1.8]], 0.8, 2200, { stands: "floor", motion: "shatter", tint: "body" }),
    leave("slick", "center", null, 6000, 1900),
    puff("murk", "center", 2.6, 3200, 1100, { at: 1300, strength: 0.35, swirl: 0.3 }),
    ...drawFigures("wave", [[-1.2, -0.4], [1.2, 0.4]], 0.9, 3000, { at: 1600, stands: "floor", motion: "close", tint: "body" }, 200),
  ]),
  "watery-sphere": buildZone(GLOBE, "weave-hum", [
    figure("bubble", "center", 1, 5000, { stands: "floor", motion: "swing", tint: "core" }),
    figure("bubble", "center", 0.92, 4800, { stands: "floor", motion: "turn", tint: "body" }),
    figure("wave", "center", 0.55, 4600, { at: 300, stands: "chest", motion: "turn", tint: "core" }),
    puff("mist", "center", 1.2, 5000, 700, { strength: 0.65, swirl: 3 }),
    burst("center", "swirl", 80, 3, { lasts: 4400, pull: 0, size: 0.04, tint: "body" }),
    leave("pool", "center", 1.6, 5000, 700),
  ]),
  "wrath-of-nature": buildZone(WILDS, "heavy-thump", [
    { kind: "crystals", from: "impact", at: 0, lasts: 3000, opensMs: 500, amount: 18, size: 0.85, matter: "stone", breaks: true },
    { kind: "strands", from: "impact", at: 500, lasts: 5000, place: "center", form: "vines", amount: 60, width: 0.14 },
    ...drawFigures("tree", [[-2.6, 0.6], [2.6, 0], [0.4, 2.8], [-0.8, -2.4]], 1.1, 4200, { at: 900, stands: "floor", motion: "swing", tint: "body" }, 150),
    toss("leaf", "center", "swirl", 60, 3, 0.16, { at: 1000, lasts: 3200, pull: 0.4, tint: "body" }),
    leave("roots", "center", null, 5400, 900),
  ]),
};
