import type { EffectPresentation, EffectStep } from "../effect-steps";
import { buildZone, burst, circle, fly, gather, leave, lightUp, onHit, paint, present, puff, say, toss, wind, lick, prop, react, double, overgrow, swarm, rift, inscribe, limb, summon, pour } from "../presentation-parts";

const BLACKSTAR = paint("#d8c8ff", "#4a3470", "#1c1030", "#030106");
const EMBERBEAD = paint("#fff6d8", "#ff9a20", "#e0400a", "#4a1c08");
const DELERIUM = paint("#f8e4ff", "#c46cf0", "#7a28b8", "#240a38");
const FAULT = paint("#f0dcb8", "#b08858", "#6e4a2a", "#1e1208");
const SMOULDER = paint("#ffd890", "#8a2c0a", "#2a1c18", "#0c0908");
const UPDRAFT = paint("#f4fffb", "#a8ecd8", "#4cb8a0", "#1a4038");
const MADNESS = paint("#c8c0e0", "#5a4a78", "#241a38", "#040208");
const VITRIOL = paint("#eeffb0", "#7f961c", "#4c5a12", "#222c04");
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

const flashAt = (times: readonly number[], strength: number, meters: number): EffectStep[] =>
  times.map((at) => ({ ...lightUp("center", strength, meters, 280), at }));
/// Мить, річ, матерія, розмір, кількість, радіус і висота: зірване з землі висить на різних ярусах.
const TORN = [[300, "shard", "stone", 0.75, 3, 1.3, 1], [500, "jug", "wood", 0.5, 1, 0, 1.9], [600, "shard", "stone", 0.45, 7, 2.4, 1.8], [800, "hammer", "metal", 0.8, 2, 1.9, 1.4]] as const;
const BEAD_SWELLS = [[0, 0.4, 1200, "melt"], [900, 0.65, 1000, "melt"], [1800, 1.25, 900, "break"]] as const;

/// Радіус, кут і мить кожного з чотирьох ударів.
const STRIKES = [[2, -1.4, 0], [2.1, 1.1, 320], [1.9, 2.8, 640], [1.4, 0.1, 960]] as const;
/// Зсув по радіусу й куту та висота скалки: три нерівні скалки складаються у вінець.
const CROWN = [[0, 0, 2], [0.4, 0.14, 1.3], [-0.4, -0.18, 0.9]] as const;
/// Мить, радіус, кут, висота й розмір: обличчя в темряві дивляться на того, хто спереду.
const FACES = [[500, 1.6, -0.9, 1.9, 1.5], [900, 2.5, 0.75, 0.5, 1], [1300, 1.2, 0.2, 2.6, 1.9], [1800, 2.5, -0.35, 1.1, 0.9], [2300, 1.9, 1.1, 1.5, 1.3]] as const;
/// Радіус, кут, висота й розмір завислих уламків.
const HOVERING = [[1.2, -0.6, 1.2, 0.6], [2.4, 1.4, 0.6, 0.35], [1.8, 2.7, 2.1, 0.5], [0.6, 0.9, 2.6, 0.3], [2.2, -2.2, 1.6, 0.75]] as const;

export const ZONES_AND_BLASTS_HIGH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "dark-star": buildZone(BLACKSTAR, "necrotic-hit", [
    prop("orb", "shadow", "center", "ground", 2, 5000, { lift: 0.35, opensMs: 900, tint: "dark", trim: "body", glow: 0.35 }),
    wind("rings", "center", 2, 1.3, 0.14, 4600, { at: 500, to: 0.55, turns: 1, tint: "edge" }),
    puff("murk", "center", 1.5, 4800, 800, { strength: 1, swirl: -3.5 }),
    toss("shard", "center", "inward", 60, 4, 0.2, { lasts: 1800, pull: 0, tint: "body" }),
    toss("grain", "center", "inward", 60, 4, 0.12, { at: 1200, lasts: 1800, pull: 0, tint: "core" }),
    toss("shard", "center", "swirl", 45, -3.2, 0.15, { at: 500, lasts: 3800, pull: 0, tint: "edge" }),
    { kind: "vortex", from: "impact", at: 0, lasts: 4200, place: "center", turn: -1 },
    leave("cracks", "center", 4, 4800, 900),
  ]),
  "delayed-blast-fireball": present("burst", EMBERBEAD, [
    gather(0.2, 18),
    { kind: "flight", from: "flight", at: 0, path: "arc", head: "flame", width: 0.05, tailMs: 260, metersPerSecond: 30, minMs: 220, maxMs: 420, gapMs: 0 },
    ...BEAD_SWELLS.map(([at, size, lasts, ends]) => prop("orb", "light", "center", "body", size, lasts, { at, ends, tint: "body", trim: "edge", glow: 0.9, opensMs: 80 })),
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
    ...STRIKES.flatMap(([radius, turn, at]) => [
      prop("shard", "light", "center", "ground", 2, 900, { at, radius, turn, motion: "fall", points: "down", ends: "break", tint: "core", trim: "body", glow: 1, opensMs: 420 }),
      ...CROWN.map(([out, aside, size]) => prop("shard", "glass", "center", "ground", size, 3000, { at: at + 420, radius: radius + out, turn: turn + aside, motion: "open", ends: "break", tint: "body", trim: "core", glow: 0.6, opensMs: 250 })),
    ]),
    ...flashAt([420, 740, 1060, 1380], 3, 6),
    ...[420, 740, 1060, 1380].map((at) => toss("shard", "center", "ball", 28, 6, 0.18, { at, lasts: 900, pull: 7, tint: "edge" })),
    { kind: "crystals", from: "impact", at: 1200, lasts: 2400, opensMs: 500, amount: 20, size: 0.55, meters: 3, breaks: true },
    leave("cracks", "center", 5, 3200, 800),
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
    lick("bright", "center", 20, 0.9, 1.1, 4200, { at: 900 }),
    ...[[500, 0.5, 1.6], [1800, 0.8, 2.2], [3100, 0.6, 1.8]].map(([at, size, spread]) => lick("bright", "center", 16, size, spread, 1600, { at })),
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
    puff("murk", "center", null, 6200, 900, { strength: 0.18, swirl: -0.4 }),
    puff("murk", "center", 3, 6000, 900, { strength: 0.35, swirl: -0.8 }),
    ...FACES.map(([at, radius, turn, lift, size]) => prop("mask", "bone", "center", "ground", size, 3000, { at, radius, turn, lift, motion: "tremble", opensMs: 900, tint: "body", trim: "core", glow: 0.25 })),
    { ...lightUp("center", 0.7, 6, 1500), at: 900 },
  ]),
  "mephitic-vapors": buildZone(VITRIOL, "acid-hit", [
    pour("pool", "center", 1, 1.5, 5800, { opensMs: 2200, clear: 0.1, foam: 0.7 }),
    puff("murk", "center", 2.6, 5000, 1500, { at: 400, strength: 0.3, swirl: 1 }),
    { kind: "crystals", from: "impact", at: 0, lasts: 5400, opensMs: 500, amount: 18, size: 0.45, meters: 4, matter: "stone" },
    ...[[900, 0.9], [1900, 2], [2900, 1.4], [3900, 2.4]].map(([at, radius]) => pour("crown", "center", 5, 0.2, 900, { at, radius })),
    puff("mist", "center", null, 5200, 2600, { at: 500, strength: 0.18, swirl: -1 }),
    ...[600, 1800, 3000].map((at) => toss("grain", "center", "rise", 34, 0.7, 0.07, { at, lasts: 1700, pull: -0.35, tint: "core" })),
  ]),
  "ravenous-void": buildZone(ABYSS, "force-hit", [
    rift("round", "void", "center", 2.9, 3, 5600, { rise: 0.1, turn: 0, opensMs: 900, glow: 1.2 }),
    leave("cracks", "center", 4.5, 5600, 700),
    toss("shard", "center", "swirl", 80, 4.4, 0.2, { lasts: 4600, pull: 0.9, tint: "core" }),
    toss("grain", "center", "inward", 70, 4, 0.14, { at: 700, lasts: 1900, pull: 0, tint: "body" }),
    toss("grain", "center", "inward", 60, 4, 0.12, { at: 2300, lasts: 1900, pull: 0, tint: "edge" }),
    { kind: "crystals", from: "impact", at: 200, lasts: 3000, opensMs: 600, amount: 16, size: 0.45, meters: 4, matter: "stone", breaks: true },
    puff("murk", "center", 1.2, 5200, 900, { strength: 0.7, swirl: -4 }),
  ]),
  "reverse-gravity": buildZone(LEVITY, "weave-hum", [
    leave("cracks", "center", 6, 4600, 500),
    { kind: "crystals", from: "impact", at: 0, lasts: 1100, opensMs: 300, amount: 30, size: 0.3, meters: 4, matter: "stone", breaks: true },
    toss("shard", "center", "rise", 46, 0.3, 0.36, { at: 200, lasts: 3200, pull: -2.4, tint: "dark" }),
    toss("shard", "center", "rise", 18, 0.2, 0.7, { at: 500, lasts: 3200, pull: -1.5, tint: "edge" }),
    toss("grain", "center", "rise", 70, 0.4, 0.07, { at: 100, lasts: 3000, pull: -2.6, tint: "dark" }),
    ...TORN.map(([at, form, matter, size, count, radius, lift]) => prop(form, matter, "center", "ground", size, 2900 - at, { at, count, radius, tall: 1.1, lift, turns: 0.05, isCrossed: true, ends: "break", tint: "body", trim: "edge", opensMs: 800 })),
    onHit(double("solid", "targets", "split", [0, 0, 1.6], 3200, { at: 300, glow: 0, opensMs: 1100 })),
    ...([[2800, 5, 1.2, 0.7], [2950, 7, 2.4, 0.45]] as const).map(([at, count, radius, size]) => prop("shard", "stone", "center", "ground", size, 1500, { at, count, radius, tall: 0.5, isCrossed: true, motion: "fall", points: "down", ends: "break", tint: "body", trim: "edge", opensMs: 450 })),
    burst("center", "ball", 40, 3, { at: 3350, lasts: 700, pull: 9, size: 0.09, tint: "dark", chip: "grain" }),
  ]),
  symbol: present("touch", GLYPHWORK, [
    gather(0.16, 16),
    inscribe("seal", "carved", "center", 0.9, 4200, { drawMs: 600, lightsMs: 300, glow: 0.9 }),
    inscribe("band", "carved", "center", 2.1, 3800, { at: 450, drawMs: 500, lightsMs: 300, glow: 0.8 }),
    inscribe("script", "carved", "center", 3.4, 3400, { at: 800, drawMs: 700, lightsMs: 400, glow: 0.7 }),
    { ...circle("sigil", "center", 1.1, 3, 2, 900), at: 850 },
    { ...leave("ring", "center", null, 1800, 1100), at: 900 },
    burst("center", "ball", 90, 7, { at: 900, lasts: 1100, pull: 0.5, tint: "core" }),
    { ...lightUp("center", 3.2, 9, 900), at: 800 },
  ], [say("weave-hold", "center", 0.55), say("arcane-hit", "center", 0.8, { at: 850 })]),
  "unbind-gravity": buildZone(WEIGHTLESS, "spell-pass", [
    ...HOVERING.map(([radius, turn, lift, size]) => prop("shard", "stone", "center", "ground", size * 1.5, 3000, { radius, turn, lift, turns: 0.12, ends: "break", tint: "body", trim: "edge", opensMs: 700 })),
    toss("grain", "center", "rise", 50, 1.4, 0.1, { lasts: 1400, pull: -5, tint: "edge" }),
    toss("shard", "center", "cone", 40, 6, 0.34, { at: 1300, lasts: 1100, pull: 0, tint: "dark" }),
    toss("shard", "center", "cone", 40, -6, 0.34, { at: 2400, lasts: 1100, pull: 0, tint: "edge" }),
    burst("center", "ball", 40, 3, { at: 3300, lasts: 700, pull: 9, size: 0.1, tint: "dark", chip: "grain" }),
    onHit(double("solid", "targets", "split", [0, 0, 1.2], 1800, { at: 300, glow: 0, opensMs: 900 })),
    onHit(double("solid", "targets", "split", [1.6, 0, 0.3], 1800, { at: 2100, glow: 0, opensMs: 500 })),
    leave("cracks", "center", 4, 3600, 500),
  ]),
  weird: buildZone(TERROR, "psychic-hit", [
    puff("murk", "targets", 1, 4600, 900, { strength: 0.3, swirl: -1.8 }),
    { kind: "veil", from: "impact", at: 300, lasts: 3600 },
    onHit(double("shadow", "targets", "loom", [0, -0.5, 0], 4400, { at: 200, size: 2, opensMs: 900 })),
    limb("eye", "smoke", "center", 0.9, 3400, { at: 300, rise: 2.6 }),
    summon("spider", "smoke", "center", 1.5, 3200, { at: 1100, aside: -2 }),
    limb("jaw", "smoke", "center", 1.4, 2600, { at: 2100, rise: 0.6, aside: 2 }),
    react("shake", 0.6, 1800, { at: 700 }),
    { ...lightUp("center", 0.9, 8, 1600), at: 500 },
  ]),
  whirlwind: buildZone(CYCLONE, "blade-swing", [
    swarm("leaf", "center", 1300, 0.12, 5200, { meters: 1.8, height: 3, tint: "dark", trim: "edge", opensMs: 200 }),
    swarm("leaf", "center", 700, 0.09, 5200, { meters: 1.3, height: 3, tint: "body", trim: "core", opensMs: 250 }),
    ...([[0.45, 0.1, 0.14], [0.6, 0.5, 0.18], [0.8, 0.9, 0.22], [1.05, 1.3, 0.26], [1.3, 1.7, 0.3]] as const).map(([radius, to, width], level) => wind("rings", "center", 1, radius, width, 4800 - level * 120, { at: level * 120, to, tint: level % 2 ? "body" : "core" })),
    toss("grain", "center", "swirl", 80, 4.5, 0.08, { lasts: 4600, pull: -1.5, tint: "edge" }),
    toss("shard", "center", "swirl", 50, 3.6, 0.2, { at: 200, lasts: 4400, pull: -1.5, tint: "dark" }),
    onHit(double("solid", "targets", "split", [0, 0, 1.5], 4200, { at: 500, glow: 0, opensMs: 1400 })),
    leave("dust", "center", 1.6, 5000, 900),
    react("shake", 0.6, 2000, { at: 300 }),
  ]),
  "abi-dalzims-horrid-wilting": present("burst", WITHERING, [
    gather(0.2, 18),
    leave("cracks", "center", 6, 4600, 700),
    { ...leave("cracks", "targets", 3, 4200, 700), at: 400 },
    leave("dust", "center", null, 4600, 2000),
    ...[0, 500, 1000].map((at) => toss("grain", "center", "rise", 36, 1.4, 0.08, { at, lasts: 1900, pull: -3, tint: "body" })),
    ...[150, 800].map((at) => toss("grain", "targets", "rise", 30, 1.6, 0.07, { at, lasts: 1700, pull: -2.5, tint: "core", when: "hit" })),
    onHit(pour("jets", "targets", 7, 0.035, 2000, { at: 200, radius: 0.15, clear: 0.6 })),
    onHit(prop("orb", "glass", "targets", "overhead", 0.55, 2800, { at: 500, motion: "open", ends: "break", tint: "body", trim: "core", glow: 0.3, opensMs: 1800 })),
    onHit(overgrow("veins", "body", 0.7, 2600, { at: 900, glow: 0.1 })),
    react("shake", 0.5, 1400, { at: 300 }),
    lightUp("center", 1.4, 7, 900),
  ], [say("necrotic-hit", "center", 0.75), say("mist-in", "center", 0.5, { at: 300 })]),
  "circle-of-death": present("burst", OSSUARY, [
    gather(0.22, 20),
    toss("grain", "center", "swirl", 80, 1.8, 0.07, { lasts: 1000, pull: 0, tint: "core" }),
    { ...leave("ring", "center", null, 3200, 1700), at: 500 },
    { ...leave("ring", "center", null, 2600, 1900), at: 1100 },
    { ...puff("murk", "center", null, 3000, 2200, { strength: 0.08, swirl: 0.3 }), at: 500 },
    onHit(overgrow("veins", "body", 0.6, 2200, { at: 900, glow: 0.2 })),
    onHit(double("ghost", "targets", "split", [0, -0.2, 1.1], 1900, { at: 1100, pose: "lag", glow: 0.25, opensMs: 900 })),
    onHit(burst("targets", "rise", 30, 0.8, { at: 1100, lasts: 1600, pull: -1.4, size: 0.04, tint: "core" })),
    react("flinch", 0.7, 400, { at: 900 }),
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
    fly("arc", "dart", 0.06, 260, 32, { minMs: 180, maxMs: 300 }),
    prop("orb", "glass", "center", "ground", 0.4, 900, { lift: 0.8, opensMs: 80, ends: "break", tint: "core", trim: "body", glow: 0.8 }),
    pour("bubble", "center", 1, 2, 2400, { at: 600, opensMs: 450, clear: 0.75, foam: 0.35 }),
    toss("petal", "center", "ball", 110, 10, 0.2, { at: 600, opensMs: 800, lasts: 2400, tint: "core" }),
    toss("petal", "center", "ball", 60, 10, 0.17, { at: 800, opensMs: 900, lasts: 2400, tint: "body" }),
    { kind: "crystals", from: "impact", at: 700, lasts: 3200, opensMs: 500, amount: 26, size: 0.6, meters: 4, breaks: true },
    { ...puff("frost", "center", null, 2400, 500, { strength: 0.12 }), at: 150 },
    { ...leave("frost", "center", null, 4000, 800), at: 550 },
    { ...lightUp("center", 3, 10, 500), at: 500 },
    onHit(burst("targets", "fan", 22, 3.2, { at: 650, tint: "core" })),
  ], [say("frost-gather", "center", 0.5), say("frost-blast", "center", 0.9, { at: 500 })]),
  sunburst: present("burst", CORONA, [
    gather(0.3, 26, 320),
    puff("glow", "center", 1.2, 1500, 250, { strength: 0.45, swirl: 0 }),
    puff("pillar", "center", 5, 3100, 180, { from: "start", strength: 0.2, swirl: 0 }),
    leave("light", "center", null, 3600, 400),
    burst("center", "rise", 60, 0.5, { at: 600, lasts: 2400, pull: -0.5, size: 0.03, tint: "body" }),
    lightUp("center", 1.6, 14, 1800),
    onHit(double("shadow", "targets", "lie", [0, -1.8, 0], 2600, { at: 200, size: 1.6, glow: 0, opensMs: 200 })),
    onHit({ kind: "slash", from: "start", at: 0, lasts: 1700, form: "shaft", size: 1.2 }),
    react("flinch", 0.8, 600, { at: 250 }),
    react("shake", 0.3, 1200, { at: 900 }),
  ], [say("radiant-hit", "center", 0.95), say("fire-burst", "center", 0.45)]),
};
