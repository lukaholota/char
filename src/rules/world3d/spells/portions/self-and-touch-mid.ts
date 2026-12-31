import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep, FigureStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, onHit, paint, present, puff, say, toss } from "../presentation-parts";

const stage = (recipe: EffectRecipe, palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present(recipe, palette, [gather(0.14, 12), ...steps], sounds);
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });
const sign = (form: FigureStep["form"], stands: FigureStep["stands"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "source", size, lasts, { stands, ...more });
const mark = (form: FigureStep["form"], stands: FigureStep["stands"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "targets", size, lasts, { stands, ...more });

export const SELF_AND_TOUCH_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "banishing-smite": stage("body", paint("#f8f0ff", "#b48cff", "#5a2aa8", "#0e0620"), [say("blade-swing", "source", 0.45), say("mist-in", "targets", 0.55, { at: 800 })], [
    sign("sword", "chest", 0.7, 1600, { motion: "swing", shift: [-0.7, 0] }),
    { kind: "seam", from: "impact", at: 400, lasts: 1800 },
    later(600, sign("door", "floor", 0.95, 2300, { motion: "close", shift: [1.7, 0], tint: "body" })),
    ...([[0.7, 0.2, 500], [0.48, 0.95, 850], [0.28, 1.7, 1200]] as const).map(([size, side, at]) => later(at, sign("person", "chest", size, size < 0.3 ? 1000 : 450, { shift: [side, 0], tint: "core" }))),
    burst("targets", "inward", 40, 2, { at: 1200, lasts: 1200, pull: 0, size: 0.03, tint: "core" }),
  ]),
  commune: stage("aura", paint("#fffaf0", "#f6d46a", "#b0862a", "#453416"), [say("radiant-hit", "source", 0.35, { at: 300 }), say("weave-hum", "source", 0.45)], [
    sign("bricks", "floor", 0.42, 3400, { shift: [0, 0.8], tint: "edge" }),
    ...[0, 1, 2].flatMap((index) => [
      later(350 + index * 550, sign("arch", "floor", 0.65 + index * 0.3, 2300 - index * 250, { shift: [0, 1.1], tint: index === 2 ? "core" : "body" })),
      later(350 + index * 550, lightUp("source", 1.4, 3, 260)),
    ]),
  ]),
  "commune-with-nature": stage("aura", paint("#efffc8", "#9cc44c", "#7a5a26", "#241c0c"), [say("step-grass", "source", 0.6), say("weave-hold", "source", 0.4, { at: 600 })], [
    leave("roots", "source", 3.4, 4400, 900),
    later(500, circle("sigil", "source", 2, 0, 3, 3000)),
    later(700, sign("mountain", "floor", 0.55, 2900, { shift: [-1.3, 0.3] })),
    later(950, sign("mountain", "floor", 0.36, 2700, { shift: [0.9, 1.3], tint: "core" })),
    later(1200, sign("tree", "floor", 0.38, 2500, { shift: [1.3, -0.3] })),
  ]),
  "contact-other-plane": stage("aura", paint("#cfc4f4", "#6a52b0", "#35226a", "#07040f"), [say("spirits-rise", "source", 0.5), say("mist-in", "source", 0.4, { at: 700 })], [
    sign("rays", undefined, 2.4, 1100, { tint: "body" }),
    later(500, sign("spiral", "face", 0.75, 2700, { motion: "close", shift: [0.75, 0] })),
    later(900, sign("ear", "face", 0.34, 2200, { shift: [0.75, 0], tint: "core" })),
    puff("murk", "source", 1, 2600, 600, { strength: 0.45, swirl: -0.6 }),
    burst("source", "inward", 40, 1.2, { at: 500, lasts: 1800, pull: 0, tint: "edge" }),
  ]),
  "dispel-evil-and-good": stage("boon", paint("#ffffff", "#fff0b0", "#d8ac48", "#2c2034"), [say("radiant-hit", "source", 0.5, { at: 500 }), say("shield-glass", "source", 0.4)], [
    sign("person", "floor", 1.15, 1700, { motion: "shatter", tint: "edge" }),
    later(600, toss("shard", "source", "ball", 30, 3.4, 0.11, { tint: "dark", lasts: 1200, pull: 2 })),
    later(600, puff("glow", "source", 1.4, 900, 500, { swirl: 0, strength: 0.18 })),
    later(600, leave("ring", "source", 2.6, 1500, 600)),
    later(600, lightUp("source", 1.3, 4, 500)),
    later(1100, sign("star", "overhead", 0.4, 1800)),
  ]),
  divination: stage("aura", paint("#fff4d0", "#d4b478", "#8a6c3a", "#342812"), [say("step-gravel", "source", 0.5), say("arcane-gather", "source", 0.4, { at: 600 })], [
    leave("dust", "source", 1.8, 3200),
    toss("grain", "source", "rise", 90, 1.1, 0.05, { lasts: 1900, pull: -0.2, tint: "body" }),
    later(700, sign("mask", "face", 0.55, 1900, { shift: [0.85, 0.2], tint: "core" })),
    later(700, puff("mist", "source", 1.1, 1700, 300, { strength: 0.3 })),
  ]),
  "fire-shield": stage("ward", paint("#fff2c8", "#ff7a1c", "#54b8ff", "#2a1408"), [say("fire-gather", "source", 0.5), say("frost-gather", "source", 0.4, { at: 300 })], [
    ...([["body", -1], ["edge", 1]] as const).flatMap(([tint, side]) => [
      sign("flame", "face", 0.34, 650, { shift: [side * 1.3, 0], tint }),
      later(450, sign("flame", "chest", 0.42, 2500, { shift: [side * 0.55, 0], tint })),
    ]),
    later(450, puff("fire", "source", 0.75, 2200, 300, { strength: 0.35 })),
    later(450, { ...circle("wrap", "source", 0.55, 0, 2, 2200) }),
  ]),
  "fount-of-moonlight": stage("aura", paint("#f8fcff", "#bcdcff", "#5c8ce0", "#1c2848"), [say("mist-out", "source", 0.45), say("step-puddle", "source", 0.5, { at: 500 })], [
    leave("pool", "source", 1.5, 3400),
    ...[0, 700, 1400].map((at) => later(at, burst("source", "rise", 45, 3.6, { lasts: 1300, pull: 3.5, size: 0.06, tint: "core" }))),
    puff("glow", "source", 0.6, 2800, 400, { swirl: 0, strength: 0.6 }),
    later(300, sign("moon", "overhead", 0.45, 2700)),
    lightUp("source", 1.8, 5, 2200),
  ]),
  "guardian-of-nature": stage("body", paint("#f4ffc8", "#b8a03c", "#5c8a2c", "#241c0c"), [say("heavy-thump", "source", 0.5, { at: 300 }), say("spirits-rise", "source", 0.4)], [
    leave("roots", "source", 1.6, 3200),
    sign("tree", "floor", 1.25, 2900, { shift: [0, -0.5] }),
    later(500, sign("horns", "overhead", 0.42, 2400, { tint: "core" })),
    later(800, sign("paw", "chest", 0.28, 2100, { shift: [-0.6, 0], tint: "core" })),
    later(800, sign("paw", "chest", 0.28, 2100, { shift: [0.6, 0], tint: "core" })),
    { kind: "veil", from: "impact", at: 0, lasts: 2800, coat: "rime" },
  ]),
  "legend-lore": stage("aura", paint("#fff4d8", "#dcb876", "#8e6a32", "#362612"), [say("veil-fall", "source", 0.45), say("weave-hum", "source", 0.4, { at: 500 })], [
    sign("gem", "floor", 0.3, 3400, { shift: [0, 0.9], tint: "core" }),
    ...([["tower", -1.3, 0.2], ["crown", -0.45, 1.5], ["sword", 0.55, 1.5], ["ship", 1.35, 0.2]] as const).map(([form, side, ahead], index) =>
      later(200 + index * 350, sign(form === "ship" ? "anchor" : form, "chest", 0.36, 2300, { motion: "turn", shift: [side, ahead] }))),
    toss("card", "source", "swirl", 16, 2.2, 0.13, { lasts: 2800, pull: 0, tint: "body" }),
  ]),
  "locate-creature": stage("aura", paint("#fff2e8", "#ff7c54", "#c03c2c", "#2c100c"), [200, 700, 1200].map((at) => say("step-stone", "source", 0.55, { at })), [
    sign("footprints", "ground", 0.55, 2800),
    sign("compass", "overhead", 0.36, 2800, { tint: "core" }),
    ...[0, 1, 2].flatMap((index) => [
      later(200 + index * 500, sign("arrow", "chest", 0.3 + index * 0.06, 1500, { shift: [0.7 + index * 0.6, 0], tint: "body" })),
      later(200 + index * 500, circle("sigil", "source", 0.7 + index * 0.4, 0, 1, 500)),
    ]),
  ]),
  mislead: stage("body", paint("#f6f2ff", "#bcaaf0", "#6e58bc", "#1a1236"), [say("veil-fall", "source", 0.55), say("step-wood", "source", 0.45, { at: 900 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3000 },
    sign("person", "floor", 0.95, 3200, { tint: "edge" }),
    ...([[0.8, 300, 550], [1.55, 750, 550], [2.3, 1200, 2000]] as const).flatMap(([side, at, lasts]) => [
      later(at, sign("person", "floor", 0.95, lasts, { shift: [side, 0], tint: "core" })),
      later(at, sign("footprints", "ground", 0.3, 3200 - at, { shift: [side, -0.35], tint: "core" })),
    ]),
  ]),
  scrying: stage("aura", paint("#eafcff", "#56cce8", "#1c6cac", "#081e32"), [say("step-puddle", "source", 0.45), say("shield-glass", "source", 0.35, { at: 1300 })], [
    leave("pool", "source", 1.7, 3600, 700),
    puff("mist", "source", 0.9, 1300, 200, { strength: 0.55 }),
    sign("bubble", "overhead", 0.95, 1100, { tint: "body" }),
    later(700, sign("bubble", "overhead", 0.7, 1100, { tint: "body" })),
    later(1400, sign("bubble", "overhead", 0.55, 2000, { tint: "core" })),
    later(1600, sign("eye", "overhead", 0.3, 1800, { tint: "core" })),
  ]),
  "shadow-of-moil": stage("body", paint("#c8a0ff", "#3a1c58", "#8c3cd4", "#05020a"), [say("necrotic-hit", "source", 0.45), say("fire-embers", "source", 0.45, { at: 400 })], [
    puff("murk", "source", 1.15, 3200, 500, { strength: 1, swirl: 1.4 }),
    puff("blaze", "source", 0.8, 3000, 500, { strength: 0.7 }),
    burst("source", "rise", 60, 1, { lasts: 2800, pull: -0.4, size: 0.04, tint: "edge" }),
    leave("scorch", "source", 1.2, 3200),
  ]),
  "staggering-smite": stage("body", paint("#ffe8fc", "#e462cc", "#84228e", "#220830"), [say("blade-swing", "source", 0.45), say("psychic-hit", "source", 0.55, { at: 500 })], [
    sign("sword", "chest", 0.62, 2500, { motion: "swing" }),
    ...[1, 2].flatMap((step) => [-1, 1].map((side) =>
      later(350 + step * 250, sign("sword", "chest", 0.62 - step * 0.09, 1900 - step * 200, { motion: "swing", shift: [side * step * 0.55, 0], tint: step === 1 ? "body" : "edge" })))),
    later(600, leave("ring", "source", 2.2, 1200)),
  ]),
  "tree-stride": stage("step", paint("#f2ffd4", "#92b446", "#6e4c20", "#221606"), [say("step-wood", "source", 0.55), say("step-wood", "source", 0.55, { at: 1500 }), say("weave-hum", "source", 0.35)], [
    sign("tree", "floor", 0.85, 2700, { shift: [-1.5, 0.3] }),
    later(1200, sign("tree", "floor", 0.85, 2200, { shift: [1.5, 0.3], tint: "core" })),
    ...[-0.75, 0, 0.75].map((side, index) => later(400 + index * 350, sign("footprints", "ground", 0.34, 1800, { shift: [side, 0.3], tint: "core" }))),
    later(1500, toss("leaf", "source", "ball", 30, 2.2, 0.12, { lasts: 1500 })),
  ]),
  contagion: stage("curse", paint("#eeffa0", "#8cb42c", "#6a3a78", "#161e08"), [say("necrotic-hit", "targets", 0.65, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], [
    ...([["chest", -0.55, 0.22], ["face", 0.42, 0.17], ["chest", 0.62, 0.28], ["floor", -0.45, 0.2], ["overhead", -0.15, 0.18]] as const).map(([stands, side, size], index) =>
      onHit(later(index * 220, mark("star", stands, size, 2800 - index * 200, { shift: [side, 0], tint: "core" })))),
    onHit(later(900, { kind: "weave", from: "impact", at: 0, lasts: 1900 })),
    onHit(puff("murk", "targets", 0.6, 2600, 500, { strength: 0.3 })),
    onHit(leave("slick", "targets", 0.9, 2600)),
    burst("targets", "fan", 12, 2.4, { lasts: 400, tint: "edge", when: "miss" }),
  ]),
  "death-ward": stage("boon", paint("#fffbe4", "#ffd458", "#c23c28", "#38120e"), [say("weave-cut", "targets", 0.45), say("weave-hold", "targets", 0.6, { at: 900 })], [
    mark("needle", "face", 0.34, 1100, { motion: "swing", shift: [-0.45, 0], tint: "core" }),
    { kind: "seam", from: "impact", at: 200, lasts: 1900 },
    later(1000, mark("knot", "chest", 0.45, 2300, { motion: "close" })),
    later(1000, lightUp("targets", 2, 4, 500)),
    later(1000, circle("wrap", "targets", 0.45, 0, 1, 1900)),
  ]),
  "forced-evolution": stage("boon", paint("#f6e8ff", "#c47cf2", "#2cc4a8", "#180e28"), [say("ice-settle", "targets", 0.55), say("frost-blast", "targets", 0.4, { at: 1200 })], [
    ...([["floor", -0.6], ["chest", 0], ["floor", 0.6]] as const).map(([stands, side]) => mark("gem", stands, 0.34, 1900, { motion: "shatter", shift: [side, 0] })),
    later(1400, mark("snowflake", "overhead", 0.55, 2000, { motion: "close", tint: "edge" })),
    later(1400, mark("mountain", "floor", 0.6, 2000, { motion: "rise", tint: "edge" })),
    { kind: "veil", from: "impact", at: 1400, lasts: 1500, coat: "rime" },
    later(1000, toss("shard", "targets", "ball", 26, 2.6, 0.1, { lasts: 1200, pull: 3, tint: "core" })),
  ]),
  "freedom-of-movement": stage("boon", paint("#f2fcff", "#8cd8ff", "#3880c4", "#0e2234"), [say("weave-cut", "targets", 0.55, { at: 900 }), say("step-metal", "targets", 0.5, { at: 1400 })], [
    mark("shackles", "chest", 0.55, 2600, { motion: "shatter" }),
    ...[-0.6, 0.6].map((side, index) => later(1100 + index * 150, mark("chain", "floor", 0.3, 1900, { motion: "drop", shift: [side, 0.2], tint: "edge" }))),
    later(1100, leave("blown", "targets", 1.5, 1700)),
    later(1100, burst("targets", "rise", 30, 1.6, { lasts: 1400, pull: -0.6, tint: "core" })),
  ]),
  "greater-restoration": stage("boon", paint("#ffffff", "#d4f4ff", "#94b4dc", "#1c1426"), [say("shield-glass", "targets", 0.55), say("radiant-hit", "targets", 0.55, { at: 900 })], [
    puff("murk", "targets", 0.6, 700, 150, { strength: 0.7 }),
    ...([-0.65, 0.65] as const).map((side) => later(400, mark("gem", "chest", 0.38, 1900, { motion: "shatter", shift: [side, 0], tint: "core" }))),
    { kind: "veil", from: "impact", at: 900, lasts: 2200, coat: "rime" },
    later(800, toss("shard", "targets", "ball", 40, 3.6, 0.13, { tint: "dark", lasts: 1400, pull: 3 })),
    later(900, mark("gem", "overhead", 0.55, 2100)),
    later(800, lightUp("targets", 2.8, 6, 700)),
    later(900, leave("light", "targets", 1.2, 2100)),
  ]),
  "horrific-transformation": stage("boon", paint("#e4c8ff", "#7a3c9c", "#b02c48", "#09040e"), [say("psychic-hit", "targets", 0.5), say("wound-thud", "targets", 0.5, { at: 800 })], [
    leave("slick", "targets", 1.5, 3400, 1200),
    { kind: "veil", from: "impact", at: 200, lasts: 2200 },
    later(600, mark("claw", "ground", 1.25, 2600)),
    later(900, mark("horns", "overhead", 0.6, 2300)),
    puff("murk", "targets", 1, 2800, 900, { strength: 0.6, swirl: -1 }),
  ]),
  reincarnate: stage("boon", paint("#f8ffe2", "#a4e45c", "#e4a43c", "#1c300e"), [say("spirits-rise", "targets", 0.55), say("heal-breath", "targets", 0.55, { at: 1100 })], [
    mark("sprout", "floor", 0.55, 2900, { shift: [-0.8, 0] }),
    { kind: "veil", from: "impact", at: 300, lasts: 2600 },
    later(900, mark("person", "floor", 1.05, 2300, { tint: "core" })),
    later(300, circle("wrap", "targets", 0.55, 0, 4, 2400)),
    toss("leaf", "targets", "rise", 44, 1.2, 0.12, { lasts: 2600, pull: -0.4 }),
    later(1200, mark("bird", "overhead", 0.45, 1900, { tint: "core" })),
    leave("roots", "targets", 1.3, 3200),
  ]),
  "skill-empowerment": stage("boon", paint("#fff0dc", "#eca452", "#a25c20", "#2e1e0c"), [say("step-metal", "targets", 0.4), say("arcane-gather", "targets", 0.45, { at: 700 })], [
    ...([["floor", -0.85], ["chest", -0.5], ["face", -0.05]] as const).map(([stands, side], index) =>
      later(index * 250, mark("hammer", stands, 0.26, 900, { shift: [side, 0], tint: "body" }))),
    later(750, mark("hammer", "overhead", 0.46, 2300, { motion: "swing" })),
    later(900, mark("gear", "chest", 0.36, 2100, { motion: "turn", shift: [0.65, 0], tint: "core" })),
    later(900, burst("targets", "ball", 26, 2.4, { lasts: 700, tint: "core" })),
  ]),
  stoneskin: stage("boon", paint("#fbfbf2", "#aaaa9a", "#6c6c5c", "#28281e"), [say("step-stone", "targets", 0.55), say("ice-settle", "targets", 0.4, { at: 600 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3200, coat: "rime" },
    ...[400, 1100].map((at): EffectStep => ({ kind: "seam", from: "impact", at, lasts: 1500 })),
    mark("nerves", undefined, 1.25, 3000, { tint: "core" }),
    ...([["chest", -0.35], ["face", 0.25], ["floor", 0.4], ["overhead", -0.2]] as const).map(([stands, side], index) => later(500 + index * 350, mark("glint", stands, 0.3, 900, { shift: [side, 0], tint: "core" }))),
    ...[-0.75, 0.75].map((side) => later(300, mark("bricks", "floor", 0.34, 2800, { shift: [side, 0], tint: "body" }))),
    burst("targets", "rise", 30, 0.6, { at: 600, lasts: 2000, pull: -0.2, size: 0.022, tint: "core" }),
  ]),
};
