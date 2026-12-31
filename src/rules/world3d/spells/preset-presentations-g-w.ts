import type { EffectPresentation } from "./effect-steps";
import { buildArrival, buildShot, burst, circle, enchant, figure, fly, gather, leave, lightUp, onHit, paint, present, puff, say, speak, thread, tie, toss } from "./presentation-parts";

const TOLD = paint("#fff6dc", "#f0c060", "#a8641c", "#33200c");
const WILD = paint("#f2e6c0", "#a98a52", "#5f7a3a", "#2a2414");

/// Заклинання готових героїв, друга половина абетки.
export const PRESET_SPELLS_G_W: Readonly<Record<string, EffectPresentation>> = {
  /// Те саме зникання, що й «Невидимість», але скло пелени тримається й дзвенить.
  "greater-invisibility": present("body", paint("#f6f0ff", "#b9a8e6", "#6a56b0", "#1c1636"), [
    gather(0.14, 12), { kind: "veil", from: "impact", at: 0, lasts: 3200 }, toss("shard", "targets", "ball", 22, 1.4, 0.055, { at: 200, lasts: 1700, pull: 2.4, tint: "core" }), leave("ring", "targets", 1.4, 900), puff("glow", "targets", 0.7, 900, 300, { strength: 0.3 }),
  ], [say("shield-glass", "targets", 0.5), say("mist-in", "targets", 0.35, { at: 180 })]),
  "hold-monster": enchant(paint("#fff6e2", "#f0d9a6", "#a87c48", "#2a1c10"), [say("shield-block", "targets", 0.55), say("weave-hold", "targets", 0.45, { at: 160 })], [
    onHit(thread("net", "targets", 4, 0.034, 3000, { motion: "tighten", opensMs: 700, glow: 0.7 })),
    onHit(thread("rings", "targets", 3, 0.03, 2900, { at: 240, motion: "tighten", radius: 0.42, opensMs: 620, glow: 0.7 })),
    onHit(toss("grain", "targets", "ball", 18, 0.4, 0.03, { at: 500, lasts: 2300, pull: 0 })),
  ], "curse"),
  "mage-hand": buildArrival(paint("#dcebf6", "#6fa8d0", "#3a6a9c", "#16283a"), "weave-hum", [
    figure("hand", "center", 0.72, 3000), burst("center", "inward", 30, 1.6, { lasts: 520, pull: 0, tint: "core" }), toss("grain", "center", "ball", 18, 0.5, 0.022, { at: 300, lasts: 2200, pull: 0.5, tint: "body" }), leave("ring", "center", 0.6, 900),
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
    gather(0.16, 14), onHit(toss("leaf", "targets", "swirl", 46, 2.6, 0.11, { lasts: 1700, pull: 0, tint: "edge" })), onHit(toss("feather", "targets", "ball", 20, 2.2, 0.13, { at: 420, lasts: 2100, pull: 1.6 })), onHit(puff("mist", "targets", 1, 1700, 380, { swirl: 3, strength: 0.8 })), onHit({ ...leave("ring", "targets", 2.2, 700), at: 460 }), onHit({ ...burst("targets", "ball", 60, 4, { lasts: 500, pull: 0, tint: "core" }), at: 460 }), onHit({ ...lightUp("targets", 2.2, 6, 260), at: 460 }), onHit(leave("blown", "targets", 1.5, 2600, 320)),
  ], [say("spirits-rise", "targets", 0.5), say("veil-fall", "targets", 0.45, { at: 420 })]),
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
    gather(0.2, 18), puff("murk", "center", null, 1500, 260, { swirl: 1.4, strength: 0.14 }), figure("nerves", "center", 5.8, 1500), burst("center", "ball", 90, 12, { opensMs: 260, lasts: 760, pull: 0, size: 0.03 }), onHit({ kind: "slash", from: "impact", at: 120, lasts: 1500, form: "arcs", size: 0.8 }), leave("ring", "center", null, 760), lightUp("center", 1.6, 9, 420),
  ], [say("psychic-hit", "center", 0.85), say("spark-hit", "center", 0.5, { at: 120 })]),
  /// Голос гримить, пил стрибає з каміння, двері грюкають.
  "thaumaturgy": speak(TOLD, 7, [say("thunder-hit", "source", 0.6), say("door-open", "source", 0.5, { at: 350 })], [
    ...[0, 260, 520].map((at) => toss("grain", "source", "fan", 30, 2.4, 0.04, { at, lasts: 700, pull: 9, tint: "edge" })), leave("dust", "source", 1.7, 2600, 300), lightUp("source", 2.4, 7, 900), burst("source", "rise", 24, 1.8, { lasts: 1100, pull: -0.4 }),
  ]),
  /// Слово спалахує навколо заклинача й печеться на кожному, кого він обрав.
  "word-of-radiance": present("burst", paint("#fff6d8", "#ffd878", "#e8902c", "#64481c"), [
    gather(0.16, 14), figure("rays", "source", 1.52, 1100), burst("center", "ball", 50, 5, { opensMs: 260, lasts: 700, pull: 0, size: 0.03 }), leave("light", "center", null, 1700, 260), onHit(burst("targets", "rise", 26, 1.6, { lasts: 1100, pull: -0.4, tint: "core" })), lightUp("center", 1.6, 5, 500),
  ], [say("radiant-hit", "center", 0.7), say("mock-voice", "source", 0.3)]),
};
