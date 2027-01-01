import type { EffectPresentation } from "./effect-steps";
import { double, prop, buildArrival, buildShot, burst, circle, enchant, fly, gather, leave, lightUp, onHit, paint, present, puff, say, speak, tie, toss, thread, limb, summon, react, lick, figure, overgrow } from "./presentation-parts";

const TOLD = paint("#fff6dc", "#f0c060", "#a8641c", "#33200c");
const WILD = paint("#e9dcc0", "#6e5236", "#6f6338", "#1f160e");

/// Заклинання готових героїв, друга половина абетки.
export const PRESET_SPELLS_G_W: Readonly<Record<string, EffectPresentation>> = {
  /// Те саме зникання, що й «Невидимість», але скло пелени тримається й дзвенить.
  "greater-invisibility": present("body", paint("#f6f0ff", "#b9a8e6", "#6a56b0", "#1c1636"), [
    gather(0.14, 12), { kind: "veil", from: "impact", at: 0, lasts: 3200 }, toss("shard", "targets", "ball", 22, 1.4, 0.055, { at: 200, lasts: 1700, pull: 2.4, tint: "core" }), leave("ring", "targets", 1.4, 900), puff("glow", "targets", 0.7, 900, 300, { strength: 0.3 }),
  ], [say("shield-glass", "targets", 0.5), say("mist-in", "targets", 0.35, { at: 180 })]),
  "hold-monster": enchant(paint("#ffe6b0", "#c08e44", "#8a5524", "#2a1c10"), [say("weave-hold", "targets", 0.45), say("shield-block", "targets", 0.7, { at: 640 })], [
    onHit(thread("net", "targets", 4, 0.035, 3400, { motion: "tighten", opensMs: 640, glow: 0.6 })),
    onHit(thread("rings", "targets", 6, 0.035, 3300, { at: 40, motion: "tighten", radius: 0.31, opensMs: 620, glow: 0.7 })),
    onHit(leave("roots", "targets", 1.1, 3400, 260)), onHit(toss("grain", "targets", "ball", 60, 0.5, 0.055, { lasts: 3000, pull: 0 })),
    { ...onHit(lightUp("targets", 2.4, 3.6, 420)), at: 640 }, onHit(burst("targets", "ball", 46, 3.4, { at: 640, lasts: 620, pull: 5, tint: "core" })),
    onHit(puff("glow", "targets", 0.9, 900, 160, { at: 620, strength: 0.4 })),
  ], "curse"),
  "mage-hand": buildArrival(paint("#f2f6fa", "#a9bccd", "#64798c", "#1a242e"), "weave-hum", [
    limb("grasp", "spirit", "center", 0.85, 3800, { at: 150, opensMs: 600, rise: 0.85, glow: 0.8 }), puff("mist", "center", 0.5, 3400, 400, { swirl: 1, strength: 0.4 }),
    toss("grain", "center", "ball", 24, 0.5, 0.025, { at: 300, lasts: 3000, pull: 0.5, tint: "body" }), { ...lightUp("center", 1.6, 3, 500), at: 700 },
  ]),
  /// Під ногами ворога розкреслюються коридори, у яких він губиться.
  "maze": enchant(paint("#f0ead8", "#c8a868", "#6a4a9a", "#0c0a16"), [say("weave-hum", "targets", 0.5), say("door-close", "targets", 0.55, { at: 420 })], [
    leave("maze", "targets", 2.3, 3600, 900), { ...puff("murk", "targets", 0.7, 1500, 420, { swirl: -1, strength: 0.5 }), at: 420 }, burst("targets", "inward", 30, 1.8, { at: 300, lasts: 900, pull: 0 }),
  ], "curse"),
  /// Уламки сходяться, шов блисне — річ знову ціла.
  "mending": present("touch", paint("#fffaf0", "#d8c49a", "#8f7a58", "#33291c"), [
    gather(0.1, 8), toss("shard", "targets", "inward", 20, 1.5, 0.075, { lasts: 760, pull: 0, tint: "body" }), { kind: "seam", from: "impact", at: 380, lasts: 1500 }, { ...leave("pool", "targets", 0.5, 1300, 200), at: 420 },
  ], [say("ice-settle", "targets", 0.4), say("shield-glass", "targets", 0.35, { at: 420 })]),
  /// Тіло кипить листям, пірʼям і шерстю, доки не стане іншим.
  "polymorph": present("body", WILD, [
    gather(0.16, 14), onHit(toss("leaf", "targets", "swirl", 60, 2.6, 0.13, { lasts: 1900, pull: 0, tint: "edge" })), onHit(puff("mist", "targets", 1.3, 1900, 380, { swirl: 3, strength: 0.8 })),
    onHit(summon("bear", "hide", "targets", 2.15, 4000, { at: 300, opensMs: 1000, glow: 0.1 })), onHit(react("vanish", 1, 3300, { at: 500 })), onHit(toss("grain", "targets", "inward", 60, 2, 0.05, { lasts: 900, pull: 0, tint: "dark" })),
    onHit({ ...leave("dust", "targets", 1.8, 3000, 300), at: 1250 }), onHit(toss("feather", "targets", "ball", 24, 2.2, 0.13, { at: 1300, lasts: 2300, pull: 1.6 })),
  ], [say("spirits-rise", "targets", 0.5), say("veil-fall", "targets", 0.45, { at: 420 }), say("heavy-thump", "targets", 0.6, { at: 1250, when: "hit" })]),
  "prestidigitation": present("touch", paint("#fff4fb", "#f0a0d0", "#6ac0e0", "#2c1c34"), [
    gather(0.12, 12), toss("petal", "targets", "fan", 18, 2.8, 0.075, { lasts: 1500, pull: 3 }), toss("petal", "targets", "fan", 18, 2.4, 0.07, { lasts: 1500, pull: 3, tint: "edge" }), burst("targets", "fan", 24, 3.2, { tint: "core" }), puff("mist", "targets", 0.35, 700, 160, { strength: 0.6 }),
  ], [say("spark-gather", "source", 0.4, { from: "start", at: 40 }), say("mist-in", "targets", 0.4)]),
  /// Срібні сили обертаються навколо й не підпускають чуже.
  "protection-from-evil-and-good": enchant(paint("#ffffff", "#d4dce6", "#8f9cb0", "#2c323c"), [say("radiant-hit", "targets", 0.35), say("veil-fall", "targets", 0.4, { at: 200 })], [
    toss("grain", "targets", "swirl", 90, 1.7, 0.036, { lasts: 2800, pull: 0, tint: "core" }), leave("dust", "targets", 1.1, 3000, 500), circle("wrap", "targets", 0.62, 8, 1, 1700),
  ]),
  /// Довгий спис думки пробиває голову й виходить позаду.
  "raulothims-psychic-lance": buildShot(paint("#ffe6fa", "#e070d8", "#5a2ab0", "#1c0a30"), fly("straight", "shaft", 0.17, 420, 46), "missile-note", [
    onHit({ kind: "slash", from: "impact", at: 0, lasts: 420, form: "thrust", size: 1.3 }), onHit(burst("targets", "fan", 34, 5, { pull: 2, tint: "core" })), onHit(puff("murk", "targets", 0.5, 900, 200, { swirl: 1.6, strength: 0.4 })), onHit(leave("ring", "targets", 1, 520)), onHit(lightUp("targets", 2.2, 5)),
  ], [say("pierce-hit", "targets", 0.6, { when: "hit" }), say("psychic-hit", "targets", 0.6, { at: 90, when: "hit" })]),
  /// Вода піднімається, йде хвилею й лишає мокрий камінь.
  "shape-water": buildArrival(paint("#effbff", "#5fb4dc", "#1f6a9c", "#0e2c3e"), "mist-in", [
    burst("center", "rise", 70, 2.6, { lasts: 1200, pull: 5, size: 0.05 }), toss("grain", "center", "swirl", 60, 1.6, 0.06, { lasts: 2000, pull: 0.2, tint: "body" }), puff("mist", "center", 0.7, 1500, 420, { swirl: 2, strength: 0.6 }), leave("slick", "center", 1.3, 4200, 420),
  ]),
  /// Срібні колючки шепочуть під руку: удар збивається.
  "silvery-barbs": enchant(paint("#ffffff", "#c4cce0", "#8a78c0", "#262338"), [say("mock-sting", "targets", 0.5), say("blade-swing", "targets", 0.35, { at: 120 })], [
    tie(0.012, 700), toss("blade", "targets", "inward", 18, 2.2, 0.1, { lasts: 620, pull: 0, tint: "core" }), { ...burst("targets", "fan", 22, 3, { at: 380, tint: "edge" }) }, { ...leave("ring", "targets", 0.9, 600), at: 360 },
  ], "curse"),
  /// Сплеск думки на всю сферу, а по головах довго бігають розряди.
  "synaptic-static": present("burst", paint("#e8c6ff", "#8a3f9c", "#4a1c68", "#140a1e"), [
    gather(0.2, 18),
    puff("murk", "center", null, 1500, 260, { swirl: 1.4, strength: 0.14 }),
    burst("center", "ball", 90, 12, { opensMs: 260, lasts: 760, pull: 0, size: 0.022 }),
    onHit({ kind: "beam", from: "impact", at: 120, lasts: 450, path: "jagged", along: "targets", width: 0.022, branches: 3 }),
    onHit(react("flinch", 1, 400, { at: 350 })),
    ...[500, 1200, 1900].map((at, index) => onHit(prop("shard", "light", "targets", "face", 0.11, 900, { at, count: 3, radius: 0.14, turn: Math.PI / 2 + index * 0.25, motion: "tremble", opensMs: 100, glow: 1, tint: "core", trim: "body" }))),
    ...[500, 1200, 1900].map((at) => onHit(lightUp("targets", 2.6, 0.8, 200, { at }))),
    onHit(double("ghost", "targets", "split", [0.34, 0, 0], 2000, { at: 500, spirit: "echo", pose: "lag", opensMs: 250, glow: 1.5 })),
    onHit(react("shake", 1, 1800, { at: 850 })),
    lightUp("center", 1.6, 9, 420),
  ], [say("psychic-hit", "center", 0.85), say("spark-hit", "center", 0.5, { at: 120 }), say("spark-hit", "center", 0.4, { at: 1200 })]),
  /// Голос гримить, пил стрибає з каміння, двері грюкають.
  "thaumaturgy": speak(TOLD, 7, [say("thunder-hit", "source", 0.6), say("door-open", "source", 0.5, { at: 350 })], [
    ...[0, 260, 520].map((at) => toss("grain", "source", "fan", 30, 2.4, 0.04, { at, lasts: 700, pull: 9, tint: "edge" })), leave("dust", "source", 1.7, 2600, 300), lightUp("source", 2.4, 7, 900), burst("source", "rise", 24, 1.8, { lasts: 1100, pull: -0.4 }),
  ]),
  /// Слово спалахує навколо заклинача й печеться на кожному, кого він обрав.
  "word-of-radiance": present("burst", paint("#fffbe0", "#ffcc38", "#e87c10", "#4a2a04"), [
    gather(0.24, 20),
    ...([[1.5, 0], [1.1, 90]] as const).map(([size, at]) => prop("spear", "light", "source", "chest", size, 900, { at, motion: "volley", count: 16, radius: 2.5, opensMs: 520, glow: 1, tint: "body", trim: "core", ends: "break" })),
    puff("shaft", "source", 0.95, 1500, 220, { tall: 5, strength: 1.8, swirl: 0, glow: 1 }),
    lick("bright", "source", 34, 0.55, 1.1, 1100, { at: 80 }),
    burst("source", "ball", 80, 7, { lasts: 800, pull: 2, size: 0.06, tint: "core" }),
    { ...leave("light", "source", 3, 1300, 300), at: 0 },
    lightUp("source", 6, 7, 900),
    onHit(puff("shaft", "targets", 0.42, 1600, 200, { at: 320, tall: 3.4, strength: 1.4, swirl: 0, glow: 1 })),
    onHit(burst("targets", "rise", 30, 2.4, { at: 380, lasts: 1200, pull: -0.3, size: 0.055, tint: "body" })),
    onHit(react("flinch", 1, 350, { at: 350 })),
    onHit(lightUp("targets", 4.5, 2.6, 900, { at: 350 })),
  ], [say("radiant-hit", "center", 0.7), say("mock-voice", "source", 0.3)]),
};
