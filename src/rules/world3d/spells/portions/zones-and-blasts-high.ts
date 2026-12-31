import type { EffectPresentation, EffectStep, FigureStep, SurfaceStep } from "../effect-steps";
import { buildZone, burst, circle, figure, fly, gather, leave, lightUp, onHit, paint, present, puff, say, toss, drape, wind, lick, prop, react } from "../presentation-parts";

const BLACKSTAR = paint("#d8c8ff", "#4a3470", "#1c1030", "#030106");
const EMBERBEAD = paint("#fff6d8", "#ff9a20", "#e0400a", "#4a1c08");
const DELERIUM = paint("#f8e4ff", "#c46cf0", "#7a28b8", "#240a38");
const FAULT = paint("#f0dcb8", "#b08858", "#6e4a2a", "#1e1208");
const SMOULDER = paint("#ffd890", "#8a2c0a", "#2a1c18", "#0c0908");
const UPDRAFT = paint("#f4fffb", "#a8ecd8", "#4cb8a0", "#1a4038");
const MADNESS = paint("#c8c0e0", "#5a4a78", "#241a38", "#040208");
const VITRIOL = paint("#eeffb0", "#b4d820", "#6a8010", "#222c04");
const ABYSS = paint("#b8d0ff", "#283a78", "#0e1438", "#010206");
const LEVITY = paint("#fdf6e4", "#d8c49a", "#8a8070", "#3a342c");
const GLYPHWORK = paint("#fff4c8", "#f0b040", "#c04818", "#381604");
const WEIGHTLESS = paint("#e8fff4", "#70d8b0", "#8a7a60", "#1e3028");
const TERROR = paint("#e8e0f0", "#7a5a86", "#8a1830", "#0a0408");
const CYCLONE = paint("#fbfdff", "#c8ccc4", "#988a68", "#3c362a");
const WITHERING = paint("#d8f2ff", "#5ab0e8", "#b88a50", "#4a2c14");
const OSSUARY = paint("#e6dcc0", "#6a6258", "#262224", "#050406");
const CATACLYSM = paint("#ffe8b0", "#ff5a10", "#b01c04", "#2c1008");
const PERMAFROST = paint("#ffffff", "#c0ecff", "#50a8f0", "#14385c");
const CORONA = paint("#ffffff", "#fff2a8", "#ffb428", "#705010");

type Shift = readonly [number, number];
const drawFigures = (form: FigureStep["form"], shifts: readonly Shift[], size: number, lasts: number, more: Partial<FigureStep>, gapMs = 0): EffectStep[] =>
  shifts.map((shift, index) => figure(form, "center", size, lasts, { ...more, at: (more.at ?? 0) + index * gapMs, shift }));
const flashAt = (times: readonly number[], strength: number, meters: number): EffectStep[] =>
  times.map((at) => ({ ...lightUp("center", strength, meters, 280), at }));
const raiseShell = (radius: number, height: number, lasts: number, more: Partial<SurfaceStep>) =>
  drape("murk", "upright", "center", radius * 2 * Math.PI, height, lasts, { bend: 2 * Math.PI, motion: "rise", ...more });
/// Момент, радіус і висота кожної наступної стіни хвилі.
const DEATH_WAVE = [[600, 2.1, 1.7], [820, 3.6, 2.2], [1040, 5.4, 2.1], [1260, 7.4, 1.7]] as const;
/// Момент, радіус, висота й відрив від землі: знизу вгору воронка ширшає.
const FUNNEL = [[0, 0.45, 1.1, 0], [150, 0.8, 1.1, 0.7], [300, 1.2, 1.1, 1.4], [450, 1.7, 1.1, 2.1]] as const;
/// Мить, брила, кількість, радіус і висота: пізніші камені вже вище.
const LIFTED = [[150, 0.6, 5, 1.2, 0.3], [700, 0.45, 8, 2.1, 1.2], [1300, 0.35, 10, 2.5, 2.2]] as const;
/// Ширина кожного наступного купола світла, що розходиться від білого ядра.
const SUN_SHELLS = [3.5, 7, 11];
const BEAD_SWELLS = [[0, 0.4, 1200, "melt"], [900, 0.65, 1000, "melt"], [1800, 1.25, 900, "break"]] as const;

const IMPACTS: readonly Shift[] = [[-2.3, 0.4], [1.9, 1.6], [0.4, -1.9], [2.5, -0.8]];
const listFalls = (form: FigureStep["form"], size: number, tint: FigureStep["tint"]): EffectStep[] =>
  drawFigures(form, IMPACTS, size, 1100, { stands: "floor", motion: "drop", tint }, 320);

export const ZONES_AND_BLASTS_HIGH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "dark-star": buildZone(BLACKSTAR, "necrotic-hit", [
    figure("bubble", "center", 1.2, 4800, { stands: "floor", motion: "turn", tint: "body" }),
    puff("murk", "center", 1.5, 4800, 800, { strength: 1, swirl: -3.5 }),
    toss("shard", "center", "inward", 60, 4, 0.2, { lasts: 1800, pull: 0, tint: "body" }),
    toss("grain", "center", "inward", 60, 4, 0.12, { at: 1200, lasts: 1800, pull: 0, tint: "core" }),
    toss("shard", "center", "swirl", 45, -3.2, 0.15, { at: 500, lasts: 3800, pull: 0, tint: "edge" }),
    { kind: "vortex", from: "impact", at: 0, lasts: 4200, place: "center", turn: -1 },
    leave("slick", "center", 3.5, 4800, 900),
  ]),
  "delayed-blast-fireball": present("burst", EMBERBEAD, [
    gather(0.2, 18),
    { kind: "flight", from: "flight", at: 0, path: "arc", head: "flame", width: 0.05, tailMs: 260, metersPerSecond: 30, minMs: 220, maxMs: 420, gapMs: 0 },
    ...BEAD_SWELLS.map(([at, size, lasts, ends]) => prop("orb", "stone", "center", "body", size, lasts, { at, ends, tint: "dark", trim: "body", glow: 0.7, opensMs: 300 })),
    prop("spear", "light", "center", "body", 0.9, 900, { at: 1700, count: 11, radius: 0.55, points: "out", motion: "spread", turns: 0.2, tint: "core", trim: "body", glow: 1, opensMs: 600 }),
    burst("center", "inward", 90, 1.6, { at: 200, lasts: 2100, pull: 0, tint: "body" }),
    lick("bright", "center", 24, 0.55, 0.45, 1200, { at: 1200 }),
    ...flashAt([700, 1300, 1800], 1.2, 3),
    burst("center", "ball", 130, 11, { at: 2350, lasts: 900, pull: 2, size: 0.045, tint: "body" }),
    { ...puff("blaze", "center", 6, 1000, 300, { strength: 0.35 }), at: 2300 },
    { ...lightUp("center", 4, 12, 600), at: 2350 },
    { ...leave("scorch", "center", null, 3000, 300), at: 2400 },
    { ...leave("cracks", "center", 5, 3000, 250), at: 2400 },
    onHit(burst("targets", "fan", 22, 3.5, { at: 2400, tint: "core" })),
  ], [say("fire-gather", "center", 0.55), say("fire-burst", "center", 0.95, { at: 2350 })]),
  "delerium-meteor-swarm": present("burst", DELERIUM, [
    gather(0.22, 20),
    ...listFalls("star", 0.75, "core"),
    ...drawFigures("crown", IMPACTS, 0.85, 3000, { at: 450, stands: "floor", tint: "body" }, 320),
    ...drawFigures("gem", IMPACTS, 0.35, 2600, { at: 700, stands: "chest", motion: "turn", tint: "core" }, 320),
    ...flashAt([300, 620, 940, 1260], 3, 6),
    ...[300, 620, 940, 1260].map((at) => toss("shard", "center", "ball", 28, 6, 0.18, { at, lasts: 900, pull: 7, tint: "edge" })),
    { kind: "crystals", from: "impact", at: 1200, lasts: 2400, opensMs: 500, amount: 20, size: 0.55, meters: 3, matter: "stone", breaks: true },
    leave("ring", "center", null, 1400, 800),
    onHit(burst("targets", "ball", 20, 3.4, { at: 700, tint: "core" })),
  ], [say("arcane-gather", "center", 0.5), say("force-hit", "center", 0.85, { at: 300 }), say("thunder-hit", "center", 0.6, { at: 940 })]),
  earthquake: present("zone", FAULT, [
    gather(0.16, 14),
    { kind: "crack", from: "impact", at: 0, lasts: 6400, course: "converge", ways: 7, meters: 7, width: 2, ember: 0.1 },
    { kind: "crystals", from: "impact", at: 500, lasts: 4200, opensMs: 1500, amount: 30, size: 0.9, meters: 5, matter: "stone", breaks: true },
    toss("grain", "center", "rise", 80, 3, 0.14, { lasts: 2400, pull: 6, tint: "dark" }),
    puff("mist", "center", null, 4400, 1600, { at: 500, strength: 0.15, swirl: 0.2 }),
  ], [say("heavy-thump", "center", 0.7), say("thunder-hit", "center", 0.5, { at: 500 }), say("body-fall", "center", 0.45, { at: 1500 })], 240),
  "incendiary-cloud": buildZone(SMOULDER, "fire-embers", [
    puff("murk", "center", null, 5800, 1100, { strength: 0.25, swirl: 1.8 }),
    puff("fire", "center", 1.4, 4200, 900, { at: 900, strength: 0.45, swirl: -2.5 }),
    ...drawFigures("flame", [[-1.9, 0.3], [1.6, -0.9], [0.2, 1.8]], 0.65, 3000, { at: 300, stands: "chest", motion: "turn", tint: "core" }, 420),
    burst("center", "swirl", 110, 1.5, { lasts: 4600, pull: -0.1, size: 0.07, tint: "body" }),
    burst("center", "swirl", 40, -1.2, { at: 800, lasts: 3800, pull: -0.2, size: 0.05, tint: "core" }),
    ...flashAt([700, 1600, 2500, 3400], 1.5, 4),
    leave("scorch", "center", null, 5400, 2000),
  ]),
  "investiture-of-wind": present("boon", UPDRAFT, [
    gather(0.16, 16),
    wind("rings", "source", 4, 0.64, 0.27, 3800, { opensMs: 1500, turns: 0.8 }),
    burst("source", "rise", 16, 1.2, { at: 300, lasts: 2400, pull: -0.8, size: 0.014, tint: "core" }),
    leave("blown", "source", 1.3, 3200, 600),
  ], [say("blade-swing", "source", 0.55), say("mist-in", "source", 0.55, { at: 300 })]),
  "maddening-darkness": buildZone(MADNESS, "veil-fall", [
    drape("murk", "dome", "center", 8, 4.5, 6200, { opacity: 0.75, tint: "dark" }),
    puff("murk", "center", 3, 6000, 900, { strength: 0.55, swirl: -0.8 }),
    leave("slick", "center", null, 6200, 1100),
    ...([[[-1.6, 0], "chest", 500], [[1.5, 0.3], "floor", 900], [[0, -0.2], "overhead", 1300], [[-0.5, -1.6], "floor", 1800], [[1.9, -0.9], "overhead", 2300]] as const)
      .map(([shift, stands, at]) => figure("mask", "center", 0.55, 3000, { at, shift, stands, motion: "swing", tint: "core" })),
    { ...lightUp("center", 0.7, 6, 1500), at: 900 },
  ]),
  "mephitic-vapors": buildZone(VITRIOL, "acid-hit", [
    leave("slick", "center", null, 6000, 2600),
    leave("pool", "targets", 2.6, 5600, 2000),
    { kind: "crystals", from: "impact", at: 0, lasts: 5400, opensMs: 500, amount: 30, size: 0.5, meters: 4, matter: "stone" },
    puff("mist", "center", null, 5200, 2800, { at: 400, strength: 0.16, swirl: -1 }),
    ...drawFigures("bubble", [[-1.4, -0.3], [0.9, 0.7], [1.7, -0.8], [-0.4, 1.3]], 0.3, 1800, { at: 600, stands: "floor", motion: "rise", tint: "core" }, 480),
    ...[300, 1500, 2700].map((at) => burst("center", "rise", 34, 0.7, { at, lasts: 1700, pull: -0.35, size: 0.06, tint: "body" })),
  ]),
  "ravenous-void": buildZone(ABYSS, "force-hit", [
    leave("pool", "center", 3.4, 5800, 700),
    figure("spiral", "center", 2.7, 5400, { stands: "ground", motion: "turn", tint: "body" }),
    circle("sigil", "center", 2.9, 0, 2, 5400),
    toss("shard", "center", "swirl", 90, 4.4, 0.2, { lasts: 4600, pull: 0.9, tint: "core" }),
    toss("grain", "center", "inward", 70, 4, 0.14, { at: 700, lasts: 1900, pull: 0, tint: "body" }),
    toss("grain", "center", "inward", 60, 4, 0.12, { at: 2300, lasts: 1900, pull: 0, tint: "edge" }),
    { kind: "crystals", from: "impact", at: 200, lasts: 3000, opensMs: 600, amount: 16, size: 0.45, meters: 4, matter: "stone", breaks: true },
    puff("murk", "center", 1.2, 5200, 900, { strength: 1, swirl: -4 }),
  ]),
  "reverse-gravity": buildZone(LEVITY, "weave-hum", [
    leave("cracks", "center", 6, 4600, 500),
    ...LIFTED.map(([at, size, count, radius, lift]) => prop("orb", "stone", "center", "ground", size, 4400 - at, { at, count, radius, tall: 0.9, lift, turns: 0.04, tint: "edge", trim: "dark", opensMs: 700 })),
    drape("rock", "plate", "center", 0.8, 0.8, 3600, { at: 500, count: 6, radius: 1.9, rise: 0.9, turn: 0.5, tint: "edge", trim: "dark", opacity: 1 }),
    prop("orb", "stone", "targets", "ground", 0.22, 3600, { at: 500, count: 6, radius: 0.7, tall: 1.6, lift: 1, turns: 0.1, tint: "edge", opensMs: 600, when: "hit" }),
    ...[0, 600, 1200, 1800, 2400].map((at) => burst("center", "rise", 24, 1.2, { at, lasts: 1500, pull: -7, size: 0.07, tint: "core" })),
    ...[0, 700, 1400, 2100].map((at, index) => toss("grain", "center", "rise", 28, 0.15, 0.3, { at, lasts: 2400, pull: -4, tint: index % 2 ? "edge" : "dark" })),
    ...[200, 900, 1600, 2300].map((at) => toss("grain", "targets", "rise", 12, 0.15, 0.2, { at, lasts: 2200, pull: -4, tint: "dark" })),
    leave("dust", "center", null, 4400, 900),
  ]),
  symbol: present("touch", GLYPHWORK, [
    gather(0.16, 16),
    figure("eye", "center", 0.6, 2800, { tint: "core" }),
    figure("star", "center", 1.3, 3800, { stands: "ground", motion: "turn", tint: "body" }),
    circle("sigil", "center", 1.1, 3, 2, 4200),
    { ...circle("sigil", "center", 2.3, 6, 3, 3600), at: 450 },
    { ...circle("sigil", "center", 3.8, 8, 3, 3200), at: 900 },
    { ...leave("ring", "center", null, 1800, 1100), at: 900 },
    burst("center", "ball", 90, 7, { at: 900, lasts: 1100, pull: 0.5, tint: "core" }),
    { ...lightUp("center", 3.2, 9, 900), at: 800 },
  ], [say("weave-hold", "center", 0.55), say("arcane-hit", "center", 0.8, { at: 850 })]),
  "unbind-gravity": buildZone(WEIGHTLESS, "spell-pass", [
    figure("box", "center", 1.7, 5200, { tint: "body" }),
    toss("grain", "center", "rise", 50, 1.4, 0.3, { lasts: 1400, pull: -5, tint: "edge" }),
    toss("grain", "center", "swirl", 60, 5, 0.3, { at: 1100, lasts: 1200, pull: 0, tint: "core" }),
    toss("grain", "center", "rise", 60, 4, 0.3, { at: 2200, lasts: 1500, pull: 14, tint: "body" }),
    toss("grain", "center", "swirl", 40, -4, 0.1, { at: 3100, lasts: 1400, pull: -2, tint: "core" }),
    toss("shard", "targets", "rise", 22, 2.4, 0.26, { at: 400, lasts: 2000, pull: -4, tint: "core" }),
    toss("shard", "targets", "ball", 22, 3, 0.26, { at: 1900, lasts: 2000, pull: 9, tint: "edge" }),
    ...drawFigures("arrow", [[-2.4, 0], [0, 1.8], [2.4, 0]], 0.7, 3600, { at: 700, stands: "chest", motion: "turn", tint: "core" }, 300),
    { kind: "crystals", from: "impact", at: 2400, lasts: 2200, opensMs: 400, amount: 16, size: 0.35, matter: "stone", breaks: true },
    leave("dust", "center", null, 3600, 1800),
  ]),
  weird: buildZone(TERROR, "psychic-hit", [
    leave("slick", "targets", 1.2, 4600, 700),
    puff("murk", "targets", 1, 4200, 900, { strength: 0.55, swirl: -1.8 }),
    { kind: "veil", from: "impact", at: 300, lasts: 3600 },
    figure("mask", "targets", 0.4, 1500, { at: 200, motion: "swing", tint: "core" }),
    figure("spider", "targets", 0.4, 1500, { at: 1250, motion: "swing", tint: "edge" }),
    figure("claw", "targets", 0.4, 1700, { at: 2300, motion: "close", tint: "core" }),
    { ...lightUp("center", 0.9, 8, 1600), at: 500 },
  ]),
  whirlwind: buildZone(CYCLONE, "blade-swing", [
    puff("mist", "center", null, 5600, 900, { strength: 0.15, swirl: 5 }),
    ...FUNNEL.map(([at, radius, height, rise]) => raiseShell(radius, height, 5000 - at, { at, rise, tint: "edge", trim: "body", opacity: 1 })),
    wind("spiral", "center", 3, 1.3, 0.18, 4600, { turns: 1.1, to: 1.7, tint: "body" }),
    { kind: "vortex", from: "impact", at: 0, lasts: 5000, place: "center", turn: 1 },
    toss("grain", "center", "swirl", 120, 4.5, 0.14, { lasts: 4600, pull: -1.5, tint: "edge" }),
    toss("shard", "center", "swirl", 45, 4, 0.22, { at: 200, lasts: 4400, pull: -1.5, tint: "dark" }),
    toss("leaf", "center", "swirl", 40, 3.2, 0.17, { at: 500, lasts: 4200, pull: -1.2, tint: "edge" }),
    leave("blown", "center", 4, 5000, 900),
    react("shake", 0.5, 1600, { at: 300 }),
  ]),
  "abi-dalzims-horrid-wilting": present("burst", WITHERING, [
    gather(0.2, 18),
    leave("cracks", "center", 6, 4600, 700),
    { ...leave("cracks", "targets", 3, 4200, 700), at: 400 },
    leave("dust", "center", null, 4600, 2000),
    ...[0, 500, 1000].map((at) => toss("grain", "center", "rise", 36, 1.4, 0.17, { at, lasts: 1900, pull: -3, tint: "body" })),
    ...[150, 800].map((at) => toss("grain", "targets", "rise", 24, 1.6, 0.14, { at, lasts: 1700, pull: -2.5, tint: "core", when: "hit" })),
    ...[[-0.45, 250], [0.45, 650], [0, 1050]].map(([side, at]) => figure("drop", "targets", 0.45, 1800, { at, shift: [side, 0], tint: "body", when: "hit" })),
    ...drawFigures("drop", [[-2.2, 0.5], [1.9, -0.7], [0.4, 2]], 0.65, 2200, { at: 400, stands: "chest", motion: "rise", tint: "core" }, 350),
    lightUp("center", 1.4, 7, 900),
  ], [say("necrotic-hit", "center", 0.75), say("mist-in", "center", 0.5, { at: 300 })]),
  "circle-of-death": present("burst", OSSUARY, [
    gather(0.22, 20),
    prop("bone", "bone", "center", "ground", 0.75, 2800, { count: 15, radius: 2, points: "along", tint: "core", trim: "body", opensMs: 400 }),
    toss("grain", "center", "swirl", 90, 1.8, 0.1, { lasts: 1600, pull: 0, tint: "core" }),
    ...DEATH_WAVE.map(([at, radius, height]) => raiseShell(radius, height, 1100, { at, tint: "dark", trim: "core", opacity: 0.95 })),
    { ...puff("murk", "center", null, 2800, 1400, { strength: 0.18, swirl: 0.4 }), at: 400 },
    toss("shard", "center", "ball", 130, 12, 0.3, { at: 800, opensMs: 900, lasts: 1800, tint: "dark" }),
    { ...leave("slick", "center", null, 3000, 900), at: 900 },
    onHit(puff("murk", "targets", 0.8, 1200, 300, { at: 1400, strength: 0.6 })),
    react("flinch", 0.7, 400, { at: 1200 }),
  ], [say("veil-fall", "center", 0.7), say("necrotic-hit", "center", 0.85, { at: 800 })]),
  "meteor-swarm": present("burst", CATACLYSM, [
    gather(0.26, 24, 520),
    { kind: "fall", from: "impact", at: 0, lasts: 3600, matter: "molten", rocks: 4, meters: 4.5, size: 2.4, gapMs: 320, fallMs: 520 },
    ...flashAt([0, 320, 640, 960], 4, 9),
    puff("blaze", "center", 3.5, 2200, 1000, { at: 500, strength: 0.25 }),
    puff("murk", "center", 8, 3400, 1500, { at: 1200, strength: 0.12 }),
    onHit(burst("targets", "ball", 26, 4, { at: 500, tint: "core" })),
  ], [say("fire-burst", "center", 0.95, { at: 0 }), say("thunder-hit", "center", 0.8, { at: 640 }), say("fire-embers", "center", 0.55, { at: 1150 })], 520),
  "otilukes-freezing-sphere": present("burst", PERMAFROST, [
    gather(0.12, 14),
    figure("bubble", "center", 0.3, 800, { stands: "chest", tint: "core" }),
    figure("snowflake", "center", 0.22, 800, { stands: "chest", motion: "turn", tint: "body" }),
    toss("petal", "center", "ball", 110, 10, 0.2, { at: 500, opensMs: 800, lasts: 2400, tint: "core" }),
    toss("petal", "center", "ball", 60, 10, 0.17, { at: 700, opensMs: 900, lasts: 2400, tint: "body" }),
    figure("bubble", "center", 2.6, 2800, { at: 550, stands: "floor", tint: "body" }),
    figure("snowflake", "center", 1.5, 2800, { at: 650, stands: "floor", motion: "turn", tint: "core" }),
    { ...puff("frost", "center", null, 2400, 700, { strength: 0.4 }), at: 500 },
    { ...leave("frost", "center", null, 4000, 800), at: 550 },
    { ...lightUp("center", 3, 10, 500), at: 500 },
    onHit(burst("targets", "fan", 22, 3.2, { at: 650, tint: "core" })),
  ], [say("frost-gather", "center", 0.5), say("frost-blast", "center", 0.9, { at: 500 })]),
  sunburst: present("burst", CORONA, [
    gather(0.3, 26, 320),
    puff("glow", "center", 1.3, 1600, 200, { strength: 1, swirl: 0 }),
    prop("orb", "light", "center", "body", 1.3, 2500, { at: 100, lift: 1.5, tint: "core", trim: "core", glow: 0.9, opensMs: 300 }),
    ...SUN_SHELLS.map((width, index) => drape("murk", "dome", "center", width, width * 0.4, 500, { at: 150 + index * 170, tint: "core", trim: "body", opacity: 0.45 })),
    prop("spear", "light", "center", "body", 2, 2100, { at: 250, count: 16, radius: 2.3, lift: 1.6, points: "out", motion: "spread", turns: 0.05, tint: "body", trim: "edge", glow: 1, opensMs: 500 }),
    prop("spear", "light", "center", "body", 2, 1700, { at: 450, count: 12, radius: 1.5, lift: 2.3, points: "out", motion: "spread", turns: -0.08, tint: "core", trim: "body", glow: 0.8, opensMs: 450 }),
    burst("center", "ball", 130, 14, { at: 150, opensMs: 500, lasts: 1100, pull: 0, size: 0.06, tint: "body" }),
    burst("center", "ball", 90, 20, { at: 500, lasts: 700, pull: 0, size: 0.05, tint: "core" }),
    burst("center", "ball", 70, 11, { at: 950, lasts: 900, pull: 0, size: 0.05, tint: "edge" }),
    leave("light", "center", null, 3600, 600),
    lightUp("center", 4, 18, 900),
    onHit({ kind: "slash", from: "impact", at: 500, lasts: 1100, form: "sun", size: 0.9 }),
  ], [say("radiant-hit", "center", 0.95), say("fire-burst", "center", 0.45)]),
};
