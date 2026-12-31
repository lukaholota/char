import type { BeamStep, EffectPalette, EffectPresentation, EffectStep, FigureStep, SlashStep } from "../effect-steps";
import { SHAFT_FALLS_MS } from "../effect-timing";
import { burst, cast, circle, enchant, figure, leave, lick, lightUp, onHit, paint, present, puff, say, speak, STEEL, stream, tie, toss, react, summon, limb } from "../presentation-parts";

const SPILL_ON_MISS = burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" });
const listHitSounds = (castSound: string, hitSound: string) => [cast(castSound, 0.4), say(hitSound, "targets", 0.75, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })];
const afflict = (palette: EffectPalette, castSound: string, hitSound: string, steps: readonly EffectStep[]) => enchant(palette, listHitSounds(castSound, hitSound), [...steps, SPILL_ON_MISS], "curse");
const showGlyph = (form: FigureStep["form"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "targets", size, lasts, more);
const holdOrBreak = (step: FigureStep): FigureStep[] => [onHit(step), { ...step, motion: "shatter", lasts: 1300, when: "miss" }];
const slash = (form: SlashStep["form"], size: number, at: number, lasts: number): SlashStep => ({ kind: "slash", from: "impact", at, lasts, form, size });
const strike = (path: BeamStep["path"], width: number, lasts: number, at = 0, branches = 0): BeamStep => ({ kind: "beam", from: "impact", at, lasts, path, along: "targets", width, branches });

export const STRIKES_HIGH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "animal-shapes": enchant(paint("#f2edd0", "#96836a", "#75783c", "#2a2218"), [cast("step-grass", 0.6), say("mist-in", "targets", 0.6)], [
    ...(["wolf", "bear", "snake"] as const).map((form, index) => summon(form, "hide", "center", [1.5, 1.9, 1.5][index], 3400, { at: index * 380, opensMs: 800, aside: [-2.1, 0.3, 2.3][index], ahead: [0.9, 1.5, 0.6][index], turn: [0.5, 0.1, -0.5][index], glow: 0.15 })),
    toss("leaf", "targets", "swirl", 40, 1.8, 0.12, { at: 500, lasts: 2600, pull: -0.2 }), puff("mist", "targets", 1.1, 2000, 500, { at: 400, swirl: 1.8, strength: 0.4 }),
     leave("roots", "targets", 1.4, 3400, 700), { ...lightUp("targets", 1.8, 4, 900), at: 1100 },
  ]),
  "antipathy-sympathy": enchant(paint("#ffe0f0", "#ff4fa8", "#40c8b0", "#2a0a1c"), [cast("weave-hum", 0.5), say("psychic-hit", "targets", 0.55, { at: 900 })], [
    ...holdOrBreak(showGlyph("heart", 0.8, 2800, { stands: "face", motion: "swing", tint: "core" })),
    toss("petal", "targets", "inward", 60, 1.8, 0.13, { lasts: 1400, pull: 0 }),
    onHit(toss("petal", "targets", "ball", 60, 4.2, 0.13, { at: 1300, lasts: 1500, pull: 1.5, tint: "edge" })),
    onHit(circle("palm", "targets", 0.9, 6, 2, 1400)),
    SPILL_ON_MISS,
  ], "curse"),
  "astral-projection": enchant(paint("#ffffff", "#dce6ff", "#8a9ad8", "#232a48"), [cast("veil-fall", 0.45), say("mist-out", "targets", 0.6, { at: 300 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 2600 },
    showGlyph("person", 0.7, 2700, { at: 300, stands: "chest", shift: [1, 0, 0.9], tint: "core" }),
    ...[0.25, 0.45, 0.65].map((side, index) => showGlyph("chain", 0.2, 2500, { at: 200 + index * 120, stands: "chest", shift: [side, 0, side * 0.9], tint: "body" })),
    burst("targets", "rise", 60, 1.6, { at: 300, lasts: 2200, pull: -0.9, tint: "core" }),
    lightUp("targets", 2, 4, 1600),
  ]),
  "banish-to-the-space-between-worlds": afflict(paint("#d8fff8", "#30d8c0", "#7a30c0", "#05020c"), "weave-cut", "necrotic-hit", [
    ...([[0.9, [0, 0]], [0.65, [0.45, 0.2]], [0.5, [-0.4, -0.1]]] as const).map(([size, shift], index) => figure("box", "targets", size, 2400 - index * 500, { at: index * 380, shift, tint: index % 2 ? "edge" : "body" })),
    ...holdOrBreak(showGlyph("pane", 0.8, 1700, { at: 300, stands: "chest", motion: "turn", tint: "core" })),
    onHit(puff("murk", "targets", 1.3, 1700, 300, { at: 900, swirl: -3, strength: 1 })),
    onHit(burst("targets", "inward", 70, 2.4, { at: 1200, lasts: 800, pull: 0 })),
    onHit(leave("pool", "targets", 1.1, 2600, 500)),
  ]),
  "befuddlement": afflict(paint("#fff6b0", "#d0b020", "#e060a0", "#24200a"), "mock-voice", "psychic-hit", [
    showGlyph("spiral", 0.55, 2200, { shift: [-0.7, 0], motion: "turn", tint: "body" }),
    showGlyph("spiral", 0.45, 2200, { at: 150, shift: [0.75, 0], motion: "turn", tint: "edge" }),
    ...holdOrBreak(showGlyph("knot", 0.65, 2600, { at: 500, stands: "face", motion: "close", tint: "core" })),
    burst("targets", "swirl", 60, 1.8, { lasts: 2200, pull: -0.2 }),
    onHit(circle("crown", "targets", 0.45, 3, 2, 2000)),
  ]),
  "chain-lightning": present("beam", paint("#ffffff", "#a8d0ff", "#3a70ff", "#101838"), [
    { kind: "gather", from: "start", at: 0, lasts: 260, size: 0.28, motes: 24, swirl: 2 },
    strike("jagged", 0.2, 750, 0, 3),
    strike("jagged", 0.06, 900, 180, 7),
    onHit(slash("arcs", 1.1, 100, 800)),
    onHit(showGlyph("knot", 0.45, 900, { stands: "chest", tint: "core" })),
    onHit(burst("targets", "ball", 70, 7, { lasts: 600, pull: 6, size: 0.04, tint: "core" })),
    onHit(lightUp("targets", 4, 8, 420)),
    onHit(leave("scorch", "targets", 1.1, 2600, 200)),
    SPILL_ON_MISS,
  ], [say("arcane-gather", "source", 0.6, { from: "start" }), say("lightning-crack", "targets", 0.95), say("spark-hit", "targets", 0.55, { at: 180, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], 280),
  "dominate-monster": afflict(paint("#ffe8ff", "#c040e0", "#501070", "#0c0214"), "arcane-gather", "weave-hold", [
    ...holdOrBreak(showGlyph("cross", 0.65, 2800, { motion: "swing", tint: "core" })),
    onHit(slash("shaft", 0.5, -SHAFT_FALLS_MS, 2600)),
    figure("hand", "source", 0.9, 2800),
    tie(0.04, 2400),
    onHit(puff("murk", "targets", 0.9, 2000, 500, { at: 300, swirl: 1.6, strength: 0.45 })),
    leave("pool", "targets", 1.2, 2600, 600),
  ]),
  "dream-of-the-blue-veil": enchant(paint("#e0f4ff", "#2a7cff", "#1a30a0", "#040a30"), [cast("veil-fall", 0.55), say("mist-in", "center", 0.6, { at: 600 })], [
    ...([-1.5, 1.5] as const).map((side) => figure("banner", "center", 1.15, 2800, { stands: "floor", shift: [side, 0], motion: "swing", tint: "body" })),
    puff("mist", "center", 1.6, 2200, 600, { swirl: 0.3, strength: 0.55 }),
    figure("mountain", "center", 0.75, 2300, { at: 700, stands: "floor", shift: [0, 0.6], tint: "core" }),
    figure("moon", "center", 0.35, 2100, { at: 950, shift: [0.4, 0.4], tint: "core" }),
    figure("tree", "center", 0.4, 2000, { at: 1150, stands: "floor", shift: [-0.55, -0.1], tint: "edge" }),
    leave("light", "center", 2, 2600, 800),
  ]),
  "feeblemind": afflict(paint("#ffffff", "#c8a8ff", "#8060c0", "#14101c"), "weave-hum", "psychic-hit", [
    ...([["gear", 1.5, 0, "core"], ["compass", 1.1, 350, "body"], ["star", 0.75, 650, "core"], ["knot", 0.45, 900, "body"]] as const).map(([form, size, at, tint]) => showGlyph(form, size, 600, { at, stands: "face", motion: "turn", tint })),
    onHit(burst("targets", "inward", 60, 1.8, { at: 900, lasts: 600, pull: 0, tint: "core" })),
    onHit(puff("glow", "targets", 0.3, 1900, 200, { at: 1250, strength: 0.7, swirl: 0.2 })),
    onHit(showGlyph("coin", 0.16, 2200, { at: 1200, stands: "face", tint: "core" })),
  ]),
  "finger-of-death": { ...present("projectile", paint("#e4dcf0", "#7d62a8", "#33244a", "#050308"), [
    lick("black", "hand", 9, 0.13, 0.02, 760, { from: "start" }),
    burst("hand", "inward", 26, 1.1, { from: "start", lasts: 420, pull: 0, size: 0.014, tint: "body" }),
    stream("black", 0.09, 900),
    { ...lightUp("hand", 2.2, 4, 420), from: "flight" },
    onHit(lightUp("targets", 3, 5, 900)),
    onHit(lick("black", "targets", 20, 0.5, 0.26, 1500)), onHit(lick("black", "targets", 14, 0.75, 0.3, 900, { at: 350 })),
    onHit(puff("murk", "targets", 1, 1500, 350, { at: 250, swirl: -1.6, strength: 0.7 })), onHit(toss("shard", "targets", "fan", 18, 3.4, 0.08, { lasts: 1000, pull: 7, tint: "dark" })),
    react("shake", 1, 900),
    onHit(burst("targets", "rise", 30, 1, { lasts: 1500, pull: -0.5, size: 0.016 })),
    onHit(leave("scorch", "targets", 1.1, 3600, 300)),
    SPILL_ON_MISS,
  ], [cast("arcane-gather", 0.4), { name: "eldritch-launch", from: "flight", at: 0, gain: 0.55, place: "source" }, say("necrotic-hit", "targets", 0.85, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], 460), castFrom: "finger" },
  "fizbans-platinum-shield": enchant(paint("#ffffff", "#d0d8e4", "#8a98b0", "#303844"), [cast("shield-glass", 0.55), say("radiant-hit", "targets", 0.45, { at: 300 })], [
    limb("wings", "spirit", "targets", 2.2, 2800, { opensMs: 900, glow: 0.6 }),
    ...[0, 1, 2, 3, 4].map((index) => showGlyph("shield", 0.45 - index * 0.04, 2600 - index * 100, { at: 200 + index * 130, stands: index < 2 ? "chest" : "face", shift: [-0.6 - index * 0.4, 0], tint: "body" })),
    toss("coin", "targets", "swirl", 40, 1.3, 0.09, { lasts: 2200, pull: -0.2, tint: "body" }),
    circle("crown", "targets", 0.5, 0, 1, 2600),
    lightUp("targets", 2, 4, 1200),
  ]),
  "flesh-to-stone": afflict(paint("#d8d4c8", "#8c8678", "#5a5248", "#26231e"), "arcane-gather", "heavy-thump", [
    onHit({ kind: "veil", from: "impact", at: 200, lasts: 3200, coat: "rime" }),
    ...([0, 500, 1000] as const).map((at, index): EffectStep => ({ kind: "crystals", from: "impact", at, lasts: 2800 - at, opensMs: 500, amount: 12, size: 0.55 + index * 0.4, meters: 0.65 - index * 0.1, matter: "stone", when: "hit" })),
    leave("cracks", "targets", 1.2, 3400, 900),
    onHit(puff("mist", "targets", 0.8, 2400, 900, { at: 300, strength: 0.55, swirl: 0.2 })),
    ...[0, 450, 900].map((at) => onHit({ ...circle("wrap", "targets", 0.55, 6, 1 + at / 450, 2400 - at), at })),
    onHit(toss("grain", "targets", "rise", 30, 1.2, 0.07, { lasts: 1800, pull: 2, tint: "edge" })),
  ]),
  "grievous-wounds": afflict(paint("#ffb0a8", "#e01020", "#800810", "#200004"), "blade-swing", "wound-thud", [
    { ...circle("palm", "targets", 1.15, 5, 3, 2200), breaksAt: 0.9 },
    ...holdOrBreak(showGlyph("coin", 0.75, 1900, { at: 150, stands: "chest", tint: "body" })),
    onHit(showGlyph("rays", 1.1, 1600, { at: 650, tint: "body" })),
    onHit(slash("cut", 0.9, 700, 900)),
    onHit(slash("cut", 0.7, 850, 1000)),
    onHit(leave("cracks", "targets", 1.7, 3000, 800)),
    onHit(toss("grain", "targets", "fan", 26, 2.6, 0.06, { at: 750, pull: 9, lasts: 1100, tint: "body" })),
  ]),
  "harm": afflict(paint("#fff8b0", "#c8a830", "#6a5418", "#161204"), "veil-fall", "wound-thud", [
    ...[0, 0.55, 1.1].map((up, index) => showGlyph("nerves", 2.2, 2600 - index * 350, { at: index * 350, shift: [0, 0, up], tint: index % 2 ? "body" : "core" })),
    ...[200, 550, 900, 1250, 1600].map((at) => onHit(slash("arcs", 0.8, at, 700))),
    onHit({ kind: "veil", from: "impact", at: 300, lasts: 2400 }),
    onHit(toss("grain", "targets", "ball", 30, 1.6, 0.06, { at: 500, pull: 5, tint: "edge" })),
    onHit(leave("dust", "targets", 1.3, 3000, 900)),
  ]),
  "mass-suggestion": speak(paint("#fff0c8", "#e8a0f0", "#a060c8", "#2a1438"), 5, [cast("mock-voice", 0.55), say("weave-hold", "targets", 0.6)], [
    figure("lips", "source", 0.45, 2200, { tint: "core" }),
    tie(0.035, 2400),
    { ...tie(0.02, 2200), at: 250 },
    circle("crown", "targets", 0.4, 0, 2, 2400),
    showGlyph("wave", 0.35, 2200, { at: 300, tint: "body" }),
    burst("targets", "swirl", 24, 1.1, { lasts: 1800, pull: -0.2 }),
  ]),
  "mental-prison": afflict(paint("#e8fffc", "#70e8e0", "#8050d0", "#0c1830"), "arcane-gather", "weave-hold", [
    showGlyph("daggers", 1.15, 2800),
    onHit(showGlyph("daggers", 0.85, 2400, { at: 450 })),
    circle("sigil", "targets", 0.8, 6, 2, 2600),
    onHit(figure("box", "targets", 0.6, 2200, { at: 800, tint: "edge" })),
  ]),
  "ottos-irresistible-dance": afflict(paint("#fff8b0", "#ff50c0", "#ffb020", "#300a24"), "weave-hum", "mock-sting", [
    ...([[-0.8, 0.2], [0.7, -0.3], [-0.2, -0.8], [0.9, 0.6], [-0.9, -0.5], [0.1, 0.9]] as const).map((shift, index) =>
      showGlyph("footprints", 0.6, 1600, { at: index * 280, stands: "ground", shift, tint: index % 2 ? "edge" : "body" })),
    ...([-0.7, 0.7] as const).map((side, index) => onHit(showGlyph("note", 0.38, 2000, { at: 300 + index * 350, shift: [side, 0], motion: "swing", tint: "core" }))),
    onHit(toss("coin", "targets", "swirl", 26, 1.6, 0.07, { lasts: 2200, pull: -0.3, tint: "edge" })),
  ]),
  "pandemic": afflict(paint("#d0f080", "#5a7a20", "#4a1a58", "#0c0814"), "veil-fall", "necrotic-hit", [
    showGlyph("drop", 0.25, 900, { stands: "floor", motion: "drop", tint: "core" }),
    onHit(showGlyph("sprout", 0.8, 2200, { at: 450, stands: "floor", motion: "rise", tint: "body" })),
    onHit(leave("roots", "targets", 2.8, 3600, 1400)),
    onHit({ ...leave("cracks", "targets", 2.2, 3000, 1200), at: 500 }),
    ...([[-1.5, 0.5], [1.4, 0.9], [1, -1], [-1.1, -0.9]] as const).map((shift, index) => onHit(showGlyph("sprout", 0.4, 1800, { at: 900 + index * 170, stands: "floor", shift, tint: "edge" }))),
    onHit(puff("murk", "targets", 1.3, 2200, 900, { at: 800, strength: 0.4, swirl: 0.4 })),
  ]),
  "power-word-pain": speak(paint("#ffd0c8", "#d80830", "#70041c", "#180004"), 1, listHitSounds("mock-voice", "wound-thud"), [
    ...([[-0.7, "face"], [0.7, "face"], [-0.7, "floor"], [0.7, "floor"]] as const).map(([side, stands]) => onHit(showGlyph("fang", 0.45, 2400, { at: 150, stands, shift: [side, 0], motion: "close", tint: "body" }))),
    onHit({ ...circle("wrap", "targets", 0.7, 3, 3, 2400), breaksAt: 1.8 }),
    onHit(burst("targets", "inward", 50, 2.6, { lasts: 700, pull: 0 })),
    SPILL_ON_MISS,
  ]),
  "psychic-scream": afflict(paint("#ffffff", "#ff70d8", "#7040e0", "#1c0830"), "mock-voice", "psychic-hit", [
    ...holdOrBreak(showGlyph("bubble", 0.5, 900, { stands: "face", tint: "core" })),
    onHit(showGlyph("bubble", 0.55, 1500, { at: 800, stands: "face", motion: "shatter", tint: "body" })),
    onHit(showGlyph("rays", 1, 700, { at: 800, tint: "core" })),
    onHit(toss("shard", "targets", "ball", 30, 3.6, 0.09, { at: 850, pull: 5, lasts: 1100, tint: "core" })),
    onHit(lightUp("targets", 2.4, 4, 350)),
  ]),
  "ray-of-contamination": present("beam", paint("#40e800", "#9a28d8", "#38d018", "#10061c"), [
    { kind: "gather", from: "start", at: 0, lasts: 240, size: 0.18, motes: 16, swirl: 1.4 },
    strike("woven", 0.09, 1600),
    strike("woven", 0.03, 1400, 200),
    onHit({ kind: "crystals", from: "impact", at: 150, lasts: 2600, opensMs: 500, amount: 16, size: 0.22, meters: 0.8 }),
    onHit(toss("shard", "targets", "swirl", 26, 1, 0.05, { lasts: 2000, pull: -0.1, tint: "edge" })),
    onHit(showGlyph("gem", 0.3, 2200, { at: 200, stands: "face", tint: "core" })),
    onHit(leave("slick", "targets", 1, 2800, 500)),
    SPILL_ON_MISS,
  ], [say("arcane-hit", "source", 0.5, { from: "start" }), say("acid-hit", "targets", 0.7, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })], 250),
  "reality-break": afflict(paint("#ffffff", "#b8a8ff", "#4858c8", "#0a0820"), "weave-cut", "shield-glass", [
    ...([[-0.95, 0.2], [0.95, -0.1], [0, 0.9]] as const).map((shift, index) => showGlyph("pane", 0.8, 900, { at: index * 120, stands: "chest", shift, tint: "body" })),
    ...([[-1.4, 0.3], [1.4, -0.2], [-0.5, 1.2], [0.6, -0.8]] as const).map((shift, index) => onHit(showGlyph("pane", 0.65, 1700, { at: 800 + index * 60, stands: "chest", shift, motion: "shatter", tint: index % 2 ? "edge" : "core" }))),
    onHit(toss("shard", "targets", "ball", 50, 4.2, 0.14, { at: 850, pull: 6, lasts: 1500, tint: "core" })),
    onHit(leave("cracks", "targets", 2, 3200, 300)),
    onHit(lightUp("targets", 3.4, 7, 500)),
  ]),
  "storm-of-contamination": present("burst", paint("#e8ffb0", "#a0e000", "#9020c0", "#140820"), [
    { kind: "gather", from: "start", at: 0, lasts: 260, size: 0.22, motes: 20, swirl: 1.6 },
    ...([[-1.3, 0.2], [1.3, -0.2], [0.2, 1.3], [-0.3, -1]] as const).map((shift, index) => showGlyph("gem", 0.32, 2400, { at: index * 160, stands: "chest", shift, tint: index % 2 ? "edge" : "body" })),
    showGlyph("nerves", 1.9, 2400, { at: 200, tint: "core" }),
    ...[200, 700, 1200].map((at) => onHit(slash("arcs", 1, at, 500))),
    onHit({ kind: "crystals", from: "impact", at: 0, lasts: 2600, opensMs: 800, amount: 20, size: 0.6, meters: 1.6, breaks: true }),
    onHit(puff("murk", "targets", 1.5, 2200, 500, { swirl: 1.2, strength: 0.5 })),
    onHit(lightUp("targets", 3, 6, 700)),
    SPILL_ON_MISS,
  ], [say("lightning-crack", "targets", 0.7), say("frost-blast", "targets", 0.45, { at: 300 }), say("spell-pass", "targets", 0.35, { when: "miss" })], 260),
  "teleport": enchant(paint("#e0ffff", "#18c8e8", "#3060c0", "#041828"), [cast("arcane-gather", 0.5), say("mist-out", "center", 0.8, { at: 900 })], [
    circle("sigil", "center", 1.8, 6, 3, 2400),
    ...[0, 1, 2, 3, 4, 5].map((index) => {
      const turn = (index * Math.PI) / 3;
      return figure("pane", "center", 0.55, 2000, { at: 150 + index * 70, stands: "ground", shift: [Math.cos(turn) * 1.3, Math.sin(turn) * 1.3], motion: "close", tint: index % 2 ? "body" : "core" });
    }),
    puff("glow", "center", 1.6, 700, 250, { at: 1100, strength: 0.9, swirl: 1.4 }),
    burst("center", "inward", 80, 3, { at: 700, lasts: 700, pull: 0, tint: "core" }),
    { ...lightUp("center", 4, 8, 400), at: 1200 },
  ]),
  "tether-essence": afflict(paint("#e0fff0", "#20d890", "#106858", "#02100c"), "weave-hum", "weave-hold", [
    leave("pool", "targets", 0.9, 3000, 300),
    ...holdOrBreak(showGlyph("knot", 0.55, 500, { stands: "chest", motion: "close", tint: "body" })),
    ...[550, 1100, 1650].map((at) => onHit(showGlyph("knot", 0.55, 550, { at, stands: "chest", motion: "close", tint: "body" }))),
    ...[0, 1100].map((at) => onHit({ ...circle("palm", "targets", 0.8, 0, 2, 900), at })),
    tie(0.03, 2400),
  ]),
  "time-ravage": afflict(paint("#fff0c0", "#c89838", "#6a4818", "#1a1206"), "weave-hum", "force-hit", [
    showGlyph("compass", 1.25, 2800, { stands: "ground", motion: "turn", tint: "body" }),
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((index) => {
      const turn = (index * Math.PI) / 4;
      return showGlyph("arrow", 1, 500, { at: index * 260, stands: "ground", shift: [Math.cos(turn) * 1.1, -Math.sin(turn) * 1.1], tint: "dark" });
    }),
    onHit(showGlyph("hourglass", 0.45, 2600, { at: 300, tint: "core" })),
    onHit({ kind: "vortex", from: "impact", at: 0, lasts: 2400, place: "targets", turn: -1 }),
    onHit(toss("grain", "targets", "rise", 40, 0.8, 0.05, { at: 600, lasts: 2000, pull: 4, tint: "edge" })),
  ]),
  "true-polymorph": enchant(paint("#fff0ff", "#40e0b0", "#e850b0", "#14102a"), [cast("mist-in", 0.5), say("arcane-hit", "targets", 0.65, { when: "hit", at: 900 }), say("spell-pass", "targets", 0.35, { when: "miss" })], [
    circle("wrap", "targets", 0.65, 0, 3, 900),
    burst("targets", "inward", 70, 2.2, { lasts: 900, pull: 0, tint: "core" }),
    onHit(showGlyph("person", 0.8, 1000, { at: 100, stands: "chest", motion: "close", tint: "core" })),
    onHit(showGlyph("coin", 0.3, 800, { at: 850, stands: "face", tint: "core" })),
    onHit(puff("glow", "targets", 0.5, 600, 150, { at: 1200, swirl: 2.4, strength: 0.7 })),
    onHit(showGlyph("dragon", 1.15, 2000, { at: 1400, stands: "face", motion: "rise", tint: "body" })),
    onHit(toss("feather", "targets", "ball", 24, 2.2, 0.11, { at: 1500, pull: 1.5, tint: "edge" })),
    onHit(lightUp("targets", 2.6, 5, 900)),
    SPILL_ON_MISS,
  ], "curse"),
  "vile-necrosis": present("beam", paint("#f4fff0", "#b8e8b0", "#709078", "#10180e"), [
    { kind: "gather", from: "start", at: 0, lasts: 240, size: 0.16, motes: 14, swirl: 1 },
    { kind: "beam", from: "impact", at: 0, lasts: 1500, path: "void", along: "targets", width: 0.05, branches: 0 },
    strike("woven", 0.025, 1500),
    onHit({ kind: "veil", from: "impact", at: 200, lasts: 2400 }),
    onHit(circle("sigil", "targets", 0.75, 0, 1, 2800)),
    onHit(leave("pool", "targets", 1.2, 2800, 1200)),
    onHit(puff("mist", "targets", 0.7, 1800, 600, { at: 300, strength: 0.45, swirl: 0.2 })),
    onHit(toss("grain", "targets", "rise", 34, 0.7, 0.05, { at: 500, lasts: 2000, pull: -0.2, tint: "core" })),
    SPILL_ON_MISS,
  ], [say("necrotic-hit", "targets", 0.75, { when: "hit" }), say("veil-fall", "source", 0.4, { from: "start" }), say("spell-pass", "targets", 0.35, { when: "miss" })], 250),
  "wind-walk": enchant(STEEL, [cast("blade-swing", 0.45), say("mist-out", "targets", 0.7, { at: 300 })], [
    puff("mist", "targets", 0.9, 2600, 500, { swirl: 3, strength: 0.6 }),
    ...[0, 1, 2].map((index) => showGlyph("wave", 0.36 - index * 0.04, 2000, { at: 300 + index * 250, shift: [(index - 1) * 0.9, index * 0.4], motion: "rise", tint: "core" })),
    burst("targets", "rise", 60, 4, { lasts: 2000, pull: -2.5, size: 0.045, tint: "core" }),
    burst("targets", "rise", 40, 2.4, { at: 500, lasts: 2200, pull: -2, size: 0.06, tint: "body" }),
    { kind: "vortex", from: "impact", at: 0, lasts: 2400, place: "targets", turn: 1 },
  ]),
};
