import type { EffectPresentation } from "./effect-steps";
import { ACID, BREW, buildArrival, buildFan, burst, DREAD, FEY, FROST, fume, gather, inscribe, leave, lightUp, onHit, paint, present, puff, PULSE, RIFT, rune, say, spray, summon, toss, limb, thread } from "./presentation-parts";

/// Рівні 0–3: прикликані, стіни, конуси й лінії.
export const ARRIVAL_CONE_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  /// Кістки мають лишатися головною формою: імла нижча за них, а земля темна.
  "animate-dead": buildArrival(paint("#e6dcc4", "#a79fb4", "#5a4f62", "#15111a"), "necrotic-hit", [
    leave("roots", "center", 1.7, 5200, 500), leave("scorch", "center", 1.2, 5200, 400), puff("mist", "center", 0.9, 1300, 500, { swirl: 0.5, strength: 0.3 }),
    thread("ground", "center", 6, 0.02, 2600, { radius: 1.3, opensMs: 700, glow: 0.5 }), limb("skeleton", "hide", "center", 2.05, 5000, { at: 250, opensMs: 1400, glow: 0.6 }),
    ...[0, 380].map((at) => toss("shard", "center", "rise", 14, 2.6, 0.09, { at, lasts: 1300, pull: 8, tint: "dark" })), toss("grain", "center", "rise", 80, 3.4, 0.09, { lasts: 1500, pull: 8, tint: "dark" }), leave("dust", "center", 1.6, 3200, 500),
    toss("grain", "center", "ball", 36, 2.6, 0.07, { at: 1600, lasts: 1000, pull: 7, tint: "dark" }), { ...lightUp("center", 1.6, 4, 700), at: 1500 },
  ]),
  "fear": buildFan(DREAD, [say("necrotic-hit", "source", 0.8)], [
    puff("murk", "center", null, 2400, 900, { swirl: 0.3, strength: 0.6 }), onHit(puff("murk", "targets", 0.7, 2600, 500, { at: 500, swirl: -1.4, strength: 0.3 })), onHit(leave("slick", "targets", 1, 2800, 700)), onHit(burst("targets", "inward", 26, 1.4, { pull: 0, tint: "core" })),
  ]),
  "find-steed": buildArrival(paint("#fffaf0", "#e9dfca", "#c79a4e", "#5a4a34"), "radiant-hit", [
    puff("mist", "center", 1.3, 2300, 420, { swirl: 4, strength: 0.6 }), lightUp("center", 2.4, 6, 1400),
    limb("horse", "hide", "center", 2.3, 4800, { at: 250, opensMs: 1300, turn: 0.5, glow: 0.5, palette: paint("#fffaf0", "#b3aea6", "#c4a06a", "#2b2826") }),
    ...[1500, 1950].map((at) => toss("grain", "center", "ball", 26, 3.6, 0.04, { at, lasts: 1000, pull: 7, tint: "edge" })), ...[0, 900].map((at) => burst("center", "rise", 34, 0.9, { at, lasts: 1900, pull: -0.35, size: 0.045, tint: "body" })), puff("mist", "center", 0.9, 2400, 400, { at: 500, swirl: 1.2, strength: 0.6 }),
    { ...lightUp("center", 1.8, 5, 500), at: 1550 }, { ...leave("dust", "center", 1.6, 3000, 300), at: 1500 },
  ]),
  "flock-of-familiars": buildArrival(paint("#fffaf0", "#b8987a", "#5d6a80", "#2b2420"), "spirits-rise", [
    rune("sigil", "center", 1.3, 3, 1), ...(["core", "body", "edge"] as const).map((tint, index) => toss("feather", "center", index === 1 ? "ball" : "swirl", 22, 2.2 - index * 0.3, 0.14, { at: index * 150, lasts: 3400, pull: index === 1 ? 0.4 : -0.35, tint })),
    puff("mist", "center", 0.9, 2100, 400, { swirl: 3, strength: 0.8 }), leave("blown", "center", 1.5, 2400, 500),
  ]),
  "phantom-steed": buildArrival(paint("#eef0f4", "#a4a9b6", "#6a7080", "#1c1f27"), "veil-fall", [
    puff("mist", "center", 1.5, 1300, 400, { swirl: 5, strength: 0.7 }), toss("grain", "center", "swirl", 90, 3.2, 0.018, { lasts: 2200, pull: -0.5 }), { ...lightUp("center", 1.6, 5, 700), at: 1500 },
    limb("horse", "smoke", "center", 2.3, 4600, { at: 250, opensMs: 1300, turn: -0.5, glow: 0.7 }), fume("center", 1.6, 0.35, 4400, { form: "creep", at: 200 }),
    ...[1650, 2150].map((at) => toss("grain", "center", "ball", 24, 3, 0.05, { at, lasts: 800, pull: 8, tint: "dark" })),
  ]),
  "summon-beast": buildArrival(paint("#cdb894", "#5f4630", "#6f6238", "#1d130b"), "step-grass", [
    inscribe("paw", "carved", "center", 0.85, 5000, { drawMs: 420, lightsMs: 260, glow: 0.35 }), { ...leave("roots", "center", 1.7, 3900, 900), at: 700 }, summon("bear", "hide", "center", 1.7, 4400, { at: 420 }), toss("leaf", "center", "swirl", 60, 2.8, 0.06, { lasts: 2400, pull: -0.4, tint: "edge" }), toss("grain", "center", "rise", 50, 1.9, 0.024, { lasts: 1500, pull: 5, tint: "dark" }),
    toss("grain", "center", "ball", 40, 3.2, 0.06, { at: 1520, lasts: 900, pull: 8, tint: "dark" }), { ...leave("dust", "center", 1.5, 3400, 300), at: 1470 },
  ]),
  "summon-fey": buildArrival(FEY, "spirits-rise", [
    rune("sigil", "center", 1, 5, 1), toss("petal", "center", "swirl", 54, 1.8, 0.09, { lasts: 2600, pull: -0.3 }), burst("center", "rise", 40, 1, { lasts: 1900, pull: -0.3, tint: "core" }),
    puff("glow", "center", 0.9, 1800, 500, { swirl: 0.4, strength: 0.3 }), leave("pool", "center", 1.4, 2300, 500),
  ]),
  "summon-lesser-demons": buildArrival(paint("#ffe2a8", "#ff5a14", "#a01c08", "#2a1814"), "fire-burst", [
    rune("sigil", "center", 2.2, 6, 1), puff("fire", "center", 0.8, 1950, 480, { swirl: 0.25, strength: 0.9 }), burst("center", "rise", 60, 3.8, { at: 520, lasts: 1500, pull: -1, size: 0.04 }),
    burst("center", "rise", 60, 3.4, { at: 120, lasts: 1500, pull: -1 }), toss("grain", "center", "ball", 50, 5, 0.03, { lasts: 1300, pull: 7, tint: "dark" }), leave("scorch", "center", 2.3, 4200, 300), lightUp("center", 3, 8, 1000),
  ]),
  "summon-shadowspawn": buildArrival(paint("#cfe2ff", "#2b2e39", "#16171e", "#040406"), "spirits-rise", [
    puff("murk", "center", 1, 2000, 500, { swirl: 1.6, strength: 0.5 }), toss("grain", "center", "inward", 60, 2, 0.05, { lasts: 1000, pull: 0, tint: "dark" }),
    limb("shade", "smoke", "center", 2.6, 4600, { at: 300, opensMs: 1300, turn: 0.2, glow: 0.9 }), toss("grain", "center", "rise", 50, 1.1, 0.03, { at: 900, lasts: 2600, pull: 0, tint: "dark" }),
  ]),
  "summon-undead": buildArrival(paint("#e6e0c4", "#8b917a", "#9a7f5c", "#2c2118"), "spirits-rise", [
    limb("ghoul", "hide", "center", 1.75, 5000, { opensMs: 2200, glow: 0.5 }),
    ...[150, 900].map((at) => toss("shard", "center", "ball", 26, 2.4, 0.06, { at, pull: 8, tint: "dark" })),
    toss("grain", "center", "rise", 40, 1.8, 0.035, { at: 150, lasts: 2000, pull: 5, tint: "dark" }),
    fume("center", 1.4, 0.35, 4200, { form: "creep" }), { ...lightUp("center", 0.9, 4, 700), at: 2100 },
  ]),
  "tiny-servant": buildArrival(paint("#fff3cf", "#c8a878", "#8a6a42", "#4a3825"), "blunt-hit", [
    ...[0, 380, 760].map((at) => toss("grain", "center", "ball", 34, 2.6, 0.055, { at, lasts: 900, pull: 6, tint: "edge" })), ...[0, 760].map((at) => puff("mist", "center", 0.75, 900, 160, { at, swirl: 0, strength: 1.1 })),
    burst("center", "swirl", 40, 1.6, { lasts: 2000, pull: -0.3, tint: "core" }), leave("blown", "center", 1.3, 2600, 300), lightUp("center", 1.8, 4, 1200),
  ]),
  /// Слуги не видно: видно порох і листя, які він підхопив.
  "unseen-servant": buildArrival(paint("#fffaf0", "#ded3ba", "#7a6a48", "#4b4130"), "mist-in", [
    puff("mist", "center", 1, 2600, 500, { swirl: 3, strength: 0.9 }), toss("leaf", "center", "swirl", 16, 1.5, 0.1, { lasts: 2800, pull: -0.3, tint: "edge" }),
    toss("grain", "center", "swirl", 90, 1.8, 0.028, { lasts: 2400, pull: -0.35 }), leave("blown", "center", 1.2, 3000, 500),
  ]),
  "acid-burn": buildFan(ACID, [say("acid-hit", "source", 0.75)], [
    spray(110, 300, { pull: 9, size: 0.034 }), onHit(puff("mist", "targets", 0.6, 800, 160, { strength: 0.4 })), leave("slick", "center", null, 1800, 380),
  ]),
  /// Струмінь короткий, а далі їдке тримається землі: ціль видно весь час.
  "corrosive-blast": buildFan(paint("#c3dc74", "#6c9420", "#36520f", "#141c06"), [say("acid-hit", "source", 0.85), say("fire-embers", "center", 0.3, { at: 420 })], [
    puff("jet", "center", null, 620, 420, { strength: 0.12 }), spray(120, 420, { pull: 8, size: 0.04 }), leave("slick", "center", null, 3600, 520),
    ...[500, 1100, 1700].map((at) => onHit(toss("grain", "targets", "rise", 12, 0.7, 0.022, { at, lasts: 1200, pull: 0.2 }))),
  ]),
  "frost-fingers": buildFan(paint("#f6f8fa", "#d2dae0", "#93a2ae", "#4f5f6c"), [say("frost-gather", "source", 0.75)], [
    puff("chill", "center", null, 1700, 420, { strength: 0.85 }), spray(90, 420, { tint: "core", size: 0.016, pull: 2.5 }), leave("frost", "center", null, 4200, 900),
    onHit(toss("grain", "targets", "fan", 16, 1.4, 0.03, { at: 260, lasts: 900, pull: 4, tint: "core" })),
  ]),
  "rimes-binding-ice": buildFan(paint("#eaf6ff", "#8fc4f0", "#3f7fc4", "#3a5a78"), [say("frost-gather", "source", 0.85), say("ice-settle", "center", 0.45, { at: 480 }), say("weave-hold", "targets", 0.4, { at: 480, when: "hit" })], [
    puff("frost", "center", null, 1300, 480, { strength: 0.4 }), { kind: "crystals", from: "impact", at: 0, lasts: 3600, opensMs: 480, amount: 60, size: 0.16 },
    onHit(toss("blade", "targets", "inward", 22, 1.2, 0.06, { at: 260, lasts: 1500, pull: 0 })), leave("frost", "center", null, 3800, 480),
  ]),
  "gust-of-wind": buildFan(paint("#e9e2cf", "#b8ad95", "#7f7252", "#5b4024"), [say("spell-pass", "source", 0.8), say("mist-out", "center", 0.5, { at: 200 })], [
    puff("mist", "center", null, 2600, 620, { swirl: 0, strength: 0.9 }), ...[0, 300, 600, 900].map((at) => spray(28, 620, { at, pull: 0, size: 0.05, chip: "grain", tint: "edge" })), ...[60, 460, 860].map((at) => spray(22, 760, { at, pull: 0, size: 0.17, chip: "leaf", tint: at === 460 ? "edge" : "dark" })),
    onHit(toss("leaf", "targets", "fan", 14, 3.4, 0.14, { at: 300, lasts: 1500, pull: 1.4, tint: "edge" })), leave("blown", "center", null, 4600, 620),
  ]),
  "pulse-wave": buildFan(PULSE, [say("thunder-hit", "source", 0.85)], [
    puff("glow", "center", null, 820, 420, { swirl: 0, strength: 1.1 }), ...[0, 160, 320].map((at) => spray(56, 420, { at, size: 0.045, chip: "grain", tint: "edge" })), leave("blown", "center", null, 2400, 420),
    onHit(toss("grain", "targets", "fan", 36, 3.6, 0.045, { lasts: 900, pull: 4, tint: "edge" })), lightUp("source", 2.2, 7, 260),
  ]),
  "ride-the-rifts": present("beam", RIFT, [
    gather(0.18, 16), puff("murk", "source", 0.9, 1300, 200, { from: "start", swirl: 3, strength: 0.6 }),
    { kind: "beam", from: "impact", at: 0, lasts: 620, path: "jagged", along: "volume", width: 0.14, branches: 4 }, puff("murk", "center", null, 1500, 160, { swirl: 0, strength: 0.7 }), leave("slick", "center", null, 3000), toss("grain", "center", "rise", 60, 1.6, 0.034, { lasts: 1300, pull: 3, tint: "edge" }),
  ], [say("lightning-crack", "source", 0.7), say("mist-in", "center", 0.5)]),
  "tashas-caustic-brew": buildFan(BREW, [say("acid-hit", "source", 0.8)], [
    spray(130, 420, { pull: 7, size: 0.045 }), puff("jet", "center", null, 620, 420, { strength: 0.1 }), leave("slick", "center", null, 3400, 420), onHit(leave("slick", "targets", 0.7, 3400, 300)), onHit(burst("targets", "rise", 26, 0.8, { at: 250, lasts: 1900, pull: 0.6, size: 0.04 })),
  ]),
};
