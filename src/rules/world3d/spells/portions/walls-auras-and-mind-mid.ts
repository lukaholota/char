import type { EffectPalette, EffectPresentation, EffectSound, EffectStep, SlashStep } from "../effect-steps";
import { rift, FLAME, FROST, RADIANT, build, buildZone, burst, circle, enchant, fly, gather, grow, leave, lightUp, paint, present, overgrow, prop, puff, say, toss, drape, pour, plate, lick, react, thread, wind, double } from "../presentation-parts";

const PANE = paint("#ffffff", "#cfe8ff", "#7fa8e0", "#1c2a44");
const SLATE = paint("#efe6d4", "#a89a86", "#6e6254", "#2c261f");
const SHELL = paint("#d8f5d0", "#6fa86e", "#365c40", "#15241a");
const DEW = paint("#ffffff", "#bfeaff", "#6fb0d8", "#10202a");
const GREYED = paint("#ff86e0", "#a3a3b4", "#5fe0ff", "#4a4a56");
const MIASMA = paint("#e6f7ae", "#8fb84a", "#476a2a", "#26331a");
const RAMPART = paint("#ffe9a8", "#9aa6b8", "#d8a63a", "#2a2416");
const REGAL = paint("#fff0b8", "#e0b04a", "#9a7420", "#2e2208");
const STEELRAIN = paint("#ffffff", "#c9d8ea", "#6f86a8", "#232c3c");
const BONE = paint("#fbf4e0", "#cdbf9f", "#4a3c38", "#14100e");
const DELERIUM = paint("#f6e8ff", "#d05bff", "#4fd878", "#1c0a2a");
const ABYSS = paint("#d7ccff", "#6a58c8", "#2e2468", "#0a0718");
const THRALL = paint("#ffe0f6", "#c848e0", "#7a2a90", "#24082a");
const VITRIOL = paint("#f4ffc0", "#5c8212", "#2c400c", "#141e06");
const SEAL = paint("#fff1c2", "#ffb040", "#6a7bff", "#141a38");
const BOND = paint("#ffffff", "#d6dee8", "#9aa8bc", "#2a3240");
const GLAMOUR = paint("#fff2d8", "#2f6a7a", "#c9a25a", "#142830");
const CLOCK = paint("#fbf6e6", "#dcd2b4", "#a6a49c", "#5e5c56");
const PHANTOM = paint("#f6eedc", "#b8a888", "#8a7c66", "#2c2620");
const SLIP = paint("#b8e4e4", "#245a66", "#123038", "#04090c");

const radiate = (palette: EffectPalette, sound: string, steps: readonly EffectStep[]) => present("aura", palette, [gather(0.16, 14), ...steps], [say(sound, "center", 0.65)]);
const erupt = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present("burst", palette, [gather(0.18, 16), ...steps], sounds);
/// Ланка через одну лежить пласко й стоїть: так ряд кілець читається ланцюгом.
const linkChain = (turn: number, at: number): EffectStep[] => Array.from({ length: 11 }, (_, link) =>
  prop("ring", "metal", "targets", "ground", 0.34, 3600 - at - link * 45, { at: at + link * 45, radius: 1.6 - link * 0.12, lift: link * link * 0.009, turn, points: link % 2 ? "up" : "along", motion: "open", opensMs: 200, tint: "core", trim: "body", glow: 0.3 }));
const strikeAt = (form: SlashStep["form"], at: number, size: number, lasts: number): SlashStep => ({ kind: "slash", from: "impact", at, lasts, form, size });

export const WALLS_AURAS_AND_MIND_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "wall-of-fire": present("zone", FLAME, [
    gather(0.16, 14),
    leave("scorch", "center", 2.6, 5400, 500),
    lick("bright", "center", 24, 2.4, 0.25, 5200, { at: 300, row: { shape: "line", meters: 6 } }),
    burst("center", "rise", 80, 4, { at: 450, lasts: 2400, pull: -1, size: 0.045, tint: "core" }),
    { ...lightUp("center", 2.2, 7, 3600), at: 400 },
    { ...lightUp("targets", 1.4, 6, 3200), at: 700 },
  ], [say("fire-burst", "center", 0.6), say("fire-embers", "center", 0.6, { at: 600 })], 240),
  "wall-of-force": buildZone(PANE, "shield-glass", [
    drape("glass", "upright", "center", 5, 2.6, 4600, { turn: 0.45, opacity: 0.05, tint: "core", trim: "dark" }),
    puff("mist", "center", 1.4, 4400, 900, { strength: 0.06, swirl: 0 }),
    lightUp("center", 1.2, 5, 600),
  ]),
  "wall-of-light": present("zone", RADIANT, [
    gather(0.16, 14),
    { kind: "slash", from: "start", at: 0, lasts: 1300, form: "shaft", size: 1.2 },
    { kind: "slash", from: "start", at: 120, lasts: 1400, form: "shaft", size: 2.4 },
    drape("weave", "upright", "center", 6, 3, 4200, { motion: "rise", opacity: 0.85, trim: "core" }),
    puff("pillar", "center", 1.3, 3400, 240, { from: "start", strength: 0.35, swirl: 0 }),
    burst("center", "rise", 70, 2.2, { at: 400, lasts: 2600, pull: -0.5, size: 0.05, tint: "core" }),
    leave("light", "center", 2.6, 4200, 600),
    lightUp("center", 3, 8, 900),
  ], [say("weave-hum", "center", 0.6), say("spell-pass", "center", 0.5, { at: 500 })], 240),
  "wall-of-stone": buildZone(SLATE, "heavy-thump", [
    build("wall", "center", 5.6, 2.1, 5200, { opensMs: 1500 }),
    toss("grain", "center", "rise", 60, 5, 0.16, { lasts: 1200, pull: 12, tint: "dark" }),
    toss("grain", "center", "rise", 50, 5, 0.14, { at: 700, lasts: 1200, pull: 12, tint: "edge" }),
    leave("cracks", "center", 2.8, 5200, 900),
    leave("dust", "center", 2.6, 5200, 700),
  ]),
  "antilife-shell": radiate(SHELL, "shield-glass", [
    puff("mist", "center", null, 4200, 900, { strength: 0.22, swirl: 0.15 }),
    toss("leaf", "center", "ball", 70, 6, 0.17, { opensMs: 1100, lasts: 2800, tint: "body" }),
    toss("petal", "center", "ball", 50, 6, 0.13, { at: 350, opensMs: 1100, lasts: 2800, tint: "core" }),
    toss("leaf", "center", "ball", 35, 6, 0.2, { at: 700, opensMs: 1100, lasts: 2600, tint: "edge" }),
    circle("wrap", "center", 0.85, 0, 3, 2200),
    leave("ring", "center", null, 1600, 1100),
  ]),
  "aura-of-life": radiate(paint("#fff6c0", "#86a04a", "#ffe9a0", "#2c4a1c"), "heal-breath", [
    ...(["source", "targets"] as const).flatMap((place) => [
      grow("shoot", place, 24, 0.55, 0.56, 4000, { at: 200, glow: 1 }),
      { ...leave("pool", place, 0.75, 3400, 1800), at: 500 },
      burst(place, "rise", 12, 0.5, { at: 1100, lasts: 2400, pull: -0.2, size: 0.014, tint: "core" }),
    ]),
    leave("light", "center", null, 3800, 1000),
  ]),
  "aura-of-purity": radiate(DEW, "mist-in", [
    circle("sigil", "center", 3.2, 0, 1, 3200),
    burst("center", "rise", 140, 5, { at: 150, lasts: 2400, pull: 9, size: 0.11, tint: "core" }),
    toss("grain", "center", "ball", 90, 8, 0.09, { at: 800, opensMs: 1500, lasts: 2600, tint: "dark" }),
    circle("crown", "source", 0.7, 0, 2, 2600),
    leave("light", "center", null, 3600, 900),
  ]),
  "circle-of-power": radiate(RAMPART, "shield-block", [
    prop("shield", "metal", "center", "ground", 1, 3800, { count: 16, radius: 2.3, turn: 0, motion: "close", opensMs: 900, tint: "body", trim: "edge" }),
    ...[0.3, 0.19, 0.12].map((size, tail) => prop("orb", "light", "center", "ground", size, 2900, { at: 900, radius: 2.45, turn: -tail * 0.13, turns: 0.5, lift: 0.75, opensMs: 300, tint: "core", trim: "edge", glow: 1 })),
    leave("light", "center", 2.6, 3000, 700),
    lightUp("center", 1.8, 7, 2600, { at: 900 }),
  ]),
  "destructive-wave": erupt(RADIANT, [say("heavy-thump", "center", 0.95), say("radiant-hit", "center", 0.75, { at: 450 })], [
    leave("cracks", "center", null, 4200, 700),
    toss("grain", "center", "ball", 50, 9, 0.11, { opensMs: 600, lasts: 1100, tint: "dark" }),
    burst("center", "ball", 130, 12, { at: 450, opensMs: 950, lasts: 1700, size: 0.08, tint: "core" }),
    { ...leave("ring", "center", null, 1300, 950), at: 450 },
    { ...lightUp("center", 3, 10, 700), at: 450 },
  ]),
  "neutralizing-field": radiate(GREYED, "weave-cut", [
    ...([[1.9, 9, 0, "core"], [1.1, 7, 0.5, "edge"]] as const).flatMap(([radius, count, turn, tint], index) => [
      prop("shard", "glass", "center", "body", 0.7, 1500 + index * 500, { count, radius, turn, tall: 1.5, opensMs: 300, tint, trim: tint, glow: 0.5 }),
      prop("shard", "stone", "center", "body", 0.7, 2500 - index * 500, { at: 1350 + index * 500, count, radius, turn, tall: 1.5, opensMs: 150, ends: "break", tint: "body", trim: "dark" }),
    ]),
    toss("grain", "center", "rise", 50, 0.6, 0.06, { at: 1500, lasts: 2200, pull: 4, tint: "body" }),
    puff("murk", "center", 2.8, 3000, 1100, { at: 900, strength: 0.25, swirl: 0.1 }),
    leave("dust", "center", 2.6, 3000, 1300),
  ]),
  "poison-wave": erupt(MIASMA, [say("acid-hit", "center", 0.8), say("mist-out", "center", 0.7)], [
    ...[1.4, 3, 4.8, 6.8, 8.9].map((radius, index): EffectStep => ({ ...circle("sigil", "center", radius, 0, 0, 800), at: index * 240 })),
    puff("mist", "center", null, 2800, 1300, { strength: 0.05, swirl: 0.3 }),
    burst("center", "ball", 130, 9, { opensMs: 1300, lasts: 2100, size: 0.11, tint: "body" }),
    leave("ring", "center", null, 2200, 1300),
  ]),
  "yolandes-regal-presence": radiate(REGAL, "psychic-hit", [
    prop("crown", "metal", "source", "brow", 0.46, 4200, { motion: "open", opensMs: 700, tint: "body", trim: "core", glow: 0.1 }),
    ...[500, 1400, 2300].flatMap((at): EffectStep[] => [
      { ...leave("ring", "source", 4.5, 1000, 850), at },
      toss("grain", "source", "ball", 60, 4, 0.07, { at, lasts: 900, pull: 9, tint: "edge" }),
      react("flinch", 1, 700, { at: at + 450 }),
    ]),
    react("shake", 1, 1900, { at: 950 }),
    toss("grain", "targets", "ball", 45, 3, 0.07, { at: 950, lasts: 900, pull: 6, tint: "core" }),
    lightUp("targets", 1.8, 4, 500, { at: 950 }),
    lightUp("source", 1.4, 6, 900),
  ]),
  "conjure-volley": present("zone", STEELRAIN, [
    gather(0.18, 16),
    toss("blade", "center", "rise", 120, 14, 0.28, { lasts: 2400, pull: 11, tint: "body" }),
    strikeAt("shaft", 250, 0.9, 900), strikeAt("shaft", 330, 1.6, 950), strikeAt("shaft", 410, 0.6, 900),
    puff("murk", "center", null, 2000, 700, { at: 500, strength: 0.04 }),
    toss("shard", "center", "rise", 60, 4, 0.16, { at: 700, lasts: 900, pull: 10, tint: "dark" }),
    { ...leave("dust", "center", null, 2800, 900), at: 500 },
  ], [say("arrow-loose", "source", 0.8, { from: "start" }), say("pierce-hit", "center", 0.8, { at: 500 })]),
  "corpse-explosion": erupt(BONE, [say("necrotic-hit", "center", 0.7), say("blunt-hit", "center", 0.9, { at: 1000 })], [
    drape("murk", "dome", "center", 1.3, 0.75, 1050, { tint: "dark", trim: "edge", opacity: 0.75 }),
    puff("murk", "center", 1.3, 1150, 250, { strength: 0.6, swirl: 1.6 }),
    toss("shard", "center", "ball", 40, 6, 0.3, { at: 1000, lasts: 900, pull: 10, tint: "dark" }),
    prop("bone", "bone", "center", "ground", 0.6, 2600, { at: 1000, count: 14, radius: 1.8, tall: 1.2, lift: 0.7, points: "out", motion: "spread", opensMs: 500, tint: "core", trim: "body", ends: "break" }),
    puff("mist", "center", 2.8, 2000, 350, { at: 1000, strength: 0.5 }),
    toss("grain", "center", "ball", 150, 7, 0.08, { at: 1000, lasts: 1900, pull: 3, tint: "core" }),
    { ...leave("dust", "center", 3, 2800, 400), at: 1000 },
    { ...lightUp("center", 2.4, 6, 350), at: 1000 },
  ]),
  "delerium-blast": erupt(DELERIUM, [say("shield-glass", "center", 0.85, { at: 1000 }), say("force-hit", "center", 0.8, { at: 1130 })], [
    { kind: "crystals", from: "impact", at: 0, lasts: 1050, opensMs: 600, amount: 9, size: 1.4, meters: 0.7, breaks: true },
    prop("shard", "glass", "center", "chest", 0.6, 1100, { at: 1000, count: 9, radius: 1.5, tall: 1.1, turn: 0.3, points: "out", motion: "spread", opensMs: 300, tint: "body", trim: "core", glow: 0.35, ends: "break" }),
    prop("shard", "glass", "center", "body", 0.75, 1200, { at: 1200, count: 8, radius: 2.3, tall: 1.6, turn: 2.2, points: "out", motion: "spread", opensMs: 300, tint: "edge", trim: "core", glow: 0.35, ends: "break" }),
    burst("center", "ball", 75, 9, { at: 1000, lasts: 900, size: 0.06, tint: "core" }),
    burst("center", "ball", 65, 11, { at: 1200, lasts: 900, size: 0.06, tint: "edge" }),
    { ...leave("cracks", "center", 2.6, 3000, 500), at: 1000 },
    { ...lightUp("center", 3.2, 9, 260), at: 1000 },
    { ...lightUp("center", 2.6, 9, 260), at: 1200 },
  ]),
  "gravity-sinkhole": erupt(ABYSS, [say("heavy-thump", "center", 0.9), say("force-hit", "center", 0.7, { at: 300 })], [
    ...[5.8, 4.2, 2.7, 1.3].map((radius, index): EffectStep => ({ ...circle("sigil", "center", radius, 0, 0, 3400 - index * 280), at: index * 280 })),
    { kind: "vortex", from: "impact", at: 0, lasts: 2800, place: "center", turn: -1 },
    toss("grain", "center", "inward", 90, 1, 0.12, { lasts: 2200, pull: 7, tint: "dark" }),
    toss("shard", "center", "inward", 45, 1, 0.24, { at: 500, lasts: 2000, pull: 9, tint: "body" }),
    puff("murk", "center", 2.4, 3200, 900, { strength: 0.7, swirl: -2 }),
    leave("cracks", "center", null, 4000, 900),
  ]),
  "ice-storm": present("zone", FROST, [
    gather(0.18, 16),
    toss("grain", "center", "rise", 80, 13, 0.16, { lasts: 2400, pull: 15, tint: "core" }),
    strikeAt("shaft", 150, 0.55, 700), strikeAt("shaft", 400, 0.8, 700),
    puff("frost", "center", null, 1800, 700, { at: 500, strength: 0.25 }),
    ...[350, 850, 1350].map((at) => burst("center", "rise", 55, 4.5, { at, lasts: 700, pull: 10, size: 0.075, tint: "core" })),
    { kind: "crystals", from: "impact", at: 300, lasts: 1500, opensMs: 900, amount: 16, size: 0.4, breaks: true },
    leave("frost", "center", null, 4400, 1000),
  ], [say("frost-blast", "center", 0.75), say("blunt-hit", "center", 0.6, { at: 600 })]),
  "vitriolic-sphere": erupt(VITRIOL, [say("shield-glass", "center", 0.85, { at: 300 }), say("acid-hit", "center", 0.9, { at: 380 })], [
    fly("arc", "orb", 0.2, 240, 16),
    pour("bubble", "center", 1, 0.45, 420, { opensMs: 120, clear: 0.9, glow: 0.5 }),
    toss("shard", "center", "ball", 45, 9, 0.22, { at: 340, lasts: 900, pull: 9, tint: "core" }),
    pour("crown", "center", 1, 1.4, 1100, { at: 340, opensMs: 200, clear: 0.7, glow: 0.35 }),
    burst("center", "ball", 140, 9, { at: 340, lasts: 1200, pull: 7, size: 0.07, tint: "body" }),
    { ...leave("scorch", "center", 2.6, 3200, 500), at: 500 },
    pour("pool", "center", 4, 1, 2800, { at: 600, radius: 0.35, opensMs: 600, clear: 0.55, foam: 0.35, glow: 0.2 }),
    ...[0, 1, 2, 3].map((index) => pour("crown", "center", 3, 0.09, 600, { at: 1250 + index * 420, radius: 0.35 + ((index * 3) % 4) * 0.35, opensMs: 100, clear: 0.6, glow: 0.15 })),
    ...[900, 1600, 2300].map((at) => toss("grain", "center", "rise", 24, 0.9, 0.09, { at, lasts: 800, pull: -0.3, tint: "body" })),
    puff("mist", "center", 3, 2300, 550, { at: 700, strength: 0.08 }),
    { ...lightUp("center", 2.8, 8, 300), at: 340 },
  ]),
  compulsion: { ...enchant(THRALL, [say("psychic-hit", "targets", 0.7), say("weave-hum", "targets", 0.5, { at: 300 })], [
    thread("hand", "targets", 4, 0.01, 3200, { on: "feet", sag: 0.12, motion: "pull", opensMs: 600, glow: 0.25, pulse: -1 }),
    toss("grain", "targets", "fan", 40, -3, 0.07, { at: 500, lasts: 1600, pull: 4, tint: "dark" }),
    react("shake", 0.6, 1800, { at: 900 }),
    leave("dust", "targets", 1.3, 3000),
  ], "curse"), castFrom: "palm" },
  "planar-binding": enchant(SEAL, [say("weave-hold", "targets", 0.7), say("shield-block", "targets", 0.5, { at: 800 })], [
    ...[0.7, 2.8, 4.9].flatMap((turn, chain) => [...linkChain(turn, chain * 500), prop("ring", "metal", "targets", "body", 0.26, 3300 - chain * 500, { at: 750 + chain * 500, count: 9, radius: 0.34, lift: (chain - 1) * 0.3, points: "along", motion: "close", opensMs: 350, tint: "core", trim: "body", glow: 0.3 })]),
    toss("grain", "targets", "rise", 24, 0.6, 0.05, { at: 500, lasts: 2400, pull: -0.4, tint: "core" }),
    react("freeze", 0.6, 2200, { at: 1800 }),
    lightUp("targets", 2, 4, 500, { at: 1800 }),
  ], "curse"),
  "rarys-telepathic-bond": { ...enchant(BOND, [say("weave-hum", "targets", 0.6), say("missile-note", "targets", 0.4, { at: 300 })], [
    thread("hand", "targets", 2, 0.035, 2900, { on: "head", sag: 0.05, opensMs: 600, glow: 1.5, pulse: 1 }),
    thread("links", "targets", 2, 0.035, 2300, { at: 600, on: "head", sag: 0.05, opensMs: 500, glow: 1.5, pulse: 1 }),
  ]), castFrom: "palm" },
  seeming: enchant(GLAMOUR, [say("veil-fall", "targets", 0.7), say("mist-in", "targets", 0.4)], [
    double("solid", "targets", "join", [0.9, 0, 0], 1500, { size: 1.12, opensMs: 1100, glow: 0 }),
    plate("armour", "cloth", "targets", 3200, { at: 1100, opensMs: 700 }),
    plate("collar", "cloth", "targets", 3000, { at: 1300, opensMs: 700, tint: "edge", trim: "body" }),
    toss("grain", "targets", "swirl", 40, 2, 0.03, { at: 900, lasts: 1400, pull: -0.2, tint: "edge" }),
  ]),
  "siphon-time": { ...enchant(CLOCK, [say("weave-cut", "targets", 0.7), say("arcane-hit", "source", 0.6, { at: 1500 })], [
    react("freeze", 1, 2900),
    overgrow("whole", "body", 0.6, 3200, { at: 200, opensMs: 900, glow: 0 }),
    thread("hand", "targets", 6, 0.03, 3000, { at: 200, motion: "pull", sag: 0.14, opensMs: 700, glow: 1.3, pulse: -1 }),
    double("ghost", "targets", "split", [0, 2, 0.3], 1500, { at: 600, opensMs: 1300, spirit: "echo", glow: 0.9 }),
    double("ghost", "targets", "split", [0, 2, 0.3], 1500, { at: 1500, opensMs: 1300, spirit: "echo", glow: 0.9 }),
    ...[0, 600, 1200].map((at) => toss("grain", "targets", "fan", 30, -2.4, 0.04, { at, lasts: 1200, pull: -0.3, tint: "body" })),
    toss("grain", "source", "inward", 90, 1.6, 0.045, { at: 1300, lasts: 1600, pull: 0, tint: "core" }),
    overgrow("veins", "body", 0.8, 2000, { place: "source", at: 1200, opensMs: 800, glow: 1 }),
    puff("glow", "source", 0.7, 1800, 600, { at: 1500, strength: 0.25 }),
    lightUp("source", 2.6, 5, 1400, { at: 1500 }),
  ], "curse"), castFrom: "palm" },
  telekinesis: enchant(PHANTOM, [say("weave-hold", "targets", 0.7), say("force-hit", "targets", 0.4, { at: 300 })], [
    react("lift", 1, 3600),
    wind("spiral", "targets", 2, 0.46, 0.06, 3200, { turns: 1.1, tint: "edge" }),
    prop("shard", "stone", "targets", "ground", 0.24, 3200, { at: 300, count: 9, radius: 0.75, tall: 0.9, lift: 0.3, motion: "open", opensMs: 900, tint: "edge", trim: "dark" }),
    toss("grain", "targets", "rise", 90, 1.1, 0.07, { lasts: 2800, pull: -0.3, tint: "edge" }),
    toss("shard", "targets", "rise", 14, 1.1, 0.14, { at: 300, lasts: 2400, pull: -0.3, tint: "edge" }),
  ]),
  "temporal-shunt": enchant(SLIP, [say("weave-cut", "targets", 0.7), say("spell-pass", "targets", 0.6, { at: 450 })], [
    rift("slit", "void", "targets", 0.4, 2.4, 2500, { aside: 0.9, opensMs: 400, glow: 0.5 }),
    double("ghost", "targets", "split", [0.9, 0, 0], 1000, { at: 300, opensMs: 800, spirit: "echo", glow: 0.7 }),
    react("vanish", 1, 2900, { at: 500, course: "up" }),
  ], "curse"),
  "vitriol-ichor": enchant(paint("#f4ffc0", "#a8d62f", "#96561f", "#1c1209"), [say("acid-hit", "targets", 0.7), say("weave-hold", "targets", 0.4, { at: 600 })], [
    overgrow("islands", "metal", 0.6, 4400, { opensMs: 2400 }),
    burst("targets", "fan", 14, 0.6, { at: 500, lasts: 1500, pull: 5, size: 0.016 }),
    puff("mist", "targets", 0.5, 2600, 900, { at: 700, strength: 0.12 }),
    leave("pool", "targets", 0.6, 3400, 1400),
  ], "curse"),
};
