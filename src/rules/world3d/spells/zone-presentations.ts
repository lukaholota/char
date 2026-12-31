import type { EffectPresentation } from "./effect-steps";
import { buildZone, burst, FEY, FLAME, leave, lightUp, onHit, paint, PILLAR_FALLS, puff, RADIANT, rune, say, toss, summon, grow, whirl, swarm } from "./presentation-parts";

type Shown = EffectPresentation;
const hear = (shown: Shown, ...sounds: Shown["sounds"]): Shown => ({ ...shown, sounds: [...shown.sounds, ...sounds] });

/// Рівні 0–3, що лягають на місце. Крок від 4 с із межею правила далі показує сама зона.
export const ZONE_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "biohazard": hear(buildZone(paint("#dff08a", "#7f8f3c", "#38481c", "#12180a"), "acid-hit", [
    leave("slick", "center", null, 6000, 1100), puff("mist", "center", null, 6000, 1700, { swirl: 0.1, strength: 0.24 }),
    ...[200, 900, 1600].map((at) => toss("grain", "center", "rise", 22, 0.9, 0.05, { at, lasts: 1300, pull: 1.6 })),
  ]), say("mist-in", "center", 0.35, { at: 700 })),
  "call-lightning": hear(buildZone(paint("#f2f6ff", "#8fa6d6", "#4a5c9c", "#161c30"), "thunder-hit", [
    leave("ring", "center", null, 1100), onHit({ kind: "slash", from: "impact", at: -120, lasts: 800, form: "shaft", size: 2.4 }), onHit({ kind: "slash", from: "impact", at: 0, lasts: 1300, form: "arcs", size: 2.3 }),
    onHit(toss("grain", "targets", "ball", 44, 4.6, 0.05, { lasts: 1300, pull: 9, tint: "dark" })), onHit(puff("mist", "targets", 1.1, 2400, 260, { at: 120, swirl: 0.6, strength: 0.9 })), onHit(leave("scorch", "targets", 1.9, 4600, 120)), lightUp("center", 4, 18, 220), lightUp("targets", 3, 8, 260),
  ]), say("lightning-crack", "targets", 0.8, { when: "hit" })),
  "calm-emotions": buildZone(paint("#fbfaff", "#b9d8e6", "#7ea6c2", "#2c3c4a"), "heal-breath", [
    ...(["core", "body"] as const).map((tint, index) => toss("petal", "center", "rise", 80, 1.5 + index * 0.6, 0.11, { at: index * 350, lasts: 3800, pull: 1.1, tint })), leave("slick", "center", null, 5600, 1300),
    onHit(puff("glow", "targets", 0.65, 2200, 700, { swirl: 0.05, strength: 0.3 })),
  ]),
  "create-bonfire": hear(buildZone(FLAME, "fire-gather", [
    puff("blaze", "center", null, 5200, 320, { strength: 0.8 }), puff("fire", "center", 0.9, 1950, 480, { swirl: 0.25, strength: 1 }), burst("center", "rise", 46, 2.4, { lasts: 1500, pull: -1 }), leave("scorch", "center", null, 7000, 300), lightUp("center", 2.6, 6, 900),
  ]), say("fire-embers", "center", 0.4, { at: 350 })),
  "daylight": buildZone(paint("#fffef6", "#fff1c2", "#ffd98a", "#7a6a40"), "weave-hum", [
    puff("glow", "center", 0.8, 3000, 500, { swirl: 0, strength: 1 }), leave("light", "center", null, 5200, 900), toss("grain", "center", "ball", 60, 2.4, 0.012, { lasts: 3600, pull: 0.12, tint: "core" }), lightUp("center", 6, 18, 4600),
  ]),
  "dust-devil": buildZone(paint("#fbecc8", "#cfae76", "#8a6a44", "#33261a"), "mist-out", [
    ...whirl("sand", "center", 1.05, 3.8, 5200), swarm("leaf", "center", 70, 0.13, 5200, { course: "funnel", meters: 1.3, height: 3.2, lean: 0.4, tint: "dark", trim: "body", opensMs: 900 }),
    burst("center", "swirl", 26, 1.6, { lasts: 3400, pull: -0.1, size: 0.016, tint: "core" }),
  ]),
  "faerie-fire": buildZone(paint("#e8fff6", "#7fd6ff", "#9a6bff", "#1c2448"), "spirits-rise", [
    puff("glow", "center", null, 1100, 520, { swirl: 0.6, strength: 0.3 }), onHit(puff("glow", "targets", 0.95, 3200, 420, { swirl: 0.3, strength: 0.5 })),
    burst("targets", "rise", 24, 0.5, { lasts: 2200, pull: -0.2, size: 0.02, tint: "core", when: "hit" }), onHit(leave("pool", "targets", 0.9, 3000)),
  ]),
  "glyph-of-warding": hear(buildZone(paint("#fff0c8", "#ff9a1e", "#a3421c", "#2a130a"), "weave-hum", [
    rune("sigil", "center", 1.6, 6, 2), leave("scorch", "center", 1.6, 4600, 700), burst("center", "inward", 40, 1.2, { lasts: 1300, pull: 0, tint: "core" }), burst("center", "rise", 60, 1.4, { at: 500, lasts: 2600, pull: -0.5, size: 0.03, tint: "edge" }), leave("ring", "center", 1.6, 900, 700),
  ]), say("shield-glass", "center", 0.35, { at: 900 })),
  "healing-spirit": hear(buildZone(paint("#fff8e6", "#e6d3a0", "#7fae52", "#3a3420"), "spirits-rise", [
    puff("mist", "center", null, 5200, 900, { swirl: 0.5, strength: 0.4 }), summon("bear", "wisp", "center", 1.05, 5000, { at: 250, opensMs: 1200, aside: 1.05, turn: -0.5, glow: 0.6, palette: paint("#fff4d6", "#f2e2b4", "#a8c07c", "#3a3420") }),
    toss("petal", "center", "swirl", 34, 1.2, 0.07, { lasts: 4000, pull: -0.2, tint: "core" }), ...[900, 2300].map((at) => burst("center", "rise", 30, 0.8, { at, lasts: 2000, pull: -0.3, size: 0.034, tint: "core" })), ...[900, 2300].map((at) => ({ ...lightUp("center", 1.6, 4, 900), at })),
    grow("flower", "center", 9, 0.26, 0.7, 5200, { sown: "patch", opensMs: 1400, glow: 0.5 }), leave("roots", "center", null, 5200, 900),
  ]), say("heal-breath", "center", 0.45, { at: 900 })),
  "hunger-of-hadar": hear(buildZone(paint("#3b3150", "#171024", "#0c0814", "#020103"), "mock-voice", [
    puff("murk", "center", null, 6200, 3200, { swirl: -0.5, strength: 1.4 }), toss("grain", "center", "inward", 70, 1.4, 0.026, { lasts: 1800, pull: 0, tint: "core" }), leave("frost", "center", null, 3800, 1500),
  ]), say("frost-gather", "center", 0.4, { at: 500 })),
  "magic-circle": { ...buildZone(paint("#fff8e0", "#ffcf6a", "#b0561e", "#2e1c0e"), "weave-hold", [
    rune("sigil", "center", 3, 8, 2), leave("ring", "center", null, 1100), puff("pillar", "center", 3, 2200, PILLAR_FALLS, { from: "start", swirl: 0, strength: 0.14 }), leave("light", "center", null, 5600, 900), burst("center", "rise", 44, 1.2, { lasts: 1800, pull: -0.4, tint: "core" }),
  ]), windupMs: PILLAR_FALLS },
  "magnify-gravity": hear(buildZone(paint("#d9d6ff", "#5a4fa8", "#2a2064", "#0a0718"), "thunder-hit", [
    toss("grain", "center", "rise", 90, 3.4, 0.07, { lasts: 1100, pull: 18, tint: "body" }), toss("grain", "center", "inward", 60, 1, 0.05, { lasts: 620, pull: 0, tint: "edge" }), leave("scorch", "center", null, 2600, 200), leave("ring", "center", null, 700),
    onHit(leave("slick", "targets", 0.9, 1800, 160)), onHit({ kind: "slash", from: "impact", at: 60, lasts: 300, form: "blow", size: 0.9 }),
  ]), say("body-fall", "targets", 0.6, { at: 220, when: "hit" })),
  "nathairs-mischief": hear(buildZone(FEY, "spell-pass", [
    ...[0, 420, 840].map((at, index) => toss("petal", "center", index === 1 ? "swirl" : "ball", 56, 4 - index, 0.13, { at, lasts: 2400, pull: index === 1 ? -0.3 : 0.7, tint: (["core", "body", "edge"] as const)[index] })),
    leave("roots", "center", null, 5200, 700),
  ]), say("mock-voice", "center", 0.4, { at: 420 })),
  "silence": buildZone(paint("#ffffff", "#d3dcf0", "#7d86a0", "#20242f"), "veil-fall", [
    puff("mist", "center", null, 2600, 1100, { swirl: 0, strength: 0.1 }), leave("ring", "center", null, 1300), leave("light", "center", null, 5600, 1100),
    toss("grain", "center", "ball", 110, 1.6, 0.03, { lasts: 2400, pull: 3, tint: "core" }),
  ]),
  "slow": hear(buildZone(paint("#e6ecff", "#8a9ad0", "#46548c", "#171c34"), "weave-hold", [
    toss("grain", "center", "rise", 170, 0.7, 0.1, { lasts: 4200, pull: 0.04, tint: "edge" }), puff("mist", "center", null, 4200, 2200, { swirl: 0.02, strength: 0.087 }), leave("ring", "center", null, 3600, 2400),
    onHit(puff("mist", "targets", 0.95, 3200, 1600, { swirl: 0.02, strength: 0.4 })), toss("grain", "targets", "ball", 40, 0.9, 0.024, { lasts: 3400, pull: 0.02, tint: "edge", when: "hit" }),
  ]), say("veil-fall", "targets", 0.35, { at: 500, when: "hit" })),
  "weave-the-elder-sign": hear(buildZone(paint("#eaffef", "#3fd6a0", "#6a2fb0", "#0c1420"), "weave-cut", [
    rune("sigil", "center", 3.4, 7, 2), toss("grain", "center", "inward", 130, 2, 0.08, { lasts: 900, pull: 0, tint: "edge" }),
    puff("glow", "center", 2.4, 2200, 260, { swirl: -3, strength: 0.8 }), leave("scorch", "center", 2.6, 3400, 260), leave("ring", "center", null, 900), onHit(puff("glow", "targets", 0.55, 1700, 200, { swirl: -2, strength: 0.5 })), lightUp("center", 3, 10, 260),
  ]), say("psychic-hit", "targets", 0.6, { at: 160, when: "hit" })),
  "zone-of-truth": buildZone(RADIANT, "shield-glass", [
    rune("sigil", "center", 1.5, 3, 1), leave("light", "center", null, 5600, 900), puff("pillar", "center", 1.3, 3600, PILLAR_FALLS, { from: "start", swirl: 0, strength: 0.55 }), onHit(leave("pool", "targets", 0.6, 3000)), burst("center", "rise", 20, 0.8, { lasts: 1700, pull: -0.2, tint: "core" }),
  ]),
};
