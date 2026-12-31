import type { EffectPresentation, EffectStep, FigureStep } from "../effect-steps";
import { thread, buildArrival, buildFan, buildZone, burst, double, drape, pour, prop, figure, gather, leave, lightUp, onHit, paint, present, puff, say, spray, toss, limb, rift, summon, overgrow, react, lick, plate, build, grow, inscribe } from "../presentation-parts";

const PLUMAGE = paint("#fff7d6", "#ffe8b4", "#d99a18", "#5c4410");
const CLAY = paint("#f3c9a0", "#c47a4a", "#8a4a2c", "#3a2014");
const QUICKSILVER = paint("#ffffff", "#cfdcea", "#8aa4bc", "#26323e");
const UNNAMED = paint("#dcdacf", "#9a968a", "#6a5034", "#2a1c10");
const EMBASSY = paint("#fffdf4", "#fff0cc", "#d8c690", "#2a2048");
const HOARFROST = paint("#ffffff", "#d4f0ff", "#7ec4ee", "#48687c");
const BRIMSTONE = paint("#ffcf9a", "#a8301a", "#64140c", "#1c0604");
const WHETTED = paint("#f4f7fa", "#7d8899", "#c23a3a", "#20242a");
const SPECTRUM = paint("#ffe94a", "#ff4a5a", "#3f7cff", "#2fd46a");
// Violet at the back to red at the front; two tints in one band mix into the colour the palette lacks.
const PRISM_SHEETS = [["body", "edge"], ["edge", "edge", "body"], ["edge"], ["dark"], ["core"], ["core", "body"], ["body"]] as const;
const BREAKERS = paint("#dfe6dc", "#6a7a64", "#3a4638", "#10150f");
const RIME = paint("#f2feff", "#8ee0ee", "#3a9cc0", "#1c4658");
const BRAMBLE = paint("#b0b860", "#6a7030", "#5a3c1e", "#1c140a");
const BELLADONNA = paint("#d8a8f0", "#6c2a86", "#3a1250", "#12061a");
const PLUMMET = paint("#d8ccff", "#6e5ab8", "#382a6e", "#0e0a1e");
const MANTLE = paint("#fff0b8", "#ff8a1c", "#d6300a", "#3a1004");
const ERMINE = paint("#f4fdff", "#a8d8ff", "#5a8cd8", "#203050");
const CLASHING = paint("#fff45a", "#ff2fa8", "#22d8c0", "#5a2bd8");
const MIASMA = paint("#d8e28a", "#8c9a3a", "#5c5a28", "#20200c");
const PRISMATIC = paint("#ffffff", "#ff5050", "#4a8aff", "#48d860");
const NOON = paint("#fffef2", "#ffe468", "#f0a020", "#604408");
const DISPEL = paint("#8fd8ff", "#a4a8b2", "#666a74", "#26282e");
const BULWARK = paint("#e8fbff", "#6ad0f0", "#3a7ad0", "#0e2448");
const SERAPH = paint("#ffffff", "#ffeeb0", "#f0c050", "#6a5424");

type Shift = readonly [number, number];
const drawRow = (form: FigureStep["form"], shifts: readonly Shift[], size: number, lasts: number, more: Partial<FigureStep>, gapMs = 0): EffectStep[] =>
  shifts.map((shift, index) => figure(form, "center", size, lasts, { ...more, at: (more.at ?? 0) + index * gapMs, shift }));
const ringShifts = (radius: number, count: number): Shift[] => Array.from({ length: count }, (_, index): Shift => {
  const turn = (index / count) * Math.PI * 2;
  return [Math.cos(turn) * radius, Math.sin(turn) * radius];
});

export const SUMMONS_AND_WALLS_HIGH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "conjure-celestial": buildArrival(PLUMAGE, "radiant-hit", [
    toss("feather", "center", "inward", 45, 2, 0.24, { lasts: 1500, pull: 0, tint: "body" }),
    toss("feather", "center", "swirl", 40, 1.8, 0.2, { at: 500, lasts: 2400, pull: -0.3, tint: "core" }),
    limb("wings", "spirit", "center", 3.6, 3400, { at: 700, rise: 0.9, opensMs: 1200, glow: 0.8 }),
    puff("glow", "center", 1.4, 3000, 400, { at: 500, strength: 0.17, swirl: 0 }),
    leave("light", "center", 1.7, 3000, 700),
    { ...lightUp("center", 1.2, 6, 1200), at: 900 },
  ]),
  "conjure-fey": buildArrival(paint("#fff0d6", "#c98a72", "#7fa35a", "#2a2418"), "spirits-rise", [
    ...[[-1.5, 0.5], [1.5, 0.4], [-0.8, 1.35]].map(([aside, ahead], index) => summon("myconid", "hide", "center", 0.6 + index * 0.12, 4600, { at: index * 180, opensMs: 700, aside, ahead, turn: aside * 0.9, glow: 0.5 })), summon("myconid", "hide", "center", 1.85, 4300, { at: 1000, opensMs: 1100, ahead: 0.45, turn: 0.3, glow: 0.45 }),
    grow("flower", "center", 20, 0.4, 1.75, 4800, { sown: "ring", opensMs: 1000, glow: 0.6 }), rift("slit", "hollow", "center", 1.5, 2.6, 3900, { at: 400, opensMs: 700, turn: 0.3, glow: 1 }),
    burst("center", "swirl", 60, 1.2, { at: 1000, lasts: 2800, pull: -0.3, size: 0.045, tint: "core" }), toss("leaf", "center", "fan", 46, 1.7, 0.12, { at: 900, lasts: 3000, pull: 0.5, tint: "edge" }), toss("petal", "center", "fan", 40, 2, 0.09, { at: 1500, lasts: 2600, pull: 0.8, tint: "body" }),
    leave("roots", "center", 2, 4600, 800), { ...lightUp("center", 2, 5, 1200), at: 1400 },
  ]),
  "create-homunculus": present("touch", CLAY, [
    gather(0.14, 12),
    prop("orb", "stone", "center", "ground", 0.75, 1700, { radius: 1, turn: Math.PI / 2, opensMs: 1500, motion: "open", ends: "break", tint: "dark", trim: "edge" }),
    toss("shard", "center", "ball", 30, 3, 0.1, { at: 1600, lasts: 900, pull: 9, tint: "edge" }),
    summon("imp", "hide", "center", 0.8, 2800, { at: 1600, opensMs: 900, glow: 0, aside: 1 }),
    { ...lightUp("center", 1, 3, 500), at: 1600 },
  ], [say("heal-breath", "center", 0.5), say("ice-settle", "center", 0.4, { at: 800 })]),
  "create-magen": present("touch", QUICKSILVER, [
    gather(0.14, 14),
    react("vanish", 1, 2600, { course: "up" }),
    double("ghost", "targets", "split", [0, 0, 0], 2600, { pose: "still", opensMs: 500, glow: 0.8 }),
    thread("net", "center", 1, 0.012, 3200, { at: 600, radius: 0.4, opensMs: 1400, glow: 0.8, pulse: 1 }),
    thread("rise", "center", 9, 0.008, 2400, { at: 400, radius: 1.4, sag: -0.2, opensMs: 1100, glow: 0.7, pulse: 1 }),
    burst("center", "rise", 40, 1, { at: 300, lasts: 1800, pull: -0.5, tint: "core" }),
    { ...lightUp("center", 2, 4, 900), at: 2000 },
  ], [say("shield-glass", "center", 0.55), say("arcane-hit", "center", 0.45, { at: 1100 })]),
  "create-undead": present("summon", UNNAMED, [
    gather(0.18, 18),
    leave("cracks", "center", 1.5, 3600, 900),
    ...[0, 450, 900].flatMap((at) => [toss("shard", "center", "ball", 14, 3, 0.24, { at, lasts: 900, pull: 10, tint: "edge" }), toss("grain", "center", "rise", 40, 3, 0.16, { at, lasts: 900, pull: 10, tint: "dark" })]),
    ...([[-0.55, 0.3], [0.5, -0.25], [0.15, 0.65]] as const).map(([aside, ahead], index) => limb("grasp", "hide", "center", 1, 2400 - index * 200, { at: 500 + index * 200, aside, ahead, rise: -0.15, turn: index * 2.1, opensMs: 600, glow: 0 })),
    double("shadow", "center", "stand", [1.05, 0.25, 0], 3400, { at: 1200, count: 3, opensMs: 1500, glow: 0.5 }),
    puff("murk", "center", 0.8, 2800, 1100, { at: 700, strength: 0.16, swirl: 1.6 }),
    { ...lightUp("center", 0.9, 5, 900), at: 500 },
  ], [say("veil-fall", "center", 0.6), say("mock-voice", "center", 0.45, { at: 500 })]),
  "planar-ally": buildArrival(EMBASSY, "weave-hum", [
    rift("slit", "void", "center", 0.9, 2.9, 3800, { opensMs: 900 }),
    double("solid", "center", "split", [0, -1.1, 0], 2900, { at: 1000, opensMs: 1100, glow: 0 }),
    limb("wings", "spirit", "center", 2.4, 2500, { at: 1400, rise: 0.7, ahead: -1.1, opensMs: 900, glow: 0.3 }),
    leave("light", "center", 1.8, 3400, 700),
    { ...lightUp("center", 1.8, 6, 700), at: 900 },
  ]),
  simulacrum: present("touch", HOARFROST, [
    gather(0.16, 16),
    toss("grain", "targets", "inward", 70, 1.8, 0.07, { lasts: 1800, pull: 0, tint: "core" }),
    toss("grain", "targets", "inward", 50, 2.4, 0.05, { at: 700, lasts: 1700, pull: 0, tint: "body" }),
    puff("frost", "targets", 0.7, 2600, 1200, { strength: 0.12, swirl: 2 }),
    double("ghost", "targets", "split", [-1.5, 0, 0], 2400, { at: 500, opensMs: 1400 }),
    double("solid", "targets", "split", [-1.5, 0, 0], 2400, { at: 2200, opensMs: 1, glow: 0 }),
    leave("frost", "targets", 1.4, 4200, 900),
  ], [say("frost-gather", "targets", 0.55), say("ice-settle", "targets", 0.5, { at: 900 })]),
  "summon-fiend": buildArrival(BRIMSTONE, "fire-embers", [
    inscribe("star", "burnt", "center", 1.35, 5200, { drawMs: 700, lightsMs: 300, glow: 0.25 }), leave("scorch", "center", 1.8, 5000, 500),
    burst("center", "rise", 60, 1.4, { lasts: 2200, pull: -0.6, size: 0.04, tint: "body" }), { ...puff("murk", "center", 1.2, 3200, 900, { strength: 0.8, swirl: -1.6 }), at: 300 },
    summon("imp", "hide", "center", 2.1, 4500, { at: 700, opensMs: 1300, glow: 0.8 }), puff("fire", "center", 1.1, 1500, 300, { at: 1100, swirl: 1.2, strength: 0.7 }),
    { ...lightUp("center", 2.8, 6, 1600), at: 200 }, { ...lightUp("center", 3, 7, 600), at: 1950 }, burst("center", "rise", 60, 3.6, { at: 1950, lasts: 1400, pull: -1, size: 0.035, tint: "core" }),
  ]),
  "blade-barrier": buildZone(WHETTED, "blade-swing", [
    ...[-0.35, 0.25, 0.85].map((lift, row) => prop("sword", "metal", "center", "body", 1, 4400, { at: row * 100, count: 16, radius: 1.7, tall: 0.25, turns: 0.4, isCrossed: true, lift, points: "along", tint: row % 2 ? "body" : "dark", trim: "body", glow: 0.05 })),
    ...[-0.05, 0.55].map((lift, row) => prop("dagger", "metal", "center", "body", 0.9, 4200, { at: 150 + row * 100, count: 16, radius: 1.55, tall: 0.25, turns: 0.6, isCrossed: true, lift, points: "along", tint: row % 2 ? "body" : "dark", trim: "body", glow: 0.05 })),
    burst("center", "swirl", 140, 9, { lasts: 3800, pull: 0, size: 0.02, tint: "core" }),
    ...[500, 1200, 1900].map((at) => toss("grain", "center", "ball", 30, 5, 0.04, { at, lasts: 600, pull: 6, tint: "core" })),
    ...[500, 1200, 1900].map((at): EffectStep => ({ kind: "slash", from: "impact", at, lasts: 500, form: "cut", size: 1.3 })),
  ]),
  "prismatic-wall": buildZone(SPECTRUM, "shield-glass", [
    ...PRISM_SHEETS.flatMap((tints, band) => tints.map((tint, mix): EffectStep =>
      drape("glass", "upright", "center", 4.6, 2.9 - band * 0.06, 4800 - band * 220, { at: band * 220, radius: (band - 3) * 0.24 + mix * 0.02, turn: 0.55, motion: "rise", opacity: 0.08 / tints.length, tint, trim: tint }))),
    ...[0, 1000].map((at): EffectStep => ({ ...lightUp("center", 2.4, 7, 500), at })),
    leave("light", "center", 3, 4200, 900),
  ]),
  tsunami: buildZone(BREAKERS, "step-puddle", [
    pour("roller", "center", 3, 3.2, 4200, { radius: 4.2, opensMs: 800, clear: 0.25, foam: 0.9 }),
    leave("slick", "center", 4.5, 5600, 2200),
    react("shake", 0.6, 900, { at: 2600 }),
  ]),
  "wall-of-ice": buildZone(RIME, "frost-blast", [
    build("wall", "center", 5, 2.5, 5200, { matter: "ice", opensMs: 1400, glow: 0 }),
    toss("shard", "center", "inward", 70, 2.4, 0.13, { at: 200, lasts: 1500, pull: 0, tint: "core" }),
    { kind: "crystals", from: "impact", at: 700, lasts: 4300, opensMs: 700, amount: 26, size: 0.9, meters: 2.4, matter: "ice" },
    toss("shard", "center", "ball", 40, 4, 0.12, { at: 1450, lasts: 1100, pull: 10, tint: "body" }), { ...lightUp("center", 2.2, 7, 600), at: 1450 },
    puff("frost", "center", 2.4, 3400, 900, { at: 500, strength: 0.16, swirl: 0.3 }),
  ]),
  "wall-of-thorns": buildZone(BRAMBLE, "step-grass", [
    ...([[-2.4, 0.1, 1.7], [-1.8, 0.5, 1.1], [-1.2, -0.3, 2.2], [-0.6, -0.5, 1.3], [0, 0.25, 1.8], [0.6, 0.5, 1.2], [1.2, -0.2, 2.3], [1.8, 0.4, 1.3], [2.4, 0.15, 1.6]] as const).map(([aside, ahead, tall], index) =>
      limb("tentacles", "hide", "center", tall, 5200 - index * 80, { at: index * 80, opensMs: 900, aside, ahead, turn: index * 1.9, glow: 0 })),
    prop("thorn", "wood", "center", "ground", 0.6, 4600, { at: 700, count: 16, radius: 1.5, tall: 1.2, points: "out", motion: "open", tint: "edge", trim: "dark" }),
    grow("shoot", "center", 40, 1.4, 2, 5200, { at: 300, opensMs: 900, glow: 0, sown: "patch" }),
    toss("leaf", "center", "ball", 70, 2, 0.14, { at: 300, lasts: 3200, pull: 3, tint: "body" }),
  ]),
  "breath-of-nightshade": buildFan(BELLADONNA, [say("mist-out", "source", 0.7)], [
    puff("murk", "center", null, 2600, 900, { strength: 0.3, swirl: 2 }),
    toss("petal", "center", "cone", 90, 9, 0.17, { opensMs: 700, lasts: 2200, tint: "body" }),
    toss("petal", "center", "cone", 45, 9, 0.14, { at: 350, opensMs: 900, lasts: 2200, tint: "core" }),
    toss("petal", "center", "swirl", 50, 2.6, 0.15, { at: 300, lasts: 2400, pull: -0.2, tint: "edge" }),
    leave("slick", "center", null, 3200, 900),
  ]),
  "gravity-fissure": present("beam", PLUMMET, [
    gather(0.18, 16),
    { kind: "beam", from: "impact", at: 0, lasts: 900, path: "jagged", along: "volume", width: 0.09, branches: 2 },
    { kind: "crystals", from: "impact", at: 100, lasts: 2600, opensMs: 500, amount: 30, size: 0.4, matter: "stone", breaks: true },
    toss("grain", "center", "inward", 90, 3, 0.15, { at: 200, lasts: 1500, pull: 0, tint: "core" }),
    toss("grain", "center", "inward", 60, 3, 0.11, { at: 900, lasts: 1400, pull: 0, tint: "body" }),
    leave("slick", "center", null, 3400, 400),
    lightUp("center", 1.6, 7, 700),
  ], [say("force-hit", "source", 0.7), say("heavy-thump", "center", 0.6, { at: 250 })]),
  "investiture-of-flame": present("cone", MANTLE, [
    gather(0.2, 18),
    lick("bright", "source", 24, 0.55, 0.3, 3400, { on: "shoulders" }),
    lick("bright", "source", 20, 0.45, 0.28, 3000, { at: 450, on: "body" }),
    burst("source", "rise", 60, 2, { lasts: 1900, pull: -1, size: 0.045, tint: "body" }),
    spray(60, 420, { at: 500, tint: "core" }),
    lightUp("source", 2.6, 6, 1600),
  ], [say("fire-gather", "source", 0.5), say("fire-burst", "source", 0.65, { at: 250 })]),
  "investiture-of-ice": present("cone", ERMINE, [
    gather(0.16, 16),
    plate("collar", "glass", "source", 3400, { tint: "core", trim: "body", glow: 0.25, ends: "break" }),
    toss("grain", "source", "ball", 60, 1.2, 0.055, { lasts: 1800, pull: 5, tint: "core" }),
    toss("grain", "source", "ball", 40, 1, 0.04, { at: 700, lasts: 1800, pull: 5, tint: "body" }),
    puff("frost", "center", null, 1900, 800, { at: 400, strength: 0.4 }),
    spray(45, 700, { at: 400, tint: "body" }),
    leave("frost", "center", null, 3200, 900),
  ], [say("frost-gather", "source", 0.55), say("ice-settle", "source", 0.55, { at: 500 })]),
  "octarine-spray": present("cone", CLASHING, [
    gather(0.18, 18),
    { kind: "beam", from: "impact", at: 0, lasts: 1800, path: "jagged", along: "targets", width: 0.11, branches: 4 },
    { kind: "beam", from: "impact", at: 500, lasts: 1700, path: "jagged", along: "targets", width: 0.07, branches: 5 },
    ...(["core", "body", "edge", "dark"] as const).flatMap((tint, index) => [0, 900].map((wave) =>
      toss("shard", "center", "cone", 30, 10, 0.34, { at: wave + index * 130, opensMs: 420 + index * 140, lasts: 2600, tint }))),
    onHit(burst("targets", "fan", 24, 3.6, { tint: "core" })),
    leave("blown", "center", null, 2600, 500),
    lightUp("source", 2.4, 7, 600),
  ], [say("arcane-hit", "source", 0.65), say("lightning-crack", "source", 0.5)]),
  "plague-wind": buildFan(MIASMA, [say("mist-out", "source", 0.65), say("blade-swing", "source", 0.5, { at: 300 })], [
    puff("murk", "center", null, 3800, 1100, { strength: 0.3, swirl: 3 }),
    toss("grain", "center", "cone", 60, 8, 0.11, { opensMs: 1300, lasts: 2600, tint: "body" }),
    spray(70, 1500, { at: 300, tint: "core", size: 0.05 }),
    { kind: "vortex", from: "impact", at: 400, lasts: 2600, place: "targets", turn: -1 },
    leave("blown", "center", null, 3600, 1300),
  ]),
  "prismatic-spray": present("cone", PRISMATIC, [
    gather(0.2, 18),
    { kind: "beam", from: "impact", at: 0, lasts: 2200, path: "woven", along: "targets", width: 0.14, branches: 0 },
    { kind: "beam", from: "impact", at: 500, lasts: 2000, path: "jagged", along: "targets", width: 0.06, branches: 4 },
    ...(["body", "core", "dark", "edge"] as const).flatMap((tint, index) => [
      spray(24, 360 + index * 120, { at: index * 110, lasts: 3000, tint, size: 0.13 }),
      toss("blade", "center", "cone", 24, 10, 0.4, { at: index * 110, opensMs: 360 + index * 120, lasts: 3200, tint }),
      toss("blade", "center", "cone", 16, 10, 0.34, { at: 1100 + index * 110, opensMs: 360 + index * 120, lasts: 2400, tint }),
    ]),
    onHit(burst("targets", "ball", 24, 3.6, { tint: "core" })),
    lightUp("source", 2.8, 8, 500),
  ], [say("radiant-hit", "source", 0.65), say("shield-glass", "source", 0.45)]),
  sunbeam: present("cone", NOON, [
    gather(0.34, 30, 420),
    puff("jet", "center", null, 2000, 240, { strength: 0.32, swirl: 0 }),
    puff("glow", "center", null, 2400, 300, { strength: 0.07, swirl: 0 }),
    spray(30, 320, { tint: "core" }),
    leave("light", "center", null, 3000, 320),
    lightUp("source", 3.4, 9, 900),
    onHit(lightUp("targets", 1.4, 3, 500)),
  ], [say("radiant-hit", "source", 0.75), say("fire-launch", "source", 0.4)], 420),
  "antimagic-field": present("aura", DISPEL, [
    drape("murk", "dome", "center", 5, 2.4, 4200, { tint: "body", trim: "dark", opacity: 0.22 }),
    prop("shard", "light", "center", "ground", 0.5, 1500, { count: 16, radius: 2.4, turn: 0, lift: 2.4, points: "along", tint: "core", trim: "core", glow: 0.8 }),
    prop("shard", "stone", "center", "ground", 0.5, 2600, { at: 1400, count: 16, radius: 2.4, turn: 0, points: "along", motion: "fall", opensMs: 900, ends: "break", tint: "body", trim: "dark" }),
    leave("dust", "center", 2.8, 3000, 1900),
  ], [say("weave-cut", "source", 0.7), say("veil-fall", "source", 0.45, { at: 700 })]),
  "globe-of-invulnerability": present("aura", BULWARK, [
    gather(0.2, 16),
    drape("glass", "dome", "source", 3.6, 2, 4600, { opacity: 0.06, tint: "body", trim: "edge" }),
    ...[550, 1250, 1950].map((at) => burst("source", "inward", 40, 4, { at, lasts: 500, pull: 0, size: 0.05, tint: "dark" })),
    leave("light", "source", 2.2, 4600, 700),
    ...[800, 1500, 2200].map((at): EffectStep => ({ ...lightUp("center", 1.6, 5, 260), at })),
  ], [say("shield-glass", "source", 0.65), say("shield-block", "source", 0.4, { at: 800 }), say("shield-block", "source", 0.3, { at: 1600 })]),
  "holy-aura": present("aura", SERAPH, [
    gather(0.14, 12),
    limb("wings", "spirit", "source", 3.4, 4200, { rise: 0.7, opensMs: 1200, glow: 0.7 }),
    limb("wings", "spirit", "targets", 1.8, 3400, { at: 700, rise: 0.8, opensMs: 900, glow: 0.6 }),
    toss("feather", "targets", "rise", 14, 1, 0.14, { at: 700, lasts: 2400, pull: 0.4, tint: "core" }),
    leave("light", "center", null, 4800, 1200),
    lightUp("source", 2.4, 9, 1600),
  ], [say("radiant-hit", "source", 0.55), say("spirits-rise", "source", 0.55)]),
};
