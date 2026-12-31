import type { EffectPalette, EffectPresentation, EffectStep } from "../effect-steps";
import { SHAFT_FALLS_MS } from "../effect-timing";
import { burst, buildShot, cast, enchant, fly, leave, lightUp, onHit, paint, puff, say, STEEL, toss, lick, overgrow, react, pour, thread, flyBack, summon, limb, prop, double, plate, dreamOver } from "../presentation-parts";

const SPILL_ON_MISS = burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" });
const afflict = (palette: EffectPalette, castSound: string, hitSound: string, steps: readonly EffectStep[]) => enchant(palette, [
  cast(castSound, 0.35), say(hitSound, "targets", 0.7, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" }),
], [...steps, SPILL_ON_MISS], "curse");
const CALMED = paint("#fff4c0", "#e0a83a", "#a86a14", "#4a2a04");
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });

export const STRIKES_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "blight": afflict(paint("#ece6c4", "#5c7a68", "#9c9484", "#3a3024"), "veil-fall", "necrotic-hit", [
    onHit(overgrow("whole", "body", 0.32, 2500, { at: 250, glow: 0, opensMs: 1250 })),
    onHit(overgrow("veins", "body", 0.23, 1950, { at: 950, glow: 0.5, opensMs: 800 })),
    ...[0, 180, 380, 600, 850].map((at) => flyBack("wander", "void", 0.07, 420, 6, 1, { at })),
    onHit(puff("mist", "targets", 0.7, 1800, 500, { at: 100, strength: 0.5 })),
    onHit(toss("grain", "targets", "ball", 50, 0.9, 0.05, { at: 1200, lasts: 1600, pull: 5, tint: "edge" })),
    onHit(toss("leaf", "targets", "ball", 10, 0.8, 0.11, { at: 700, lasts: 2200, pull: 7, tint: "dark" })),
    onHit(react("flinch", 0.7, 300, { at: 150 })),
    onHit(react("shake", 0.4, 1200, { at: 700 })),
    onHit(leave("dust", "targets", 1.1, 3000, 900)),
  ]),
  "blood-worm": afflict(paint("#b85058", "#66060c", "#3a0307", "#100102"), "arcane-gather", "wound-thud", [
    onHit(limb("worm", "hide", "targets", 1.6, 3600, { opensMs: 1100, aside: -0.95, turn: Math.PI / 2, glow: 0.1 })),
    onHit(pour("runs", "targets", 7, 0.035, 2000, { at: 1500 })),
    ...[1500, 2000, 2500].map((at) => onHit(react("flinch", 0.8, 300, { at }))),
    onHit(leave("pool", "targets", 1.1, 3400, 900)),
    thread("hand", "targets", 1, 0.08, 800, { sag: 0.3, when: "miss" }),
  ]),
  "charm-monster": afflict(paint("#ffe9a8", "#8c1f1c", "#551210", "#1c0505"), "weave-hum", "psychic-hit", [
    onHit(summon("bear", "spirit", "targets", 1.3, 3000, { from: "start", ahead: -1, opensMs: 700, glow: 0.15 })),
    onHit(thread("hand", "targets", 1, 0.028, 1900, { at: 1300, on: "head", sag: 0.16, pulse: -1, glow: 1, opensMs: 600 })),
    onHit(summon("bear", "spirit", "targets", 1.2, 2500, { at: 1300, ahead: -0.7, opensMs: 600, glow: 0.3, palette: CALMED })),
    onHit(burst("targets", "inward", 60, 1.6, { at: 2600, lasts: 900, pull: 0, size: 0.022, tint: "core" })),
    onHit(lightUp("targets", 2, 3, 900, { at: 2600 })),
    onHit(react("freeze", 0.6, 1600, { at: 1400 })),
    summon("bear", "smoke", "targets", 1.3, 1900, { ahead: -1, opensMs: 500, when: "miss" }),
  ]),
  "dominate-beast": afflict(paint("#fff0b8", "#a87c28", "#5a4a1a", "#181206"), "weave-hum", "force-hit", [
    onHit(summon("wolf", "smoke", "targets", 1.5, 2600, { ahead: -1, opensMs: 700, glow: 0.4 })),
    onHit(thread("hand", "targets", 2, 0.05, 2500, { at: 600, on: "head", sag: 0.16, pulse: 1, opensMs: 500 })),
    onHit(thread("net", "targets", 3, 0.03, 2200, { at: 900, on: "head", glow: 0.5 })),
    ...[1200, 1900].map((at) => onHit(react("flinch", 1, 400, { at }))),
    onHit(toss("grain", "targets", "ball", 30, 1.6, 0.06, { at: 1200, tint: "edge", pull: 5, lasts: 1000 })),
    leave("dust", "targets", 1.1, 2200, 500),
  ]),
  "dominate-person": afflict(paint("#f4e8f8", "#9a6aa8", "#54306a", "#180820"), "arcane-gather", "weave-hold", [
    limb("grasp", "smoke", "source", 0.9, 2800, { rise: 1.5, opensMs: 500 }),
    ...(["head", "shoulders", "feet"] as const).map((on, index) => onHit(thread("hand", "targets", 1, 0.02, 2600, { at: 200 + index * 120, on, sag: 0.03, pulse: -1, glow: 0.8 }))),
    ...([[800, 0.55], [1700, 0.4]] as const).map(([at, meters]) => onHit(react("lift", meters, 550, { at }))),
    ...[1400, 2300].map((at) => onHit(react("flinch", 1, 380, { at }))),
    onHit(puff("murk", "targets", 0.5, 1400, 400, { swirl: 1, strength: 0.3 })),
  ]),
  "dream": enchant(paint("#f4f0ff", "#8a90c8", "#343064", "#0a0820"), [cast("veil-fall", 0.45), say("heal-breath", "targets", 0.6, { at: 500 })], [
    onHit(dreamOver(4200, { at: 200, opensMs: 1100 })),
    onHit(burst("targets", "rise", 24, 0.5, { at: 1400, lasts: 2400, pull: -0.2, size: 0.016, tint: "core" })),
    onHit(react("freeze", 0.5, 2600, { at: 900 })),
    puff("mist", "targets", 0.6, 1200, 350, { strength: 0.5, when: "miss" }),
  ]),
  "elemental-bane": afflict(paint("#fff0c8", "#e8721c", "#8a2a08", "#20100a"), "arcane-gather", "shield-glass", [
    onHit(lick("bright", "targets", 22, 0.5, 0.45, 1500, { at: 300, on: "body" })),
    onHit(plate("armour", "glass", "targets", 1800, { at: 100, opensMs: 500, tint: "core", trim: "body", ends: "break" })),
    onHit(toss("shard", "targets", "ball", 34, 3.4, 0.14, { at: 1250, tint: "core", pull: 8, lasts: 1100 })),
    onHit(overgrow("islands", "body", 0.6, 2200, { at: 1300, glow: 1 })),
    onHit(react("flinch", 0.9, 320, { at: 1250 })),
    plate("armour", "glass", "targets", 1800, { opensMs: 500, tint: "core", trim: "body", when: "miss" }),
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
  "geas": enchant(paint("#fffbe0", "#e0ac34", "#9a6a10", "#2a1c06"), [
    cast("mock-voice", 0.4), say("weave-hold", "targets", 0.7, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" }),
  ], [
    onHit(thread("hand", "targets", 1, 0.035, 2900, { on: "shoulders", sag: 0.22, pulse: 1, glow: 1.3, opensMs: 700 })),
    onHit(thread("coil", "targets", 3, 0.022, 2500, { at: 600, on: "shoulders", radius: 0.2, motion: "tighten", glow: 1.3, opensMs: 800 })),
    onHit(thread("knot", "targets", 3, 0.03, 1900, { at: 1300, on: "shoulders", radius: 0.14, glow: 1.2 })),
    onHit(react("flinch", 0.6, 300, { at: 1400 })),
    onHit(react("freeze", 0.6, 1400, { at: 1500 })),
    onHit(lightUp("targets", 1.8, 2.5, 2200, { at: 600 })),
    SPILL_ON_MISS,
  ], "curse"),
  "immolation": afflict(paint("#fff4c0", "#ff8214", "#c22a06", "#22100a"), "fire-gather", "fire-embers", [
    ...(["feet", "body", "shoulders", "head"] as const).map((on, index) => onHit(lick("bright", "targets", 14, 0.45, 0.3, 3600 - index * 170, { at: index * 170, on }))),
    onHit(lick("bright", "targets", 24, 0.8, 0.45, 2000, { at: 800 })),
    onHit(lick("bright", "targets", 24, 0.65, 0.4, 2600, { at: 1200, on: "body" })),
    onHit(overgrow("whole", "body", 0.33, 1350, { at: 2600, course: "up", glow: 0, opensMs: 675 })),
    onHit(overgrow("islands", "body", 0.8, 3800, { at: 300, glow: 1, opensMs: 1100 })),
    onHit(burst("targets", "rise", 80, 2.2, { at: 300, lasts: 2200, pull: -1, size: 0.03, tint: "core" })),
    onHit(toss("grain", "targets", "rise", 30, 1.2, 0.045, { at: 1100, lasts: 1800, pull: -0.3, tint: "dark" })),
    onHit(toss("grain", "targets", "ball", 40, 0.8, 0.045, { at: 1900, lasts: 1500, pull: 5, tint: "dark" })),
    onHit(react("shake", 0.7, 1500, { at: 200 })),
    onHit(lightUp("targets", 4, 6, 1900)),
    onHit(leave("scorch", "targets", 1.2, 3800, 500)),
  ]),
  "last-rites": enchant(paint("#fff6d8", "#ff9c34", "#6a5a78", "#100c16"), [
    cast("weave-hum", 0.3), say("radiant-hit", "targets", 0.6, { when: "hit" }), say("necrotic-hit", "targets", 0.5, { at: 1100, when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" }),
  ], [
    ...([[3, 0.62, 0.8], [2, 0.44, 0.55]] as const).map(([count, size, radius]) => prop("candle", "bone", "targets", "ground", size, 2700, { count, radius, opensMs: 350, ends: "melt", tint: "core", trim: "body", glow: 0 })),
    lightUp("targets", 2.2, 2.6, 2700),
    leave("pool", "targets", 1.3, 2700, 400),
    onHit(double("ghost", "targets", "split", [0, 0, 1.1], 2000, { at: 1100, pose: "still", glow: 0.7, opensMs: 1400 })),
    onHit(thread("rise", "targets", 3, 0.018, 1800, { at: 1100, on: "head", sag: 0.25, tall: 1.2, opensMs: 900, glow: 0.4 })),
    onHit(puff("murk", "targets", 0.6, 1600, 500, { at: 1100, swirl: 0.5, strength: 0.45 })),
    onHit(toss("grain", "targets", "rise", 40, 0.8, 0.045, { at: 1150, lasts: 1900, pull: -0.6, tint: "edge" })),
    onHit(react("freeze", 0.4, 1500, { at: 1100 })),
    SPILL_ON_MISS,
  ], "curse"),
  "modify-memory": afflict(paint("#f4fffc", "#7ab8b4", "#d8a0b4", "#10282a"), "weave-cut", "weave-hum", [
    onHit(thread("hand", "targets", 3, 0.009, 3000, { on: "head", sag: 0.2, pulse: -1, glow: 1, opensMs: 600 })),
    onHit(thread("knot", "targets", 3, 0.012, 1300, { at: 400, on: "head", radius: 0.34, motion: "grow", glow: 0.9, opensMs: 300, pulse: 1 })),
    onHit(double("ghost", "targets", "split", [0.85, 0, -0.1], 1300, { at: 500, pose: "still", glow: 0.6 })),
    onHit(thread("knot", "targets", 3, 0.012, 1400, { at: 1700, on: "head", radius: 0.34, motion: "tighten", glow: 0.9, opensMs: 500, pulse: -1 })),
    onHit(double("solid", "targets", "join", [-0.85, 0, -0.1], 1300, { at: 1700, pose: "still", glow: 0.9, opensMs: 900 })),
    onHit(react("freeze", 0.6, 2400, { at: 500 })),
    onHit(lightUp("targets", 1.6, 2.5, 2600, { at: 400 })),
  ]),
  "negative-energy-flood": afflict(paint("#c8b8d8", "#22102e", "#6a4a8a", "#030106"), "veil-fall", "necrotic-hit", [
    pour("pool", "targets", 1, 1.5, 3200, { opensMs: 800, clear: 0 }),
    pour("stream", "targets", 4, 0.1, 1900, { from: "start", at: 150, radius: 0.35, clear: 0, opensMs: 450 }),
    ...([[-0.8, 0.2, 1.3, 700], [0.75, -0.25, 1, 950], [0.15, -0.8, 1.7, 1200]] as const).map(([aside, ahead, tall, at]) =>
      onHit(limb("grasp", "smoke", "targets", tall, 3300 - at, { at, aside, ahead, rise: 0, opensMs: 900, glow: 0.45 }))),
    onHit(pour("runs", "targets", 12, 0.04, 2400, { at: 700, on: "shoulders", clear: 0 })),
    onHit(pour("crown", "targets", 5, 0.45, 900, { at: 500, clear: 0 })),
    onHit(puff("murk", "targets", 1.3, 2200, 700, { at: 200, swirl: 0.4, strength: 0.6 })),
    onHit(react("shake", 0.7, 1400, { at: 700 })),
    SPILL_ON_MISS,
  ]),
  "otilukes-resilient-sphere": enchant(paint("#ffffff", "#a8f0ff", "#48b8e0", "#123848"), [
    cast("arcane-gather", 0.35), say("shield-glass", "targets", 0.75, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" }),
  ], [
    onHit(pour("bubble", "targets", 1, 1.15, 3200, { on: "body", clear: 0.9, glow: 0.14, opensMs: 550 })),
    pour("bubble", "targets", 1, 0.85, 550, { on: "body", clear: 0.9, glow: 0.14, opensMs: 350, when: "miss" }),
    burst("targets", "ball", 30, 2.4, { at: 520, chip: "shard", size: 0.07, pull: 7, tint: "core", when: "miss" }),
    onHit(burst("targets", "inward", 50, 2.2, { lasts: 500, pull: 0, tint: "core" })),
    onHit(lightUp("targets", 2, 4, 600)),
    SPILL_ON_MISS,
  ], "curse"),
  "phantasmal-killer": afflict(paint("#d8c8d8", "#3a2c48", "#c82840", "#050308"), "veil-fall", "psychic-hit", [
    summon("ogre", "smoke", "targets", 1.8, 800, { aside: 2.2, ahead: -1.2, opensMs: 300 }),
    summon("ogre", "smoke", "targets", 2.3, 800, { at: 500, aside: 1.4, ahead: -0.7, opensMs: 300 }),
    onHit(summon("ogre", "smoke", "targets", 2.9, 2300, { at: 1000, aside: 0.75, ahead: -0.2, opensMs: 400, glow: 0.7 })),
    onHit(limb("grasp", "smoke", "targets", 1.5, 1700, { at: 1500, rise: 1.2, opensMs: 350, glow: 0.6 })),
    summon("ogre", "smoke", "targets", 2.6, 1100, { at: 1000, aside: 0.9, opensMs: 300, when: "miss" }),
    puff("murk", "targets", 0.9, 2600, 600, { swirl: -0.8, strength: 0.45 }),
    onHit(react("shake", 0.9, 1400, { at: 1400 })),
    onHit({ kind: "slash", from: "impact", at: 1900, lasts: 500, form: "arcs", size: 0.9 }),
  ]),
  "septic-shock": afflict(paint("#8a2a24", "#3c2630", "#4a1820", "#0a0406"), "necrotic-hit", "acid-hit", [
    ...[150, 620].map((at, beat) => onHit(react("flinch", 0.6 + beat * 0.2, 320, { at }))),
    onHit(thread("spokes", "targets", 13, 0.036, 2400, { at: 750, radius: 0.95, opensMs: 110, glow: 0 })),
    onHit(react("flinch", 1, 500, { at: 750 })),
    onHit(pour("runs", "targets", 9, 0.022, 2200, { at: 1000, on: "body", clear: 0, opensMs: 900 })),
    onHit(react("shake", 1, 900, { at: 1250 })),
  ]),
  "steel-wind-strike": buildShot(STEEL, fly("straight", "dart", 0.05, 420, 60, { gapMs: 210 }), "blade-swing", [
    onHit({ kind: "slash", from: "impact", at: 0, lasts: 1100, form: "cut", size: 1.1 }),
    onHit({ kind: "slash", from: "impact", at: 90, lasts: 1000, form: "cut", size: 0.8 }),
    onHit(toss("blade", "targets", "swirl", 10, 2.4, 0.11, { tint: "body", lasts: 900, pull: 0 })),
    onHit(leave("blown", "targets", 1.1, 1600, 180)),
  ], [say("blade-hit", "targets", 0.7, { when: "hit" })]),
  "toxic-barrage": buildShot(paint("#eaffb0", "#6ab81c", "#2f6a2a", "#0c1c08"), fly("straight", "drops", 0.17, 520, 22, { gapMs: 240 }), "mist-out", [
    ...[120, 260, 400].map((at) => fly("straight", "drops", 0.11, 420, 20, { at })),
    onHit(puff("mist", "targets", 0.8, 1300, 180, { strength: 0.7 })),
    onHit(toss("grain", "targets", "fan", 22, 2.8, 0.08, { tint: "body", lasts: 900, pull: 9 })),
    onHit(overgrow("islands", "body", 0.6, 2000, { glow: 0.6, opensMs: 400 })),
    onHit(react("flinch", 0.9, 320)),
  ], [say("acid-hit", "targets", 0.65, { when: "hit" })]),
};
