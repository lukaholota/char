import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep } from "../effect-steps";
import { burst, circle, gather, leave, lightUp, onHit, paint, present, puff, say, toss, drape, lick, overgrow, react, double, grow, prop, rift, thread, plate, pour, wind } from "../presentation-parts";

const stage = (recipe: EffectRecipe, palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present(recipe, palette, [gather(0.14, 12), ...steps], sounds);
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });

export const SELF_AND_TOUCH_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "banishing-smite": stage("aura", paint("#f0ecff", "#8c86c0", "#3c3468", "#0a0814"), [say("blade-swing", "source", 0.45), say("mist-in", "targets", 0.55, { at: 800 })], [
    prop("sword", "metal", "targets", "chest", 1.05, 1300, { motion: "swing", opensMs: 200, tint: "core", trim: "body", glow: 0.5 }),
    rift("slit", "void", "targets", 0.45, 2.1, 2300, { at: 500, opensMs: 350, glow: 1.1 }),
    double("shadow", "targets", "split", [0, -0.9, 0], 1500, { at: 800, opensMs: 1100, glow: 0.8 }),
    burst("targets", "inward", 40, 2, { at: 800, lasts: 1200, pull: 0, size: 0.035, tint: "core" }),
    react("flinch", 0.6, 300, { at: 600 }),
  ]),
  commune: stage("aura", paint("#fffaf0", "#f6d46a", "#8e8878", "#453416"), [say("radiant-hit", "source", 0.35, { at: 300 }), say("weave-hum", "source", 0.45)], [
    prop("seal", "stone", "source", "ground", 0.95, 3400, { radius: 1, points: "out", motion: "open", tint: "edge", trim: "edge" }),
    ...[-0.6, 0.6].map((turn) => prop("candle", "bone", "source", "ground", 0.45, 3200, { radius: 1.05, turn: turn * 2.4, motion: "open", tint: "core", trim: "body", glow: 0.5 })),
    ...[1.1, 1.5, 2].flatMap((size, index) => [
      prop("ring", "light", "source", "ground", size, 2400 - index * 300, { at: 350 + index * 550, radius: 1, lift: -0.475 * size, points: "out", motion: "open", opensMs: 250, tint: index === 2 ? "core" : "body", trim: "body", glow: 1 }),
      lightUp("source", 1.3, 3, 260, { at: 350 + index * 550 }),
    ]),
  ]),
  "commune-with-nature": stage("aura", paint("#efffc8", "#8cac44", "#7a5a26", "#241c0c"), [say("step-grass", "source", 0.6), say("weave-hold", "source", 0.4, { at: 600 })], [
    thread("ground", "source", 10, 0.035, 3600, { on: "feet", radius: 1.4, sag: 0, opensMs: 900, glow: 0.2 }),
    ...([[0.55, 0.62, 7], [0.95, 0.42, 11], [1.35, 0.26, 15]] as const).map(([radius, size, count], ring) =>
      prop("shard", "stone", "source", "ground", size, 2900 - ring * 250, { at: 700 + ring * 250, count, radius, turns: 0.001, lift: -size * 0.2, points: "up", motion: "open", opensMs: 600, tint: "edge", trim: "body" })),
    grow("shoot", "source", 26, 0.3, 1.3, 2500, { at: 1500, sown: "patch", opensMs: 700 }),
    leave("roots", "source", 3.2, 4000, 900),
  ]),
  "contact-other-plane": stage("aura", paint("#e8e4f8", "#6c6488", "#2c2844", "#07060c"), [say("spirits-rise", "source", 0.5), say("mist-in", "source", 0.4, { at: 700 })], [
    thread("rings", "source", 2, 0.03, 1600, { on: "head", radius: 2, sag: 0, motion: "tighten", opensMs: 900, glow: 1 }),
    ...[1.2, 0.85, 0.5].map((size, index) => prop("crescent", "shadow", "source", "face", size, 2600 - index * 200, { at: 600 + index * 250, radius: 0.75, turn: Math.PI / 2, motion: "spin", opensMs: 500, tint: "dark", trim: "body", glow: 0.4 })),
    rift("round", "void", "source", 0.55, 0.55, 2100, { at: 1200, rise: 1.4, aside: 0.75, glow: 0.7 }),
    burst("source", "inward", 40, 1.2, { at: 900, lasts: 1800, pull: 0, tint: "core" }),
  ]),
  "dispel-evil-and-good": stage("aura", paint("#ffffff", "#fff0b0", "#d8ac48", "#2c2034"), [say("radiant-hit", "source", 0.5, { at: 500 }), say("shield-glass", "source", 0.4)], [
    double("shadow", "source", "split", [0.9, -0.5, 0.15], 2300, { at: 500, opensMs: 1300, glow: 0.6 }),
    thread("rings", "source", 4, 0.045, 900, { at: 300, on: "body", radius: 1.5, sag: 0, motion: "tighten", opensMs: 500, glow: 1.3 }),
    leave("ring", "source", 2.4, 1500, 600),
    lightUp("source", 1.6, 4, 700, { at: 500 }),
    burst("source", "ball", 30, 2.6, { at: 700, tint: "body" }),
  ]),
  divination: stage("aura", paint("#fff4d0", "#c8a870", "#8a6c3a", "#342812"), [say("step-gravel", "source", 0.5), say("arcane-gather", "source", 0.4, { at: 600 })], [
    leave("dust", "source", 1.8, 3400),
    toss("grain", "source", "swirl", 80, 1.1, 0.05, { lasts: 1900, pull: -0.3, tint: "body" }),
    prop("candle", "stone", "source", "ground", 1.5, 2400, { at: 700, radius: 1.2, turn: Math.PI / 2, motion: "open", opensMs: 700, ends: "break", tint: "body", trim: "edge" }),
    prop("crown", "stone", "source", "ground", 0.62, 2100, { at: 1000, radius: 1.2, turn: Math.PI / 2, lift: 1.38, motion: "open", opensMs: 500, ends: "break", tint: "body", trim: "edge" }),
    prop("star", "light", "source", "ground", 0.55, 1900, { at: 1300, radius: 1.2, turn: Math.PI / 2, lift: 2.2, turns: 0.001, motion: "open", opensMs: 500, tint: "core", glow: 1 }),
    puff("mist", "source", 1.3, 2600, 500, { at: 600, strength: 0.25 }),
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
    leave("cracks", "source", 1.7, 3200, 300),
    plate("bark", "wood", "source", 3000, { at: 300, opensMs: 1300, tint: "edge", trim: "dark" }),
    ...[-1, 1].flatMap((side) => [
      prop("thorn", "bone", "source", "brow", 0.52, 2700, { at: 700, radius: 0.14, turn: side * Math.PI / 2, lift: 0.04, motion: "open", opensMs: 600, tint: "core", trim: "body", glow: 0.3 }),
      prop("thorn", "bone", "source", "body", 0.28, 2400, { at: 1100, radius: 0.36, turn: side * Math.PI / 2, lift: -0.1, points: "down", motion: "open", tint: "core", trim: "body" }),
    ]),
    { kind: "veil", from: "impact", at: 0, lasts: 2800, coat: "rime" },
  ]),
  "legend-lore": stage("aura", paint("#fff4d8", "#dcb876", "#8e6a32", "#362612"), [say("veil-fall", "source", 0.45), say("weave-hum", "source", 0.4, { at: 500 })], [
    prop("crown", "metal", "source", "chest", 0.34, 3600, { motion: "spin", opensMs: 600, tint: "body", trim: "core", glow: 0.6 }),
    ...Array.from({ length: 6 }, (_, index) => prop("page", "paper", "source", "chest", 0.38, 3200 - index * 220,
      { at: 200 + index * 220, radius: 0.72, turn: index * Math.PI / 3, turns: 0.22, motion: "open", opensMs: 300, tint: "core", trim: "edge" })),
    burst("source", "swirl", 44, 1.4, { at: 400, lasts: 2600, pull: 0, size: 0.025, tint: "body" }),
    lightUp("source", 1.3, 3, 2600),
  ]),
  "locate-creature": stage("aura", paint("#fff2e8", "#ff7c54", "#c03c2c", "#2c100c"), [200, 700, 1200].map((at) => say("step-stone", "source", 0.55, { at })), [
    ...[0, 1, 2].flatMap((index) => [
      prop("arrow", "metal", "source", "chest", 1.1 + index * 0.2, index === 2 ? 2000 : 1100,
        { at: 200 + index * 550, radius: 0.9 + index * 0.45, turn: Math.PI / 2, points: "out", motion: "open", opensMs: 200, tint: "body", trim: "core", glow: 0.9 }),
      later(200 + index * 550, circle("sigil", "source", 0.6 + index * 0.4, 0, 1, 500)),
    ]),
    leave("light", "source", 1, 2800),
  ]),
  mislead: stage("aura", paint("#f6f2ff", "#bcaaf0", "#6e58bc", "#1a1236"), [say("veil-fall", "source", 0.55), say("step-wood", "source", 0.45, { at: 900 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3200 },
    double("ghost", "source", "split", [0, 0, 0], 3200, { pose: "still", opensMs: 200, glow: 1 }),
    double("solid", "source", "split", [1.6, 0.2, 0], 3000, { at: 350, opensMs: 1500, glow: 0.2 }),
    leave("dust", "source", 1.1, 2200),
  ]),
  scrying: stage("aura", paint("#eafcff", "#56cce8", "#1c6cac", "#081e32"), [say("step-puddle", "source", 0.45), say("shield-glass", "source", 0.35, { at: 1300 })], [
    leave("pool", "source", 1.5, 3600, 700),
    puff("mist", "source", 0.9, 1500, 200, { strength: 0.55 }),
    prop("lens", "glass", "source", "face", 0.76, 3200, { at: 300, motion: "open", opensMs: 1100, tint: "body", trim: "core", glow: 0.5 }),
    ...[0.55, 0.8, 1.05].map((size, index) =>
      prop("ring", "glass", "source", "face", size, 1100, { at: 900 + index * 350, motion: "open", opensMs: 500, tint: "core", trim: "body", glow: 0.8 })),
    later(2200, burst("source", "ball", 30, 1.2, { lasts: 900, pull: 0, size: 0.025, tint: "core" })),
    lightUp("source", 1.6, 4, 500),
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
    ...[-1, 1].flatMap((side) => {
      const turn = side * Math.PI / 2, at = side < 0 ? 0 : 900;
      return [
        prop("bone", "wood", "source", "ground", 2, 3400 - at, { at, radius: 1.35, turn, motion: "open", opensMs: 600, tint: "edge", trim: "dark" }),
        ...[-0.35, 0.35].map((spread) => prop("thorn", "wood", "source", "ground", 1.1, 3200 - at, { at: at + 200, radius: 1.35, turn: turn + spread * 0.5, lift: 1.3, motion: "open", tint: "body", trim: "dark" })),
        ...[0.35, 0.65, 0.95].map((reach, index) =>
          prop("seal", "stone", "source", "ground", 0.2, 1700, { at: side < 0 ? 300 + index * 300 : 1900 - index * 300, radius: reach, turn, points: "out", motion: "open", opensMs: 150, tint: "dark", trim: "edge" })),
      ];
    }),
    later(1500, toss("leaf", "source", "ball", 36, 2.2, 0.12, { lasts: 1600 })),
  ]),
  contagion: stage("curse", paint("#e8f0a0", "#8cb42c", "#76782e", "#342e10"), [say("necrotic-hit", "targets", 0.65, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], [
    onHit(overgrow("islands", "body", 0.35, 2600, { opensMs: 1500, glow: 0.8 })),
    onHit(overgrow("veins", "body", 0.25, 1900, { at: 800, opensMs: 1100, glow: 0.7 })),
    onHit(react("flinch", 0.5)),
    onHit(puff("murk", "targets", 0.6, 2600, 500, { strength: 0.3 })),
    onHit(leave("slick", "targets", 0.9, 2600)),
    burst("targets", "fan", 12, 2.4, { lasts: 400, tint: "edge", when: "miss" }),
  ]),
  "death-ward": stage("boon", paint("#fffbe4", "#ffd458", "#c23c28", "#38120e"), [say("weave-cut", "targets", 0.45), say("weave-hold", "targets", 0.6, { at: 900 })], [
    thread("hand", "targets", 2, 0.028, 1100, { sag: 0.06, opensMs: 300, snaps: true, glow: 0.9 }),
    thread("knot", "targets", 3, 0.03, 1900, { at: 1150, radius: 0.24, opensMs: 350, glow: 1.2 }),
    lightUp("targets", 2, 4, 500, { at: 1150 }),
    burst("targets", "ball", 24, 1.8, { at: 1150, tint: "core" }),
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
    prop("ring", "metal", "targets", "wrist", 0.22, 1500, { opensMs: 300, ends: "break", tint: "core", trim: "body", glow: 0.5 }),
    thread("coil", "targets", 3, 0.05, 1700, { on: "body", radius: 0.55, sag: 0, opensMs: 300, snaps: true, glow: 0.4 }),
    prop("ring", "metal", "targets", "body", 0.3, 1100, { at: 1000, count: 6, radius: 0.45, motion: "fall", tint: "body", trim: "core" }),
    plate("clamps", "metal", "targets", 1800, { opensMs: 500, ends: "break", tint: "body", trim: "core", glow: 0.3 }),
    prop("ring", "metal", "targets", "ground", 0.16, 1800, { at: 1700, count: 6, radius: 0.55, motion: "spread", points: "out", opensMs: 350, tint: "core", trim: "body" }),
    later(1600, leave("blown", "targets", 1.5, 1700)),
    later(1700, burst("targets", "rise", 30, 1.6, { lasts: 1400, pull: -0.6, tint: "core" })),
  ]),
  "greater-restoration": stage("boon", paint("#ffffff", "#d4f4ff", "#94b4dc", "#1c1426"), [say("shield-glass", "targets", 0.55), say("radiant-hit", "targets", 0.55, { at: 900 })], [
    plate("slabs", "stone", "targets", 1800, { opensMs: 500, tint: "dark", trim: "dark", ends: "break" }),
    prop("shard", "glass", "targets", "body", 0.36, 2600, { at: 600, count: 8, radius: 0.7, turns: 0.45, motion: "close", opensMs: 600, tint: "core", trim: "body", glow: 0.7 }),
    prop("shard", "glass", "targets", "body", 0.55, 1500, { at: 1500, count: 6, radius: 0.55, motion: "spread", opensMs: 300, tint: "core", trim: "body", glow: 0.9 }),
    later(1700, burst("targets", "ball", 60, 3.2, { lasts: 900, size: 0.035, tint: "core" })),
    later(1600, lightUp("targets", 2.8, 6, 800)),
    later(1700, leave("light", "targets", 1.2, 1700)),
  ]),
  "horrific-transformation": stage("boon", paint("#e4c8ff", "#7a3c9c", "#b02c48", "#09040e"), [say("psychic-hit", "targets", 0.5), say("wound-thud", "targets", 0.5, { at: 800 })], [
    leave("slick", "targets", 1.5, 3400, 1200),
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
    prop("hammer", "wood", "targets", "face", 1.05, 2400, { motion: "swing", opensMs: 300, tint: "body", trim: "core", glow: 0.8 }),
    ...[750, 1500].map((at) => burst("targets", "fan", 34, 2.6, { at, lasts: 600, size: 0.03, tint: "core" })),
    wind("rings", "targets", 1, 0.5, 0.07, 2000, { at: 600, tint: "core" }),
    later(1500, lightUp("targets", 2, 4, 600)),
  ]),
  stoneskin: stage("boon", paint("#ffffff", "#cbd4d8", "#b4bec2", "#6c767c"), [say("step-stone", "targets", 0.55), say("ice-settle", "targets", 0.4, { at: 600 })], [
    overgrow("veins", "body", 0.6, 3200, { course: "up", opensMs: 800, glow: 1 }),
    overgrow("whole", "body", 0.55, 2600, { at: 600, course: "up", opensMs: 1200, glow: 0.7 }),
    toss("shard", "targets", "swirl", 22, 0.7, 0.12, { tint: "dark", pull: 0.3, lasts: 2400 }),
    leave("dust", "targets", 1, 2600),
    burst("targets", "rise", 30, 0.6, { at: 600, lasts: 2000, pull: -0.2, size: 0.022, tint: "core" }),
  ]),
};
