import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep, FigureStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, onHit, paint, present, puff, say, toss, drape, lick, overgrow, react, double, grow, prop, rift, thread, plate, pour } from "../presentation-parts";

const stage = (recipe: EffectRecipe, palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present(recipe, palette, [gather(0.14, 12), ...steps], sounds);
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });
const sign = (form: FigureStep["form"], stands: FigureStep["stands"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "source", size, lasts, { stands, ...more });
const mark = (form: FigureStep["form"], stands: FigureStep["stands"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "targets", size, lasts, { stands, ...more });

export const SELF_AND_TOUCH_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "banishing-smite": stage("aura", paint("#f0ecff", "#8c86c0", "#3c3468", "#0a0814"), [say("blade-swing", "source", 0.45), say("mist-in", "targets", 0.55, { at: 800 })], [
    prop("sword", "metal", "targets", "chest", 1.05, 1300, { motion: "swing", opensMs: 200, tint: "core", trim: "body", glow: 0.5 }),
    rift("slit", "void", "targets", 0.45, 2.1, 2300, { at: 500, opensMs: 350, glow: 1.1 }),
    double("shadow", "targets", "split", [0, -0.9, 0], 1500, { at: 800, opensMs: 1100, glow: 0.8 }),
    burst("targets", "inward", 40, 2, { at: 800, lasts: 1200, pull: 0, size: 0.035, tint: "core" }),
    react("flinch", 0.6, 300, { at: 600 }),
  ]),
  commune: stage("aura", paint("#fffaf0", "#f6d46a", "#b0862a", "#453416"), [say("radiant-hit", "source", 0.35, { at: 300 }), say("weave-hum", "source", 0.45)], [
    puff("pillar", "source", 1.5, 3600, 180, { from: "start", strength: 0.35, swirl: 0 }),
    ...[350, 900, 1450].flatMap((at) => [
      later(at, burst("source", "rise", 26, 1.4, { lasts: 900, pull: -0.4, size: 0.035, tint: "core" })),
      lightUp("source", 1.4, 3, 260, { at }),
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
  "dispel-evil-and-good": stage("aura", paint("#ffffff", "#fff0b0", "#d8ac48", "#2c2034"), [say("radiant-hit", "source", 0.5, { at: 500 }), say("shield-glass", "source", 0.4)], [
    double("shadow", "source", "split", [0.9, -0.5, 0.15], 2300, { at: 500, opensMs: 1300, glow: 0.6 }),
    burst("source", "inward", 40, 2, { lasts: 600, pull: 0, tint: "core" }),
    lightUp("source", 1.6, 4, 700, { at: 500 }),
    burst("source", "ball", 30, 2.6, { at: 700, tint: "body" }),
  ]),
  divination: stage("aura", paint("#fff4d0", "#d4b478", "#8a6c3a", "#342812"), [say("step-gravel", "source", 0.5), say("arcane-gather", "source", 0.4, { at: 600 })], [
    leave("dust", "source", 1.8, 3200),
    toss("grain", "source", "rise", 90, 1.1, 0.05, { lasts: 1900, pull: -0.2, tint: "body" }),
    later(700, sign("mask", "face", 0.55, 1900, { shift: [0.85, 0.2], tint: "core" })),
    later(700, puff("mist", "source", 1.1, 1700, 300, { strength: 0.3 })),
  ]),
  "fire-shield": stage("ward", paint("#fff0c2", "#ff7a1c", "#c22a06", "#1b1512"), [say("fire-gather", "source", 0.6)], [
    burst("source", "inward", 40, 2, { lasts: 600, pull: 0, size: 0.05 }),
    ...(["feet", "body", "shoulders"] as const).map((on, index) => later(450 + index * 100, lick("bright", "source", 24, 0.26, 0.34, 2600 - index * 100, { on }))),
    ...[600, 1500].map((at) => burst("source", "rise", 26, 0.7, { at, lasts: 1300, pull: -0.4, size: 0.022, tint: "core" })),
    later(450, puff("fire", "source", 0.7, 2000, 400, { strength: 0.2 })),
    later(500, leave("scorch", "source", 0.8, 2600)),
    later(500, lightUp("source", 1.4, 4, 1800)),
  ]),
  "fount-of-moonlight": stage("aura", paint("#f8fcff", "#bcdcff", "#5c8ce0", "#1c2848"), [say("mist-out", "source", 0.45), say("step-puddle", "source", 0.5, { at: 500 })], [
    leave("pool", "source", 1.5, 3600),
    pour("jets", "source", 12, 0.022, 3000, { at: 200, radius: 0.55, opensMs: 500, clear: 0.25, foam: 0.9, glow: 1 }),
    pour("jets", "source", 9, 0.02, 2200, { at: 900, radius: 0.28, opensMs: 400, clear: 0.3, foam: 1, glow: 1 }),
    burst("source", "rise", 70, 3.2, { at: 300, lasts: 2600, pull: 2.6, size: 0.045, tint: "core" }),
    puff("glow", "source", 0.7, 2800, 400, { swirl: 0.8, strength: 0.55 }),
    lightUp("source", 1.8, 5, 2600),
  ]),
  "guardian-of-nature": stage("aura", paint("#f4ffc8", "#b8a03c", "#5c8a2c", "#241c0c"), [say("heavy-thump", "source", 0.5, { at: 300 }), say("spirits-rise", "source", 0.4)], [
    plate("bark", "wood", "source", 3000, { at: 300, opensMs: 1300, tint: "edge", trim: "dark" }),
    ...[-1, 1].flatMap((side) => [
      prop("thorn", "bone", "source", "brow", 0.52, 2700, { at: 700, radius: 0.14, turn: side * Math.PI / 2, lift: 0.04, motion: "open", opensMs: 600, tint: "core", trim: "body", glow: 0.3 }),
      prop("thorn", "bone", "source", "body", 0.28, 2400, { at: 1100, radius: 0.36, turn: side * Math.PI / 2, lift: -0.1, points: "down", motion: "open", tint: "core", trim: "body" }),
    ]),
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
  mislead: stage("aura", paint("#f6f2ff", "#bcaaf0", "#6e58bc", "#1a1236"), [say("veil-fall", "source", 0.55), say("step-wood", "source", 0.45, { at: 900 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3200 },
    double("ghost", "source", "split", [0, 0, 0], 3200, { pose: "still", opensMs: 200, glow: 1 }),
    double("solid", "source", "split", [1.6, 0.2, 0], 3000, { at: 350, opensMs: 1500, glow: 0.2 }),
    leave("dust", "source", 1.1, 2200),
  ]),
  scrying: stage("aura", paint("#eafcff", "#56cce8", "#1c6cac", "#081e32"), [say("step-puddle", "source", 0.45), say("shield-glass", "source", 0.35, { at: 1300 })], [
    pour("pool", "source", 1, 1.1, 3400, { opensMs: 900, clear: 0.35, glow: 0.5 }),
    puff("mist", "source", 0.9, 1500, 200, { strength: 0.4 }),
    burst("source", "rise", 30, 0.8, { at: 900, lasts: 2000, pull: -0.3, size: 0.025, tint: "core" }),
    lightUp("source", 1.6, 4, 500, { at: 1400 }),
  ]),
  "shadow-of-moil": stage("body", paint("#c8a0ff", "#3a1c58", "#8c3cd4", "#05020a"), [say("necrotic-hit", "source", 0.45), say("fire-embers", "source", 0.45, { at: 400 })], [
    drape("murk", "upright", "source", 3.6, 2.5, 3400, { motion: "rise", bend: 6.28, opacity: 0.8, tint: "dark" }),
    puff("murk", "source", 1.15, 3200, 500, { strength: 0.8, swirl: 1.4 }),
    burst("source", "rise", 60, 1, { lasts: 2800, pull: -0.4, size: 0.04, tint: "edge" }),
    leave("scorch", "source", 1.2, 3200),
  ]),
  "staggering-smite": stage("aura", paint("#fff4ec", "#c898a0", "#7c4c60", "#221018"), [say("blade-swing", "source", 0.45), say("psychic-hit", "source", 0.55, { at: 500 })], [
    prop("sword", "metal", "targets", "chest", 1, 1100, { motion: "swing", opensMs: 200, tint: "core", trim: "body", glow: 0.6 }),
    ...[-1, 1].map((side) => double("ghost", "targets", "split", [side * 0.8, 0, 0], 1900, { at: 500, opensMs: 1400, glow: 0.9 })),
    burst("targets", "ball", 50, 3, { at: 500, lasts: 600, size: 0.035, tint: "core" }),
    react("flinch", 0.8, 300, { at: 500 }),
  ]),
  "tree-stride": stage("step", paint("#f2ffd4", "#92b446", "#6e4c20", "#221606"), [say("step-wood", "source", 0.55), say("step-wood", "source", 0.55, { at: 1500 }), say("weave-hum", "source", 0.35)], [
    sign("tree", "floor", 0.85, 2700, { shift: [-1.5, 0.3] }),
    later(1200, sign("tree", "floor", 0.85, 2200, { shift: [1.5, 0.3], tint: "core" })),
    ...[-0.75, 0, 0.75].map((side, index) => later(400 + index * 350, sign("footprints", "ground", 0.34, 1800, { shift: [side, 0.3], tint: "core" }))),
    later(1500, toss("leaf", "source", "ball", 30, 2.2, 0.12, { lasts: 1500 })),
  ]),
  contagion: stage("curse", paint("#e8f0a0", "#8cb42c", "#76782e", "#342e10"), [say("necrotic-hit", "targets", 0.65, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], [
    onHit(overgrow("islands", "body", 0.35, 2600, { opensMs: 1500, glow: 0.8 })),
    onHit(overgrow("veins", "body", 0.4, 1900, { at: 800, opensMs: 1100, glow: 0.7 })),
    onHit(react("flinch", 0.5)),
    onHit(puff("murk", "targets", 0.45, 2600, 500, { strength: 0.15 })),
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
  "forced-evolution": stage("boon", paint("#f4fffc", "#70d0bc", "#2c7c88", "#102026"), [say("ice-settle", "targets", 0.55), say("frost-blast", "targets", 0.4, { at: 1400 })], [
    prop("shard", "glass", "targets", "body", 0.42, 1500, { count: 12, radius: 0.42, tall: 1.3, points: "out", motion: "open", opensMs: 500, ends: "break", tint: "body", trim: "core", glow: 0.3 }),
    overgrow("islands", "body", 0.35, 3000, { opensMs: 800, glow: 0.8 }),
    burst("targets", "inward", 40, 2, { at: 1000, lasts: 700, pull: 0, tint: "core" }),
    prop("thorn", "glass", "targets", "body", 0.55, 2100, { at: 1500, count: 10, radius: 0.4, tall: 1.1, points: "up", motion: "spread", opensMs: 700, tint: "core", trim: "body", glow: 0.5 }),
    react("shake", 0.5, 600, { at: 1300 }),
    lightUp("targets", 1.8, 4, 500, { at: 1600 }),
  ]),
  "freedom-of-movement": stage("boon", paint("#f2fcff", "#8cd8ff", "#3880c4", "#0e2234"), [say("weave-cut", "targets", 0.55, { at: 900 }), say("step-metal", "targets", 0.5, { at: 1400 })], [
    thread("coil", "targets", 3, 0.05, 1700, { on: "body", radius: 0.55, sag: 0, opensMs: 300, snaps: true, glow: 0.4 }),
    plate("clamps", "metal", "targets", 1800, { opensMs: 500, ends: "break", tint: "body", trim: "core", glow: 0.3 }),
    later(1600, leave("blown", "targets", 1.5, 1700)),
    later(1700, burst("targets", "rise", 30, 1.6, { lasts: 1400, pull: -0.6, tint: "core" })),
  ]),
  "greater-restoration": stage("boon", paint("#ffffff", "#d4f4ff", "#94b4dc", "#1c1426"), [say("shield-glass", "targets", 0.55), say("radiant-hit", "targets", 0.55, { at: 900 })], [
    plate("slabs", "stone", "targets", 1800, { opensMs: 500, tint: "edge", trim: "body", ends: "break" }),
    prop("shard", "glass", "targets", "body", 0.36, 2600, { at: 600, count: 8, radius: 0.7, turns: 0.45, motion: "close", opensMs: 600, tint: "core", trim: "body", glow: 0.7 }),
    prop("shard", "glass", "targets", "body", 0.55, 1500, { at: 1500, count: 6, radius: 0.55, motion: "spread", opensMs: 300, tint: "core", trim: "body", glow: 0.9 }),
    later(1700, burst("targets", "ball", 60, 3.2, { lasts: 900, size: 0.035, tint: "core" })),
    later(1600, lightUp("targets", 2.8, 6, 800)),
    later(1700, leave("light", "targets", 1.2, 1700)),
  ]),
  "horrific-transformation": stage("boon", paint("#e4c8ff", "#7a3c9c", "#b02c48", "#09040e"), [say("psychic-hit", "targets", 0.5), say("wound-thud", "targets", 0.5, { at: 800 })], [
    double("ghost", "targets", "join", [1.1, 0, 0], 1600, { size: 1.18, opensMs: 1000, glow: 0.8 }),
    overgrow("veins", "body", 0.35, 2400, { at: 800, opensMs: 900, glow: 0.8 }),
    double("shadow", "targets", "loom", [0, -0.95, 0], 2100, { at: 1400, size: 1.25, opensMs: 900, glow: 0.6 }),
    react("shake", 0.5, 1200, { at: 800 }),
    puff("murk", "targets", 0.6, 2400, 900, { strength: 0.35, swirl: -1 }),
  ]),
  reincarnate: stage("boon", paint("#f8ffe2", "#a4e45c", "#e4a43c", "#1c300e"), [say("spirits-rise", "targets", 0.55), say("heal-breath", "targets", 0.55, { at: 1100 })], [
    double("shadow", "targets", "lie", [-0.95, 0.2, 0], 3600, { pose: "still", opensMs: 800, glow: 0.3 }),
    double("ghost", "targets", "stand", [0, 0, 0], 2600, { at: 900, opensMs: 1500, glow: 1 }),
    grow("shoot", "targets", 12, 0.35, 0.8, 3000, { at: 300, sown: "patch" }),
    toss("leaf", "targets", "rise", 44, 1.2, 0.12, { lasts: 2600, pull: -0.4 }),
    leave("roots", "targets", 1.3, 3200),
  ]),
  "skill-empowerment": stage("boon", paint("#fff0dc", "#eca452", "#a25c20", "#2e1e0c"), [say("step-metal", "targets", 0.4), say("arcane-gather", "targets", 0.45, { at: 700 })], [
    ...([["floor", -0.85], ["chest", -0.5], ["face", -0.05]] as const).map(([stands, side], index) =>
      later(index * 250, mark("hammer", stands, 0.26, 900, { shift: [side, 0], tint: "body" }))),
    later(750, mark("hammer", "overhead", 0.46, 2300, { motion: "swing" })),
    later(900, mark("gear", "chest", 0.36, 2100, { motion: "turn", shift: [0.65, 0], tint: "core" })),
    later(900, burst("targets", "ball", 26, 2.4, { lasts: 700, tint: "core" })),
  ]),
  stoneskin: stage("boon", paint("#ffffff", "#cbd4d8", "#b4bec2", "#6c767c"), [say("step-stone", "targets", 0.55), say("ice-settle", "targets", 0.4, { at: 600 })], [
    overgrow("veins", "body", 0.6, 3200, { course: "up", opensMs: 800, glow: 1 }),
    overgrow("whole", "body", 0.55, 2600, { at: 600, course: "up", opensMs: 1200, glow: 0.7, matter: "stone" }),
    toss("shard", "targets", "swirl", 22, 0.7, 0.12, { tint: "dark", pull: 0.3, lasts: 2400 }),
    leave("dust", "targets", 1, 2600),
    burst("targets", "rise", 30, 0.6, { at: 600, lasts: 2000, pull: -0.2, size: 0.022, tint: "core" }),
  ]),
};
