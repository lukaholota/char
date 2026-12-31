import type { EffectPalette, EffectPresentation, EffectStep, FigureStep } from "../effect-steps";
import { SHAFT_FALLS_MS } from "../effect-timing";
import { burst, buildShot, cast, circle, enchant, figure, fly, leave, lightUp, onHit, paint, puff, say, STEEL, tie, toss } from "../presentation-parts";

const SPILL_ON_MISS = burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" });
const afflict = (palette: EffectPalette, castSound: string, hitSound: string, steps: readonly EffectStep[]) => enchant(palette, [
  cast(castSound, 0.35), say(hitSound, "targets", 0.7, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" }),
], [...steps, SPILL_ON_MISS], "curse");
const showGlyph = (form: FigureStep["form"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "targets", size, lasts, more);
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });
const holdOrBreak = (step: FigureStep): FigureStep[] => [onHit(step), { ...step, motion: "shatter", lasts: 1300, when: "miss" }];
const tieKnot = (side: number, at: number): FigureStep => ({ ...figure("knot", "source", 0.3, 2200, { at, shift: [side, 0], tint: "body" }), from: "start" });

export const STRIKES_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "blight": afflict(paint("#f4ffa8", "#b8d030", "#c8781a", "#3a2408"), "veil-fall", "necrotic-hit", [
    toss("leaf", "targets", "swirl", 40, 1.1, 0.17, { lasts: 900, pull: 0 }),
    onHit(toss("leaf", "targets", "ball", 45, 1.4, 0.15, { at: 600, lasts: 1700, pull: 6, tint: "edge" })),
    showGlyph("sprout", 0.85, 2600, { motion: "shatter", tint: "core" }),
    onHit(later(900, puff("mist", "targets", 0.8, 1500, 500, { swirl: 0.2, strength: 0.5 }))),
    leave("dust", "targets", 1.2, 2800, 900),
  ]),
  "blood-worm": afflict(paint("#ffc0c0", "#ff2030", "#a00818", "#1a0204"), "arcane-gather", "wound-thud", [
    ...holdOrBreak(showGlyph("spiral", 0.85, 2600, { tint: "body" })),
    later(550, showGlyph("spiral", 1.05, 500, { tint: "edge" })),
    later(1200, showGlyph("spiral", 1.05, 500, { tint: "edge" })),
    onHit(circle("crown", "targets", 0.45, 0, 2, 2400)),
    onHit(toss("grain", "targets", "ball", 20, 1.2, 0.05, { at: 300, pull: 8, tint: "body", lasts: 1000 })),
  ]),
  "charm-monster": afflict(paint("#fff0c0", "#ffb02a", "#e8508a", "#2a1220"), "weave-hum", "psychic-hit", [
    ...holdOrBreak(showGlyph("eye", 0.95, 2600)),
    onHit(later(250, circle("palm", "targets", 0.62, 0, 3, 2400))),
    onHit(later(500, puff("glow", "targets", 0.7, 1500, 500, { strength: 0.35 }))),
    onHit(toss("petal", "targets", "swirl", 22, 0.9, 0.08, { at: 400, tint: "edge", pull: -0.2 })),
  ]),
  "dominate-beast": afflict(paint("#fff0b8", "#c8a02a", "#5a6a1a", "#181a06"), "weave-hum", "force-hit", [
    showGlyph("paw", 0.65, 2600, { stands: "chest", tint: "core" }),
    ...holdOrBreak(showGlyph("chain", 0.7, 2400, { at: 350, stands: "overhead", motion: "close", tint: "body" })),
    onHit(circle("crown", "targets", 0.36, 0, 1, 2400)),
    onHit(tie(0.05, 1900)),
    leave("dust", "targets", 1.1, 2200, 500),
  ]),
  "dominate-person": afflict(paint("#ffe8ff", "#d060e0", "#6a2088", "#180820"), "arcane-gather", "weave-hold", [
    ...holdOrBreak(showGlyph("mask", 0.9, 2800, { stands: "face", motion: "swing", tint: "core" })),
    figure("hand", "source", 0.7, 2600),
    onHit(tie(0.025, 2200)),
    onHit(puff("murk", "targets", 0.6, 1400, 400, { swirl: 1, strength: 0.35 })),
  ]),
  "dream": enchant(paint("#e8ecff", "#7a7ae0", "#2c2670", "#0a0820"), [cast("veil-fall", 0.45), say("heal-breath", "targets", 0.6, { at: 500 })], [
    puff("murk", "targets", 1.1, 2800, 900, { swirl: 0.35, strength: 0.6 }),
    showGlyph("arch", 0.85, 2700, { at: 500, tint: "core" }),
    showGlyph("moon", 0.35, 2500, { at: 700, shift: [0, -0.1], tint: "core" }),
    onHit(toss("feather", "targets", "swirl", 16, 0.5, 0.09, { at: 800, tint: "body", pull: 0.3 })),
  ]),
  "elemental-bane": afflict(paint("#e8fdff", "#2fd0c8", "#ff7a2a", "#0e2428"), "arcane-gather", "shield-glass", [
    onHit(showGlyph("shield", 1, 2800, { stands: "face", motion: "shatter", tint: "body" })),
    { ...showGlyph("shield", 1, 2200, { stands: "face", tint: "body" }), when: "miss" },
    showGlyph("flame", 0.65, 2400, { stands: "overhead", tint: "edge" }),
    circle("wrap", "targets", 0.55, 6, 1, 2200),
    onHit(toss("shard", "targets", "fan", 22, 3.4, 0.09, { at: 1500, tint: "body", pull: 8, lasts: 900 })),
  ]),
  "enervation": enchant(paint("#8a1420", "#d8182a", "#2a0c18", "#050208"), [
    cast("eldritch-launch", 0.5), say("necrotic-hit", "targets", 0.7, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" }),
  ], [
    { kind: "beam", from: "impact", at: 0, lasts: 2400, path: "void", along: "targets", width: 0.24, branches: 0 },
    onHit({ kind: "beam", from: "impact", at: 450, lasts: 1800, path: "jagged", along: "targets", width: 0.035, branches: 0 }),
    onHit(burst("targets", "ball", 40, 2.6, { lasts: 600, pull: 0 })),
    onHit(burst("source", "inward", 60, 2.2, { at: 600, lasts: 1600, pull: 0, size: 0.05, tint: "body" })),
    onHit(later(700, puff("murk", "source", 0.6, 1500, 500, { swirl: -1.6, strength: 0.4 }))),
    SPILL_ON_MISS,
  ]),
  "geas": enchant(paint("#fffbe0", "#ffc830", "#b87a10", "#3a2808"), [
    cast("mock-voice", 0.4), say("weave-hold", "targets", 0.7, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" }),
  ], [
    { kind: "syllables", from: "start", at: 40, lasts: 1400, count: 5 },
    showGlyph("scroll", 0.6, 1500, { tint: "core" }),
    ...holdOrBreak(showGlyph("knot", 0.45, 2500, { at: 500, stands: "chest", motion: "close", tint: "body" })),
    onHit(later(900, circle("wrap", "targets", 0.3, 0, 2, 1900))),
    SPILL_ON_MISS,
  ], "curse"),
  "immolation": afflict(paint("#fff4c0", "#ff8214", "#d82a04", "#2a0e04"), "fire-gather", "fire-burst", [
    circle("wrap", "targets", 0.6, 0, 3, 2400),
    onHit(burst("targets", "inward", 50, 3, { lasts: 500, pull: 0, size: 0.05 })),
    onHit(later(250, puff("blaze", "targets", 0.65, 2200, 250, { swirl: 1.2, strength: 0.95 }))),
    ...([-0.6, 0.6] as const).map((side) => onHit(showGlyph("flame", 0.75, 2400, { at: 200, stands: "floor", shift: [side, 0], motion: "swing", tint: "body" }))),
    onHit({ kind: "veil", from: "impact", at: 250, lasts: 2600, coat: "hot" }),
    onHit(later(250, leave("scorch", "targets", 1, 3200, 300))), onHit(later(250, lightUp("targets", 3, 5, 700))),
  ]),
  "last-rites": enchant(paint("#fff6d8", "#e0b860", "#6a5a78", "#100c16"), [
    cast("weave-hum", 0.3), say("radiant-hit", "targets", 0.6, { when: "hit" }), say("necrotic-hit", "targets", 0.5, { at: 1100, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" }),
  ], [
    showGlyph("flame", 0.6, 2000, { motion: "shatter", tint: "body" }),
    { kind: "slash", from: "impact", at: -SHAFT_FALLS_MS, lasts: 1300, form: "shaft", size: 0.45 },
    onHit(later(1100, puff("mist", "targets", 0.45, 1500, 500, { swirl: 0.3, strength: 0.8 }))),
    onHit(showGlyph("cross", 0.6, 1800, { at: 1100, stands: "face", tint: "core" })),
    leave("light", "targets", 0.8, 1300, 300),
    SPILL_ON_MISS,
  ], "curse"),
  "modify-memory": afflict(paint("#e8fffc", "#48e0d8", "#ff9ac0", "#10282a"), "weave-cut", "weave-hum", [
    ...holdOrBreak(showGlyph("pane", 1, 3000, { stands: "chest", tint: "core" })),
    onHit(showGlyph("house", 0.55, 1500, { stands: "chest", motion: "shatter", tint: "body" })),
    onHit(later(600, puff("mist", "targets", 0.5, 1100, 350, { swirl: 2, strength: 0.3 }))),
    onHit(showGlyph("tree", 0.55, 1700, { at: 1300, stands: "chest", tint: "edge" })),
  ]),
  "negative-energy-flood": afflict(paint("#d8b0ff", "#2a1044", "#8a48d0", "#030106"), "veil-fall", "necrotic-hit", [
    leave("pool", "targets", 1.7, 3200, 900),
    ...holdOrBreak(showGlyph("wave", 1.1, 2500, { stands: "floor", motion: "swing", tint: "edge" })),
    onHit(puff("murk", "targets", 1.3, 2200, 700, { at: 200, swirl: 0.4, strength: 0.9 })),
    onHit(toss("grain", "targets", "fan", 40, 2.4, 0.09, { at: 400, tint: "dark", pull: 9, lasts: 1100 })),
  ]),
  "otilukes-resilient-sphere": enchant(paint("#ffffff", "#a8f0ff", "#48b8e0", "#123848"), [
    cast("arcane-gather", 0.35), say("shield-glass", "targets", 0.75, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" }),
  ], [
    ...holdOrBreak(showGlyph("bubble", 1.25, 2800, { stands: "chest", motion: "close", tint: "body" })),
    onHit(circle("wrap", "targets", 0.85, 0, 4, 2800)),
    onHit(puff("glow", "targets", 1.1, 2600, 500, { swirl: 0.1, strength: 0.3 })),
    onHit(leave("ring", "targets", 1.1, 900, 250)),
    SPILL_ON_MISS,
  ], "curse"),
  "phantasmal-killer": afflict(paint("#ffd0d8", "#a060e0", "#ff2848", "#050308"), "veil-fall", "psychic-hit", [
    showGlyph("person", 0.55, 700, { stands: "floor", shift: [2.4, 1.8], tint: "body" }),
    showGlyph("person", 0.75, 700, { at: 450, stands: "floor", shift: [1.6, 1], tint: "body" }),
    ...holdOrBreak(showGlyph("person", 1.05, 1900, { at: 900, stands: "floor", shift: [0.85, 0.2], tint: "body" })),
    ...holdOrBreak(showGlyph("mask", 0.45, 1900, { at: 900, stands: "overhead", shift: [0.85, 0.2, 0.15], tint: "edge" })),
    puff("murk", "targets", 0.9, 2400, 600, { swirl: -0.8, strength: 0.55 }),
    onHit(later(1100, { kind: "slash", from: "impact", at: 0, lasts: 500, form: "arcs", size: 0.7 })),
  ]),
  "septic-shock": afflict(paint("#f8ffb0", "#d0f020", "#d030b0", "#0e0c04"), "necrotic-hit", "acid-hit", [
    showGlyph("heart", 0.55, 2500, { stands: "face", motion: "shatter", tint: "edge" }),
    showGlyph("rays", 1.4, 600, { tint: "edge" }),
    showGlyph("rays", 1, 450, { at: 700, tint: "core" }),
    onHit(showGlyph("rays", 2.2, 900, { at: 1050, tint: "edge" })),
    onHit(showGlyph("rays", 1.7, 900, { at: 1500, tint: "core" })),
    onHit(toss("blade", "targets", "fan", 28, 4.5, 0.2, { at: 1050, tint: "edge", pull: 1, lasts: 1100 })),
    onHit(later(650, puff("murk", "targets", 0.7, 1500, 250, { swirl: 0.1, strength: 0.55 }))),
    onHit(later(1050, leave("cracks", "targets", 1.3, 2400, 200))),
  ]),
  "steel-wind-strike": buildShot(STEEL, fly("straight", "dart", 0.05, 420, 60, { gapMs: 210 }), "blade-swing", [
    onHit({ kind: "slash", from: "impact", at: 0, lasts: 1100, form: "cut", size: 1.1 }),
    onHit({ kind: "slash", from: "impact", at: 90, lasts: 1000, form: "cut", size: 0.8 }),
    onHit(toss("blade", "targets", "swirl", 10, 2.4, 0.11, { tint: "body", lasts: 900, pull: 0 })),
    onHit(leave("blown", "targets", 1.1, 1600, 180)),
  ], [say("blade-hit", "targets", 0.7, { when: "hit" })]),
  "toxic-barrage": buildShot(paint("#eaffb0", "#7ad020", "#2f7a3a", "#0c1c08"), fly("straight", "orb", 0.14, 520, 22, { gapMs: 240 }), "mist-out", [
    tieKnot(-0.7, 0), tieKnot(0, 180), tieKnot(0.7, 360),
    onHit(puff("mist", "targets", 0.6, 1100, 180, { strength: 0.7 })),
    onHit(toss("grain", "targets", "fan", 16, 2.6, 0.06, { tint: "body", lasts: 800, pull: 9 })),
    onHit(leave("slick", "targets", 0.8, 2400, 200)),
  ], [say("acid-hit", "targets", 0.65, { when: "hit" })]),
};
