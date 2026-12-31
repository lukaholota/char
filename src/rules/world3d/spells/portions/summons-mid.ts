import type { EffectPalette, EffectPresentation, EffectStep, FigureStep } from "../effect-steps";
import { burst, circle, figure, gather, leave, lightUp, paint, present, puff, say, summon, toss, drape, double, grow, limb, lick, rift, thread } from "../presentation-parts";

const arrive = (palette: EffectPalette, sounds: readonly (readonly [name: string, at: number])[], steps: readonly EffectStep[]) =>
  present("summon", palette, [gather(0.18, 18), ...steps], sounds.map(([name, at]) => say(name, "center", 0.65, { at })));
const showGlyph = (form: FigureStep["form"], size: number, lasts: number, more: Partial<FigureStep> = {}) => figure(form, "center", size, lasts, more);
const later = <Step extends EffectStep>(at: number, step: Step): Step => ({ ...step, at });

const liftObject = (form: FigureStep["form"], side: number, ahead: number, at: number): EffectStep[] => [
  showGlyph(form, 0.8, 1500, { at, stands: "floor", shift: [side + 0.3, ahead + 0.4], tint: "edge" }),
  showGlyph(form, 0.8, 2200, { at: at + 450, stands: "floor", shift: [side, ahead], motion: "swing", tint: "core" }),
];
const stampPaw = (side: number, ahead: number, at: number) => showGlyph("paw", 0.55, 2600 - at / 2, { at, stands: "ground", motion: "drop", shift: [side, ahead], tint: "core" });
const stampHoof = (side: number, ahead: number, at: number) => showGlyph("moon", 0.5, 2200, { at, stands: "ground", motion: "drop", shift: [side, ahead] });
const raiseSkull = (side: number, ahead: number) => showGlyph("skull", 0.5, 2700, { stands: "floor", shift: [side, ahead], tint: "core" });
const linkShackle = (side: number, ahead: number) => showGlyph("chain", 0.65, 2700, { at: 250, stands: "floor", motion: "shatter", shift: [side, ahead] });

export const SUMMONS_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "animate-objects": arrive(paint("#fff0d0", "#e2a24c", "#6a3fb0", "#141020"), [["step-wood", 0], ["arcane-gather", 450], ["step-metal", 800]], [
    ...liftObject("cup", -1.9, 0, 0), ...liftObject("hammer", 0, -1.3, 250), ...liftObject("book", 1.9, 0, 500),
    leave("dust", "center", 1.4, 2600, 500),
  ]),
  "awaken": present("touch", paint("#ffe9a0", "#e0a63a", "#4f7a2c", "#1d2a12"), [
    gather(0.14, 12),
    ...([[-0.7, 0, 0.45], [0.75, 0.2, 0.36], [0.1, 1, 0.3]] as const).map(([side, ahead, size], index) => figure("eye", "targets", size, 2500, { at: index * 350, shift: [side, ahead] })),
    ...([[-0.9, -0.3], [-0.2, 0.6], [0.8, -0.2], [0.55, 0.9]] as const).map((shift, index) => figure("star", "targets", 0.17, 2600, { at: index * 120, stands: "chest", shift, tint: "core" })),
    leave("roots", "targets", 1.2, 2800, 700), toss("leaf", "targets", "swirl", 24, 1, 0.08, { tint: "edge" }),
  ], [say("step-grass", "targets", 0.65), say("weave-hum", "targets", 0.4, { at: 450 })]),
  "conjure-elemental": arrive(paint("#ffb860", "#ff5a0a", "#1f7fe8", "#5a3a18"), [["spirits-rise", 0], ["fire-gather", 200], ["mist-out", 500]], [
    { kind: "vortex", from: "impact", at: 0, lasts: 2400, place: "center", turn: 1 },
    toss("shard", "center", "swirl", 34, 2.8, 0.26, { tint: "body", lasts: 2400, pull: -0.2 }),
    toss("petal", "center", "swirl", 34, -2, 0.26, { tint: "edge", lasts: 2400, pull: -0.4 }),
    toss("grain", "center", "swirl", 30, 2.2, 0.18, { tint: "dark", lasts: 2400, pull: 0 }),
    leave("ring", "center", 1.3, 2600, 700), circle("sigil", "center", 0.6, 0, 1, 2600), circle("wrap", "center", 0.75, 0, 3, 2600),
  ]),
  "conjure-minor-elementals": arrive(paint("#fff0b0", "#ff8a2a", "#3fb0e8", "#7a5a34"), [["spark-gather", 0], ["step-gravel", 300], ["step-puddle", 650]], [
    ...([[-1.5, -0.9], [-0.5, -0.1], [0.5, -0.7], [1.5, 0.1]] as const).map((shift, index) => showGlyph("footprints", 0.5, 2700 - index * 200, { at: index * 220, stands: "ground", shift, tint: "core" })),
    showGlyph("flame", 0.65, 2400, { at: 150, stands: "floor", shift: [-1.1, 0.6], motion: "swing", tint: "body" }),
    showGlyph("drop", 0.6, 2400, { at: 370, stands: "floor", shift: [0, -1.1], motion: "drop", tint: "edge" }),
    showGlyph("gem", 0.6, 2400, { at: 590, stands: "floor", shift: [1.1, 0.8], motion: "swing", tint: "core" }),
    burst("center", "fan", 40, 2.4, { at: 200, lasts: 1500, pull: 3, size: 0.04 }),
    burst("center", "fan", 30, 1.8, { at: 500, lasts: 1500, pull: 3, size: 0.04, tint: "edge" }),
  ]),
  "conjure-woodland-beings": arrive(paint("#e4e6b8", "#87a052", "#7d9a58", "#33472a"), [["step-grass", 0], ["spirits-rise", 300], ["veil-fall", 800]], [
    toss("leaf", "center", "swirl", 90, 2.4, 0.13, { tint: "body", lasts: 2900, pull: 0 }),
    toss("leaf", "center", "swirl", 60, -1.6, 0.11, { tint: "core", lasts: 3200, pull: -0.2 }),
    double("shadow", "center", "split", [1.6, 0.3, 0], 3900, { at: 350, count: 4, size: 0.8, opensMs: 1300, glow: 0.6 }),
    grow("shoot", "center", 22, 0.75, 1.9, 4300, { sown: "ring", opensMs: 1100, glow: 0.35 }), grow("flower", "center", 10, 0.4, 1.5, 4100, { at: 500, sown: "patch", opensMs: 1000, glow: 0.5 }),
    puff("mist", "center", 1.7, 3200, 700, { swirl: 1.6, strength: 0.4 }), lightUp("center", 1.6, 5, 1600), leave("roots", "center", 2, 4200, 800),
  ]),
  "danse-macabre": arrive(paint("#f2ffe0", "#8fd0a0", "#3a6a58", "#07120e"), [["necrotic-hit", 0], ["heavy-thump", 0], ["heavy-thump", 600]], [
    raiseSkull(-1.6, -0.3), raiseSkull(-0.8, 0.5), raiseSkull(0, -0.5), raiseSkull(0.8, 0.5), raiseSkull(1.6, -0.3),
    showGlyph("bones", 0.9, 2700),
    puff("murk", "center", 1.8, 2400, 500, { swirl: 0.2, strength: 0.45 }), leave("pool", "center", 1.8, 3000, 600),
  ]),
  "find-greater-steed": arrive(paint("#ffffff", "#ffe6a8", "#8fb8e8", "#3a3a52"), [["step-stone", 0], ["step-stone", 140], ["step-stone", 280], ["radiant-hit", 500]], [
    stampHoof(-2, -0.8, 0), stampHoof(-1.3, -0.2, 130), stampHoof(-0.8, -0.6, 260), stampHoof(-0.2, 0, 390),
    puff("mist", "center", 1.3, 2400, 500, { at: 450, swirl: 1.2, strength: 0.85 }),
    burst("center", "rise", 60, 4, { at: 500, lasts: 1500, pull: -1.6, tint: "core" }),
    leave("dust", "center", 1.6, 2000, 500),
  ]),
  "galders-speedy-courier": arrive(paint("#fff2d8", "#c99a5a", "#7a4fd0", "#241638"), [["weave-hum", 0], ["door-close", 500]], [
    showGlyph("box", 0.6, 2700, { tint: "core" }),
    showGlyph("bird", 0.6, 2500, { at: 300, stands: "overhead", motion: "drop", tint: "core" }),
    toss("card", "center", "inward", 34, 2.4, 0.17, { tint: "body", lasts: 1100, pull: 0 }),
    later(250, circle("sigil", "center", 0.75, 4, 3, 2200)),
    later(600, circle("wrap", "center", 0.6, 4, 2, 1700)),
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
  "infernal-calling": arrive(paint("#ffe0a0", "#ff5a14", "#a81408", "#2a0d08"), [["fire-burst", 200], ["weave-cut", 1100], ["heavy-thump", 1200]], [
    linkShackle(-1.2, 0), linkShackle(1.2, 0), linkShackle(0, 1.2), linkShackle(0, -1.2),
    { ...circle("sigil", "center", 1.2, 0, 3, 2800), breaksAt: 0.45 },
    puff("fire", "center", 1, 1600, 900, { at: 500, swirl: 1.4, strength: 0.8 }),
    burst("center", "rise", 50, 2.4, { at: 900, lasts: 1500, pull: -1 }),
    leave("scorch", "center", 1.7, 4200, 900), lightUp("center", 2.6, 6, 1600),
  ]),
  "mordenkainens-faithful-hound": arrive(paint("#fff6e0", "#d8b888", "#9a7a50", "#4a3a28"), [["step-gravel", 0], ["step-gravel", 350], ["step-gravel", 700], ["step-gravel", 1050]], [
    stampPaw(-1.3, -0.7, 0), stampPaw(-0.55, 0.1, 350), stampPaw(0.2, -0.5, 700), stampPaw(0.95, 0.3, 1050),
    leave("dust", "center", 2, 3400, 600),
    puff("mist", "center", 1.2, 2200, 500, { swirl: 0.3, strength: 0.35 }),
    toss("grain", "center", "ball", 30, 2, 0.05, { tint: "body", lasts: 900, pull: 5 }),
  ]),
  "raise-dead": present("touch", paint("#fffdf2", "#bfe8d8", "#e8a0a8", "#2a3a38"), [
    gather(0.14, 14),
    drape("cloth", "upright", "targets", 0.14, 3.4, 2800, { motion: "rise", opacity: 0.75, tint: "core", trim: "core" }),
    later(900, figure("heart", "targets", 0.6, 1800, { tint: "edge" })),
    burst("targets", "rise", 30, 1.6, { lasts: 1600, pull: -1, size: 0.022, tint: "core" }),
    puff("glow", "targets", 0.8, 1400, 500, { at: 900, strength: 0.35 }), leave("light", "targets", 1, 2600, 600),
  ], [say("ice-settle", "targets", 0.35), say("heal-breath", "targets", 0.7, { at: 900 })]),
  "summon-aberration": arrive(paint("#e6f0c0", "#7f9a5a", "#5a4a5e", "#120c14"), [["weave-cut", 0], ["psychic-hit", 700], ["wound-thud", 1300]], [
    rift("slit", "void", "center", 1.3, 2.6, 3400, { turn: 0.5, opensMs: 600, glow: 0.7 }), leave("cracks", "center", 1.9, 4600, 300),
    limb("tentacles", "hide", "center", 1.3, 4300, { at: 350, opensMs: 900, aside: 0.3 }), summon("beholder", "hide", "center", 1.35, 4600, { at: 650, rise: 0.75, opensMs: 1200, aside: -0.25, ahead: 0.35, glow: 0.4 }),
    toss("shard", "center", "fan", 30, 3, 0.12, { tint: "dark", lasts: 1100, pull: 3 }), puff("murk", "center", 1.3, 2600, 500, { at: 150, swirl: -1.6, strength: 0.35 }), leave("slick", "center", 1.5, 4600, 700),
    toss("grain", "center", "ball", 40, 2.6, 0.05, { at: 1700, lasts: 1100, pull: 7, tint: "edge" }), later(1650, lightUp("center", 1.8, 5, 500)),
  ]),
  "summon-celestial": arrive(paint("#ffffff", "#fff0b0", "#f0b83a", "#6a5a34"), [["radiant-hit", 0], ["heal-breath", 400]], [
    showGlyph("wings", 2.1, 2600),
    puff("glow", "center", 1.3, 2200, 500, { swirl: 0.3, strength: 0.45 }),
    showGlyph("halo", 0.6, 2400, { at: 350 }),
    toss("feather", "center", "fan", 30, 2.4, 0.13, { at: 400, tint: "core", pull: 1.4 }),
    leave("light", "center", 1.7, 2800, 500), lightUp("center", 3, 7, 1400),
  ]),
  "summon-construct": arrive(paint("#fff0c0", "#9c8a70", "#6a7a8a", "#2a241c"), [["step-stone", 0], ["shield-block", 700], ["heavy-thump", 1500]], [
    puff("glow", "center", 0.5, 2000, 300, { swirl: 0, strength: 1 }), thread("rings", "center", 3, 0.03, 3000, { radius: 0.9, motion: "tighten", opensMs: 1400, glow: 0.8 }),
    toss("shard", "center", "inward", 50, 2, 0.18, { tint: "body", lasts: 1300, pull: 0 }), toss("shard", "center", "swirl", 40, 2, 0.14, { tint: "dark", lasts: 1500, pull: 0 }),
    summon("ogre", "stone", "center", 2.2, 4800, { at: 250, opensMs: 1300, turn: -0.4, glow: 0.8 }),
    later(1500, lightUp("center", 2.6, 5, 600)), later(1500, leave("cracks", "center", 1.8, 3600, 140)), later(1500, leave("dust", "center", 2, 3200, 300)), toss("grain", "center", "ball", 50, 4.2, 0.09, { at: 1500, lasts: 1000, pull: 10, tint: "dark" }),
  ]),
  "summon-delerium-elemental": arrive(paint("#ffe0ff", "#e05ae8", "#6a22b8", "#1c0830"), [["frost-gather", 0], ["ice-settle", 600], ["force-hit", 700]], [
    showGlyph("gem", 0.9, 2800, { stands: "floor", tint: "body" }),
    showGlyph("gem", 0.55, 2500, { at: 300, stands: "floor", shift: [-1, -0.2], tint: "edge" }),
    showGlyph("gem", 0.45, 2400, { at: 500, stands: "floor", shift: [0.95, 0.3], tint: "core" }),
    toss("shard", "center", "rise", 36, 1.1, 0.13, { at: 200, tint: "body", lasts: 2200, pull: -0.3 }),
    leave("cracks", "center", 2, 3600, 900),
    puff("glow", "center", 1.3, 2400, 800, { strength: 0.5 }),
    burst("center", "rise", 40, 1.2, { at: 500, lasts: 1800, pull: -0.5, size: 0.035, tint: "core" }),
    lightUp("center", 2.4, 6, 1600),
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
    puff("fire", "center", 1.1, 4600, 900, { swirl: 2.6, strength: 0.8 }),
    summon("ogre", "smoke", "center", 2.3, 4700, { at: 350, opensMs: 1300, turn: 0.4, glow: 0.8 }), lick("bright", "center", 24, 0.6, 0.3, 4600, { at: 200 }), burst("center", "swirl", 70, 3.4, { lasts: 2300, pull: -1, size: 0.035, tint: "body" }),
    burst("center", "rise", 70, 3, { at: 1500, lasts: 1700, pull: -1, size: 0.035, tint: "core" }), toss("grain", "center", "rise", 40, 3, 0.06, { at: 300, lasts: 1500, pull: 5, tint: "dark" }),
    lightUp("center", 2.4, 6, 1800), later(1600, lightUp("center", 3, 7, 900)), leave("scorch", "center", 1.7, 5200, 900),
  ]),
  "summon-greater-demon": arrive(paint("#ffb0a0", "#c81a22", "#5a0810", "#140406"), [["heavy-thump", 0], ["thunder-hit", 150], ["body-fall", 700]], [
    leave("cracks", "center", 1.4, 4200, 250), later(500, leave("cracks", "center", 2.8, 3600, 600)),
    puff("murk", "center", 1.5, 2200, 700, { at: 300, swirl: 0.3, strength: 0.6 }),
    toss("grain", "center", "ball", 50, 4.5, 0.13, { tint: "dark", lasts: 1200, pull: 12 }),
    showGlyph("horns", 1.1, 2400, { at: 500, stands: "floor", tint: "body" }),
    lightUp("center", 2.2, 6, 1200),
  ]),
  "summon-the-thing-with-the-writhing-tail": arrive(paint("#d8fff0", "#38c0a0", "#6a2a78", "#0c1618"), [["blade-swing", 0], ["step-puddle", 250], ["mock-sting", 900]], [
    showGlyph("serpent", 1.7, 2900, { stands: "ground", motion: "turn", tint: "body" }),
    showGlyph("spiral", 1.2, 2200, { at: 500, stands: "ground", motion: "turn", tint: "edge" }),
    toss("petal", "center", "swirl", 30, 3.4, 0.09, { tint: "edge", lasts: 1600, pull: 0 }),
    later(1100, puff("murk", "center", 1, 1400, 400, { swirl: 1.8, strength: 0.55 })),
    later(1100, leave("slick", "center", 1.5, 2600, 500)),
  ]),
};
