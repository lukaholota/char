import type { CirclesStep, EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep, FigureStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, paint, present, puff, say, toss, drape, onHit, react } from "../presentation-parts";

const stage = (recipe: EffectRecipe, palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present(recipe, palette, [gather(0.14, 12), ...steps], sounds);
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });
const sign = (form: FigureStep["form"], size: number, lasts: number, stands: FigureStep["stands"], motion: FigureStep["motion"] = "rise") => figure(form, "source", size, lasts, { stands, motion });
const closeInToBrow = (radius: number, index: number): CirclesStep => later(index * 240, circle("crown", "source", radius, 0, 1, 620));

export const SELF_A_F_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "alter-self": stage("body", paint("#f2fffb", "#3fe0c0", "#c85ad0", "#10282c"), [say("weave-hum", "source", 0.45), say("veil-fall", "source", 0.4, { at: 250 })], [
    { kind: "veil", from: "start", at: 150, lasts: 2400, coat: "rime" }, later(200, { kind: "seam", from: "start", at: 0, lasts: 2200 }),
    ...[0, 800].map((at) => drape("weave", "upright", "source", 2.8, 0.4, 1400, { at, motion: "sweep", bend: 6.28, opacity: 0.9, trim: at ? "edge" : "core" })),
    burst("source", "swirl", 24, 1.1, { at: 200, lasts: 1500, pull: -0.2, size: 0.03, tint: "edge" }),
  ]),
  "arcane-vigor": stage("body", paint("#fff0c0", "#f0a020", "#b86408", "#3a2404"), [say("heal-breath", "source", 0.55), say("arcane-gather", "source", 0.4, { at: 420 })], [
    circle("wrap", "source", 0.46, 0, 4, 900), later(520, circle("wrap", "source", 0.62, 0, 4, 1100)), later(1100, circle("wrap", "source", 0.78, 0, 4, 1100)),
    burst("source", "rise", 40, 1.4, { lasts: 1500, pull: -0.6, size: 0.032 }), lightUp("source", 1.6, 4, 900),
  ]),
  "armor-of-agathys": stage("ward", paint("#f4fdff", "#8fd4ff", "#3f86d8", "#24445c"), [say("frost-gather", "source", 0.6), say("ice-settle", "source", 0.55, { at: 420 }), say("shield-glass", "source", 0.35, { at: 320 })], [
    toss("shard", "source", "inward", 42, 2.2, 0.09, { lasts: 700, pull: 0, tint: "body" }),
    { kind: "facet", from: "start", at: 320, lasts: 2300, size: 0.9, isWhole: true },
    later(300, sign("crown", 0.5, 2400, "face", "close")), later(400, leave("frost", "source", 1.3, 2600, 350)),
  ]),
  "ashardalons-stride": stage("body", paint("#fff2c0", "#ff7418", "#c22a06", "#3a1a0a"), [say("fire-launch", "source", 0.5), say("step-stone", "source", 0.45, { at: 300 }), say("fire-embers", "source", 0.45, { at: 600 })], [
    figure("footprints", "source", 0.5, 2600, { stands: "floor", shift: [0.2, 0], tint: "edge" }),
    ...([["chest", -0.7, 0.3], ["overhead", -1.35, 0.34], ["chest", -2, 0.4]] as const).map(([stands, side, size], index) => figure("flame", "source", size, 2000, { at: index * 260, stands, shift: [side, 0], tint: "body" })),
    ...[0, 320, 640].map((at) => burst("source", "fan", 30, 4.2, { at, lasts: 900, pull: 6, size: 0.06 })),
    leave("scorch", "source", 1.1, 2800, 300),
  ]),
  "augury": stage("body", paint("#fffaee", "#d9c8a0", "#7a6ad0", "#2a2233"), [say("step-stone", "source", 0.55), say("step-wood", "source", 0.45, { at: 220 }), say("weave-hum", "source", 0.4, { at: 700 })], [
    toss("grain", "source", "rise", 36, 3.6, 0.15, { lasts: 1500, pull: 5, tint: "core" }),
    later(800, sign("wheel", 0.52, 2200, "overhead")), burst("source", "swirl", 18, 0.9, { at: 500, lasts: 1600, pull: -0.3, size: 0.022, tint: "edge" }),
  ]),
  "blade-ward": stage("ward", paint("#ffffff", "#b8c8dc", "#5a6c88", "#1c222c"), [say("blade-swing", "source", 0.45), say("shield-block", "source", 0.65, { at: 320 })], [
    sign("shield", 0.6, 2200, "chest", "close"),
    figure("sword", "source", 0.6, 1900, { at: 220, stands: "chest", motion: "swing", shift: [0.85, 0], tint: "body" }),
    later(480, toss("shard", "hand", "fan", 16, 3, 0.06, { lasts: 800, pull: 6, tint: "core" })), later(480, lightUp("source", 1.4, 3, 300)),
  ]),
  "blinding-smite": stage("body", paint("#ffffff", "#f2f4ff", "#c8ccf0", "#4a4c60"), [say("blade-hit", "source", 0.55), say("radiant-hit", "source", 0.65, { at: 160 })], [
    figure("glint", "source", 0.75, 1600), { kind: "slash", from: "impact", at: 160, lasts: 1700, form: "sun", size: 1.25 }, later(160, figure("rays", "source", 2.2, 1400)),
    later(160, lightUp("source", 3.6, 8, 520)), later(160, leave("ring", "source", 2.4, 800, 300)),
  ]),
  "blink": stage("step", paint("#eef2ff", "#7f9cff", "#8a4fd8", "#141030"), [say("mist-out", "source", 0.55), say("mist-in", "source", 0.5, { at: 1100 })], [
    ...[0, 900].map((at) => later(at, circle("wrap", "source", 0.4, 0, 3, 800))), ...[450, 1350].map((at) => later(at, circle("wrap", "hand", 0.4, 6, 3, 800))),
    { kind: "veil", from: "start", at: 300, lasts: 1500 }, puff("mist", "source", 0.75, 1900, 500, { at: 200, swirl: 1.4, strength: 0.4 }),
  ]),
  "blur": stage("body", paint("#ffffff", "#d8c8f4", "#8fb4d8", "#2c2840"), [say("veil-fall", "source", 0.5), say("spell-pass", "source", 0.35, { at: 380 })], [
    { kind: "vortex", from: "impact", at: 0, lasts: 2400, place: "source", turn: 1 }, { kind: "vortex", from: "impact", at: 300, lasts: 2100, place: "source", turn: -1 },
    puff("mist", "source", 0.85, 2400, 500, { swirl: 3, strength: 0.65 }), circle("wrap", "source", 0.34, 0, 4, 2200),
  ]),
  "borrowed-knowledge": stage("body", paint("#f4fffc", "#5fd8c8", "#c8a860", "#10302c"), [say("veil-fall", "source", 0.4), say("arcane-hit", "source", 0.45, { at: 700 })], [
    sign("book", 0.6, 2400, "overhead"),
    toss("card", "source", "swirl", 22, 1.6, 0.11, { lasts: 1500, pull: 0.8, tint: "core" }),
    { ...toss("card", "hand", "inward", 14, 1.4, 0.07, { lasts: 900, pull: 0, tint: "body" }), at: 500 },
    later(850, circle("palm", "hand", 0.3, 5, 3, 1400)),
  ]),
  "branding-smite": stage("body", paint("#fff4cc", "#ffa81e", "#d04c08", "#3c1c04"), [say("blade-hit", "source", 0.55), say("fire-hit", "source", 0.5, { at: 220 })], [
    figure("sword", "hand", 0.5, 1500, { stands: "chest", motion: "swing" }), later(450, sign("star", 0.6, 2500, "overhead")), later(220, leave("scorch", "source", 1.1, 3200, 300)),
    burst("source", "rise", 30, 0.9, { at: 250, lasts: 1900, pull: -0.5, size: 0.022, tint: "core" }), later(220, lightUp("source", 2.2, 5, 900)),
  ]),
  "caustic-grip": stage("touch", paint("#f4ffb0", "#9ee01c", "#4c7a0c", "#1c2c06"), [say("acid-hit", "source", 0.6), say("weave-hold", "source", 0.3, { at: 350 })], [
    sign("fist", 0.5, 2600, "overhead", "close"),
    later(300, figure("nerves", "hand", 1.3, 1900)), later(650, figure("nerves", "source", 1, 1600)),
    ...([-0.4, 0.4] as const).map((side, index) => figure("drop", "source", 0.2, 1700, { at: 550 + index * 300, stands: "chest", motion: "drop", shift: [side * 1.7, 0], tint: "body" })),
    toss("grain", "hand", "ball", 30, 1.2, 0.055, { at: 400, lasts: 1500, pull: 8, tint: "body" }), later(450, leave("slick", "source", 0.9, 2400, 300)),
  ]),
  "comprehend-languages": stage("voice", paint("#fffaf0", "#f0d890", "#6a8ad8", "#24243c"), [say("mock-voice", "source", 0.35), say("weave-hum", "source", 0.45, { at: 700 })], [
    { kind: "syllables", from: "start", at: 40, lasts: 1500, count: 5 },
    later(800, sign("scroll", 0.7, 2000, "overhead", "close")), later(800, leave("light", "source", 1, 1800, 500)),
  ]),
  "detect-evil-and-good": stage("body", paint("#fff6c8", "#ffd040", "#a43ae8", "#20102c"), [say("radiant-hit", "source", 0.4), say("necrotic-hit", "source", 0.35, { at: 450 })], [
    figure("halo", "source", 0.55, 2600, { stands: "overhead", shift: [-0.7, 0] }), figure("skull", "source", 0.5, 2200, { at: 400, stands: "overhead", shift: [0.7, 0], tint: "edge" }),
    leave("ring", "source", 7, 1500, 1100), later(450, leave("ring", "source", 7, 1500, 1100)),
    burst("source", "ball", 34, 4.4, { lasts: 1800, pull: 1, size: 0.04, tint: "body" }), burst("source", "ball", 34, 4.4, { at: 450, lasts: 1800, pull: 1, size: 0.04, tint: "edge" }),
  ]),
  "detect-poison-and-disease": stage("body", paint("#f6ffd8", "#b4c832", "#6a5a1c", "#242008"), [say("ice-settle", "source", 0.45), say("acid-hit", "source", 0.3, { at: 500 })], [
    sign("lens", 0.8, 2700, "chest"),
    toss("grain", "source", "swirl", 40, 0.9, 0.09, { at: 450, lasts: 2200, pull: 0.3, tint: "body" }),
    later(300, leave("dust", "source", 1.6, 2600, 700)),
  ]),
  "detect-thoughts": stage("body", paint("#fdf0ff", "#e890d0", "#9a5ac8", "#2a1430"), [say("psychic-hit", "source", 0.35, { at: 720 }), say("weave-hum", "source", 0.5)], [
    ...[1.25, 0.95, 0.65, 0.4].map(closeInToBrow), later(960, circle("crown", "source", 0.24, 0, 2, 1600)),
    later(960, sign("ear", 0.42, 1700, "overhead")), later(900, lightUp("source", 1.3, 3, 600)),
  ]),
  "disguise-self": stage("body", paint("#fff2ec", "#f0909c", "#8a5a9a", "#2c1a24"), [say("veil-fall", "source", 0.6), say("mist-in", "source", 0.3, { at: 500 })], [
    { kind: "veil", from: "start", at: 350, lasts: 2200, coat: "rime" },
    drape("cloth", "upright", "source", 2.9, 1.8, 2600, { motion: "fall", bend: 6.28, opacity: 0.6, trim: "core" }),
    later(500, sign("mask", 0.42, 2000, "overhead", "drop")),
    later(300, leave("pool", "source", 0.9, 1800, 400)),
  ]),
  "divine-favor": stage("boon", paint("#fffbe0", "#ffcc30", "#c88a10", "#4a3404"), [say("shield-glass", "source", 0.35), say("radiant-hit", "source", 0.4, { at: 300 })], [
    figure("sword", "source", 0.8, 2600, { stands: "chest", shift: [0.65, 0] }),
    ...[300, 650, 1000].map((at) => toss("blade", "hand", "rise", 14, 1.7, 0.1, { at, lasts: 1100, pull: -0.4, tint: "body" })), later(250, figure("glint", "source", 0.4, 1800)),
    later(200, circle("palm", "hand", 0.26, 4, 2, 2000)),
  ]),
  "divine-smite": present("body", paint("#fffaf0", "#ffcf5c", "#e8a040", "#3a2a18"), [
    lightUp("hand", 1.4, 3, 420, { from: "start" }),
    onHit(puff("shaft", "targets", 0.55, 1700, 120, { tall: 9, strength: 3, swirl: 0, glow: 1 })),
    later(200, onHit(burst("targets", "fan", 60, 5, { lasts: 800, pull: 7, size: 0.03, tint: "core" }))),
    later(200, onHit(lightUp("targets", 3.8, 8, 420))), later(200, onHit(leave("cracks", "targets", 0.9, 1800, 160))),
    react("flinch", 0.9, 300, { at: 200 }),
  ], [say("lightning-crack", "source", 0.6), say("blade-hit", "source", 0.5, { at: 120 }), say("radiant-hit", "source", 0.55, { at: 200 })]),
  "encode-thoughts": stage("body", paint("#f2faff", "#8ad8f0", "#b07ae8", "#142438"), [say("weave-cut", "source", 0.35), say("psychic-hit", "source", 0.35, { at: 350 })], [
    sign("spiral", 0.45, 2600, "face"),
    { kind: "syllables", from: "start", at: 200, lasts: 1900, count: 3 },
    later(700, circle("crown", "source", 0.22, 0, 1, 1800)),
  ]),
  "ensnaring-strike": stage("body", paint("#e6f4b0", "#5f9a28", "#4a2c3c", "#16200a"), [say("pierce-hit", "source", 0.55), say("step-grass", "source", 0.6, { at: 180 })], [
    figure("glint", "source", 0.4, 700), later(160, figure("knot", "hand", 0.75, 2600, { stands: "chest", motion: "turn" })),
    later(200, toss("leaf", "source", "ball", 26, 2.6, 0.1, { lasts: 1500, pull: 4, tint: "body" })),
    later(200, toss("blade", "source", "ball", 14, 2.2, 0.08, { lasts: 1200, pull: 6, tint: "edge" })), later(250, leave("roots", "source", 1.4, 2600, 500)),
  ]),
  "expeditious-retreat": stage("body", paint("#f4ffff", "#48e0e8", "#e8d040", "#0c2c30"), [say("step-stone", "source", 0.5), say("step-stone", "source", 0.45, { at: 260 }), say("spell-pass", "source", 0.5, { at: 520 })], [
    ...[-1.3, -0.45, 0.4].map((side, index) => figure("arrow", "source", 0.55 + index * 0.1, 2000 - index * 200, { at: index * 300, stands: "floor", shift: [side, 0], tint: index === 2 ? "edge" : "body" })),
    later(300, leave("blown", "source", 1.5, 1800, 300)), burst("source", "fan", 26, 4.6, { at: 600, lasts: 800, size: 0.022, tint: "core" }),
  ]),
  "false-life": stage("body", paint("#eafff8", "#7fc8c0", "#3f7a98", "#0e2428"), [say("heal-breath", "source", 0.45), say("ice-settle", "source", 0.45, { at: 500 })], [
    burst("source", "inward", 44, 1.6, { lasts: 1100, pull: 0, size: 0.03, tint: "core" }),
    later(400, sign("heart", 0.42, 2300, "chest")),
    puff("glow", "source", 0.5, 2400, 600, { at: 300, swirl: 0.3, strength: 0.3 }), later(600, leave("frost", "source", 0.8, 2000, 500)),
  ]),
  "find-traps": stage("boon", paint("#fff4e0", "#ff8c3a", "#a8301c", "#2c0c08"), [say("weave-hold", "source", 0.35), say("mock-sting", "source", 0.4, { at: 300 })], [
    figure("eye", "source", 0.6, 2600), later(350, circle("sigil", "source", 1.7, 3, 1, 1900)),
    leave("ring", "source", 6, 1400, 900), later(500, leave("ring", "source", 6, 1400, 900)),
    later(300, lightUp("source", 1.4, 4, 500)),
  ]),
  "flame-blade": stage("body", paint("#fff6c8", "#ff8418", "#c83204", "#3c1402"), [say("fire-gather", "source", 0.5), say("blade-swing", "source", 0.45, { at: 250 }), say("fire-embers", "source", 0.5, { at: 500 })], [
    sign("moon", 0.75, 2700, "chest"), later(200, figure("glint", "source", 0.3, 2200)),
    ...[300, 800].map((at) => burst("source", "rise", 30, 1.3, { at, lasts: 1300, pull: -0.8, size: 0.028 })),
    puff("fire", "source", 0.45, 2000, 400, { at: 200, strength: 0.45 }), later(200, lightUp("source", 2, 5, 1800)),
  ]),
};
