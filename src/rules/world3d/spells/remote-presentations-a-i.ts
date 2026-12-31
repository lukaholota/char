import type { EffectPresentation, EffectStep } from "./effect-steps";
import { buildShot, burst, cast, enchant, fly, FOREST, FROST, leave, lightUp, onHit, paint, POISON, present, puff, RADIANT, rune, say, speak, tie, toss, limb, overgrow } from "./presentation-parts";

const ROSE = paint("#fff0f6", "#ff9ac0", "#c2558c", "#3a1730");
const AIR = paint("#f8fdff", "#c4d8e2", "#7b95a3", "#2f3b42");

/// Пальці стискаються на плечі, холодний слід лишається після них.
const clenchShoulder: readonly EffectStep[] = [
  onHit(limb("grasp", "spirit", "targets", 1.5, 3500, { opensMs: 420, rise: 0.75, aside: 0.12, ahead: 0.42, glow: 0.7 })), onHit(overgrow("islands", "body", 0.18, 3000, { at: 500, opensMs: 900, glow: 0.2 })),
  onHit(leave("frost", "targets", 0.8, 3600, 500)), onHit(puff("murk", "targets", 0.6, 900, 200, { swirl: -1.2, strength: 0.4 })), onHit(burst("targets", "inward", 30, 1.6, { pull: 0 })), onHit(puff("frost", "targets", 0.6, 1200, 200, { at: 560, strength: 0.6 })),
];

/// Рівні 0–3 на істоту здалека, перша половина абетки.
export const REMOTE_SPELLS_A_I: Readonly<Record<string, EffectPresentation>> = {
  "acrid-orb": buildShot(paint("#fff6c0", "#e2b52c", "#7a5a12", "#2c200a"), fly("arc", "dart", 0.2, 150, 16, { maxMs: 700 }), "spell-pass", [
    puff("mist", "targets", 1.4, 1000, 150, { strength: 0.6 }), burst("targets", "ball", 56, 5, { pull: 8, size: 0.036 }), leave("slick", "targets", 1.5, 3400, 160),
  ], [say("acid-hit", "targets", 0.8)]),
  "animal-friendship": enchant(FOREST, [say("step-grass", "targets", 0.5), say("heal-breath", "targets", 0.4, { at: 250 })], [
    rune("wrap", "targets", 0.55, 4, 1), leave("roots", "targets", 0.9, 3000, 600), toss("leaf", "targets", "swirl", 30, 1.1, 0.12, { lasts: 2900, pull: 0.2 }), toss("petal", "targets", "ball", 18, 0.9, 0.09, { lasts: 2600, pull: -0.15, tint: "core" }),
  ]),
  "antagonize": speak(paint("#ffe0d0", "#e2452e", "#7e1414", "#220808"), 4, [say("mock-voice", "source", 0.5, { from: "start", at: 40 }), say("psychic-hit", "targets", 0.65, { when: "hit" })], [
    onHit(leave("pool", "targets", 0.9, 1800, 160)), onHit(burst("targets", "rise", 30, 2.4, { pull: -0.5 })), onHit(puff("fire", "targets", 0.5, 600, 140, { strength: 0.35 })),
  ]),
  "bacterial-barrage": buildShot(paint("#f0e6a8", "#a88f3c", "#5a5a20", "#1a1a0a"), fly("wander", "void", 0.12, 700, 16, { maxMs: 650 }), "mist-out", [
    onHit(puff("murk", "targets", 0.85, 2200, 700, { swirl: 0.8, strength: 1.2 })), onHit(toss("grain", "targets", "swirl", 80, 1.2, 0.029, { lasts: 2400, pull: 0 })), onHit(leave("slick", "targets", 0.6, 2400, 900)),
  ], [say("necrotic-hit", "targets", 0.65, { when: "hit" }), say("acid-hit", "targets", 0.3, { at: 300, when: "hit" })]),
  "catnap": enchant(paint("#fff3da", "#e8b98a", "#8f6aa8", "#2c2036"), [say("heal-breath", "targets", 0.4)], [
    puff("mist", "targets", 0.9, 2600, 700, { swirl: 0.15, strength: 0.9 }), leave("pool", "targets", 0.9, 2800, 900), burst("targets", "rise", 14, 0.4, { lasts: 2400, pull: 0.12, size: 0.055, tint: "core" }),
  ]),
  "chaos-bolt": buildShot(paint("#fff2c8", "#ff6ad0", "#4ad0ff", "#2a1444"), fly("wander", "dart", 0.14, 360, 28), "arcane-gather", [
    onHit(burst("targets", "ball", 50, 5)), onHit(burst("targets", "swirl", 26, 2.6, { lasts: 1100, pull: 0, tint: "edge" })), onHit(puff("glow", "targets", 0.8, 560, 120)), onHit(lightUp("targets", 2.6, 5)),
  ], [say("arcane-hit", "targets", 0.75, { when: "hit" })]),
  "charm-person": enchant(ROSE, [say("weave-hum", "targets", 0.45)], [
    toss("petal", "targets", "swirl", 30, 0.9, 0.105, { lasts: 3000, pull: -0.12 }), leave("pool", "targets", 0.8, 2400, 600), puff("glow", "targets", 0.7, 1500, 600, { strength: 0.25 }),
  ]),
  "chill-touch": buildShot(paint("#eef4f2", "#a3b5b2", "#3f4a58", "#0a0e14"), fly("arc", "void", 0.16, 520, 24), "spirits-rise", clenchShoulder, [say("necrotic-hit", "targets", 0.65, { when: "hit" })]),
  "chromatic-orb": buildShot(paint("#ffffff", "#c9cdf2", "#8c93b8", "#2c3044"), fly("arc", "orb", 0.2, 190, 10, { minMs: 420, maxMs: 760 }), "arcane-gather", [
    onHit(toss("shard", "targets", "ball", 22, 5, 0.07, { tint: "body" })), onHit(burst("targets", "ball", 34, 5)), onHit(leave("pool", "targets", 1.1, 900, 160)), onHit(lightUp("targets", 2.4, 5)),
  ], [say("arcane-hit", "targets", 0.8, { when: "hit" })]),
  "comet-shards": buildShot(paint("#f8f6ff", "#b9b0ff", "#6a58e0", "#1a1638"), fly("arc", "flame", 0.12, 640, 42, { gapMs: 180 }), "missile-note", [
    onHit({ kind: "slash", from: "impact", at: 0, lasts: 300, form: "blow", size: 1 }), onHit(burst("targets", "fan", 30, 6, { pull: 5, tint: "core" })), onHit(toss("grain", "targets", "ball", 34, 4.6, 0.054, { lasts: 1100, pull: 8, tint: "edge" })), onHit(leave("ring", "targets", 1.3, 520)), onHit(lightUp("targets", 2.2, 5)),
  ], [say("force-hit", "targets", 0.8, { when: "hit" })]),
  "compelled-duel": present("curse", RADIANT, [
    tie(0.03, 1500), rune("crown", "targets", 0.32, 4, 1), onHit(leave("pool", "targets", 1, 3000)), leave("pool", "source", 1, 3000), burst("targets", "rise", 24, 1, { lasts: 1800, pull: -0.3, tint: "core" }), lightUp("targets", 1.8, 4),
  ], [say("shield-block", "source", 0.5), say("radiant-hit", "targets", 0.55)]),
  "controlled-mutation": enchant(paint("#f2ffd0", "#7ed957", "#a03fd0", "#1a0f26"), [say("acid-hit", "targets", 0.35), say("weave-hum", "targets", 0.45, { at: 150 })], [
    puff("murk", "targets", 0.7, 1900, 500, { swirl: 3, strength: 0.35 }), leave("slick", "targets", 0.75, 2400, 500), toss("grain", "targets", "swirl", 40, 2, 0.047, { lasts: 1700, pull: 0 }), burst("targets", "inward", 36, 1.3, { lasts: 1300, pull: 0, tint: "edge" }),
  ]),
  "delerium-orb": buildShot(paint("#f0ffe0", "#58f0c0", "#b02fe0", "#120a20"), fly("wander", "void", 0.24, 480, 20, { maxMs: 600 }), "eldritch-launch", [
    onHit(burst("targets", "ball", 50, 6, { lasts: 420, pull: 0 })), onHit(burst("targets", "inward", 46, 2.4, { at: 340, lasts: 520, pull: 0, tint: "edge" })), onHit(puff("murk", "targets", 0.7, 620, 120, { swirl: -3 })), onHit(leave("ring", "targets", 1.2, 700)),
  ], [say("eldritch-hit", "targets", 0.75, { when: "hit" }), say("weave-cut", "targets", 0.4, { at: 340, when: "hit" })]),
  "dissonant-whispers": speak(paint("#e6f4ff", "#5f8fc8", "#2c3a80", "#0c1026"), 7, [say("spirits-rise", "source", 0.5, { from: "start", at: 40 }), say("psychic-hit", "targets", 0.65, { when: "hit" })], [
    onHit(burst("targets", "swirl", 36, 2.4, { lasts: 1100, pull: 0 })), ...[0, 180, 360].map((at) => onHit({ ...leave("ring", "targets", 0.9, 620), at })), onHit(puff("murk", "targets", 0.5, 1500, 250, { swirl: 2, strength: 0.5 })),
  ]),
  "enemies-abound": enchant(paint("#ffd8e4", "#c02a5e", "#4a1a70", "#14061c"), [say("psychic-hit", "targets", 0.65)], [
    puff("murk", "targets", 0.75, 1800, 400, { swirl: 2.6, strength: 0.6 }), leave("slick", "targets", 1.1, 2600, 500), burst("targets", "swirl", 40, 2.8, { lasts: 1500, pull: 0 }),
  ], "curse"),
  "enlarge-reduce": enchant(paint("#fff8e6", "#f0b45a", "#8f6ad0", "#2a2036"), [say("weave-hum", "targets", 0.5)], [
    rune("wrap", "targets", 0.6, 4, 2), puff("glow", "targets", 0.65, 1500, 700, { swirl: 0, strength: 0.55 }), toss("grain", "targets", "inward", 70, 2.2, 0.085, { lasts: 900, pull: 0, tint: "edge" }),
    toss("grain", "targets", "fan", 70, 3.4, 0.09, { at: 700, lasts: 1300, pull: 3, tint: "body" }), leave("ring", "targets", 2.2, 1500, 1100),
  ]),
  "enthrall": speak(paint("#fff4d8", "#f0b04a", "#b0486a", "#2e1420"), 5, [say("heal-breath", "source", 0.5, { from: "start", at: 40 }), say("weave-hold", "targets", 0.35)], [
    puff("glow", "source", 0.7, 2400, 500, { swirl: 0.4, strength: 0.4 }), burst("targets", "swirl", 20, 0.6, { lasts: 2400, pull: -0.1, size: 0.024, tint: "core" }), leave("pool", "targets", 0.8, 2200),
  ]),
  "envenom": enchant(POISON, [say("acid-hit", "targets", 0.55)], [
    onHit(puff("mist", "targets", 0.8, 2600, 600, { swirl: -0.5, strength: 1.2 })), burst("targets", "inward", 34, 1.1, { lasts: 1200, pull: 0 }),
  ], "curse"),
  "fast-friends": enchant(paint("#fff6e0", "#ffb58a", "#e0608a", "#3c1c22"), [say("heal-breath", "targets", 0.5), say("heal-breath", "source", 0.3)], [
    tie(0.022, 1100), toss("petal", "targets", "rise", 22, 1, 0.1, { lasts: 2400, pull: 0.1 }), leave("pool", "targets", 0.8, 1800),
  ]),
  "feather-fall": enchant(paint("#ffffff", "#c9d6e4", "#7f95ab", "#2f3946"), [say("mist-in", "targets", 0.45)], [
    toss("feather", "targets", "ball", 24, 1.2, 0.17, { lasts: 3800, pull: 0.35 }), leave("ring", "targets", 0.8, 900), puff("mist", "targets", 0.6, 1800, 500, { swirl: 0.4, strength: 0.25 }),
  ]),
  "fortunes-favor": enchant(paint("#fffbe0", "#e8c24a", "#3f9a5e", "#22301a"), [say("shield-glass", "targets", 0.5)], [
    toss("coin", "targets", "rise", 22, 3.2, 0.095, { lasts: 1700, pull: 6 }), toss("leaf", "targets", "swirl", 12, 1, 0.1, { lasts: 2400, pull: -0.1, tint: "edge" }), leave("pool", "targets", 0.8, 2000), lightUp("targets", 1.6, 3, 500),
  ]),
  "frostbite": present("curse", FROST, [
    onHit({ kind: "veil", from: "impact", at: 0, lasts: 3000, coat: "rime" }), { kind: "crystals", from: "impact", at: 0, lasts: 3000, opensMs: 260, amount: 6, size: 0.8, meters: 0.5, breaks: true, when: "hit" },
    toss("shard", "targets", "ball", 9, 1.6, 0.07, { lasts: 1300, pull: 7, tint: "core", when: "hit" }), burst("targets", "inward", 20, 1.3, { pull: 0, tint: "core" }), onHit(leave("frost", "targets", 0.95, 3400, 500)),
  ], [say("frost-hit", "targets", 0.65, { when: "hit" }), say("ice-settle", "targets", 0.4, { at: 420, when: "hit" })]),
  "grasping-ghost": buildShot(paint("#eafff4", "#8fd0b8", "#3f7a72", "#101e1e"), [0, 90, 180].map((at) => ({ ...fly("wander", "void", 0.12, 640, 14, { maxMs: 650 }), at })), "spirits-rise", [
    onHit(puff("mist", "targets", 1, 2000, 300, { swirl: -1.6, strength: 0.6 })), onHit(leave("frost", "targets", 0.8, 2600, 500)), onHit(burst("targets", "fan", 36, 2.2, { lasts: 900, pull: -0.4 })),
  ], [say("necrotic-hit", "targets", 0.6, { when: "hit" })]),
  "gust": buildShot(AIR, fly("straight", "shaft", 0.22, 280, 18), "mist-out", [
    puff("mist", "targets", 0.8, 620, 140, { swirl: 0, strength: 0.4 }), toss("grain", "targets", "fan", 40, 4.4, 0.032, { lasts: 1200, pull: 1.4, tint: "edge" }), toss("leaf", "targets", "fan", 9, 3.8, 0.088, { lasts: 1900, pull: 0.8, tint: "dark" }), leave("ring", "targets", 1, 520),
  ], [say("mist-in", "targets", 0.4)]),
  "heat-metal": present("curse", paint("#ffe2a8", "#ff4a1a", "#a01c06", "#2a0c06"), [
    onHit({ kind: "veil", from: "impact", at: 0, lasts: 3400, coat: "hot" }), leave("pool", "targets", 0.7, 3600, 1200),
    ...[300, 1100, 1900].map((at) => burst("targets", "ball", 16, 1.5, { at, lasts: 1100, pull: 8, size: 0.026, tint: "core" })), toss("grain", "targets", "rise", 14, 0.7, 0.045, { at: 500, lasts: 1500, pull: 5, tint: "body" }), lightUp("targets", 2, 3, 2600),
  ], [say("acid-hit", "targets", 0.35), say("fire-embers", "targets", 0.4, { at: 500 })]),
  "hellish-rebuke": present("burst", paint("#ffe6a6", "#ff5a14", "#a01408", "#2c1a16"), [
    { kind: "veil", from: "impact", at: 0, lasts: 2300, coat: "hot" }, puff("fire", "targets", 0.42, 1500, 420, { swirl: 0.6, strength: 0.55 }), ...[0, 260, 560].map((at) => burst("targets", "rise", 40, 3.8, { at, lasts: 1200, pull: -1.6, size: 0.04 })),
    leave("scorch", "targets", 1.4, 4200, 200), lightUp("targets", 3.2, 7, 600),
  ], [cast("fire-gather", 0.4), say("fire-burst", "targets", 0.8)]),
  "ice-knife": buildShot(FROST, fly("straight", "shaft", 0.02, 130, 13, { minMs: 300, maxMs: 620, carries: { chip: "shard", size: 0.3 } }), "frost-gather", [
    { kind: "crystals", from: "impact", at: 0, lasts: 1500, opensMs: 160, amount: 14, size: 1.3, course: "path", breaks: true },
    onHit({ kind: "slash", from: "impact", at: 0, lasts: 220, form: "thrust", size: 0.6 }), toss("shard", "targets", "ball", 18, 6, 0.09, { at: 90, pull: 7, tint: "core" }),
    burst("targets", "ball", 22, 6, { at: 90, pull: 6, size: 0.026, tint: "core" }), { ...leave("frost", "targets", 1.6, 3600, 220), at: 90 },
  ], [say("pierce-hit", "targets", 0.5, { when: "hit" }), say("frost-blast", "targets", 0.6, { at: 90 }), say("ice-settle", "targets", 0.5, { at: 1400 })]),
};

/// 2024: рука холоду торкається впритул, а не летить.
export const REMOTE_2024_A_I: Readonly<Record<string, EffectPresentation>> = {
  "chill-touch": present("strike", paint("#eef4f2", "#a3b5b2", "#3f4a58", "#0a0e14"), [
    burst("hand", "inward", 24, 1, { pull: 0, tint: "core" }), ...clenchShoulder,
  ], [say("necrotic-hit", "targets", 0.65, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),
};
