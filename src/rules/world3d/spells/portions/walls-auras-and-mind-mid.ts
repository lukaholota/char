import type { EffectPalette, EffectPresentation, EffectSound, EffectStep, FigureStep, SlashStep } from "../effect-steps";
import { ACID, FLAME, FROST, RADIANT, buildZone, burst, circle, enchant, figure, fly, gather, leave, lightUp, paint, present, puff, say, tie, toss } from "../presentation-parts";

const PANE = paint("#ffffff", "#cfe8ff", "#7fa8e0", "#1c2a44");
const SLATE = paint("#efe6d4", "#a89a86", "#6e6254", "#2c261f");
const SHELL = paint("#d8f5d0", "#6fa86e", "#365c40", "#15241a");
const DAWN = paint("#fffdf0", "#f3e6b4", "#a89a62", "#3a3524");
const DEW = paint("#ffffff", "#bfeaff", "#6fb0d8", "#10202a");
const BULWARK = paint("#fff4c8", "#e8b84a", "#4a78d8", "#1a2038");
const GREYED = paint("#ff86e0", "#a3a3b4", "#5fe0ff", "#4a4a56");
const MIASMA = paint("#e6f7ae", "#8fb84a", "#476a2a", "#26331a");
const REGAL = paint("#fff0b8", "#c9a2ff", "#7a44c8", "#1c0f30");
const STEELRAIN = paint("#ffffff", "#c9d8ea", "#6f86a8", "#232c3c");
const BONE = paint("#fbf4e0", "#6c5a74", "#3a2c48", "#0c0810");
const DELERIUM = paint("#f6e8ff", "#d05bff", "#4fd878", "#1c0a2a");
const ABYSS = paint("#d7ccff", "#6a58c8", "#2e2468", "#0a0718");
const THRALL = paint("#ffe0f6", "#c848e0", "#7a2a90", "#24082a");
const SEAL = paint("#fff1c2", "#ffb040", "#6a7bff", "#141a38");
const BOND = paint("#ffffff", "#9fd0ff", "#5a78e8", "#121a3a");
const GLAMOUR = paint("#ffffff", "#f0c4ee", "#a9b8d8", "#2a2438");
const CLOCK = paint("#fff6d0", "#f0b43c", "#5a58b8", "#16142c");
const PHANTOM = paint("#f4f0ff", "#b9aee0", "#8a7c9c", "#2c2634");
const SLIP = paint("#eaffff", "#54e0e0", "#7a8aa0", "#14242c");

const layRow = (sides: readonly number[], gapMs: number, step: FigureStep) => sides.map((side, index): FigureStep => ({ ...step, at: step.at + index * gapMs, shift: [side, 0] }));
const layRing = (count: number, radius: number, gapMs: number, step: FigureStep) => Array.from({ length: count }, (_, index): FigureStep => {
  const turn = ((index + 0.5) / count) * Math.PI * 2;
  return { ...step, at: step.at + index * gapMs, shift: [Math.cos(turn) * radius, Math.sin(turn) * radius] };
});
const radiate = (palette: EffectPalette, sound: string, steps: readonly EffectStep[]) => present("aura", palette, [gather(0.16, 14), ...steps], [say(sound, "center", 0.65)]);
const erupt = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present("burst", palette, [gather(0.18, 16), ...steps], sounds);
const strikeAt = (form: SlashStep["form"], at: number, size: number, lasts: number): SlashStep => ({ kind: "slash", from: "impact", at, lasts, form, size });

export const WALLS_AURAS_AND_MIND_MID_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "wall-of-fire": present("zone", FLAME, [
    gather(0.16, 14),
    ...layRow([-2.2, -0.75, 0.75, 2.2], 50, figure("wave", "center", 0.6, 2000, { stands: "ground", tint: "body" })),
    ...layRow([-2.4, -1.2, 0, 1.2, 2.4], 90, figure("flame", "center", 0.85, 3600, { at: 350, stands: "floor" })),
    puff("blaze", "center", 1.6, 3400, 500, { at: 450 }),
    burst("center", "rise", 80, 4, { at: 450, lasts: 2400, pull: -1, size: 0.045, tint: "core" }),
    leave("scorch", "center", 2.6, 4200, 500),
  ], [say("fire-burst", "center", 0.6), say("fire-embers", "center", 0.6, { at: 600 })], 240),
  "wall-of-force": buildZone(PANE, "shield-glass", [
    ...layRow([-1.45, 0, 1.45], 90, figure("pane", "center", 0.85, 3700, { stands: "floor", tint: "body" })),
    strikeAt("parry", 420, 1.3, 500), strikeAt("parry", 1500, 0.9, 500),
    burst("center", "swirl", 24, 1, { at: 300, lasts: 2600, pull: 0, size: 0.03, tint: "core" }),
    puff("glow", "center", 1.8, 3200, 600, { strength: 0.18, swirl: 0.1 }),
    lightUp("center", 1.6, 5, 600),
  ]),
  "wall-of-light": present("zone", RADIANT, [
    gather(0.16, 14),
    { kind: "slash", from: "start", at: 0, lasts: 1300, form: "shaft", size: 1.2 },
    { kind: "slash", from: "start", at: 120, lasts: 1400, form: "shaft", size: 2.4 },
    ...layRow([-1.5, 0, 1.5], 150, figure("ladder", "center", 1.15, 3800, { at: 300, stands: "floor" })),
    ...layRow([-0.75, 0.75], 200, figure("wave", "center", 0.75, 3200, { at: 800, stands: "floor", motion: "swing", tint: "body" })),
    puff("pillar", "center", 1.3, 3400, 240, { from: "start", strength: 0.35, swirl: 0 }),
    burst("center", "rise", 70, 2.2, { at: 400, lasts: 2600, pull: -0.5, size: 0.05, tint: "core" }),
    leave("light", "center", 2.6, 4200, 600),
    lightUp("center", 3, 8, 900),
  ], [say("weave-hum", "center", 0.6), say("spell-pass", "center", 0.5, { at: 500 })], 240),
  "wall-of-stone": buildZone(SLATE, "heavy-thump", [
    ...layRow([-1.85, 0, 1.85], 350, figure("bricks", "center", 0.8, 3300, { stands: "floor", motion: "rise", tint: "core" })),
    { kind: "crystals", from: "impact", at: 0, lasts: 4400, opensMs: 250, amount: 8, size: 0.9, meters: 1.9, matter: "stone" },
    toss("grain", "center", "rise", 60, 5, 0.16, { lasts: 1200, pull: 12, tint: "dark" }),
    toss("grain", "center", "rise", 50, 5, 0.14, { at: 700, lasts: 1200, pull: 12, tint: "edge" }),
    leave("dust", "center", 2.6, 3800, 700),
  ]),
  "antilife-shell": radiate(SHELL, "shield-glass", [
    puff("mist", "center", null, 4200, 900, { strength: 0.22, swirl: 0.15 }),
    toss("leaf", "center", "ball", 70, 6, 0.17, { opensMs: 1100, lasts: 2800, tint: "body" }),
    toss("petal", "center", "ball", 50, 6, 0.13, { at: 350, opensMs: 1100, lasts: 2800, tint: "core" }),
    toss("leaf", "center", "ball", 35, 6, 0.2, { at: 700, opensMs: 1100, lasts: 2600, tint: "edge" }),
    circle("wrap", "center", 0.85, 0, 3, 2200),
    leave("ring", "center", null, 1600, 1100),
  ]),
  "aura-of-life": radiate(DAWN, "heal-breath", [
    ...layRow([-0.55, 0.55], 200, figure("sprout", "targets", 0.55, 3600, { at: 450, stands: "floor", tint: "core" })),
    ...layRow([-0.8, 0.8], 200, figure("sprout", "source", 0.65, 3600, { at: 100, stands: "floor", tint: "core" })),
    circle("wrap", "targets", 0.55, 0, 2, 2200),
    burst("center", "rise", 90, 1.6, { at: 300, lasts: 2600, pull: -0.4, size: 0.045, tint: "core" }),
    leave("light", "center", null, 3800, 1000),
  ]),
  "aura-of-purity": radiate(DEW, "mist-in", [
    circle("sigil", "center", 3.2, 0, 1, 3200),
    burst("center", "rise", 140, 5, { at: 150, lasts: 2400, pull: 9, size: 0.11, tint: "core" }),
    toss("grain", "center", "ball", 90, 8, 0.09, { at: 800, opensMs: 1500, lasts: 2600, tint: "dark" }),
    circle("crown", "source", 0.7, 0, 2, 2600),
    leave("light", "center", null, 3600, 900),
  ]),
  "circle-of-power": radiate(BULWARK, "shield-block", [
    ...layRing(8, 3.3, 70, figure("shield", "center", 0.6, 3600, { stands: "floor", motion: "close" })),
    circle("sigil", "center", 3.3, 8, 2, 3600),
    { kind: "facet", from: "impact", at: 250, lasts: 2400, size: 1, isWhole: true },
    leave("ring", "center", null, 1400, 800),
    lightUp("center", 2.2, 7, 700),
  ]),
  "destructive-wave": erupt(RADIANT, [say("heavy-thump", "center", 0.95), say("radiant-hit", "center", 0.75, { at: 450 })], [
    leave("cracks", "center", null, 4200, 700),
    toss("grain", "center", "ball", 50, 9, 0.11, { opensMs: 600, lasts: 1100, tint: "dark" }),
    burst("center", "ball", 130, 12, { at: 450, opensMs: 950, lasts: 1700, size: 0.08, tint: "core" }),
    { ...leave("ring", "center", null, 1300, 950), at: 450 },
    { ...lightUp("center", 3, 10, 700), at: 450 },
  ]),
  "neutralizing-field": radiate(GREYED, "weave-cut", [
    ...([[-1.6, 0.2, "core"], [-0.6, 1.1, "edge"], [0.9, 0.9, "core"], [1.6, -0.2, "edge"], [0.1, -1.1, "core"]] as const).flatMap(([side, ahead, tint], index) => [
      figure("gem", "center", 0.34, 1600, { at: index * 90, stands: "floor", shift: [side, ahead], tint }),
      figure("gem", "center", 0.34, 2600, { at: 1000 + index * 90, stands: "floor", shift: [side, ahead], tint: "body" }),
    ]),
    toss("shard", "center", "swirl", 40, 0.4, 0.2, { lasts: 1600, pull: 0, tint: "core" }),
    toss("shard", "center", "swirl", 40, 0.3, 0.2, { at: 1200, lasts: 2600, pull: 1.2, tint: "body" }),
    puff("murk", "center", 2.8, 3000, 1100, { at: 900, strength: 0.25, swirl: 0.1 }),
    leave("dust", "center", null, 3000, 1300),
  ]),
  "poison-wave": erupt(MIASMA, [say("acid-hit", "center", 0.8), say("mist-out", "center", 0.7)], [
    ...[1.4, 3, 4.8, 6.8, 8.9].map((radius, index): EffectStep => ({ ...circle("sigil", "center", radius, 0, 0, 800), at: index * 240 })),
    puff("mist", "center", null, 2800, 1300, { strength: 0.05, swirl: 0.3 }),
    burst("center", "ball", 130, 9, { opensMs: 1300, lasts: 2100, size: 0.11, tint: "body" }),
    leave("ring", "center", null, 2200, 1300),
  ]),
  "yolandes-regal-presence": radiate(REGAL, "psychic-hit", [
    figure("crown", "source", 0.65, 4200, { tint: "core" }),
    ...[400, 1300, 2200].map((at): EffectStep => ({ ...leave("ring", "center", null, 1100, 950), at })),
    ...[400, 1300, 2200].map((at): EffectStep => ({ ...circle("wrap", "source", 1.1, 0, 1, 700), at })),
    puff("glow", "source", 1.5, 3400, 500, { strength: 0.35 }),
    circle("sigil", "targets", 0.7, 0, 0, 2600),
    burst("targets", "rise", 14, 1, { at: 500, lasts: 1600, pull: 7, size: 0.045, tint: "core" }),
    lightUp("source", 2.2, 6, 900),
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
    puff("murk", "center", 1.7, 1150, 250, { strength: 1.6, swirl: 1.6 }),
    figure("bubble", "center", 0.85, 2200, { stands: "chest", motion: "shatter", tint: "edge" }),
    puff("mist", "center", 2.8, 2000, 350, { at: 1000, strength: 0.7 }),
    burst("center", "ball", 130, 9, { at: 1000, lasts: 1700, pull: 2, size: 0.13, tint: "core" }),
    toss("shard", "center", "ball", 55, 9, 0.32, { at: 1000, lasts: 1500, pull: 9, tint: "core" }),
    { ...leave("dust", "center", null, 2800, 400), at: 1000 },
    { ...lightUp("center", 2.4, 6, 350), at: 1000 },
  ]),
  "delerium-blast": erupt(DELERIUM, [say("shield-glass", "center", 0.85, { at: 1000 }), say("force-hit", "center", 0.8, { at: 1130 })], [
    { kind: "crystals", from: "impact", at: 0, lasts: 1500, opensMs: 300, amount: 8, size: 1.3, meters: 0.9, breaks: true },
    figure("gem", "center", 0.65, 2200, { stands: "floor", motion: "shatter", shift: [-0.9, 0] }),
    figure("gem", "center", 0.65, 2200, { at: 130, stands: "floor", motion: "shatter", shift: [0.9, 0], tint: "edge" }),
    burst("center", "ball", 75, 13, { at: 1000, lasts: 900, size: 0.15, tint: "core" }),
    burst("center", "ball", 65, 11, { at: 1130, lasts: 900, size: 0.15, tint: "edge" }),
    { ...leave("ring", "center", null, 900, 500), at: 1000 },
    { ...lightUp("center", 3.2, 9, 260), at: 1000 },
    { ...lightUp("center", 2.6, 9, 260), at: 1180 },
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
  "vitriolic-sphere": erupt(ACID, [say("shield-glass", "center", 0.85, { at: 300 }), say("acid-hit", "center", 0.9, { at: 380 })], [
    fly("arc", "orb", 0.2, 240, 16),
    figure("bubble", "center", 0.6, 520, { stands: "chest", tint: "core" }),
    burst("center", "ball", 140, 11, { at: 300, opensMs: 550, lasts: 1200, size: 0.16, tint: "core" }),
    toss("shard", "center", "ball", 60, 10, 0.3, { at: 300, lasts: 1100, pull: 7, tint: "core" }),
    puff("mist", "center", 3.5, 2300, 550, { at: 300, strength: 0.08 }),
    { ...leave("pool", "center", null, 3200, 700), at: 420 },
    { ...lightUp("center", 2.8, 8, 300), at: 300 },
  ]),
  compulsion: enchant(THRALL, [say("psychic-hit", "targets", 0.7), say("weave-hum", "targets", 0.5, { at: 300 })], [
    ...[0.5, 1.15, 1.8].map((reach, index) => figure("arrow", "targets", 0.55, 3200 - index * 220, { at: index * 220, stands: "ground", shift: [reach, reach * 0.8], tint: "core" })),
    figure("footprints", "targets", 0.5, 3200, { stands: "ground", shift: [-0.45, -0.45], tint: "body" }),
    circle("wrap", "targets", 0.42, 0, 1, 1400),
  ], "curse"),
  "planar-binding": enchant(SEAL, [say("weave-hold", "targets", 0.7), say("shield-block", "targets", 0.5, { at: 800 })], [
    circle("sigil", "targets", 1.5, 3, 1, 3400),
    { ...circle("sigil", "targets", 1.05, 4, 1, 3100), at: 300 },
    { ...circle("crown", "targets", 0.5, 6, 2, 2800), at: 600 },
    figure("chain", "targets", 0.55, 3000, { at: 700, stands: "chest", motion: "close", tint: "core" }),
    figure("chain", "targets", 0.55, 2700, { at: 1000, stands: "floor", motion: "close", shift: [0.75, 0], tint: "edge" }),
  ], "curse"),
  "rarys-telepathic-bond": enchant(BOND, [say("weave-hum", "targets", 0.6), say("missile-note", "targets", 0.4, { at: 300 })], [
    tie(0.025, 2000),
    figure("star", "targets", 0.27, 2600, { stands: "face", shift: [-0.4, 0], tint: "core" }),
    figure("star", "targets", 0.18, 2400, { at: 200, stands: "face", shift: [0.42, 0.1], tint: "core" }),
    figure("star", "source", 0.27, 2600, { stands: "face", shift: [0.4, 0], tint: "core" }),
    circle("crown", "targets", 0.3, 0, 1, 1600),
  ]),
  seeming: enchant(GLAMOUR, [say("veil-fall", "targets", 0.7), say("mist-in", "targets", 0.4)], [
    { kind: "veil", from: "impact", at: 0, lasts: 2600 },
    figure("mask", "targets", 0.36, 3000, { at: 250, stands: "face", motion: "close", tint: "core" }),
    puff("glow", "targets", 1.1, 1800, 500, { strength: 0.08, swirl: 2 }),
    toss("petal", "targets", "swirl", 22, 2.2, 0.09, { lasts: 1600, pull: -0.2, tint: "body" }),
  ]),
  "siphon-time": enchant(CLOCK, [say("weave-cut", "targets", 0.7), say("arcane-hit", "source", 0.6, { at: 1500 })], [
    figure("compass", "targets", 0.75, 2400, { stands: "chest", motion: "shatter", tint: "core" }),
    toss("shard", "targets", "fan", 36, -11, 0.17, { at: 950, lasts: 1500, pull: -0.6, tint: "core" }),
    figure("hourglass", "source", 0.5, 2400, { at: 1400 }),
    burst("source", "inward", 34, 1, { at: 1400, lasts: 1100, pull: 0, size: 0.05, tint: "body" }),
  ], "curse"),
  telekinesis: enchant(PHANTOM, [say("weave-hold", "targets", 0.7), say("force-hit", "targets", 0.4, { at: 300 })], [
    figure("hand", "targets", 1.6, 3400),
    figure("jug", "targets", 0.55, 3000, { at: 350, stands: "overhead", tint: "core" }),
    toss("grain", "targets", "swirl", 70, 1.3, 0.06, { lasts: 2800, pull: -0.5, tint: "body" }),
    toss("shard", "targets", "rise", 10, 1.2, 0.2, { at: 400, lasts: 2400, pull: -0.5, tint: "edge" }),
    leave("dust", "targets", 1.2, 3200),
  ]),
  "temporal-shunt": enchant(SLIP, [say("weave-cut", "targets", 0.7), say("spell-pass", "targets", 0.6, { at: 450 })], [
    ...([[0, 0, 800], [0.8, 260, 800], [1.6, 520, 2400]] as const).map(([side, at, lasts]) => figure("door", "targets", 0.75, lasts, { at, stands: "chest", shift: [side, 0] })),
    { kind: "veil", from: "impact", at: 300, lasts: 1500 },
    strikeAt("cut", 450, 0.8, 450),
  ], "curse"),
  "vitriol-ichor": enchant(ACID, [say("acid-hit", "targets", 0.7), say("weave-hold", "targets", 0.4, { at: 600 })], [
    { kind: "veil", from: "impact", at: 0, lasts: 3600, coat: "rime" },
    figure("flower", "targets", 0.52, 2900, { at: 300, stands: "chest", shift: [-0.3, 0], tint: "body" }),
    figure("flower", "targets", 0.42, 2600, { at: 650, stands: "face", shift: [0.3, 0], tint: "core" }),
    figure("flower", "targets", 0.46, 2400, { at: 1000, stands: "floor", shift: [0.25, 0], tint: "core" }),
    burst("targets", "fan", 22, 1.4, { at: 400, lasts: 2000, pull: 6, size: 0.045, tint: "core" }),
    leave("pool", "targets", 0.9, 3200, 800),
  ], "curse"),
};
