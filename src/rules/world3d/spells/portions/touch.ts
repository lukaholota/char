import type { EffectPresentation, VeilStep } from "../effect-steps";
import { burst, cast, circle, enchant, figure, fly, gather, leave, lightUp, onHit, paint, present, puff, say, speak, toss, tie, double, lick, limb, overgrow, prop, react, summon, thread } from "../presentation-parts";

const coat = (lasts: number, kind?: VeilStep["coat"], at = 0): VeilStep => ({ kind: "veil", from: "impact", at, lasts, coat: kind });

export const TOUCH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  barkskin: present("ward", paint("#c49060", "#6c3c14", "#4c2a0c", "#1c1004"), [
    gather(0.14, 12),
    coat(2600, "hot", 150),
    circle("wrap", "targets", 0.42, 6, 4, 2200),
    toss("grain", "targets", "rise", 22, 0.5, 0.16, { tint: "body", pull: -0.3, at: 150, lasts: 2600 }),
    toss("shard", "targets", "swirl", 16, 0.35, 0.18, { tint: "edge", pull: -0.15, at: 400, lasts: 2400 }),
  ], [cast("step-wood", 0.5), say("shield-block", "targets", 0.45, { at: 300 })]),

  "beast-bond": present("touch", paint("#fff0d0", "#e89a4a", "#9a5a22", "#3a220e"), [
    gather(0.12, 10),
    figure("hand", "source", 0.5, 2500),
    fly("straight", "orb", 0.1, 260, 5),
    fly("straight", "orb", 0.1, 260, 5, { at: 420 }),
    figure("paw", "targets", 0.6, 2600, { stands: "chest" }),
    circle("palm", "targets", 0.34, 0, 2, 600),
    { ...circle("palm", "targets", 0.34, 0, 2, 600), at: 420 },
  ], [cast("heavy-thump", 0.35), say("heavy-thump", "targets", 0.3, { at: 420 }), say("spirits-rise", "targets", 0.35)]),

  "beast-sense": present("touch", paint("#fbffc8", "#b8d838", "#5f8a2a", "#1e2408"), [
    gather(0.12, 10),
    figure("lens", "source", 0.7, 2800),
    figure("eye", "source", 0.55, 2100, { at: 550 }),
    tie(0.035, 1500),
    figure("paw", "targets", 0.45, 2200, { stands: "chest" }),
  ], [cast("weave-hum", 0.45), say("mist-in", "source", 0.45, { at: 550 })]),

  "bestow-curse": present("curse", paint("#8c3050", "#22040f", "#14020a", "#040104"), [
    gather(0.16, 14),
    leave("pool", "targets", 1.15, 2800, 300),
    onHit(figure("coin", "targets", 0.7, 2700, { stands: "chest", motion: "drop" })),
    onHit(toss("grain", "targets", "ball", 26, 2.4, 0.08, { tint: "edge", at: 330, lasts: 900, pull: 9 })),
    onHit(puff("murk", "targets", 0.8, 1500, 350, { at: 350, swirl: -1.2, strength: 0.55 })),
    { ...figure("coin", "targets", 0.5, 2600, { stands: "chest", motion: "shatter" }), when: "miss" },
  ], [cast("mock-voice", 0.4), say("heavy-thump", "targets", 0.55, { at: 320, when: "hit" }), say("necrotic-hit", "targets", 0.55, { at: 320, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),

  ceremony: enchant(paint("#fffdf0", "#ffe08a", "#8ccf55", "#3a3410"), [cast("weave-hum", 0.45), say("heal-breath", "targets", 0.4)], [
    figure("star", "targets", 0.4, 2800, { motion: "turn" }),
    circle("crown", "targets", 0.7, 9, 3, 2800),
    toss("leaf", "targets", "swirl", 24, 1, 0.09, { tint: "edge", lasts: 2600, pull: -0.15 }),
  ]),

  darkvision: enchant(paint("#ffffff", "#c8d4ee", "#7a8ab8", "#1c2236"), [cast("mist-in", 0.4), say("missile-note", "targets", 0.35, { at: 200 })], [
    prop("orb", "shadow", "targets", "brow", 0.75, 1100, { tint: "dark", trim: "dark", ends: "break", opensMs: 350 }),
    limb("eye", "spirit", "targets", 0.75, 2300, { at: 700, rise: 1.85, opensMs: 600, glow: 0.7 }),
    lightUp("targets", 0.8, 1.5, 600, { at: 1400 }),
  ]),

  "feign-death": enchant(paint("#fff8e4", "#e4d8b4", "#d8cca8", "#968c70"), [cast("mist-out", 0.45), say("ice-settle", "targets", 0.35, { at: 500 })], [
    burst("targets", "rise", 9, 0.5, { lasts: 1400, pull: 0.4, size: 0.035, tint: "core" }),
    overgrow("whole", "body", 0.8, 3600, { course: "down", opensMs: 1500, glow: 0.15 }),
    prop("mask", "bone", "targets", "face", 0.46, 2600, { at: 700, motion: "fall", opensMs: 600, tint: "core", trim: "edge" }),
    double("ghost", "targets", "split", [0.5, 0, 1.1], 2400, { at: 800, opensMs: 1500, glow: 0.6 }),
    leave("dust", "targets", 0.9, 2600),
  ]),

  "gaseous-form": present("step", paint("#f4fbff", "#bcd0dc", "#7e98ac", "#3a4854"), [
    gather(0.16, 14),
    { kind: "vortex", from: "impact", at: 0, lasts: 2800, place: "targets", turn: 1 },
    coat(2800),
    puff("mist", "targets", 1.2, 2900, 900, { swirl: 0.5, strength: 0.55 }),
  ], [cast("mist-out", 0.55), say("mist-in", "targets", 0.4, { at: 1500 })]),

  "gentle-repose": enchant(paint("#ffd9a0", "#e89a20", "#c0662c", "#4a2a08"), [cast("weave-hold", 0.4), say("shield-glass", "targets", 0.35)], [
    toss("coin", "targets", "swirl", 2, 0.25, 0.18, { tint: "edge", pull: 0, lasts: 4200 }),
    puff("glow", "targets", 1.1, 2800, 500, { swirl: 0, strength: 0.32 }),
    coat(2800, "rime"),
    leave("light", "targets", 0.9, 2800),
  ]),

  "gift-of-alacrity": enchant(paint("#eaffff", "#4ae0e8", "#e0b040", "#0c3438"), [cast("arrow-loose", 0.35), say("missile-note", "targets", 0.45)], [
    figure("arrow", "targets", 1.25, 2700, { stands: "ground", motion: "turn" }),
    circle("sigil", "targets", 0.95, 12, 1, 2400),
  ]),

  heroism: enchant(paint("#ffd79a", "#d8201c", "#8a0c10", "#1a0a08"), [cast("fire-gather", 0.35), say("radiant-hit", "targets", 0.5, { at: 300 })], [
    double("shadow", "targets", "stand", [0, -1.2, 0], 3000, { size: 1.45, opensMs: 900, glow: 0.35 }),
    prop("banner", "cloth", "targets", "behind", 1.9, 2400, { at: 600, motion: "open", opensMs: 500, tint: "body", trim: "core" }),
    burst("targets", "rise", 18, 0.9, { at: 700, lasts: 1500, pull: -0.3, tint: "core" }),
  ]),

  "inflict-wounds": present("touch", paint("#e0b0a8", "#8a1424", "#4e1c28", "#10060a"), [
    gather(0.15, 14),
    lick("black", "hand", 9, 0.13, 0.02, 700, { from: "start" }),
    onHit(limb("grasp", "smoke", "targets", 0.85, 2100, { rise: 0.75, ahead: 0.25, turn: Math.PI, opensMs: 450 })),
    onHit(overgrow("veins", "body", 0.5, 3200, { at: 150, opensMs: 1400, glow: 0.9 })),
    onHit(react("flinch", 0.7)),
    onHit(leave("cracks", "targets", 2, 2600, 500)),
    onHit(puff("murk", "targets", 0.6, 1100, 250, { swirl: -1, strength: 0.4 })),
    { ...burst("targets", "fan", 10, 2.4, { tint: "edge", lasts: 400 }), when: "miss" },
  ], [cast("eldritch-launch", 0.35), say("necrotic-hit", "targets", 0.75, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),

  jump: present("step", paint("#fbffd0", "#c8f040", "#78a818", "#24300a"), [
    circle("sigil", "targets", 1.3, 0, 0, 550),
    { ...circle("sigil", "targets", 0.95, 0, 0, 550), at: 250 },
    { ...circle("sigil", "targets", 0.6, 0, 0, 800), at: 500 },
    { ...circle("wrap", "targets", 0.5, 0, 4, 1500), at: 1100 },
    { ...leave("ring", "targets", 1.7, 1000, 350), at: 1100 },
    burst("targets", "rise", 34, 3.6, { at: 1100, lasts: 900, pull: -1, size: 0.035, tint: "core" }),
    toss("grain", "targets", "ball", 24, 2.6, 0.09, { at: 1100, lasts: 800, pull: 8, tint: "edge" }),
  ], [cast("weave-hum", 0.4), say("heavy-thump", "targets", 0.45, { at: 1100 })]),

  "lesser-restoration": present("touch", paint("#fffef0", "#b8f0d0", "#e8c860", "#171020"), [
    gather(0.12, 10),
    figure("needle", "targets", 0.6, 2500),
    { kind: "seam", from: "impact", at: 0, lasts: 1300 },
    toss("shard", "targets", "rise", 2, 2.6, 0.45, { tint: "dark", at: 700, lasts: 2800, pull: -0.8 }),
    leave("light", "targets", 0.9, 1800),
  ], [cast("weave-cut", 0.4), say("heal-breath", "targets", 0.55, { at: 600 })]),

  longstrider: present("step", paint("#fff4c8", "#ffc040", "#c87a10", "#3a2606"), [
    figure("footprints", "targets", 1.3, 2600, { stands: "ground", motion: "drop" }),
    { ...leave("ring", "targets", 0.9, 700, 300), at: 350 },
    leave("light", "targets", 1.2, 2400),
    burst("targets", "fan", 26, 2.4, { at: 350, lasts: 900, pull: 0, tint: "core" }),
  ], [cast("step-gravel", 0.45), say("step-stone", "targets", 0.45, { at: 350 })]),

  nondetection: enchant(paint("#e0e4ec", "#8890a8", "#505870", "#14161e"), [cast("mist-in", 0.35), say("veil-fall", "targets", 0.45, { at: 700 })], [
    figure("eye", "targets", 0.55, 1500),
    figure("lens", "targets", 0.6, 2200, { stands: "chest", motion: "swing" }),
    coat(2200, undefined, 700),
    toss("grain", "targets", "fan", 16, 0.8, 0.06, { at: 1100, pull: 6, lasts: 1300, tint: "core" }),
    leave("blown", "targets", 1, 1600),
  ]),

  "nystuls-magic-aura": enchant(paint("#c8fff0", "#c850f0", "#ffb020", "#281038"), [cast("arcane-gather", 0.4), say("arcane-hit", "targets", 0.45)], [
    figure("mask", "targets", 0.7, 2800, { stands: "chest" }),
    circle("sigil", "targets", 0.9, 3, 1, 900),
    { ...circle("sigil", "targets", 0.9, 4, 2, 900), at: 700 },
    { ...circle("sigil", "targets", 0.9, 8, 3, 1100), at: 1400 },
    toss("petal", "targets", "swirl", 12, 1, 0.08, { tint: "edge", lasts: 2200 }),
    toss("petal", "targets", "swirl", 12, 1, 0.08, { tint: "core", lasts: 2200, at: 500 }),
  ]),

  "protection-from-energy": present("ward", paint("#ffffff", "#60a8ff", "#2858c0", "#0c1c40"), [
    gather(0.15, 14),
    circle("wrap", "targets", 0.9, 0, 1, 2600),
    figure("halo", "targets", 0.85, 2600, { stands: "chest" }),
    burst("targets", "fan", 24, 5, { at: 500, lasts: 600, pull: 1, size: 0.04, tint: "edge" }),
    burst("targets", "swirl", 45, 2.4, { at: 300, lasts: 1500, pull: -0.2, size: 0.06, tint: "body" }),
  ], [cast("weave-hum", 0.45), say("shield-glass", "targets", 0.55, { at: 450 })]),

  "protection-from-poison": enchant(paint("#f4ffff", "#70e0f0", "#5fbf2a", "#0c3038"), [cast("heal-breath", 0.45), say("acid-hit", "targets", 0.25, { at: 350 })], [
    figure("drop", "targets", 0.6, 2400),
    burst("targets", "rise", 55, 1.8, { lasts: 1400, pull: -0.6, size: 0.035, tint: "core" }),
    toss("coin", "targets", "ball", 16, 2.8, 0.09, { at: 350, tint: "edge", pull: 5, lasts: 1500 }),
    leave("slick", "targets", 0.9, 2000),
  ]),

  "purge-contamination": enchant(paint("#ffffff", "#d8f0ff", "#c040b0", "#2a0c28"), [cast("frost-gather", 0.35), say("ice-settle", "targets", 0.55, { at: 400 })], [
    coat(2400),
    toss("shard", "targets", "ball", 9, 5, 0.3, { tint: "edge", at: 500, lasts: 2000, pull: 4 }),
    leave("light", "targets", 1, 2400),
    puff("glow", "targets", 0.8, 1800, 600, { strength: 0.3 }),
  ]),

  "remove-curse": enchant(paint("#b898d8", "#2c1444", "#1c0c2c", "#080410"), [cast("weave-cut", 0.5), say("shield-glass", "targets", 0.55, { at: 950 })], [
    figure("coin", "targets", 0.75, 2700, { stands: "chest", motion: "shatter" }),
    toss("card", "targets", "ball", 10, 4, 0.28, { at: 1000, tint: "edge", pull: 7, lasts: 1500 }),
    { ...leave("light", "targets", 1, 1800), at: 1000 },
    { ...lightUp("targets", 1.4, 3, 500), at: 1000 },
  ]),

  resistance: enchant(paint("#f0fff4", "#58d890", "#1c7c4c", "#0a2818"), [cast("shield-block", 0.35), say("thunder-hit", "targets", 0.3, { at: 350 })], [
    figure("shield", "targets", 0.55, 1700, { stands: "chest" }),
    burst("targets", "ball", 26, 5, { at: 450, lasts: 500, pull: 1, size: 0.06, tint: "body" }),
    { ...leave("ring", "targets", 1.7, 900, 450), at: 450 },
  ]),

  revivify: present("touch", paint("#fffdf0", "#ffd070", "#ff5060", "#4a1810"), [
    gather(0.1, 8, 500),
    figure("glint", "source", 0.2, 600),
    { ...figure("heart", "targets", 0.75, 2200, { stands: "chest" }), at: 500 },
    { ...lightUp("targets", 3.2, 6, 350), at: 500 },
    { kind: "slash", from: "impact", at: 500, lasts: 900, form: "sun", size: 1.1 },
    { ...leave("ring", "targets", 1.6, 900, 300), at: 500 },
    burst("targets", "rise", 40, 2.4, { at: 550, lasts: 1500, pull: -0.5, size: 0.035, tint: "edge" }),
  ], [cast("heal-breath", 0.35), say("heavy-thump", "targets", 0.6, { at: 500 }), say("radiant-hit", "targets", 0.65, { at: 500 })]),

  "shocking-grasp": present("touch", paint("#f0fbff", "#18b0ff", "#1060c8", "#061a30"), [
    gather(0.14, 16),
    burst("hand", "ball", 16, 1.2, { from: "start", tint: "core", lasts: 250 }),
    onHit({ kind: "beam", from: "impact", at: 0, lasts: 420, path: "jagged", along: "targets", width: 0.07, branches: 3 }),
    onHit({ kind: "beam", from: "impact", at: 260, lasts: 520, path: "jagged", along: "targets", width: 0.05, branches: 4 }),
    onHit({ kind: "beam", from: "impact", at: 750, lasts: 700, path: "jagged", along: "targets", width: 0.05, branches: 3 }),
    onHit(overgrow("veins", "body", 0.45, 1900, { opensMs: 800, glow: 1 })),
    onHit(react("shake", 0.9, 1100)),
    onHit({ kind: "slash", from: "impact", at: 100, lasts: 1100, form: "arcs", size: 0.8 }),
    onHit(burst("targets", "ball", 36, 4, { tint: "core" })),
    onHit(lightUp("targets", 2.2, 4, 350)),
    { ...burst("targets", "fan", 12, 2.6, { lasts: 350, tint: "core" }), when: "miss" },
  ], [cast("arcane-gather", 0.3), say("lightning-crack", "targets", 0.6, { when: "hit" }), say("spark-hit", "targets", 0.6, { at: 260, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),

  "spare-the-dying": present("touch", paint("#e8fff0", "#48e0a0", "#1c8860", "#06281c"), [
    { kind: "beam", from: "impact", at: 0, lasts: 800, path: "jagged", along: "targets", width: 0.025, branches: 0 },
    { kind: "beam", from: "impact", at: 800, lasts: 1900, path: "woven", along: "targets", width: 0.045, branches: 0 },
    figure("heart", "targets", 0.45, 2700),
    { ...circle("sigil", "targets", 0.7, 0, 0, 1900), at: 800 },
  ], [cast("wound-thud", 0.3), say("heal-breath", "targets", 0.45, { at: 800 })]),

  "spider-climb": present("step", paint("#ffffff", "#d8d4c8", "#8a8478", "#1e1a18"), [
    summon("spider", "smoke", "targets", 1, 2900, { rise: 0.65, ahead: -0.7, glow: 0.2, opensMs: 700 }),
    thread("net", "targets", 5, 0.014, 2400, { at: 600, radius: 0.5, opensMs: 600, glow: 0.2 }),
    thread("ground", "targets", 8, 0.02, 2700, { on: "feet", radius: 0.9, sag: 0.02, opensMs: 500, glow: 0.3 }),
  ], [cast("step-puddle", 0.45), say("weave-hold", "targets", 0.4, { at: 250 })]),

  tongues: speak(paint("#fff4d8", "#ffa860", "#60b8c8", "#20282c"), 5, [cast("mock-voice", 0.35), say("missile-note", "targets", 0.4, { at: 300 })], [
    figure("lips", "targets", 0.55, 2600),
    circle("crown", "targets", 0.45, 0, 1, 600),
    { ...circle("crown", "targets", 0.6, 0, 1, 600), at: 450 },
    { ...circle("crown", "targets", 0.75, 0, 1, 900), at: 900 },
    toss("card", "targets", "swirl", 14, 1.1, 0.1, { tint: "edge", lasts: 2200, pull: -0.1 }),
  ]),

  "warding-bond": present("ward", paint("#ffffff", "#d0dcea", "#8898b0", "#202830"), [
    circle("wrap", "source", 0.6, 0, 1, 2800),
    circle("wrap", "targets", 0.6, 0, 1, 2800),
    { kind: "beam", from: "impact", at: 350, lasts: 500, path: "woven", along: "targets", width: 0.07, branches: 0 },
    { kind: "beam", from: "impact", at: 1300, lasts: 500, path: "woven", along: "targets", width: 0.07, branches: 0 },
  ], [cast("shield-glass", 0.45), say("weave-hold", "targets", 0.45, { at: 350 }), say("weave-hum", "source", 0.3, { at: 1300 })]),
};
