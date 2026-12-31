import type { EffectPresentation, EffectStep } from "./effect-steps";
import { heaveStones, ACID, ARCANE, type BoltLook, buildBlast, buildBolt, buildBoon, buildCurse, buildHaze, buildHealing, buildPillar, buildSpray, buildShot, buildZone, burst, circle, drawStrands, figure, fly, FLAME, FROST, gather, GRAVE, grow, leave, LIFE, lick, lightUp, MOON, onHit, paint, PILLAR_FALLS, POISON, present, puff, RADIANT, say, spray, THUNDER, toss, VIOLET, plate, prop, react, wind, pour, buildArrival, inscribe, summon, fume, overgrow, stream, shine, breath } from "./presentation-parts";

const FIRE_BOLT: BoltLook = { palette: FLAME, head: "flame", width: 0.07, tailMs: 240, speed: 52, cloud: "fire", form: "rise", launch: "fire-launch", hit: "fire-hit" };
const splashAcid = (place: "targets" | "center", size: number): readonly EffectStep[] => [
  pour("crown", place, 1, size, 1250, { clear: 0.7, foam: 0.3, glow: 0.1 }),
  pour("crown", place, 1, size * 0.62, 900, { at: 420, clear: 0.62, foam: 0.3, glow: 0.1 }),
  pour("pool", place, 1, size * 1.2, 3000, { at: 160, opensMs: 800, clear: 0.85, foam: 0.15, glow: 0.04 }),
];
/// Мутна зелена рідина, а не світло.
/// Дві краплі зливаються дорогою, тож летять найдовше, як дозволяє кидок.
const ACID_DROPS: EffectStep = { kind: "flight", from: "flight", at: 0, path: "straight", head: "drops", width: 0.135, tailMs: 60, metersPerSecond: 9, minMs: 420, maxMs: 450, gapMs: 60 };
const FROST_PACE = { minMs: 240, maxMs: 380 };

/// Найуживаніші закляття обох редакцій: рядок таблиці міняє лише колір, розмір і ритм.
export const COMMON_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "burning-hands": present("cone", FLAME, [
    gather(0.15, 16), lick("bright", "hand", 10, 0.16, 0.05, 900, { from: "start" }), puff("jet", "center", null, 1300, 520, { strength: 1 }),
    spray(110, 520), lightUp("source", 2.6, 7, 700), leave("scorch", "center", null, 2400, 520),
  ], [say("fire-burst", "source", 0.75)]),
  "dragons-breath": buildSpray({ ...FLAME, body: "#ff9a2e" }, "jet", "fire-burst", ["body"], "scorch"),
  "aganazzars-scorcher": present("cone", { ...FLAME, body: "#ff641a" }, [
    gather(0.15, 16), puff("jet", "center", null, 1500, 850, { strength: 0.9, swirl: 0.2 }),
    spray(50, 850, { size: 0.022, tint: "core" }), spray(40, 850, { lasts: 1900, size: 0.05, tint: "dark", chip: "grain" }),
    lightUp("source", 2.6, 7, 700), leave("scorch", "center", null, 4200, 1000),
  ], [say("fire-burst", "source", 0.75)]),
  "color-spray": buildSpray(paint("#ffe36e", "#ff5fae", "#4fc3ff", "#3a3350"), "frost", "arcane-hit", ["core", "body", "edge"]),
  "fire-bolt": buildBolt({ ...FIRE_BOLT, width: 0.09, tailMs: 260, form: "fan", after: [25, 55, 85].map((at) => ({ ...fly("wander", "dart", 0.022, 160, 52), at })) }),
  "scorching-ray": buildBolt({ ...FIRE_BOLT, width: 0.055, tailMs: 380, speed: 64, gapMs: 210 }),
  "ray-of-frost": present("projectile", paint("#eaf7ff", "#8cc6e6", "#6fa9c8", "#5d7c90"), [
    gather(0.1, 12), stream("bright", 0.06, 650, 30, FROST_PACE), fly("straight", "shaft", 0.2, 650, 30, FROST_PACE), { ...fly("wander", "shaft", 0.1, 650, 30, FROST_PACE), at: 40 },
    onHit(puff("mist", "targets", 1, 900, 110, { strength: 1 })), onHit(burst("targets", "fan", 40, 4.6)), toss("grain", "targets", "ball", 60, 5, 0.05, { lasts: 900, pull: 7, tint: "core", when: "hit" }),
    onHit(overgrow("islands", "body", 0.85, 2300, { opensMs: 160, glow: 0.3 })), onHit(puff("mist", "targets", 0.55, 1600, 300, { at: 350, swirl: 0.2, strength: 0.5 })), react("flinch", 0.7),
  ], [{ name: "frost-gather", from: "flight", at: 0, gain: 0.5, place: "source" }, say("frost-hit", "targets", 0.75, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], 170),
  "guiding-bolt": buildBolt({ palette: RADIANT, head: "dart", width: 0.13, tailMs: 420, speed: 44, cloud: "glow", meters: 0.95, form: "swirl", launch: "spell-pass", hit: "radiant-hit", after: [{ ...circle("crown", "targets", 0.36, 0, 2, 2200), when: "hit" }] }),
  "poison-spray": buildShot(POISON, [0, 40, 80].map((at) => ({ ...fly("wander", "shaft", 0.2, 320, 14), at })), "mist-out", [
    puff("murk", "hand", 0.35, 650, 140, { from: "flight", swirl: 1.5, strength: 1 }),
    onHit(puff("mist", "targets", 0.9, 800, 160, { strength: 1 })), onHit(burst("targets", "fan", 34, 4.6)),
  ], [say("acid-hit", "targets", 0.75, { when: "hit" })]),
  "acid-splash": buildBolt({ palette: ACID, head: "dart", width: 0.09, tailMs: 200, speed: 26, gapMs: 40, cloud: "mist", meters: 0.6, form: "fan", launch: "spell-pass", hit: "acid-hit", after: [ACID_DROPS, onHit(leave("slick", "targets", 1, 3000, 160)), ...splashAcid("targets", 0.62).map(onHit)] }),
  "sacred-flame": present("pillar", paint("#ffe2c8", "#ff9a3c", "#d96a1e", "#6a4a1e"), [
    gather(0.14, 12), stream("bright", 0.12, 900, 26, { course: "fall", minMs: 300, maxMs: 300 }), onHit(lick("bright", "targets", 18, 0.45, 0.3, 1100, { at: 60, on: "shoulders" })),
    onHit(lick("bright", "targets", 14, 0.35, 0.22, 1500, { at: 380 })), onHit(lick("bright", "targets", 16, 0.4, 0.5, 1500, { at: 1000, on: "feet" })),
    onHit(burst("targets", "rise", 26, 0.9, { at: 1500, lasts: 1600, pull: -0.4, size: 0.02 })), onHit(lightUp("targets", 1.4, 2.6, 2600)), react("flinch", 0.5),
  ], [say("radiant-hit", "targets", 0.7, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),
  "flame-strike": buildPillar(paint("#ffcf80", "#ff8a2a", "#d8420c", "#4d4139"), 1700, 1, "fire-burst", [puff("fire", "center", 2.6, 1500, 320, { at: 120, strength: 0.9 }), leave("scorch", "center", null, 6500, 200)]),
  "moonbeam": present("pillar", MOON, [
    gather(0.18, 16),
    puff("shaft", "center", null, 4200 + PILLAR_FALLS, PILLAR_FALLS, { from: "start", at: PILLAR_FALLS, tall: 8, lean: 0, strength: 1, swirl: 0 }),
    leave("pool", "center", 1.9, 4200, 200),
    burst("center", "swirl", 40, 0.35, { lasts: 3600, pull: 0.05, size: 0.018, tint: "core" }),
    lightUp("center", 1.3, 4, 3600),
  ], [say("radiant-hit", "center", 0.8)], PILLAR_FALLS * 2),
  "web": buildZone(paint("#ffffff", "#d9dde4", "#8d94a3", "#7d828c"), "veil-fall", [drawStrands("web", 96, 0.022)]),
  "entangle": buildZone(paint("#b89a6a", "#6b4a2a", "#3a2614", "#150d06"), "step-grass", [
    drawStrands("vines", 80, 0.06), leave("roots", "center", null, 5600, 800), burst("center", "ball", 60, 3, { pull: 12, size: 0.06, tint: "edge", chip: "grain", lasts: 900 }),
    onHit(grow("shoot", "targets", 14, 0.4, 0.35, 4800, { glow: 0, opensMs: 700 })),
  ]),
  "spike-growth": buildZone(paint("#e0c99a", "#8b7442", "#454520", "#1d2110"), "step-grass", [drawStrands("thorns", 230, 0.11), leave("roots", "center", null, 5600, 800)]),
  "grease": present("zone", paint("#f3e8c4", "#5a4520", "#4a3c1e", "#120d06"), [
    gather(0.14, 12), leave("slick", "center", null, 5600, 900), pour("pool", "center", 1, 1.3, 5400, { opensMs: 1500, clear: 0.3 }), pour("crown", "center", 3, 0.2, 700, { radius: 0.7, clear: 0.1 }), react("flinch", 0.7, 300, { at: 500 }),
  ], [say("acid-hit", "center", 0.6)], 240),
  "fog-cloud": buildHaze(paint("#f3f6f8", "#cfd8df", "#97a5b1", "#5f6b76"), "mist", 1.3, "mist-in"),
  "cloudkill": buildZone(paint("#cfd09a", "#74804a", "#38442a", "#12170d"), "mist-in", [
    fume("center", null, 1.7, 6200, { form: "bank", opensMs: 3600, strength: 1.25 }), react("shake", 0.6, 1800, { at: 1300 }),
  ]),
  "darkness": buildHaze(paint("#2a2438", "#0d0a16", "#07050c", "#020103"), "murk", 3.6, "necrotic-hit"),
  "bless": buildBoon(RADIANT, [circle("wrap", "targets", 0.5, 0, 2, 1500), circle("crown", "targets", 0.27, 0, 1, 2200)], [leave("light", "targets", 0.9, 1500)], "radiant-hit"),
  "guidance": buildBoon(LIFE, [circle("crown", "targets", 0.25, 0, 2, 1800)]),
  "shield-of-faith": buildBoon(RADIANT, [circle("wrap", "targets", 0.62, 0, 4, 1900)], [puff("glow", "targets", 1.05, 1300, 260, { strength: 0.3 })], "shield-glass"),
  "mage-armor": buildBoon(ARCANE, [], [
    plate("armour", "glass", "targets", 2600, { opensMs: 800, trim: "core", glow: 1 }), puff("glow", "targets", 0.95, 1500, 400, { strength: 0.35 }), lightUp("targets", 2, 4, 900, { at: 500 }),
  ]),
  "haste": buildBoon(paint("#fffbe0", "#ffd24f", "#3fc7d8", "#2b3a3c"), [circle("wrap", "targets", 0.55, 0, 3, 1100)], [
    { kind: "vortex", from: "impact", at: 0, lasts: 700, place: "targets", turn: -1 }, lightUp("targets", 1.5, 3),
  ]),
  "hex": buildCurse(VIOLET, 3, "necrotic-hit"),
  "hunters-mark": buildCurse(paint("#fff0c4", "#e07b2c", "#7e2d12", "#1c0d07"), 4, "arcane-hit"),
  "toll-the-dead": present("curse", GRAVE, [
    gather(0.14, 12),
    prop("bell", "shadow", "targets", "behind", 1.5, 2800, { motion: "swing", opensMs: 450, tint: "edge", trim: "edge", ends: "break" }),
    ...[60, 700, 1350].map((at, index) => ({ ...leave("ring", "targets", 2.4 - index * 0.5, 620, 500), at })),
    puff("murk", "targets", 0.8, 900, 220, { swirl: -1.4, strength: 0.35 }),
    react("flinch", 0.6, 300, { at: 60 }),
  ], [say("necrotic-hit", "targets", 0.55)]),
  "find-familiar": buildArrival(paint("#fff1cf", "#a98a66", "#d9ae62", "#3a2a1c"), "arcane-hit", [
    inscribe("paw", "chalk", "center", 0.34, 3200, { count: 5, around: 0.95, drawMs: 700, glow: 0.7 }),
    summon("rat", "hide", "center", 0.8, 4200, { at: 700, opensMs: 800, turn: 0.9, glow: 0.25 }),
    puff("mist", "center", 0.6, 1000, 300, { at: 300, swirl: 2.4, strength: 0.4 }), burst("center", "swirl", 40, 1.6, { lasts: 1700, pull: -0.3, tint: "core" }), leave("light", "center", 1.1, 4200, 700), lightUp("center", 2.6, 4, 1900),
    { ...leave("dust", "center", 0.8, 3000, 300), at: 1300 }, toss("grain", "center", "ball", 26, 1.8, 0.035, { at: 1350, lasts: 700, pull: 6, tint: "edge" }),
  ]),
  "conjure-animals": buildArrival(paint("#e6e4da", "#7f848c", "#a9b35a", "#25262b"), "spirits-rise", [
    ...[[-1.5, -0.7, 0], [1.5, -0.5, 160], [0, 1, 320]].map(([aside, ahead, at]): EffectStep => summon("wolf", "hide", "center", 1.5 + at / 1000, 4300, { at: 350 + at, opensMs: 900, aside, ahead, turn: aside * -0.45, glow: 0.2 })),
    toss("leaf", "center", "swirl", 60, 3.2, 0.08, { lasts: 2400, pull: -0.2, tint: "edge" }), puff("mist", "center", 1.9, 1100, 400, { swirl: 2.4, strength: 0.5 }), burst("center", "rise", 46, 1.6, { at: 250, lasts: 1700, pull: -0.5, tint: "core" }),
    ...[1250, 1410, 1570].map((at) => toss("grain", "center", "ball", 16, 3, 0.05, { at, lasts: 800, pull: 9, tint: "dark" })), { ...leave("dust", "center", 2.2, 3000, 300), at: 1250 },
    lightUp("center", 2, 6, 1400), leave("roots", "center", 2.2, 4200, 800),
  ]),
  "spiritual-weapon": present("summon", paint("#eafffb", "#3cd4bc", "#15806e", "#06201c"), [
    gather(0.18, 18),
    prop("hammer", "glass", "center", "chest", 1.9, 900, { motion: "open", opensMs: 450, lift: -0.1, glow: 0.9, tint: "body", trim: "core" }),
    onHit(prop("hammer", "glass", "targets", "chest", 1.9, 1200, { at: 850, lift: -0.05, motion: "fall", opensMs: 300, points: "down", glow: 0.9, tint: "body", trim: "core", ends: "break" })),
    burst("targets", "ball", 30, 2.4, { at: 1150, lasts: 900, pull: 1, size: 0.024, tint: "core" }),
    { kind: "slash", from: "impact", at: 1150, lasts: 500, form: "cut", size: 1, when: "hit" },
    react("flinch", 1, 300, { at: 1150 }),
    lightUp("targets", 2.6, 4, 600, { at: 1150, when: "hit" }),
  ], [say("radiant-hit", "center", 0.5), say("blunt-hit", "targets", 0.6, { at: 1150, when: "hit" })]),
  "thunderwave": present("burst", THUNDER, [
    gather(0.2, 16),
    { ...wind("front", "source", 2, 4.6, 0.4, 1150, { opensMs: 700, to: 1.15 }), tint: "body" },
    puff("mist", "center", null, 1700, 700, { swirl: 0.2, strength: 0.16 }),
    burst("center", "cone", 80, 9, { opensMs: 700, lasts: 1100, pull: 1, size: 0.018, tint: "body" }),
    { kind: "crystals", from: "impact", at: 0, lasts: 2400, opensMs: 700, amount: 30, size: 0.26, matter: "stone", breaks: true },
    leave("dust", "center", null, 3200, 700), lightUp("source", 2.6, 8, 260), react("flinch", 1),
  ], [say("thunder-hit", "source", 0.95)]),
  "shatter": buildBlast(paint("#ffffff", "#d3c9f2", "#8a78c8", "#3a3733"), "ball", "center", "thunder-hit", [heaveStones(26), toss("shard", "center", "ball", 44, 8, 0.13)]),
  "healing-word": buildHealing(),
  /// Слово на видиху: тепла хмарка подиху пливе від губ заклинача й дорогою ділиться до губ кожного, той вдихає на повні груди, струшується, і засохла кров та бруд лущаться з тіла додолу.
  "mass-healing-word": present("voice", paint("#fff2e0", "#f4b46a", "#5e2a1c", "#1e0d0a"), [
    gather(0.12, 10), breath("source", "across", 0.5, 1500, { from: "start", at: 60 }),
    onHit(breath("targets", "in", 0.45, 750)), onHit(overgrow("whole", "body", 0.24, 2300, { at: 180, opensMs: 1100, glow: 0.12, matter: "flush", palette: paint("#ffd6a0", "#cf7a58", "#7a2a1c", "#2a0f0a") })),
    onHit(overgrow("islands", "body", 0.6, 1500, { opensMs: 60, glow: 0 })), react("shake", 0.45, 750, { at: 600 }),
    ...[620, 820, 1060].map((at) => onHit(toss("grain", "targets", "rise", 26, 2.2, 0.075, { at, lasts: 1500, pull: 5, tint: "edge" }))),
    onHit(toss("grain", "targets", "rise", 60, 1.8, 0.032, { at: 680, lasts: 1500, pull: 5, tint: "edge" })), onHit({ ...leave("dust", "targets", 0.7, 1700, 300), at: 1050 }),
    onHit(breath("targets", "out", 0.4, 900, { at: 1500 })), onHit(lightUp("targets", 0.7, 2.4, 1100, { at: 350 })),
  ], [say("heal-breath", "source", 0.5, { from: "start", at: 40 }), say("heal-breath", "targets", 0.6)], 850),
  "mass-cure-wounds": buildHealing([leave("light", "center", null, 1700, 600)]),
};

/// 2024: кислота бризкає зоною, а не в дві обрані істоти.
export const COMMON_2024: Readonly<Record<string, EffectPresentation>> = {
  "acid-splash": buildZone(ACID, "acid-hit", [ACID_DROPS, burst("center", "ball", 70, 5, { pull: 8 }), puff("mist", "center", null, 900, 180, { strength: 0.5 }), leave("slick", "center", null, 3000, 200), ...splashAcid("center", 0.7)]),
};
