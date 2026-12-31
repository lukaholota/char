import type { EffectPresentation, EffectStep, SparksStep } from "../effect-steps";
import { burst, circle, enchant, figure, FLAME, gather, leave, lightUp, paint, present, puff, say, speak, toss, drape } from "../presentation-parts";

const after = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });
const pulse = (moments: readonly number[], step: SparksStep) => moments.map((at) => after(at, step));

export const SELF_F_Z_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "friends": enchant(paint("#fffdf2", "#ffd35a", "#c9861c", "#4a3410"), [say("shield-glass", "source", 0.3), say("heal-breath", "source", 0.35, { at: 500 })], [
    figure("lips", "source", 0.62, 2600),
    after(400, figure("coin", "source", 0.6, 2500, { stands: "chest", motion: "turn" })),
    after(800, burst("source", "ball", 16, 1.4, { size: 0.02, tint: "core" })),
  ]),
  "gift-of-gab": speak(paint("#fff0ea", "#ff8a6a", "#c03f5a", "#3a1420"), 4, [say("mock-voice", "source", 0.35), say("weave-hum", "source", 0.35, { at: 800 })], [
    after(500, figure("lips", "source", 0.62, 2400)),
    after(900, figure("spiral", "source", 0.55, 1800, { stands: "face" })),
  ]),
  "green-flame-blade": enchant(paint("#eaffd0", "#4ee83c", "#168a22", "#0a2408"), [say("blade-swing", "source", 0.45), say("fire-launch", "source", 0.5, { at: 500 })], [
    figure("sword", "source", 0.75, 2400, { stands: "chest", shift: [-0.8, 0] }),
    ...([["chest", -0.8, 0.28], ["overhead", 0.15, 0.36], ["chest", 1.15, 0.5]] as const).map(([stands, side, size], index) => figure("flame", "source", size, 1800 - index * 200, { at: 300 + index * 350, stands, shift: [side, 0], tint: "body" })),
    after(1000, burst("source", "fan", 40, 3, { lasts: 900, pull: 6, size: 0.05 })),
  ]),
  "hail-of-thorns": enchant(paint("#f8ffd8", "#b4d44a", "#8a6a2c", "#1d180a"), [say("arrow-loose", "source", 0.5), say("pierce-hit", "source", 0.45, { at: 550 })], [
    figure("arrow", "source", 0.75, 2000, { stands: "chest" }),
    after(550, toss("shard", "source", "rise", 90, 5, 0.2, { pull: 8, lasts: 1700, tint: "core" })),
    after(550, toss("shard", "source", "ball", 50, 4, 0.18, { pull: 6, lasts: 1500, tint: "body" })),
    after(900, leave("dust", "source", 1.8, 1600)),
  ]),
  "kinetic-jaunt": enchant(paint("#ffffff", "#5ff0e0", "#1c9fc0", "#062a34"), [say("spell-pass", "source", 0.55), say("step-stone", "source", 0.5, { at: 250 }), say("step-stone", "source", 0.4, { at: 550 })], [
    ...[-2.2, 0, 2.2].map((side, index) => figure("dashes", "source", 0.85, 1500, { at: index * 280, stands: "chest", shift: [side, 0, index % 2 ? 0.35 : -0.1], tint: index % 2 ? "core" : "body" })),
    ...[-1.1, 1.1].map((side, index) => figure("footprints", "source", 0.55, 2200, { at: 150 + index * 300, stands: "floor", shift: [side, 0] })),
    burst("source", "fan", 24, 7, { lasts: 500, pull: 0, size: 0.02, tint: "core" }),
  ]),
  "lightning-arrow": enchant(paint("#ffffff", "#8fd4ff", "#3a6cf0", "#0c1640"), [say("arrow-loose", "source", 0.4), say("lightning-crack", "source", 0.6, { at: 900 })], [
    figure("arrow", "source", 0.95, 2700, { stands: "chest", motion: "shatter" }),
    after(900, figure("nerves", "source", 2, 1600)),
    after(1100, burst("source", "ball", 50, 3.6, { pull: 1, size: 0.022, tint: "core" })),
    after(1000, lightUp("source", 2.2, 4, 500)),
  ]),
  "locate-animals-or-plants": enchant(paint("#f4ffd8", "#8fd05a", "#3f7d2c", "#14240c"), [say("weave-hum", "source", 0.45), say("step-grass", "source", 0.5, { at: 500 })], [
    figure("compass", "source", 1.2, 2800, { stands: "ground", motion: "turn" }),
    after(300, toss("leaf", "source", "inward", 22, 1.4, 0.15, { pull: 0, lasts: 1900 })),
    after(700, figure("sprout", "source", 0.62, 2400, { stands: "chest" })),
  ]),
  "locate-object": enchant(paint("#ffffff", "#d9a8ff", "#7a4fc0", "#221238"), [say("arcane-gather", "source", 0.4), say("shield-glass", "source", 0.3, { at: 1000 })], [
    figure("key", "source", 0.68, 2900, { motion: "turn" }),
    after(300, circle("palm", "hand", 0.55, 0, 3, 2200)),
    after(500, burst("source", "inward", 30, 1.4, { pull: 0, lasts: 1500, size: 0.02 })),
  ]),
  "melfs-minute-meteors": enchant(FLAME, [say("fire-gather", "source", 0.5), say("fire-launch", "source", 0.45, { at: 900 }), say("fire-launch", "source", 0.45, { at: 1500 })], [
    circle("wrap", "source", 0.85, 0, 1, 2900),
    ...([["chest", -1, 0], ["overhead", -0.55, 0.3], ["overhead", 0.55, 0.3], ["chest", 1, 0], ["floor", 0.7, -0.4], ["floor", -0.7, -0.4]] as const).map(([stands, side, ahead], index) => figure("flame", "source", 0.2, 2900 - index * 180, { at: index * 90, stands, shift: [side, ahead], tint: "body" })),
    burst("source", "swirl", 18, 2.4, { lasts: 3600, pull: 0, size: 0.12 }),
    ...pulse([900, 1000], burst("source", "rise", 3, 6, { lasts: 1100, pull: -1.5, size: 0.18, tint: "core" })),
    after(1500, burst("source", "rise", 2, 6, { lasts: 1100, pull: -1.5, size: 0.2, tint: "core" })),
    ...pulse([2000, 2100], burst("source", "rise", 3, 6, { lasts: 1100, pull: -1.5, size: 0.18, tint: "core" })),
    lightUp("source", 1.4, 3, 2200),
  ]),
  "mirror-image": enchant(paint("#ffffff", "#cfe4f4", "#7f9ac0", "#202a3c"), [say("shield-glass", "source", 0.55), say("mist-in", "source", 0.45, { at: 800 })], [
    { kind: "veil", from: "start", at: 0, lasts: 2800, coat: "rime" },
    ...([[-1.05, 0], [1.05, 0], [0, 1.3]] as const).flatMap((shift) => [
      figure("mirror", "source", 0.55, 900, { stands: "chest", motion: "shatter", shift }),
      figure("mask", "source", 0.45, 2200, { at: 650, stands: "face", motion: "turn", shift }),
    ]),
    after(300, toss("shard", "source", "ball", 24, 2.6, 0.1, { pull: 2, lasts: 1500, tint: "core" })),
    after(300, leave("ring", "source", 2.6, 1100)),
  ]),
  "primal-savagery": enchant(paint("#fffef4", "#e8dcb0", "#9a7a48", "#2e2412"), [say("necrotic-hit", "source", 0.3), say("blade-hit", "source", 0.45, { at: 500 })], [
    figure("fang", "source", 0.45, 2600, { stands: "overhead", motion: "close" }),
    after(250, figure("claw", "source", 0.55, 2400, { stands: "chest", motion: "drop", shift: [0.7, 0] })),
    puff("glow", "source", 0.8, 1400, 300, { strength: 0.25 }),
  ]),
  "produce-flame": present("boon", paint("#fff6d0", "#ffa020", "#e0480a", "#4a2410"), [
    gather(0.15, 14),
    puff("fire", "hand", 0.55, 2000, 300, { swirl: 0.8, strength: 1 }),
    after(1300, puff("fire", "hand", 0.5, 1800, 300, { swirl: -0.8, strength: 1 })),
    circle("palm", "hand", 0.24, 0, 2, 2600),
    burst("hand", "rise", 30, 0.9, { at: 200, lasts: 2400, pull: -0.6, size: 0.026, tint: "core" }),
    lightUp("hand", 2, 4, 2500),
  ], [say("fire-gather", "source", 0.45), say("fire-launch", "source", 0.25, { at: 1900 })]),
  "searing-smite": enchant(paint("#ffe9b0", "#ff5a1a", "#a81a04", "#2c0a04"), [say("fire-hit", "targets", 0.45), say("fire-embers", "targets", 0.45, { at: 500 })], [
    figure("flame", "targets", 0.5, 2200, { stands: "chest", shift: [0.7, 0], tint: "body" }),
    { kind: "veil", from: "impact", at: 0, lasts: 2600, coat: "hot" },
    ...[200, 800].map((at): EffectStep => ({ kind: "seam", from: "impact", at, lasts: 1800 })),
    after(400, burst("targets", "rise", 60, 0.9, { lasts: 1800, pull: -0.5, size: 0.04 })),
    leave("scorch", "targets", 0.8, 2400), lightUp("targets", 2, 4, 1600),
  ]),
  "see-invisibility": enchant(paint("#ffffff", "#f0d8ff", "#a48ad0", "#2a2040"), [say("radiant-hit", "source", 0.3), say("spirits-rise", "source", 0.4, { at: 500 })], [
    figure("lens", "source", 0.55, 2900, { stands: "face" }),
    { kind: "spirits", from: "impact", at: 450, lasts: 2900, count: 1 },
    circle("crown", "source", 0.3, 0, 1, 2200),
  ]),
  "shadow-blade": enchant(paint("#d8b8ff", "#7a44c8", "#1c0c34", "#05020a"), [say("veil-fall", "source", 0.45), say("blade-swing", "source", 0.45, { at: 600 })], [
    leave("pool", "source", 1.1, 3000, 500),
    puff("murk", "source", 0.85, 1500, 500, { swirl: 0.8, strength: 0.6 }),
    after(350, figure("sword", "source", 0.9, 2900, { stands: "chest", shift: [0.7, 0], tint: "body" })),
    after(200, burst("source", "rise", 30, 1.2, { lasts: 1400, pull: -0.5, size: 0.04, tint: "edge" })),
  ]),
  "shining-smite": enchant(paint("#ffffff", "#fff09a", "#f0b820", "#6a500c"), [say("radiant-hit", "targets", 0.6), say("shield-glass", "targets", 0.25, { at: 300 })], [
    figure("glint", "targets", 0.55, 2600),
    { kind: "veil", from: "impact", at: 0, lasts: 2600, coat: "rime" },
    puff("glow", "targets", 0.6, 2400, 600, { strength: 0.2 }),
    after(300, figure("rays", "targets", 1.5, 1700)),
    lightUp("targets", 2.6, 5, 1800),
  ]),
  "speak-with-animals": speak(paint("#fbffe6", "#c8e05a", "#6f9a2a", "#222e0c"), 3, [say("mock-voice", "source", 0.3), say("step-grass", "source", 0.4, { at: 400 }), say("weave-hum", "source", 0.45, { at: 900 })], [
    after(350, figure("paw", "source", 0.55, 2200, { stands: "chest" })),
    after(1000, figure("wave", "source", 0.9, 2000)),
    after(1000, leave("ring", "source", 2.2, 1200)),
  ]),
  "spirit-shroud": enchant(paint("#f4fffc", "#9fd8d0", "#4f8a92", "#14282e"), [say("spirits-rise", "source", 0.55), say("veil-fall", "source", 0.35, { at: 450 })], [
    drape("cloth", "upright", "source", 2.4, 1.05, 3000, { motion: "fall", bend: 4.6, rise: 0.75, opacity: 0.5, trim: "core" }),
    { kind: "veil", from: "start", at: 200, lasts: 2700, coat: "rime" },
    puff("mist", "source", 1.05, 2800, 700, { swirl: 0.5, strength: 0.45 }),
    leave("ring", "source", 1.7, 1400),
  ]),
  "stream-of-consumption": enchant(paint("#efffc8", "#62d838", "#24801c", "#0a2008"), [say("necrotic-hit", "source", 0.4), say("heal-breath", "source", 0.45, { at: 800 })], [
    figure("lips", "source", 0.66, 2900),
    ...[0, 500, 1000].map((at) => after(at, figure("wave", "source", 0.5, 1100, { stands: "chest", motion: "rise" }))),
    ...pulse([100, 700, 1300], burst("source", "inward", 34, 1.8, { pull: 0, lasts: 900, size: 0.04 })),
  ]),
  "thunderous-smite": enchant(paint("#ffffff", "#b8c4f0", "#5a68b0", "#2a2c40"), [say("blunt-hit", "source", 0.45), say("thunder-hit", "source", 0.7, { at: 450 })], [
    figure("hammer", "source", 0.8, 1900, { stands: "chest", motion: "swing" }),
    ...[0.45, 0.8, 1.2].map((radius, index) => after(400 + index * 140, circle("palm", "hand", radius, 0, 2, 800))),
    after(450, leave("ring", "source", 3, 800)),
    after(450, leave("blown", "source", 2.4, 1800)),
    after(450, toss("grain", "source", "ball", 30, 5, 0.09, { pull: 9, lasts: 1000, tint: "dark" })),
    after(450, lightUp("hand", 2.6, 6, 300)),
  ]),
  "toxic-shield": present("ward", paint("#f2ffc0", "#8ad418", "#3f7a0c", "#142404"), [
    gather(0.15, 12),
    circle("wrap", "source", 0.72, 6, 5, 3000),
    ...([[500, -0.95], [1100, 0.95], [1700, -0.7]] as const).map(([at, side]) => figure("drop", "source", 0.34, 600, { at, stands: "chest", motion: "shatter", shift: [side, 0], tint: "body" })),
    ...pulse([500, 1100, 1700], toss("grain", "source", "ball", 26, 5.4, 0.15, { lasts: 800, pull: 9, tint: "body" })),
    after(600, leave("slick", "source", 1.3, 2400, 600)),
  ], [say("shield-glass", "source", 0.5), say("acid-hit", "source", 0.45, { at: 500 })]),
  "vampiric-touch": present("touch", paint("#ffd0d8", "#e0103c", "#80041c", "#240208"), [
    gather(0.16, 14),
    figure("hand", "source", 0.85, 2600),
    after(500, figure("heart", "source", 0.62, 2200, { stands: "chest" })),
    after(250, figure("nerves", "source", 1.5, 2000)),
    ...pulse([200, 700, 1200], burst("hand", "inward", 34, 2, { pull: 0, lasts: 900, size: 0.05 })),
  ], [say("necrotic-hit", "source", 0.55), say("heal-breath", "source", 0.3, { at: 700 })]),
  "vanish-to-the-space-between-worlds": present("aura", paint("#f4f0ff", "#7a5cf0", "#20b0b8", "#0a0620"), [
    gather(0.16, 14),
    figure("door", "source", 1.1, 2800, { stands: "floor", motion: "close" }),
    figure("box", "source", 0.62, 2400),
    { kind: "vortex", from: "impact", at: 200, lasts: 1600, place: "source", turn: 1 },
    { kind: "vortex", from: "impact", at: 500, lasts: 1600, place: "source", turn: -1 },
    after(700, puff("murk", "source", 0.9, 1600, 500, { swirl: -2, strength: 0.75 })),
    { kind: "seam", from: "impact", at: 600, lasts: 1800 },
  ], [say("mist-out", "source", 0.55), say("veil-fall", "source", 0.5, { at: 700 })]),
  "warp-sense": enchant(paint("#f0ffe4", "#48e8a0", "#8a4fd0", "#102018"), [say("weave-hum", "source", 0.45), say("mist-in", "source", 0.35, { at: 400 })], [
    figure("lens", "source", 0.75, 2900, { stands: "chest" }),
    after(600, figure("arch", "source", 0.55, 2200)),
    ...[0, 450, 900].map((at, index) => after(at, leave("ring", "source", 2 + index * 1.2, 1100))),
    ...[300, 750, 1200].map((at, index) => after(at, circle("crown", "source", 0.35 + index * 0.25, 0, 1, 1100))),
  ]),
  "wrathful-smite": enchant(paint("#ffb0c8", "#8a1450", "#3c0630", "#0c0208"), [say("blade-hit", "targets", 0.5), say("psychic-hit", "targets", 0.5, { at: 450 })], [
    figure("sword", "targets", 0.7, 1800, { stands: "chest", motion: "swing" }),
    after(350, puff("murk", "targets", 1, 1500, 350, { swirl: -1.6, strength: 0.7 })),
    { kind: "spirits", from: "impact", at: 450, lasts: 2600, count: 1, isFell: true },
    after(700, figure("skull", "targets", 0.42, 2200)),
  ]),
  "wristpocket": enchant(paint("#fdf6ff", "#e8a0d8", "#9a4c98", "#2c1030"), [say("mist-in", "source", 0.45), say("veil-fall", "source", 0.35, { at: 800 })], [
    figure("gem", "source", 0.66, 1500, { stands: "chest", motion: "close" }),
    after(650, burst("source", "inward", 30, 1.4, { pull: 0, lasts: 900, size: 0.028 })),
    after(850, figure("wave", "source", 0.62, 1900, { stands: "chest", motion: "close" })),
    after(850, circle("palm", "hand", 0.3, 4, 2, 900)),
  ]),
  "zephyr-strike": enchant(paint("#ffffff", "#c8f8e8", "#58c0a8", "#16322c"), [say("spell-pass", "source", 0.55), say("blade-swing", "source", 0.4, { at: 700 })], [
    figure("feather", "source", 0.6, 2300, { stands: "floor", shift: [-0.8, 0] }),
    { kind: "vortex", from: "impact", at: 0, lasts: 1500, place: "source", turn: 1 },
    leave("blown", "source", 2, 1800),
    after(150, circle("wrap", "source", 0.7, 3, 4, 1500)),
    after(100, burst("source", "swirl", 40, 4.5, { lasts: 1500, pull: -1.6, size: 0.03 })),
    after(650, figure("arrow", "source", 0.55, 2000)),
  ]),
};
