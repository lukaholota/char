import type { EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep, FigureStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, paint, present, puff, say, speak, toss, plate, summon } from "../presentation-parts";

const stage = (recipe: EffectRecipe, palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present(recipe, palette, [gather(0.14, 12), ...steps], sounds);
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });
const sign = (form: FigureStep["form"], stands: FigureStep["stands"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "source", size, lasts, { stands, ...more });
const listAround = (count: number, radius: number) => Array.from({ length: count }, (_, index): readonly [number, number] => {
  const angle = (index / count) * Math.PI * 2;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
});

export const SELF_HIGH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "contaminated-power": stage("body", paint("#f4ffb8", "#b4e434", "#8c32b4", "#160a22"), [say("necrotic-hit", "source", 0.4), say("weave-hum", "source", 0.45, { at: 500 })], [
    sign("fist", "chest", 0.95, 3200, { shift: [0.95, 0], tint: "edge" }),
    later(400, sign("gem", "chest", 0.34, 2800, { shift: [0.95, 0], motion: "turn", tint: "core" })),
    later(400, sign("glint", undefined, 0.28, 2600)),
    burst("hand", "ball", 30, 1.3, { at: 600, lasts: 2000, pull: 0, size: 0.035, tint: "core" }),
    later(600, lightUp("hand", 2.4, 4, 2200)),
    later(900, puff("murk", "source", 0.8, 2000, 500, { strength: 0.4 })),
  ]),
  "control-weather": stage("aura", paint("#eef4ff", "#90aad0", "#4c5c84", "#161c2a"), [say("mist-out", "source", 0.5), say("thunder-hit", "source", 0.45, { at: 1300 })], [
    ...([[1.35, "edge"], [0.85, "body"], [0.45, "core"]] as const).map(([size, tint], index) => later(index * 350, sign("wave", "overhead", size, 3600 - index * 350, { motion: "turn", tint }))),
    puff("mist", "source", 3.6, 3800, 900, { strength: 0.45, swirl: 1.8 }),
    { kind: "vortex", from: "impact", at: 0, lasts: 1600, place: "source", turn: 1 },
    { kind: "vortex", from: "impact", at: 1600, lasts: 1600, place: "source", turn: -1 },
    later(1300, lightUp("source", 2.6, 8, 180)),
    later(1300, sign("nerves", undefined, 1.4, 700, { tint: "core" })),
  ]),
  "crown-of-stars": stage("aura", paint("#fffef2", "#bcccff", "#ffe89c", "#0e1236"), [say("radiant-hit", "source", 0.4), say("spirits-rise", "source", 0.35, { at: 500 })], [
    ...listAround(7, 1.05).map(([side, ahead], index) => later(index * 130, sign("star", "overhead", index % 2 ? 0.3 : 0.4, 3600 - index * 130, { shift: [side, ahead, (index % 3) * 0.2 - 0.3], motion: "swing", tint: index % 3 ? "core" : "edge" }))),
    burst("source", "swirl", 70, 0.6, { lasts: 3400, pull: 0, size: 0.045, tint: "body" }),
  ]),
  "draconic-transformation": stage("body", paint("#ffe2a4", "#dc642c", "#8c2010", "#280a06"), [say("heavy-thump", "source", 0.55, { at: 400 }), say("fire-gather", "source", 0.4)], [
    sign("wings", undefined, 1.35, 3400),
    later(200, sign("wings", undefined, 1, 3200, { tint: "edge" })),
    toss("shard", "source", "swirl", 44, 1.8, 0.1, { lasts: 2400, pull: 0, tint: "body" }),
    later(500, leave("blown", "source", 2.4, 2400)),
    later(500, lightUp("source", 2, 5, 700)),
  ]),
  etherealness: stage("body", paint("#ffffff", "#e6def4", "#a4ccc8", "#56566e"), [say("veil-fall", "source", 0.6), say("mist-out", "source", 0.4, { at: 500 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3600 },
    circle("wrap", "source", 0.55, 0, 4, 2600),
    later(300, puff("mist", "source", 1.3, 3000, 900, { strength: 0.5, swirl: 0.3 })),
    later(300, leave("ring", "source", 1.8, 2200, 1200)),
    burst("source", "rise", 40, 0.5, { at: 400, lasts: 2800, pull: -0.2, size: 0.03, tint: "core" }),
  ]),
  eyebite: stage("body", paint("#ecdcff", "#7430ac", "#360e48", "#040008"), [say("psychic-hit", "source", 0.5, { at: 400 }), say("necrotic-hit", "source", 0.4)], [
    sign("eye", undefined, 0.85, 3600),
    ...([["spiral", 500], ["star", 1400], ["cross", 2300]] as const).map(([form, at]) => later(at, sign(form, "face", 0.24, 900, { shift: [0.75, 0], motion: "turn", tint: "core" }))),
    puff("murk", "source", 0.9, 3200, 500, { strength: 0.6 }),
  ]),
  "find-the-path": stage("aura", paint("#fffce4", "#ffd44c", "#e48c1a", "#48300a"), [say("radiant-hit", "source", 0.35), say("step-stone", "source", 0.45, { at: 700 }), say("step-stone", "source", 0.45, { at: 1300 })], [
    ...[0, 1, 2, 3].map((index) => later(index * 320, sign("footprints", "ground", 0.95, 3600 - index * 320, { shift: [0.5 + index * 0.55, 0.2 + index * 0.65], tint: index % 2 ? "core" : "body" }))),
    leave("light", "source", 1, 3200),
    later(1200, sign("lantern", "floor", 0.55, 2400, { shift: [2.7, 2.9], tint: "core" })),
  ]),
  glibness: speak(paint("#ffffff", "#e0e8f4", "#96a8c4", "#283040"), 8, [say("weave-hum", "source", 0.45), say("mock-voice", "source", 0.3)], [
    circle("crown", "source", 0.7, 0, 1, 3200),
    sign("lips", "face", 0.3, 2800, { shift: [0.65, 0], tint: "core" }),
    later(400, circle("wrap", "source", 0.85, 0, 1, 2800)),
    later(700, circle("sigil", "source", 1.5, 0, 1, 2400)),
  ]),
  "investiture-of-stone": stage("ward", paint("#ece4d2", "#96928a", "#625c52", "#282016"), [say("heavy-thump", "source", 0.6, { at: 500 }), say("step-stone", "source", 0.45), say("heavy-thump", "source", 0.5, { at: 1300 })], [
    leave("cracks", "source", 1.5, 4200, 260), toss("shard", "source", "rise", 16, 2.6, 0.13, { lasts: 1000, pull: 5, tint: "edge" }),
    plate("slabs", "stone", "source", 4200, { opensMs: 1400, ends: "break" }),
    later(200, puff("mist", "source", 1.1, 1800, 500, { swirl: 0.8, strength: 0.4 })),
    ...[450, 900, 1350].map((at) => later(at, toss("grain", "source", "ball", 20, 2.4, 0.06, { pull: 10, lasts: 900, tint: "edge" }))),
    later(300, leave("dust", "source", 1.8, 3400, 600)), later(1300, lightUp("source", 2.6, 4, 700)),
  ]),
  invulnerability: stage("ward", paint("#ffffff", "#c4f0f8", "#60b4d4", "#0c2630"), [say("shield-glass", "source", 0.5), say("shield-block", "source", 0.55, { at: 1050 }), say("shield-block", "source", 0.55, { at: 2250 })], [
    { kind: "facet", from: "impact", at: 0, lasts: 3600, size: 1.35, isWhole: true },
    sign("box", undefined, 0.75, 3600, { tint: "body" }),
    later(700, sign("hammer", "overhead", 0.5, 1000, { motion: "drop", tint: "edge" })),
    later(1900, sign("sword", "overhead", 0.5, 1100, { motion: "drop", tint: "edge" })),
    later(1050, lightUp("source", 2.4, 3, 160)),
    later(2250, lightUp("source", 2.4, 3, 160)),
  ]),
  "magic-jar": stage("aura", paint("#eafff6", "#6cdcac", "#4c3c94", "#0a1816"), [say("spirits-rise", "source", 0.5), say("shield-glass", "source", 0.35, { at: 1100 })], [
    sign("jug", "chest", 1.1, 3600, { shift: [-1.15, 0], tint: "body" }),
    later(900, sign("mask", "chest", 0.38, 2600, { shift: [-1.15, 0, -0.12], motion: "swing", tint: "core" })),
    later(900, lightUp("source", 1.2, 3, 1800)),
  ]),
  "primordial-ward": stage("ward", paint("#f4f8ff", "#ff7c28", "#48b0ff", "#3c7c34"), [say("fire-gather", "source", 0.4), say("frost-gather", "source", 0.4, { at: 300 }), say("weave-hold", "source", 0.55, { at: 1200 })], [
    ...([["flame", "body", -1.15, 0], ["snowflake", "edge", 1.15, 0], ["drop", "core", -0.6, 1], ["mountain", "dark", 0.6, 1]] as const).map(([form, tint, side, ahead], index) =>
      later(index * 200, sign(form, "chest", 0.34, 2600, { tint, shift: [side, ahead] }))),
    later(1100, circle("wrap", "source", 0.65, 6, 4, 2300)),
    later(1100, { kind: "facet", from: "impact", at: 0, lasts: 2300, size: 1.1, isWhole: true }),
    later(1100, leave("ring", "source", 1.5, 1600)),
  ]),
  "shapechange": stage("body", paint("#fff0c8", "#b08a58", "#6a5638", "#1a130c"), [say("spirits-rise", "source", 0.5), say("weave-hum", "source", 0.4, { at: 400 }), say("heavy-thump", "source", 0.8, { at: 2100 })], [
    ...(["wolf", "snake", "beholder"] as const).map((form, index) => summon(form, "smoke", "source", [1.3, 1.5, 1.1][index], 2500, { at: index * 220, opensMs: 700, aside: [-1.5, 1.5, 0][index], ahead: [0.2, 0.2, -1.5][index], rise: index === 2 ? 0.7 : 0, turn: [-1.2, 1.2, 0][index], glow: 0.5 })),
    puff("mist", "source", 1.6, 3000, 600, { swirl: 3, strength: 0.6 }), toss("grain", "source", "swirl", 70, 3, 0.05, { at: 300, lasts: 1700, pull: -0.4, tint: "body" }),
    toss("grain", "source", "inward", 80, 2.2, 0.06, { at: 900, lasts: 1100, pull: 0, tint: "body" }),
    summon("ogre", "hide", "source", 2.75, 4300, { at: 1100, opensMs: 1100, glow: 0.1 }),
    ...[later(2100, lightUp("source", 2.4, 6, 700)), later(2100, leave("cracks", "source", 1.9, 3400, 160)), later(2100, leave("dust", "source", 2.2, 3200, 300))], toss("grain", "source", "ball", 50, 4.4, 0.08, { at: 2100, lasts: 900, pull: 10, tint: "dark" }),
  ]),
  "tashas-otherworldly-guise": stage("body", paint("#fff6ff", "#ff94d0", "#9c4ce4", "#1a0830"), [say("spirits-rise", "source", 0.45), say("radiant-hit", "source", 0.45, { at: 600 })], [
    ...[-1, 1].flatMap((side) => (["floor", "chest", "face"] as const).map((stands, index) =>
      later(index * 220, sign("feather", stands, 0.3, 2600 - index * 200, { shift: [side * (0.55 + index * 0.25), 0], motion: "turn", tint: side < 0 ? "body" : "edge" })))),
    later(700, sign("wings", undefined, 1.15, 2700, { tint: "core" })),
    later(700, { kind: "veil", from: "impact", at: 0, lasts: 2400 }),
    later(700, sign("halo", "overhead", 0.4, 2500)),
  ]),
  "tensers-transformation": stage("body", paint("#f2f6ff", "#94acff", "#c43c30", "#0e1630"), [say("blade-swing", "source", 0.5), say("shield-block", "source", 0.45, { at: 700 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3200, coat: "hot" },
    later(300, sign("sword", "chest", 0.62, 2700, { motion: "swing", shift: [0.75, 0], tint: "core" })),
    later(600, sign("shield", "chest", 0.55, 2400, { shift: [-0.75, 0], tint: "body" })),
    later(900, sign("fist", "overhead", 0.36, 2100, { tint: "edge" })),
    circle("sigil", "source", 1.1, 4, 2, 3000),
  ]),
  "time-stop": stage("aura", paint("#fff6d4", "#eccc7c", "#8c7cbc", "#181426"), [say("weave-cut", "source", 0.55), say("ice-settle", "source", 0.45, { at: 700 })], [
    sign("hourglass", undefined, 0.55, 4200),
    toss("grain", "source", "ball", 90, 1.8, 0.055, { lasts: 6000, pull: 0, tint: "body" }),
    burst("source", "swirl", 40, 0.05, { lasts: 4000, pull: 0, size: 0.04, tint: "core" }),
    circle("sigil", "source", 2.2, 12, 2, 4000),
  ]),
  wish: stage("aura", paint("#ffffff", "#ffd4f6", "#6cdcfc", "#120e3c"), [say("radiant-hit", "source", 0.55, { at: 800 }), say("arcane-hit", "source", 0.55, { at: 1700 })], [
    leave("maze", "source", 2.6, 1500, 300),
    sign("star", "overhead", 0.75, 2600, { motion: "drop", tint: "core" }),
    later(800, toss("card", "source", "ball", 30, 3.2, 0.14, { lasts: 1100, pull: 1, tint: "body" })),
    later(800, lightUp("source", 3.4, 9, 600)),
    later(900, leave("blown", "source", 2.8, 1200, 300)),
    later(1600, { kind: "weave", from: "impact", at: 0, lasts: 2000 }),
    later(1600, circle("sigil", "source", 2.6, 8, 3, 2200)),
    later(1600, burst("source", "swirl", 50, 1.8, { lasts: 1800, pull: -0.2, tint: "edge" })),
  ]),
};
