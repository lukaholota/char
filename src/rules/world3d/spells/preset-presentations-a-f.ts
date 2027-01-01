import type { EffectPresentation } from "./effect-steps";
import { burst, circle, enchant, gather, leave, lightUp, onHit, paint, present, puff, say, toss, react, thread, build, rift, double, whirl, prop } from "./presentation-parts";

const EXILE = paint("#f1f3f8", "#98a3b8", "#3d4558", "#080a10");

/// Заклинання готових героїв, перша половина абетки.
export const PRESET_SPELLS_A_F: Readonly<Record<string, EffectPresentation>> = {
  /// Чужа стихія стягується в тіло й лишається колом довкола ніг.
  "absorb-elements": enchant(paint("#f4fff8", "#7fd0c8", "#ff9a4a", "#1c3032"), [say("arcane-gather", "source", 0.55), say("spell-pass", "source", 0.4, { at: 220 })], [
    burst("source", "inward", 46, 3.2, { lasts: 620, pull: 0, size: 0.036, tint: "edge" }), burst("source", "inward", 46, 2.4, { at: 140, lasts: 620, pull: 0, size: 0.034 }),
    puff("glow", "source", 0.75, 1200, 260, { at: 260, swirl: 2.4, strength: 0.35 }), { ...leave("ring", "source", 1.5, 900), at: 300 }, { ...leave("pool", "source", 0.9, 1600, 200), at: 300 },
  ]),
  /// Істоту засмоктує в морозну щілину між світами.
  "banishment": enchant(EXILE, [say("mist-out", "targets", 0.6), say("shield-glass", "targets", 0.6, { at: 1250 })], [
    onHit(rift("round", "void", "targets", 2.5, 2.5, 1900, { opensMs: 500, glow: 1 })), onHit(thread("rings", "targets", 4, 0.03, 1700, { at: 250, motion: "tighten", radius: 0.85, opensMs: 950, glow: 0.25 })),
    onHit(toss("grain", "targets", "swirl", 60, 2.4, 0.04, { lasts: 1500, pull: 0, tint: "core" })), onHit(toss("shard", "targets", "inward", 46, 2, 0.1, { lasts: 1200, pull: 0, tint: "body" })),
    onHit(double("ghost", "targets", "split", [0, -0.9, 0.1], 1500, { at: 600, size: 0.9, opensMs: 1100, glow: 0.7, spirit: "echo" })), onHit(react("vanish", 1, 2200, { at: 750 })), onHit(puff("murk", "targets", 0.8, 1500, 420, { swirl: -2.6, strength: 0.8 })),
    onHit({ ...lightUp("targets", 2.6, 4, 420), at: 1250 }), onHit(burst("targets", "ball", 44, 3.4, { at: 1250, lasts: 700, pull: 3, tint: "core" })),
  ], "curse"),
  /// Удар зброєю, після якого по тілу лишається густий гул грому.
  "booming-blade": present("strike", paint("#f2f6ff", "#8fa8e8", "#5360b8", "#1a1e3c"), [
    gather(0.12, 10), onHit({ kind: "slash", from: "impact", at: 0, lasts: 320, form: "cut", size: 1 }), onHit({ kind: "slash", from: "impact", at: 160, lasts: 900, form: "arcs", size: 0.9 }),
    onHit({ ...circle("wrap", "targets", 0.55, 0, 3, 2200), at: 200 }), onHit({ ...leave("ring", "targets", 1.5, 700), at: 140 }), onHit(burst("targets", "fan", 20, 4.2, { tint: "core" })), onHit(lightUp("targets", 1.8, 4)),
    burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" }),
  ], [say("blade-swing", "source", 0.5, { from: "start", at: 60 }), say("blade-hit", "targets", 0.6, { when: "hit" }), say("thunder-hit", "targets", 0.7, { at: 140, when: "hit" })]),
  /// Пісковий годинник: закляття чекає свого часу.
  "contingency": enchant(paint("#fff3c8", "#e0b04a", "#4a3f9a", "#1a1430"), [say("weave-hold", "source", 0.45), say("ice-settle", "source", 0.4, { at: 1100 })], [
    prop("rune", "light", "source", "chest", 0.3, 1300, { lift: -0.34, turns: 1 / 0.9, glow: 1, opensMs: 200 }),
    prop("rune", "light", "source", "chest", 0.3, 2900, { at: 900, turn: 0, lift: -0.34, motion: "open", opensMs: 1, tint: "core", glow: 1 }),
    prop("seal", "glass", "source", "chest", 0.54, 3100, { at: 700, turn: 0, lift: 0.04, motion: "close", opensMs: 450, trim: "core", glow: 0.5 }),
    burst("source", "ball", 14, 0.3, { at: 1100, lasts: 1500, pull: 0, size: 0.018, tint: "core" }),
    lightUp("source", 1.8, 1.8, 400, { at: 1100 }),
    react("flinch", 0.3, 250, { at: 1100 }),
  ]),
  /// Хвиля пізнання розходиться підлогою, а порошинки зависають там, де є магія.
  "detect-magic": enchant(paint("#f0fbff", "#79c9d8", "#8a6ad8", "#16283a"), [say("weave-hum", "source", 0.45), say("arcane-gather", "source", 0.35, { at: 200 })], [
    leave("ring", "source", 9.1, 1500), { ...leave("ring", "source", 9.1, 1500), at: 450 }, burst("source", "ball", 54, 4.4, { lasts: 2600, pull: 3, size: 0.03, tint: "edge" }), burst("source", "rise", 26, 0.5, { at: 400, lasts: 2200, pull: 0.1, size: 0.04 }),
  ]),
  /// Тонкий зелений промінь, після якого лишається сірий порох.
  "disintegrate": present("beam", paint("#eaffd0", "#5fe03a", "#2a8a1c", "#0c1c08"), [
    gather(0.16, 14), { kind: "beam", from: "impact", at: 0, lasts: 420, path: "woven", along: "targets", width: 0.035, branches: 0 },
    onHit(toss("grain", "targets", "ball", 110, 1.5, 0.05, { at: 120, lasts: 2200, pull: 2.6, tint: "dark" })), onHit(puff("mist", "targets", 0.8, 1700, 260, { at: 80, swirl: 0.3, strength: 0.6 })),
    onHit({ ...leave("dust", "targets", 1.1, 5200, 700), at: 300 }), onHit(leave("ring", "targets", 0.9, 420)), lightUp("targets", 2.2, 5),
  ], [say("eldritch-launch", "source", 0.55), say("force-hit", "targets", 0.6, { when: "hit" }), say("mist-out", "targets", 0.45, { at: 220, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], 240),
  /// Чари розплітаються: нитки розкручуються назад і розсипаються.
  "dispel-magic": present("interrupt", paint("#ffffff", "#b9c6f0", "#6f7fc0", "#20263e"), [
    gather(0.14, 12), { ...circle("wrap", "targets", 0.74, 6, 3, 1900), breaksAt: 520 },
    ...[520, 640, 760].map((at) => toss("shard", "targets", "ball", 16, 1.3, 0.055, { at, lasts: 1200, pull: 8, tint: "body" })), leave("scorch", "targets", 1, 1800, 300),
  ], [say("weave-hold", "targets", 0.35), say("weave-cut", "targets", 0.7, { at: 520 }), say("shield-glass", "targets", 0.4, { at: 690 })]),
  /// Сила росте від ніг угору: три поштовхи землі й важкий бурштиновий пил.
  "enhance-ability": enchant(paint("#ffe8c4", "#e08a3c", "#9a4c18", "#2c170a"), [say("blunt-hit", "targets", 0.35), say("heal-breath", "targets", 0.45, { at: 260 })], [
    ...[0, 260, 520].map((at) => ({ ...leave("ring", "targets", 1.4, 700), at })), toss("grain", "targets", "rise", 90, 2.1, 0.06, { lasts: 1900, pull: 0.4, tint: "body" }), puff("glow", "targets", 0.8, 1900, 700, { swirl: 0.8, strength: 0.7 }),
    burst("targets", "inward", 40, 1.5, { lasts: 900, pull: 0, tint: "core" }), lightUp("targets", 1.6, 5, 1200),
  ]),
  "fly": enchant(paint("#ffffff", "#c4ddf6", "#6f9fd4", "#22334a"), [say("mist-out", "targets", 0.5), say("step-grass", "targets", 0.3, { at: 200 })], [
    ...whirl("leaves", "targets", 0.7, 1.6, 2800),
    react("lift", 0.85, 2700, { at: 300 }),
    toss("grain", "targets", "fan", 28, 3.2, 0.045, { at: 250, lasts: 900, pull: 8, tint: "dark" }),
  ]),
  /// Клітка з чистої сили: видно лише ребра прутів і спалах на кожному стику.
  "forcecage": present("zone", paint("#f4f8ff", "#c9d6e4", "#8f9bb0", "#2a303c"), [
    gather(0.16, 14),
    build("cage", "center", 3.2, 2.9, 5600, { matter: "force", opensMs: 1500, glow: 1 }), { ...lightUp("center", 1.6, 5, 420), at: 1500 },
  ], [say("arcane-hit", "center", 0.5), say("shield-glass", "center", 0.6, { at: 1300 })], 240),
  /// Око, що дивиться вперед часу.
  "foresight": enchant(paint("#f2fffb", "#8fe0cf", "#2f8f8f", "#0d2a2c"), [say("ice-settle", "targets", 0.4), say("arcane-hit", "targets", 0.4, { at: 260 }), say("spell-pass", "targets", 0.45, { at: 550 })], [
    double("ghost", "targets", "split", [0.8, 0.1, 0], 2100, { spirit: "ancestor", opensMs: 350, glow: 1 }),
    burst("targets", "fan", 14, 2.4, { at: 550, lasts: 450, pull: 2, size: 0.022, tint: "dark" }),
    react("flinch", 0.9, 350, { at: 600 }),
    double("ghost", "targets", "join", [0.8, 0.1, 0], 900, { at: 1900, spirit: "ancestor", opensMs: 700, glow: 1 }),
    lightUp("targets", 1.4, 1.8, 500, { at: 2500 }),
  ]),
};
