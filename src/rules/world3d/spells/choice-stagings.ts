import type { EffectPresentation, EffectStep } from "./effect-steps";
import { SYMBOL_UNFOLDS } from "./portions/zones-and-blasts-high";
import { burst, fume, gather, grow, leave, lick, lightUp, limb, pour, puff, react, say, swarm, thread, toss, wind } from "./presentation-parts";

/// Власні кроки й звуки варіанта, коли вибір змінює саму подію, а не лише барву.
export type ChoiceStaging = Pick<EffectPresentation, "steps" | "sounds">;

/// Мить, кількість, радіус і висота кожного пучка ниток.
const DRAWN_THREADS = [[600, 5, 0.8, 3.1], [850, 4, 0.4, 4.3], [1100, 6, 1.1, 2.3], [1400, 3, 0.6, 3.6]] as const;

export const DESTROYED_WATER: ChoiceStaging = {
  steps: [
    gather(0.16, 14),
    pour("pool", "center", 5, 1, 2700, { radius: 0.9, clear: 0.45, foam: 0.15, opensMs: 120 }),
    puff("mist", "center", 1.5, 1700, 150, { strength: 0.55, swirl: 0.8 }),
    ...DRAWN_THREADS.map(([at, count, radius, tall]) => thread("rise", "center", count, 0.014, 1900, { at, radius, tall, sag: 0.22, opensMs: 750, pulse: 1, glow: 0.45, snaps: true })),
    toss("grain", "center", "rise", 90, 1.6, 0.05, { at: 1500, lasts: 1500, pull: -2.2, tint: "core" }),
    fume("center", 1.7, 3.2, 2400, { at: 1800, form: "steam" }),
    { ...leave("cracks", "center", 2.5, 4600, 900), at: 2100 },
    { ...leave("cracks", "center", 1.4, 4400, 700), at: 2300 },
    { ...leave("dust", "center", 2.3, 4600, 1200), at: 2200 },
  ],
  sounds: [say("step-puddle", "center", 0.6), say("mist-out", "center", 0.55, { at: 700 }), say("fire-embers", "center", 0.45, { at: 1800 })],
};

export const OVERGROWN_PLANTS: ChoiceStaging = {
  steps: [
    gather(0.16, 14),
    grow("shoot", "center", 24, 1.7, 1.8, 5600, { sown: "patch", opensMs: 500, glow: 0.15 }),
    grow("shoot", "center", 24, 2.6, 3.4, 5400, { at: 200, sown: "patch", opensMs: 600, glow: 0.15 }),
    grow("shoot", "center", 24, 2.1, 5, 5200, { at: 400, sown: "patch", opensMs: 700, glow: 0.15 }),
    { kind: "strands", from: "impact", at: 100, lasts: 5600, place: "center", form: "thorns", amount: 70, width: 0.07 },
    { kind: "strands", from: "impact", at: 350, lasts: 5300, place: "center", form: "vines", amount: 60, width: 0.09 },
    toss("leaf", "center", "swirl", 90, 1.8, 0.2, { at: 200, lasts: 2600, pull: 0.4, tint: "body" }),
    leave("roots", "center", null, 5600, 700),
  ],
  sounds: [say("step-grass", "center", 0.8), say("weave-hum", "center", 0.5), say("step-grass", "center", 0.65, { at: 450 })],
};

export const ENRICHED_LAND: ChoiceStaging = {
  steps: [
    gather(0.16, 14),
    leave("slick", "center", 4.6, 6800, 1600),
    puff("glow", "center", 4, 5200, 2200, { at: 300, strength: 0.18, swirl: 0.2 }),
    grow("shoot", "center", 24, 0.4, 2.2, 5800, { at: 800, sown: "patch", opensMs: 2400, glow: 0 }),
    grow("shoot", "center", 24, 0.5, 4.4, 5600, { at: 1000, sown: "patch", opensMs: 2400, glow: 0 }),
    grow("flower", "center", 9, 0.45, 1.9, 4400, { at: 2400, sown: "patch", opensMs: 1500, glow: 0.3 }),
    grow("flower", "center", 13, 0.75, 4.2, 4000, { at: 2900, sown: "patch", opensMs: 1800, glow: 0.2 }),
    toss("grain", "center", "rise", 50, 0.7, 0.04, { at: 3000, lasts: 2400, pull: -0.4, tint: "core" }),
    lightUp("center", 1.1, 8, 2600, { at: 2600 }),
  ],
  sounds: [say("mist-in", "center", 0.4), say("heal-breath", "center", 0.6, { at: 2400 })],
};

export const SMOKE_OUT: ChoiceStaging = {
  steps: [
    gather(0.2, 16),
    lick("bright", "center", 20, 0.75, 0.7, 700),
    fume("center", 3.6, 2.6, 5400, { at: 450, form: "heap", opensMs: 1100, swirl: 1 }),
    puff("murk", "center", 2.6, 4600, 800, { at: 550, strength: 0.95, swirl: 1.6 }),
    toss("grain", "center", "rise", 70, 2.6, 0.06, { at: 450, lasts: 2200, pull: 0.3, tint: "dark" }),
    leave("scorch", "center", 1.2, 5200, 600),
  ],
  sounds: [say("fire-burst", "center", 0.45), say("mist-out", "center", 0.7, { at: 450 })],
};

/// Мить, коли знак спрацьовує.
const TRIGGER = 2300;
const unfold = (sound: string, event: readonly EffectStep[], more: ChoiceStaging["sounds"] = []): ChoiceStaging =>
  ({ steps: [...SYMBOL_UNFOLDS, ...event], sounds: [say("weave-hold", "center", 0.55), say(sound, "center", 0.8, { at: TRIGGER }), ...more] });

export const TRIGGERED_SYMBOLS: Readonly<Record<string, ChoiceStaging>> = {
  death: unfold("necrotic-hit", [
    toss("grain", "center", "inward", 90, 4, 0.11, { at: TRIGGER, lasts: 1200, pull: 0, tint: "dark" }),
    fume("center", 2.8, 2.4, 3200, { at: TRIGGER + 200, form: "shroud" }),
    { ...leave("scorch", "center", 2.8, 3400, 900), at: TRIGGER + 200 },
    react("sink", 0.4, 2000, { at: TRIGGER + 500 }),
  ]),
  discord: unfold("psychic-hit", [
    { kind: "crack", from: "impact", at: TRIGGER, lasts: 2800, course: "converge", ways: 5, meters: 2.8, width: 0.16, ember: 1 },
    toss("shard", "center", "ball", 70, 7, 0.14, { at: TRIGGER + 200, pull: 7, tint: "body" }),
    toss("blade", "targets", "swirl", 12, 3.4, 0.28, { at: TRIGGER + 300, lasts: 2000, pull: 0, tint: "core" }),
    react("shake", 0.9, 2000, { at: TRIGGER + 200 }),
    lightUp("center", 2.6, 8, 220, { at: TRIGGER + 200 }),
    lightUp("center", 2.6, 8, 220, { at: TRIGGER + 800 }),
  ], [say("blade-hit", "targets", 0.6, { at: TRIGGER + 500 })]),
  fear: unfold("necrotic-hit", [
    limb("shade", "smoke", "center", 3, 2800, { at: TRIGGER, opensMs: 600 }),
    fume("center", 4.8, 1.4, 2400, { at: TRIGGER + 500, form: "surge", opensMs: 900 }),
    react("flinch", 1, 700, { at: TRIGGER + 800 }),
  ], [say("spirits-rise", "center", 0.6, { at: TRIGGER })]),
  hopelessness: unfold("veil-fall", [
    { ...leave("slick", "center", 4.6, 3600, 900), at: TRIGGER },
    fume("center", 4.6, 1.1, 3600, { at: TRIGGER + 200, form: "bank", opensMs: 1200 }),
    toss("grain", "center", "rise", 160, 2.4, 0.07, { at: TRIGGER + 300, lasts: 2800, pull: 7, tint: "edge" }),
    react("sink", 0.55, 2800, { at: TRIGGER + 500 }),
  ]),
  insanity: unfold("psychic-hit", [
    { kind: "vortex", from: "impact", at: TRIGGER, lasts: 2600, place: "center", turn: 1 },
    { kind: "vortex", from: "impact", at: TRIGGER + 500, lasts: 2200, place: "targets", turn: -1 },
    swarm("debris", "center", 240, 0.09, 2800, { at: TRIGGER, whirls: 4, meters: 2.6, height: 2.2, tint: "body", trim: "core", opensMs: 500 }),
    wind("spiral", "targets", 3, 0.65, 0.12, 2400, { at: TRIGGER + 200, turns: 1.2 }),
    react("shake", 0.6, 2400, { at: TRIGGER + 200 }),
  ], [say("mock-voice", "targets", 0.5, { at: TRIGGER + 400 })]),
  pain: unfold("wound-thud", [
    ...[0, 700].flatMap((beat) => [
      thread("spokes", "targets", 16, 0.07, 1300, { at: TRIGGER + beat, radius: 1.3, opensMs: 180, glow: 0.5 }),
      react("flinch", 1, 500, { at: TRIGGER + beat }),
      burst("targets", "ball", 40, 4, { at: TRIGGER + beat, lasts: 800, pull: 9, size: 0.035, tint: "edge" }),
    ]),
    { ...leave("cracks", "center", 2, 3000, 300), at: TRIGGER },
  ], [say("blade-hit", "targets", 0.6, { at: TRIGGER + 700 })]),
  sleep: unfold("mist-in", [
    toss("feather", "center", "rise", 56, 2.6, 0.2, { at: TRIGGER, lasts: 3400, pull: 1.4, tint: "core" }),
    puff("mist", "center", 3.2, 3800, 1400, { at: TRIGGER + 200, strength: 0.55, swirl: 0.15 }),
    react("sink", 0.6, 2800, { at: TRIGGER + 900 }),
  ], [say("heal-breath", "center", 0.5, { at: TRIGGER + 900 })]),
  stunning: unfold("spark-hit", [
    lightUp("center", 4, 12, 500, { at: TRIGGER }),
    burst("center", "ball", 110, 13, { at: TRIGGER, lasts: 500, pull: 0, size: 0.04, tint: "core" }),
    { ...leave("ring", "center", 3.6, 800, 300), at: TRIGGER },
    { kind: "slash", from: "impact", at: TRIGGER + 100, lasts: 2000, form: "arcs", size: 1.3 },
    react("freeze", 1, 2400, { at: TRIGGER }),
  ], [say("thunder-hit", "center", 0.6, { at: TRIGGER })]),
};
