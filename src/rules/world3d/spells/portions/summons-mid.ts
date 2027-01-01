import type { EffectPalette, EffectPresentation, EffectStep, FigureStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, paint, present, puff, say, summon, toss, drape, double, prop, overgrow, react, lick, wind, limb, rift, thread, grow, breath } from "../presentation-parts";

const arrive = (palette: EffectPalette, sounds: readonly (readonly [name: string, at: number])[], steps: readonly EffectStep[]) =>
  present("summon", palette, [gather(0.18, 18), ...steps], sounds.map(([name, at]) => say(name, "center", 0.65, { at })));
const showGlyph = (form: FigureStep["form"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "center", size, lasts, more);
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });

const WAKING_OBJECTS = [
  { form: "sword", matter: "metal", size: 1.6, turn: -0.7, radius: 1.9, lift: 0.4, motion: "swing", tint: "body", trim: "edge" },
  { form: "jug", matter: "stone", size: 1, turn: -0.25, radius: 0.5, lift: 0.1, motion: "tremble", tint: "edge", trim: "body" },
  { form: "candle", matter: "metal", size: 1.2, turn: -2.35, radius: 1.5, lift: 0.6, motion: "swing", tint: "body", trim: "core" },
  { form: "bell", matter: "metal", size: 1, turn: 2.5, radius: 1.6, lift: 0.8, motion: "swing", tint: "body", trim: "edge" },
  { form: "shield", matter: "wood", size: 1.25, turn: 0.7, radius: 1.8, lift: 0.2, motion: "tremble", tint: "edge", trim: "body" },
] as const;
const wakeObject = ({ form, matter, size, turn, radius, lift, motion, tint, trim }: (typeof WAKING_OBJECTS)[number], index: number): EffectStep[] => {
  const jerksAt = 850 + index * 280;
  const course = { turn, radius, tint, trim, opensMs: 150 };
  return [
    prop(form, matter, "center", "ground", size, jerksAt + 100, { ...course, points: "out", motion: "open" }),
    prop(form, matter, "center", "body", size, 4600 - jerksAt, { ...course, at: jerksAt, lift, motion, glow: 0.12 }),
    later(jerksAt, lightUp("center", 1.8, 4, 220)),
    later(jerksAt, toss("grain", "center", "rise", 8, 2.2, 0.05, { lasts: 700, pull: 8, tint: "edge" })),
  ];
};
/// Чотири стихійні вогники плетуться коло ніг: кожен — голова з двома меншими слідом.
type Spirit = { form: "shard" | "orb" | "snowball" | "crescent"; matter: "light" | "stone" | "glass"; size: number; turn: number; lift: number; tint: keyof EffectPalette; trim: keyof EffectPalette; glow: number };
const MINOR_SPIRITS: readonly Spirit[] = [
  { form: "shard", matter: "light", size: 0.8, turn: 0, lift: -0.25, tint: "body", trim: "core", glow: 1 },
  { form: "snowball", matter: "stone", size: 0.66, turn: 1.57, lift: -0.55, tint: "dark", trim: "body", glow: 0.35 },
  { form: "orb", matter: "light", size: 0.58, turn: 3.14, lift: -0.15, tint: "edge", trim: "core", glow: 1 },
  { form: "crescent", matter: "light", size: 0.8, turn: 4.71, lift: -0.4, tint: "core", trim: "core", glow: 1 },
];
const SPIRIT_TAIL = [[0, 1], [-0.28, 0.62], [-0.5, 0.4]] as const;
const weaveSpirit = ({ form, matter, size, turn, lift, tint, trim, glow }: Spirit, index: number) =>
  SPIRIT_TAIL.map(([behind, share]) => prop(form, matter, "source", "body", size * share, 4400, { at: index * 120, turn: turn + behind, turns: 0.5, radius: 1.15, lift, motion: "open", opensMs: 450, ends: "break", tint, trim, glow }));
const DELERIUM_CRYSTALS = [
  { turn: 1.57, radius: 0.22, size: 0.85, up: 0, at: 0 }, { turn: -1.57, radius: 0.22, size: 0.75, up: 0, at: 80 },
  { turn: 0, radius: 0.05, size: 0.95, up: 0.55, at: 350 }, { turn: 2.4, radius: 0.18, size: 0.65, up: 0.85, at: 500 }, { turn: -0.9, radius: 0.2, size: 0.5, up: 0.9, at: 600 },
  { turn: 1.57, radius: 0.55, size: 0.6, up: 1.05, at: 750 }, { turn: -1.57, radius: 0.6, size: 0.5, up: 0.95, at: 820 }, { turn: 1.57, radius: 0.85, size: 0.35, up: 0.8, at: 950 }, { turn: -1.57, radius: 0.9, size: 0.4, up: 0.65, at: 1000 },
  { turn: 0.2, radius: 0.08, size: 0.42, up: 1.5, at: 1150 }, { turn: 3.6, radius: 0.7, size: 0.5, up: 0, at: 200 }, { turn: 5.3, radius: 0.85, size: 0.3, up: 0, at: 300 },
] as const;
const growCrystal = ({ turn, radius, size, up, at }: (typeof DELERIUM_CRYSTALS)[number], index: number) =>
  prop("shard", index % 3 === 1 ? "stone" : "glass", "center", "ground", size, 4000 - at, { at: 700 + at, turn, radius, lift: up, motion: "open", opensMs: 450, ends: "break", tint: index % 3 === 1 ? "dark" : index % 2 ? "edge" : "body", trim: index % 3 === 1 ? "edge" : "core", glow: index % 3 === 1 ? 0 : 0.35 });
const CORPSE_PLACES = [[-1.7, -0.2], [-0.9, 1], [0.1, -1], [1, 0.9], [1.7, -0.3]] as const;

const LOOSE_BONES = [
  [0.2, 0.7, 0.7, "along"], [0.9, 1.5, 0.55, "out"], [1.4, 0.95, 0.8, "out"], [2.5, 1.7, 0.65, "along"], [3.0, 0.6, 0.5, "out"],
  [3.9, 1.35, 0.75, "along"], [4.3, 0.85, 0.6, "out"], [5.2, 1.65, 0.7, "out"], [5.6, 1.1, 0.55, "along"],
] as const;

export const SUMMONS_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "animate-objects": arrive(paint("#ffe2a8", "#aab6c6", "#8a5a30", "#141020"), [["step-wood", 0], ["arcane-gather", 450], ["step-metal", 800]], [
    burst("source", "cone", 60, 8, { lasts: 900, pull: 0, size: 0.035, tint: "core" }),
    ...WAKING_OBJECTS.flatMap(wakeObject),
    leave("dust", "center", 2.2, 3400, 700),
  ]),
  // waits for eyes that open on the body
  "awaken": present("touch", paint("#fff6c0", "#8a9a3a", "#8a6a34", "#1d2a12"), [
    gather(0.14, 12),
    grow("shoot", "center", 14, 0.8, 0.6, 4200, { sown: "patch", opensMs: 1100, glow: 0.25 }),
    limb("dryad", "hide", "center", 2.1, 3400, { at: 1100, aside: 0.7, opensMs: 1400, glow: 0.2 }),
    later(2500, lightUp("center", 1.8, 4, 500)),
    react("flinch", 0.4, 300, { at: 2500 }),
    leave("roots", "center", 1.3, 3400, 700),
  ], [say("step-grass", "targets", 0.65), say("weave-hum", "targets", 0.4, { at: 450 }), say("step-wood", "targets", 0.6, { at: 1600 })]),
  "conjure-elemental": arrive(paint("#ffb860", "#ff5a0a", "#1f7fe8", "#5a3a18"), [["spirits-rise", 0], ["fire-gather", 200], ["mist-out", 500]], [
    { kind: "vortex", from: "impact", at: 0, lasts: 2400, place: "center", turn: 1 },
    toss("shard", "center", "swirl", 34, 2.8, 0.26, { tint: "body", lasts: 2400, pull: -0.2 }),
    toss("petal", "center", "swirl", 34, -2, 0.26, { tint: "edge", lasts: 2400, pull: -0.4 }),
    toss("grain", "center", "swirl", 30, 2.2, 0.18, { tint: "dark", lasts: 2400, pull: 0 }),
    leave("ring", "center", 1.3, 2600, 700), circle("sigil", "center", 0.6, 0, 1, 2600), circle("wrap", "center", 0.75, 0, 3, 2600),
  ]),
  "conjure-minor-elementals": arrive(paint("#fff6dc", "#ff8a1e", "#30b8ff", "#6a4424"), [["spark-gather", 0], ["step-gravel", 300], ["step-puddle", 650]], [
    ...MINOR_SPIRITS.flatMap(weaveSpirit),
    wind("spiral", "source", 2, 1.15, 0.2, 4200, { to: 0.6, turns: 1.2, opensMs: 900, tint: "body" }),
    wind("rings", "source", 2, 1.2, 0.16, 4200, { at: 300, opensMs: 800, tint: "edge" }),
    toss("grain", "source", "swirl", 60, 2.2, 0.06, { lasts: 3400, pull: -0.1, tint: "core" }),
    leave("ring", "source", 1.6, 4200, 600),
    later(200, lightUp("source", 4, 5, 3600)),
  ]),
  "conjure-woodland-beings": arrive(paint("#c9b98a", "#7c5f42", "#6f8f42", "#2c2618"), [["step-grass", 0], ["spirits-rise", 300], ["veil-fall", 800]], [
    ...([[0, 0.6, 2.05, 0], [-1.15, -0.5, 1.6, 300], [1.35, -0.2, 1.75, 550]] as const).map(([aside, ahead, tall, at]) => limb("dryad", "hide", "center", tall, 4600 - at, { at, opensMs: 1000, aside, ahead, turn: aside * 0.35, glow: 0.25 })),
    toss("leaf", "center", "swirl", 60, 2.4, 0.06, { tint: "edge", lasts: 1900, pull: 0 }),
    grow("shoot", "center", 22, 0.75, 1.9, 4300, { sown: "ring", opensMs: 1100, glow: 0.35 }), grow("flower", "center", 10, 0.4, 1.5, 4100, { at: 500, sown: "patch", opensMs: 1000, glow: 0.5 }),
    lightUp("center", 1.6, 5, 1600), leave("roots", "center", 2, 4200, 800),
  ]),
  "danse-macabre": arrive(paint("#f2ecd4", "#6a9a7c", "#3a5a48", "#07120e"), [["necrotic-hit", 0], ["heavy-thump", 0], ["heavy-thump", 600]], [
    ...CORPSE_PLACES.map(([side, ahead]) => double("shadow", "center", "stand", [side, ahead, 0], 4400, { opensMs: 1500, glow: 0.35 })),
    ...LOOSE_BONES.map(([turn, radius, size, points]) => prop("bone", "bone", "center", "ground", size, 4600, { turn, radius, points, motion: "tremble", tint: "core" })),
    ...[1500, 2100, 2700].map((at) => later(at, lightUp("center", 2.6, 6, 260))),
    puff("murk", "center", 2.4, 4000, 500, { swirl: 0.3, strength: 0.4 }), leave("pool", "center", 2.4, 4600, 600),
  ]),
  "find-greater-steed": arrive(paint("#ffffff", "#ffe6a8", "#8fb8e8", "#3a3a52"), [["step-stone", 0], ["step-stone", 140], ["step-stone", 280], ["radiant-hit", 900]], [
    wind("front", "source", 2, 2.5, 0.3, 1100, { tint: "core", to: 1.1, opensMs: 800 }),
    burst("source", "fan", 60, 6, { lasts: 900, pull: 0, size: 0.05, tint: "body" }),
    ...[0, 160, 320, 480].map((at) => later(at, toss("grain", "center", "ball", 14, 2.4, 0.06, { lasts: 600, pull: 9, tint: "dark" }))),
    puff("mist", "center", 1.4, 2000, 500, { at: 500, swirl: 1.2, strength: 0.7 }),
    limb("horse", "spirit", "center", 2.4, 3600, { at: 700, opensMs: 900, glow: 0.6 }),
    later(900, lightUp("center", 2.6, 6, 1200)),
    leave("dust", "center", 1.6, 2600, 500),
  ]),
  "galders-speedy-courier": arrive(paint("#fff2d8", "#c99a5a", "#7a4fd0", "#241638"), [["weave-hum", 0], ["door-close", 2400]], [
    summon("imp", "hide", "center", 0.65, 3200, { ahead: 0.6, aside: 0.4, opensMs: 600, glow: 0.3 }),
    prop("parcel", "paper", "center", "ground", 0.62, 2100, { at: 400, lift: 0.35, motion: "hang", opensMs: 350, tint: "body", trim: "dark" }),
    prop("page", "glass", "center", "ground", 0.8, 1300, { at: 1200, count: 4, radius: 0.48, turns: 0.45, lift: 0.2, motion: "close", opensMs: 700, tint: "edge", trim: "core", glow: 0.6 }),
    prop("page", "glass", "center", "ground", 0.62, 900, { at: 1900, count: 4, radius: 0.16, turns: -0.9, lift: 0.34, motion: "close", opensMs: 450, ends: "break", tint: "edge", trim: "core", glow: 0.9 }),
    later(2500, burst("center", "ball", 50, 2.4, { lasts: 700, pull: 0, size: 0.035, tint: "core" })),
    later(2500, leave("dust", "center", 0.8, 1400, 250)),
    later(2500, lightUp("center", 2.4, 4, 300)),
  ]),
  "giant-insect": arrive(paint("#ead9a0", "#a37f3c", "#9a9440", "#1a130a"), [["step-gravel", 0], ["wound-thud", 900]], [
    leave("slick", "center", 1.7, 2600, 900), puff("murk", "center", 1.2, 900, 400, { swirl: 0.6, strength: 0.5 }), lightUp("center", 1.8, 5, 1600),
    toss("grain", "center", "rise", 60, 2.6, 0.06, { lasts: 1100, pull: 7, tint: "dark" }),
    summon("spider", "hide", "center", 1.5, 4500, { at: 300, opensMs: 1150, turn: 0.4, glow: 0.2 }),
    toss("shard", "center", "inward", 44, 2, 0.13, { at: 700, tint: "edge", lasts: 900, pull: 0 }),
    toss("grain", "center", "ball", 44, 4, 0.07, { at: 1500, lasts: 900, pull: 9, tint: "dark" }), later(1450, leave("cracks", "center", 1.8, 3400, 160)), later(1450, leave("dust", "center", 2, 3000, 300)),
  ]),
  "guardian-of-faith": arrive(paint("#fffbe6", "#ffcf4f", "#c88a1a", "#4a3a14"), [["shield-block", 300], ["radiant-hit", 0]], [
    puff("pillar", "center", 0.9, 1400, 200, { at: -200, swirl: 0, strength: 0.5 }),
    double("ghost", "center", "loom", [0, 0, 0], 4400, { at: 200, pose: "still", size: 1.45, opensMs: 900, glow: 0.9 }),
    limb("sword", "spirit", "center", 1.9, 4100, { at: 500, opensMs: 600, ahead: 0.75, glow: 0.8 }),
    toss("grain", "center", "ball", 40, 3.6, 0.05, { at: 950, lasts: 900, pull: 9, tint: "dark" }), later(950, leave("cracks", "center", 1.5, 3600, 140)),
    burst("center", "rise", 50, 1.4, { at: 900, lasts: 2400, pull: -0.4, tint: "core" }), leave("light", "center", 1.7, 4600, 500), lightUp("center", 2.6, 6, 1200), later(950, lightUp("center", 2.2, 5, 500)),
  ]),
  "infernal-calling": arrive(paint("#ffe0a0", "#ff5a14", "#a81408", "#2a0d08"), [["fire-burst", 200], ["weave-cut", 1600], ["heavy-thump", 1700]], [
    prop("chain", "metal", "center", "ground", 0.74, 3600, { count: 12, radius: 1.3, points: "along", motion: "spread", opensMs: 1600, lift: 0.04, ends: "break", tint: "body", trim: "core", glow: 0.9 }),
    { kind: "crack", from: "impact", at: 700, lasts: 3600, course: "outward", ways: 5, meters: 1.6, width: 0.45, ember: 1.6 },
    puff("fire", "center", 0.6, 2200, 900, { at: 900, swirl: 1.4, strength: 0.55 }),
    summon("imp", "hide", "center", 1.8, 3000, { at: 1600, opensMs: 900, glow: 0.4 }),
    later(1700, toss("grain", "center", "ball", 40, 4, 0.05, { lasts: 900, pull: 7, tint: "body" })),
    leave("scorch", "center", 1.7, 4200, 900), later(1700, lightUp("center", 2.6, 6, 1600)),
  ]),
  "mordenkainens-faithful-hound": arrive(paint("#fff6e0", "#d8b888", "#9a7a50", "#4a3a28"), [["step-gravel", 0], ["step-gravel", 350], ["step-gravel", 700], ["step-gravel", 1050]], [
    ...[0, 350, 700, 1050].map((at) => later(at, toss("grain", "center", "ball", 22, 1.8, 0.055, { tint: "body", lasts: 700, pull: 8 }))),
    leave("dust", "center", 1.8, 4400, 900),
    puff("mist", "center", 1.2, 2200, 500, { swirl: 0.3, strength: 0.4 }),
    summon("wolf", "smoke", "center", 1.15, 4000, { at: 900, turn: -0.9, opensMs: 1700, glow: 0.35 }),
    later(2600, lightUp("center", 1.4, 3, 900)),
  ]),
  "raise-dead": present("touch", paint("#fffdf2", "#bfe8d8", "#e8a0a8", "#2a3a38"), [
    react("vanish", 1, 3900),
    double("solid", "targets", "rise", [0, 0.85, 0], 3900, { opensMs: 3100, glow: 0 }),
    circle("sigil", "targets", 1.15, 0, 2, 4200),
    puff("shaft", "targets", 1.2, 3600, 420, { tall: 6, strength: 0.9, swirl: 0 }),
    leave("light", "targets", 2.4, 4200, 500),
    double("ghost", "targets", "join", [0, 0, 1.7], 1600, { at: 200, spirit: "soul", opensMs: 1300, glow: 1 }),
    later(1500, burst("targets", "inward", 44, 1.6, { lasts: 700, pull: 0, size: 0.028, tint: "core" })),
    burst("targets", "rise", 40, 0.9, { at: 1600, lasts: 1900, pull: -0.6, size: 0.03, tint: "edge" }),
    later(1500, lightUp("targets", 2.2, 4, 1600)),
    react("flinch", 0.6, 320, { at: 3900 }),
    breath("targets", "out", 0.9, 1100, { at: 3900, glow: 0.6 }),
  ], [say("ice-settle", "targets", 0.35), say("heal-breath", "targets", 0.7, { at: 1500 })]),
  "summon-aberration": arrive(paint("#e6f0c0", "#7f9a5a", "#5a4a5e", "#120c14"), [["weave-cut", 0], ["psychic-hit", 700], ["wound-thud", 1300]], [
    rift("slit", "void", "center", 1.3, 2.6, 3400, { turn: 0.5, opensMs: 600, glow: 0.7 }), leave("cracks", "center", 1.9, 4600, 300),
    limb("tentacles", "hide", "center", 1.3, 4300, { at: 350, opensMs: 900, aside: 0.3 }), summon("beholder", "hide", "center", 1.35, 4600, { at: 650, rise: 0.75, opensMs: 1200, aside: -0.25, ahead: 0.35, glow: 0.4 }),
    toss("shard", "center", "fan", 30, 3, 0.12, { tint: "dark", lasts: 1100, pull: 3 }), puff("murk", "center", 1.3, 2600, 500, { at: 150, swirl: -1.6, strength: 0.35 }), leave("slick", "center", 1.5, 4600, 700),
    toss("grain", "center", "ball", 40, 2.6, 0.05, { at: 1700, lasts: 1100, pull: 7, tint: "edge" }), later(1650, lightUp("center", 1.8, 5, 500)),
  ]),
  "summon-celestial": arrive(paint("#ffffff", "#f4e4b8", "#c8a45a", "#5a4a2c"), [["radiant-hit", 0], ["heal-breath", 1100]], [
    puff("shaft", "center", 1.2, 4800, 420, { tall: 6, lean: 0.9, strength: 0.9, swirl: 0 }),
    leave("light", "center", 2, 4800, 500),
    limb("wings", "hide", "center", 3.2, 4200, { at: 700, rise: 1.15, ahead: -0.4, turn: 0, opensMs: 900, glow: 0.55 }),
    limb("envoy", "hide", "center", 2.7, 4600, { at: 400, opensMs: 1700, turn: 0, glow: 0.5 }),
    toss("feather", "center", "fan", 30, 2, 0.14, { at: 1800, tint: "core", pull: 1.4 }),
    later(300, lightUp("center", 3, 7, 4200)),
  ]),
  "summon-construct": arrive(paint("#ffb45a", "#8f8779", "#59626b", "#26231f"), [["step-stone", 0], ["shield-block", 700], ["heavy-thump", 1650], ["heavy-thump", 2820]], [
    toss("shard", "center", "inward", 40, 2.4, 0.16, { tint: "body", lasts: 1100, pull: 0 }), toss("shard", "center", "inward", 24, 2.4, 0.13, { at: 250, tint: "edge", lasts: 1100, pull: 0 }),
    limb("golem", "plates", "center", 2.35, 5000, { at: 200, opensMs: 1500, turn: -0.3, glow: 0.8 }),
    ...[1650, 2820].flatMap((at) => [later(at, leave("dust", "center", 1.8, 2600, 260)), toss("grain", "center", "ball", 40, 3.6, 0.08, { at, lasts: 900, pull: 10, tint: "dark" })]), later(2820, leave("cracks", "center", 1.6, 2400, 140)),
  ]),
  "summon-delerium-elemental": arrive(paint("#ecd4f4", "#9c48a8", "#4c2470", "#1a0c22"), [["frost-gather", 0], ["ice-settle", 1200], ["force-hit", 1300]], [
    { kind: "crack", from: "impact", at: 0, lasts: 4400, course: "outward", ways: 4, meters: 1.5, width: 0.5, ember: 1.2 },
    toss("grain", "center", "inward", 60, 2.4, 0.07, { tint: "dark", lasts: 1100, pull: 0 }),
    ...DELERIUM_CRYSTALS.map(growCrystal),
    later(900, lightUp("center", 2.4, 5, 2600)),
  ]),
  "summon-draconic-spirit": arrive(paint("#f0e6cc", "#8f9a98", "#c8b48c", "#22282a"), [["veil-fall", 0], ["spirits-rise", 450], ["thunder-hit", 1500]], [
    leave("ring", "center", 1.8, 2400, 900),
    puff("mist", "center", 1.7, 2100, 700, { swirl: 5, strength: 0.8 }),
    toss("grain", "center", "swirl", 70, 2.2, 0.05, { lasts: 1700, pull: -0.6, tint: "body" }),
    summon("drake", "smoke", "center", 1.45, 4800, { at: 250, rise: 0.3, opensMs: 1300 }),
    later(1550, toss("grain", "center", "ball", 40, 4, 0.05, { lasts: 1000, pull: 6, tint: "edge" })),
    later(1550, lightUp("center", 1.8, 6, 500)),
    later(1500, leave("blown", "center", 2.2, 3400, 300)),
  ]),
  "summon-dragon": arrive(paint("#ffe0a0", "#a8432a", "#5e1f16", "#200b07"), [["blade-swing", 0], ["step-metal", 300], ["thunder-hit", 1400], ["fire-burst", 2100]], [
    toss("shard", "center", "swirl", 80, 2.4, 0.15, { tint: "body", lasts: 1500, pull: -0.5 }), toss("shard", "center", "inward", 50, 2.4, 0.13, { at: 250, tint: "edge", lasts: 1100, pull: 0 }),
    summon("drake", "hide", "center", 1.5, 5000, { at: 200, opensMs: 1250, turn: 0.5, glow: 0.4 }),
    later(1400, leave("cracks", "center", 2, 3800, 160)), later(1400, leave("dust", "center", 2.4, 3200, 300)), later(1400, lightUp("center", 3, 7, 500)), toss("grain", "center", "ball", 50, 5, 0.09, { at: 1400, lasts: 1000, pull: 11, tint: "dark" }),
    puff("fire", "center", 1.3, 1300, 260, { at: 2100, swirl: 0.8, strength: 0.7 }), burst("center", "rise", 60, 3.4, { at: 2100, lasts: 1500, pull: -1, size: 0.035, tint: "core" }), later(2100, leave("scorch", "center", 2, 3400, 300)),
  ]),
  "summon-elemental": arrive(paint("#fff0b8", "#ff8c1f", "#d8400c", "#4a2c1a"), [["fire-gather", 0], ["fire-embers", 700], ["fire-burst", 1500]], [
    puff("fire", "center", 0.9, 1500, 300, { swirl: 1, strength: 0.7 }), leave("scorch", "center", 1.7, 5200, 500), toss("shard", "center", "inward", 36, 2.2, 0.1, { lasts: 1100, pull: 0, tint: "dark" }),
    limb("flame", "fire", "center", 2.5, 5000, { at: 200, opensMs: 1200, turn: 0.3, glow: 0.9 }), burst("center", "rise", 50, 2.6, { at: 1200, lasts: 1900, pull: -1, size: 0.03, tint: "body" }), burst("center", "rise", 40, 2.2, { at: 2600, lasts: 1900, pull: -1, size: 0.03, tint: "body" }),
    lightUp("center", 2.4, 6, 1800), later(1600, lightUp("center", 2, 6, 3000)),
  ]),
  "summon-greater-demon": arrive(paint("#ff6a24", "#6a2c1a", "#5a2414", "#0e0808"), [["heavy-thump", 0], ["thunder-hit", 800], ["body-fall", 1500]], [
    leave("scorch", "center", 2.6, 4800, 500),
    puff("fire", "center", 1.3, 1900, 300, { at: 500, swirl: 1.4, strength: 0.9 }),
    lick("bright", "center", 60, 0.55, 1.2, 2600, { at: 300 }),
    { kind: "crack", from: "impact", at: 0, lasts: 4800, course: "outward", ways: 2, meters: 1.4, width: 0.4, ember: 1.4 },
    { kind: "crack", from: "impact", at: 700, lasts: 4100, course: "outward", ways: 4, meters: 2.2, width: 0.8, ember: 1.8 },
    summon("ogre", "stone", "center", 2.6, 4800, { at: 900, opensMs: 1800, glow: 0.9 }),
    puff("murk", "center", 1.5, 2200, 700, { at: 500, swirl: 0.3, strength: 0.6 }),
    later(800, toss("grain", "center", "ball", 50, 4.5, 0.13, { tint: "dark", lasts: 1200, pull: 12 })),
    later(300, lightUp("center", 2.8, 6, 3800)),
  ]),
  // needs form: tail
  "summon-the-thing-with-the-writhing-tail": arrive(paint("#d8fff0", "#4a8a78", "#4a2a52", "#0c1618"), [["blade-swing", 0], ["step-puddle", 250], ["mock-sting", 1900]], [
    summon("snake", "hide", "center", 1.3, 4400, { aside: 0.7, opensMs: 800, glow: 0.1 }),
    toss("grain", "center", "swirl", 40, 3, 0.05, { tint: "edge", lasts: 1600, pull: 1 }),
    limb("tentacles", "hide", "center", 1.6, 3200, { at: 1400, opensMs: 1400, glow: 0.1 }),
    later(1400, puff("murk", "center", 1, 1600, 400, { swirl: 1.8, strength: 0.55 })),
    leave("slick", "center", 1.7, 4600, 700),
  ]),
};
