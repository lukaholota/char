import type { EffectPresentation, EffectStep } from "./effect-steps";
import { SHAFT_FALLS_MS } from "./effect-timing";
import { ARCANE, type BoltLook, buildBlast, buildBolt, buildBoon, buildCurse, buildHaze, buildHealing, buildPillar, buildShot, buildSpray, buildSummon, buildZone, burst, circle, drape, drawStrands, figure, FLAME, fly, FOREST, FROST, gather, GRAVE, grow, heaveStones, leave, lick, LIFE, lightUp, MOON, onHit, paint, POISON, pour, present, puff, RADIANT, say, speak, spray, THUNDER, toss, VIOLET } from "./presentation-parts";

const FIRE_BOLT: BoltLook = { palette: FLAME, head: "flame", width: 0.07, tailMs: 240, speed: 52, cloud: "fire", form: "rise", launch: "fire-launch", hit: "fire-hit" };
const splashAcid = (place: "targets" | "center", size: number): readonly EffectStep[] => [
  pour("crown", place, 1, size, 750, { clear: 0.8, foam: 0.2, glow: 0.08 }),
  pour("pool", place, 1, size * 2, 2700, { at: 160, opensMs: 800, clear: 0.85, foam: 0.4, glow: 0.06 }),
];
/// Мутна зелена рідина, а не світло.
const ACID_WATER = paint("#eef2b0", "#a3b63a", "#6d7f22", "#2b3a0e");
/// Дві краплі зливаються дорогою, тож летять найдовше, як дозволяє кидок.
const ACID_DROPS: EffectStep = { kind: "flight", from: "flight", at: 0, path: "straight", head: "drops", width: 0.075, tailMs: 60, metersPerSecond: 9, minMs: 420, maxMs: 450, gapMs: 60 };

const FLAME_STRIKE_FALLS_MS = 460;
const clearPlate = (turn: number, rise: number) => drape("pane", "upright", "targets", 0.3, 0.24, 2200, { turn, rise, radius: 0.25, motion: "close", opacity: 0.5, tint: "core", trim: "body" });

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
  "ray-of-frost": buildBolt({ palette: FROST, head: "dart", width: 0.085, tailMs: 460, speed: 46, cloud: "frost", form: "ball", launch: "frost-gather", hit: "frost-hit", after: [{ kind: "crystals", from: "impact", at: 0, lasts: 1400, opensMs: 150, amount: 9, size: 0.95, course: "path", breaks: true, when: "hit" }, { ...leave("frost", "targets", 1.3, 2600), when: "hit" }] }),
  "guiding-bolt": buildBolt({ palette: RADIANT, head: "dart", width: 0.13, tailMs: 420, speed: 44, cloud: "glow", meters: 0.6, form: "swirl", launch: "spell-pass", hit: "radiant-hit", after: [
    onHit(grow("flower", "targets", 1, 0.42, 0, 3200, { glow: 1, opensMs: 700 })), onHit({ ...circle("crown", "targets", 0.36, 0, 2, 2200), at: 400 }),
  ] }),
  "poison-spray": buildShot(POISON, [0, 40, 80].map((at) => ({ ...fly("wander", "shaft", 0.2, 320, 14), at })), "mist-out", [
    puff("murk", "hand", 0.35, 650, 140, { from: "flight", swirl: 1.5, strength: 1 }),
    onHit(puff("mist", "targets", 0.9, 800, 160, { strength: 1 })), onHit(burst("targets", "fan", 34, 4.6)),
  ], [say("acid-hit", "targets", 0.75, { when: "hit" })]),
  "acid-splash": present("projectile", ACID_WATER, [
    gather(0.12, 8), ACID_DROPS, ...splashAcid("targets", 0.24).map(onHit), burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" }),
  ], [{ name: "spell-pass", from: "flight", at: 0, gain: 0.5, place: "source" }, say("acid-hit", "targets", 0.75, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], 170),
  "sacred-flame": present("pillar", RADIANT, [
    gather(0.14, 12), { kind: "slash", from: "impact", at: -SHAFT_FALLS_MS, lasts: 900 + SHAFT_FALLS_MS, form: "shaft", size: 1.1, when: "hit" },
    burst("targets", "rise", 40, 2.4, { lasts: 1000, pull: -1.2, when: "hit" }), puff("glow", "targets", 0.8, 800, 160, { strength: 0.5, when: "hit" }), leave("light", "targets", 1, 1100, 160), lightUp("targets", 2.4, 4, 700),
  ], [say("radiant-hit", "targets", 0.7, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),
  "flame-strike": present("pillar", paint("#ffcf80", "#ff8a2a", "#d8420c", "#4d4139"), [
    gather(0.18, 16), puff("pillar", "center", 0.7, 1700 + FLAME_STRIKE_FALLS_MS, FLAME_STRIKE_FALLS_MS, { from: "start", swirl: 0, strength: 1 }),
    { kind: "vortex", from: "start", at: 0, lasts: 1500, place: "center", turn: 1 },
    burst("center", "swirl", 130, 4, { from: "start", lasts: 1800, pull: -0.8, size: 0.05 }), lick("bright", "center", 24, 0.6, 1.3, 1500, { from: "start" }),
    lightUp("center", 3.4, 10, 850), leave("scorch", "center", null, 6500, 200),
  ], [say("fire-burst", "center", 0.8)], FLAME_STRIKE_FALLS_MS),
  "moonbeam": buildPillar(MOON, 4200, 0.95, "radiant-hit", [leave("light", "center", null, 4200, 200)]),
  "web": buildZone(paint("#ffffff", "#d9dde4", "#8d94a3", "#7d828c"), "veil-fall", [drawStrands("web", 96, 0.022)]),
  "entangle": buildZone(paint("#b89a6a", "#6b4a2a", "#3a2614", "#150d06"), "step-grass", [
    drawStrands("vines", 80, 0.06), leave("roots", "center", null, 5600, 800), burst("center", "ball", 60, 3, { pull: 12, size: 0.06, tint: "edge", chip: "grain", lasts: 900 }),
    onHit(grow("shoot", "targets", 14, 0.4, 0.35, 4800, { glow: 0, opensMs: 700 })),
  ]),
  "spike-growth": buildZone(paint("#e0c99a", "#8b7442", "#454520", "#1d2110"), "step-grass", [drawStrands("thorns", 230, 0.11), leave("roots", "center", null, 5600, 800)]),
  "grease": buildZone(paint("#f3e8c4", "#8a7544", "#4a3c1e", "#1a150b"), "acid-hit", [leave("slick", "center", null, 5600, 700)]),
  "fog-cloud": buildHaze(paint("#f3f6f8", "#cfd8df", "#97a5b1", "#5f6b76"), "mist", 1.3, "mist-in"),
  "cloudkill": buildHaze(paint("#e9f3a0", "#a9b83c", "#59671c", "#262c0c"), "mist", 1.4, "mist-in", [
    puff("murk", "center", null, 6200, 1300, { swirl: 0.9, strength: 0.6 }), leave("pool", "center", null, 6200, 1300),
  ]),
  "darkness": buildHaze(paint("#2a2438", "#0d0a16", "#07050c", "#020103"), "murk", 3.6, "necrotic-hit"),
  "bless": buildBoon(RADIANT, [circle("wrap", "targets", 0.5, 0, 2, 1500), circle("crown", "targets", 0.27, 0, 1, 2200)], [leave("light", "targets", 0.9, 1500)], "radiant-hit"),
  "guidance": buildBoon(LIFE, [circle("crown", "targets", 0.25, 0, 2, 1800)]),
  "shield-of-faith": buildBoon(RADIANT, [circle("wrap", "targets", 0.62, 0, 4, 1900)], [puff("glow", "targets", 1.05, 1300, 260, { strength: 0.3 })], "shield-glass"),
  "mage-armor": present("boon", paint("#ffffff", "#cfe4ff", "#8fb4e8", "#141a38"), [
    gather(0.14, 12), ...[-0.55, 0.55].flatMap((turn) => [clearPlate(turn, 0.95), clearPlate(turn, 1.21)]), puff("glow", "targets", 0.95, 1200, 260, { strength: 0.25 }),
  ], [say("arcane-hit", "targets", 0.55)]),
  "haste": buildBoon(paint("#fffbe0", "#ffd24f", "#3fc7d8", "#2b3a3c"), [circle("wrap", "targets", 0.55, 0, 3, 1100)], [
    { kind: "vortex", from: "impact", at: 0, lasts: 700, place: "targets", turn: -1 }, lightUp("targets", 1.5, 3),
  ]),
  "hex": buildCurse(VIOLET, 3, "necrotic-hit"),
  "hunters-mark": buildCurse(paint("#fff0c4", "#e07b2c", "#7e2d12", "#1c0d07"), 4, "arcane-hit"),
  "toll-the-dead": present("curse", GRAVE, [
    gather(0.14, 12), figure("bell", "targets", 0.55, 2000, { motion: "swing" }), puff("murk", "targets", 0.8, 900, 220, { swirl: -1.4, strength: 0.5 }),
    leave("ring", "targets", 1.5, 900), burst("targets", "inward", 26, 1.4, { pull: 0 }),
  ], [say("necrotic-hit", "targets", 0.55)]),
  "find-familiar": buildSummon(ARCANE, 0.9, 3, "arcane-hit"),
  "conjure-animals": buildSummon(FOREST, 1.7, 4, "spirits-rise", [leave("roots", "center", 2.2, 3600, 800)]),
  "spiritual-weapon": present("summon", paint("#eafffb", "#39d9c0", "#12806f", "#06201c"), [
    gather(0.18, 18), circle("sigil", "center", 0.62, 4, 2, 2600), figure("sword", "center", 0.75, 2400, { motion: "swing", stands: "chest" }),
    { kind: "slash", from: "impact", at: 700, lasts: 700, form: "cut", size: 1, when: "hit" }, lightUp("center", 2, 5, 1400),
  ], [say("radiant-hit", "center", 0.65)]),
  "thunderwave": buildBlast(THUNDER, "cone", "source", "thunder-hit", [heaveStones(30), leave("dust", "center", null, 3200, 500)]),
  "shatter": buildBlast(paint("#ffffff", "#d3c9f2", "#8a78c8", "#3a3733"), "ball", "center", "thunder-hit", [heaveStones(26), toss("shard", "center", "ball", 44, 8, 0.13)]),
  "healing-word": present("voice", LIFE, [
    gather(0.14, 14), ...[0.16, 0.34, 0.52].map((radius, index) => ({ ...circle("crown", "targets", radius, 0, 1, 1100), at: index * 160 })),
    burst("targets", "rise", 20, 0.8, { lasts: 1000, pull: -0.3, size: 0.02, tint: "core" }),
  ], [say("heal-breath", "targets", 0.65)]),
  "mass-healing-word": speak(LIFE, 3, [say("heal-breath", "targets", 0.65)], [
    gather(0.14, 14), ...[0, 150, 300].map((at) => ({ ...fly("arc", "dart", 0.05, 300, 14, { minMs: 260 }), at })), puff("glow", "targets", 0.6, 900, 300, { strength: 0.3 }),
  ]),
  "mass-cure-wounds": buildHealing([leave("light", "center", null, 1700, 600)]),
};

/// 2024: кислота бризкає зоною, а не в дві обрані істоти.
export const COMMON_2024: Readonly<Record<string, EffectPresentation>> = {
  "acid-splash": buildZone(ACID_WATER, "acid-hit", [ACID_DROPS, ...splashAcid("center", 0.45)]),
};
