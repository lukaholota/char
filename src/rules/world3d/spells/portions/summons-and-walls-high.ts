import type { EffectPresentation, EffectStep, FigureStep } from "../effect-steps";
import { buildArrival, buildFan, buildZone, burst, circle, figure, gather, leave, lightUp, onHit, paint, present, puff, say, spray, toss, build, grow, inscribe, rift, summon } from "../presentation-parts";

const PLUMAGE = paint("#fff7d6", "#ffd45c", "#d99a18", "#5c4410");
const CLAY = paint("#f3c9a0", "#c47a4a", "#8a4a2c", "#3a2014");
const QUICKSILVER = paint("#ffffff", "#cfdcea", "#8aa4bc", "#26323e");
const UNNAMED = paint("#d6c8f2", "#6a4f92", "#33204c", "#08050e");
const EMBASSY = paint("#fffbe8", "#b9a0ff", "#e8b84a", "#2a2048");
const HOARFROST = paint("#ffffff", "#d4f0ff", "#7ec4ee", "#48687c");
const BRIMSTONE = paint("#ffd2a0", "#e8361c", "#8c1008", "#1c0604");
const WHETTED = paint("#f4f7fa", "#aab6c4", "#c23a3a", "#20242a");
const SPECTRUM = paint("#ffe94a", "#ff4a5a", "#3f7cff", "#2fd46a");
const BREAKERS = paint("#eafcff", "#2f9ec4", "#14607e", "#06222e");
const RIME = paint("#f2feff", "#8ee0ee", "#3a9cc0", "#1c4658");
const BRAMBLE = paint("#cfe08a", "#6a8a34", "#7a4a2a", "#1e1408");
const BELLADONNA = paint("#d8a8f0", "#6c2a86", "#3a1250", "#12061a");
const PLUMMET = paint("#d8ccff", "#6e5ab8", "#382a6e", "#0e0a1e");
const MANTLE = paint("#fff0b8", "#ff8a1c", "#d6300a", "#3a1004");
const ERMINE = paint("#f4fdff", "#a8d8ff", "#5a8cd8", "#203050");
const CLASHING = paint("#fff45a", "#ff2fa8", "#22d8c0", "#5a2bd8");
const MIASMA = paint("#d8e28a", "#8c9a3a", "#5c5a28", "#20200c");
const PRISMATIC = paint("#ffffff", "#ff5050", "#4a8aff", "#48d860");
const NOON = paint("#fffef2", "#ffe468", "#f0a020", "#604408");
const DISPEL = paint("#eef0f4", "#a4a8b2", "#666a74", "#26282e");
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
    toss("feather", "center", "swirl", 30, 1.8, 0.2, { at: 500, lasts: 2400, pull: -0.3, tint: "core" }),
    figure("arch", "center", 1.3, 3400, { at: 700, stands: "floor", tint: "body" }),
    figure("arch", "center", 1.05, 3200, { at: 1000, stands: "floor", tint: "core" }),
    ...drawRow("feather", [[-1.5, 0], [1.5, 0]], 0.55, 2400, { at: 900, stands: "chest", motion: "swing", tint: "body" }, 150),
    leave("light", "center", 1.7, 3000, 700),
    { ...lightUp("center", 2.4, 6, 1200), at: 900 },
  ]),
  "conjure-fey": buildArrival(paint("#fff0d6", "#c98a72", "#7fa35a", "#2a2418"), "spirits-rise", [
    ...[[-1.5, 0.5], [1.5, 0.4], [-0.8, 1.35]].map(([aside, ahead], index) => summon("myconid", "hide", "center", 0.6 + index * 0.12, 4600, { at: index * 180, opensMs: 700, aside, ahead, turn: aside * 0.9, glow: 0.5 })), summon("myconid", "hide", "center", 1.85, 4300, { at: 1000, opensMs: 1100, ahead: 0.45, turn: 0.3, glow: 0.45 }),
    grow("flower", "center", 20, 0.4, 1.75, 4800, { sown: "ring", opensMs: 1000, glow: 0.6 }), rift("slit", "passage", "center", 1.3, 2.5, 2500, { at: 500, opensMs: 600, turn: 0.3, glow: 1 }),
    burst("center", "swirl", 70, 1.2, { at: 1400, lasts: 2400, pull: -0.3, size: 0.045, tint: "core" }), toss("petal", "center", "fan", 40, 2, 0.09, { at: 1500, lasts: 2600, pull: 0.8, tint: "body" }),
    leave("roots", "center", 2, 4600, 800), leave("light", "center", 1.3, 4000, 1300), { ...lightUp("center", 2, 5, 1200), at: 1400 },
  ]),
  "create-homunculus": present("touch", CLAY, [
    gather(0.14, 12),
    leave("dust", "center", 1, 3400, 300),
    figure("spiral", "center", 0.75, 3200, { stands: "floor", shift: [-1.1, 0], tint: "body" }),
    figure("wings", "center", 1, 2800, { at: 900, shift: [-1.1, -0.45, -0.25], tint: "core" }),
    toss("grain", "center", "rise", 30, 1.2, 0.07, { at: 200, pull: 2, tint: "edge" }),
    { ...puff("glow", "center", 0.7, 1800, 500, { strength: 0.3 }), at: 700 },
    { ...lightUp("center", 1.6, 3, 800), at: 900 },
  ], [say("heal-breath", "center", 0.5), say("ice-settle", "center", 0.4, { at: 800 })]),
  "create-magen": present("touch", QUICKSILVER, [
    gather(0.14, 14),
    figure("person", "center", 1.25, 3400, { stands: "floor", tint: "body" }),
    circle("wrap", "center", 0.55, 0, 5, 2800),
    figure("mask", "center", 0.52, 2500, { at: 800, stands: "face", tint: "core" }),
    figure("nerves", "center", 1.5, 2600, { at: 700, tint: "core" }),
    burst("center", "rise", 40, 1, { at: 300, lasts: 1800, pull: -0.5, tint: "core" }),
    { ...lightUp("center", 2, 4, 900), at: 1100 },
  ], [say("shield-glass", "center", 0.55), say("arcane-hit", "center", 0.45, { at: 1100 })]),
  "create-undead": present("summon", UNNAMED, [
    gather(0.18, 18),
    leave("slick", "targets", 1, 3400, 500),
    puff("murk", "targets", 0.85, 2600, 1100, { strength: 0.6, swirl: 1.6 }),
    { kind: "syllables", from: "impact", at: 100, lasts: 2000, count: 2 },
    burst("targets", "rise", 36, 1.1, { lasts: 2400, pull: -0.6, size: 0.05, tint: "edge" }),
    figure("skull", "targets", 0.75, 3000, { at: 300, stands: "overhead", motion: "rise", tint: "core" }),
    { ...lightUp("center", 0.9, 5, 900), at: 500 },
  ], [say("veil-fall", "center", 0.6), say("mock-voice", "center", 0.45, { at: 500 })]),
  "planar-ally": buildArrival(EMBASSY, "weave-hum", [
    circle("sigil", "center", 1.5, 6, 2, 3400),
    figure("star", "center", 1.35, 3000, { stands: "floor", motion: "turn", tint: "edge" }),
    figure("halo", "center", 1.2, 3000, { at: 200, stands: "chest", tint: "body" }),
    { ...puff("glow", "center", 0.9, 1800, 400, { strength: 0.8, swirl: 0 }), at: 900 },
    figure("wings", "center", 1.15, 2600, { at: 1400, tint: "core" }),
    burst("center", "ball", 50, 3, { at: 1400, lasts: 900, pull: 0, tint: "core" }),
    leave("light", "center", 1.8, 2800, 700),
    { ...lightUp("center", 2.6, 6, 700), at: 1300 },
  ]),
  simulacrum: present("touch", HOARFROST, [
    gather(0.16, 16),
    toss("grain", "targets", "inward", 70, 1.8, 0.07, { lasts: 1800, pull: 0, tint: "core" }),
    toss("grain", "targets", "inward", 50, 2.4, 0.05, { at: 700, lasts: 1700, pull: 0, tint: "body" }),
    puff("frost", "targets", 1.2, 2600, 1200, { strength: 0.45, swirl: 2 }),
    { kind: "veil", from: "impact", at: 300, lasts: 3200, coat: "rime" },
    figure("mirror", "targets", 1.1, 3200, { at: 500, stands: "floor", shift: [-1.2, 0], tint: "body" }),
    figure("person", "targets", 0.85, 2400, { at: 1100, stands: "floor", shift: [-1.2, -0.1], tint: "core" }),
    leave("frost", "targets", 1.4, 3200, 1400),
  ], [say("frost-gather", "targets", 0.55), say("ice-settle", "targets", 0.5, { at: 900 })]),
  "summon-fiend": buildArrival(BRIMSTONE, "fire-embers", [
    inscribe("star", "burnt", "center", 1.35, 5200, { drawMs: 700, lightsMs: 300, glow: 0.45 }), leave("scorch", "center", 1.8, 5000, 500),
    burst("center", "rise", 60, 1.4, { lasts: 2200, pull: -0.6, size: 0.04, tint: "body" }), { ...puff("murk", "center", 1.2, 3200, 900, { strength: 0.8, swirl: -1.6 }), at: 300 },
    summon("imp", "hide", "center", 2.1, 4500, { at: 700, opensMs: 1300, glow: 0.8 }), puff("fire", "center", 1.1, 1500, 300, { at: 1100, swirl: 1.2, strength: 0.7 }),
    { ...lightUp("center", 2.8, 6, 1600), at: 200 }, { ...lightUp("center", 3, 7, 600), at: 1950 }, burst("center", "rise", 60, 3.6, { at: 1950, lasts: 1400, pull: -1, size: 0.035, tint: "core" }), { ...leave("ring", "center", 2.2, 800, 200), at: 1950 },
  ]),
  "blade-barrier": buildZone(WHETTED, "blade-swing", [
    toss("blade", "center", "swirl", 60, 3.4, 0.24, { lasts: 4200, pull: 0, tint: "core" }),
    toss("blade", "center", "swirl", 60, -3.4, 0.24, { at: 200, lasts: 4000, pull: 0, tint: "body" }),
    ...drawRow("sword", [[-2.4, 0], [-1.2, 0], [0, 0], [1.2, 0], [2.4, 0]], 0.75, 3400, { stands: "floor", motion: "drop", tint: "body" }, 140),
    ...drawRow("sword", [[1.8, -0.7], [0.6, -0.7], [-0.6, -0.7], [-1.8, -0.7]], 0.6, 2800, { at: 700, stands: "chest", motion: "turn", tint: "edge" }, 140),
    ...[500, 1200, 1900].map((at): EffectStep => ({ kind: "slash", from: "impact", at, lasts: 500, form: "cut", size: 1.3 })),
    leave("blown", "center", 3, 3600, 500),
  ]),
  "prismatic-wall": buildZone(SPECTRUM, "shield-glass", [
    ...(["body", "core", "dark", "edge"] as const).flatMap((tint, layer): EffectStep[] =>
      drawRow("pane", [[(layer - 1.5) * 1.15, 0], [(layer - 1.5) * 1.15, 0.05]], 1.25, 4600 - layer * 500, { at: layer * 500, stands: "floor", tint })),
    ...(["body", "core", "dark", "edge"] as const).map((tint, layer) => burst("center", "rise", 26, 1.6, { at: layer * 500, lasts: 2000, pull: -0.5, size: 0.05, tint })),
    ...[0, 1000].map((at): EffectStep => ({ ...lightUp("center", 2.4, 7, 500), at })),
    leave("light", "center", 3, 4200, 900),
  ]),
  tsunami: buildZone(BREAKERS, "step-puddle", [
    ...drawRow("wave", [[-1.3, 3], [1.3, 3]], 1.5, 3400, { stands: "floor", tint: "edge" }),
    ...drawRow("wave", [[-2.2, 1.2], [0, 1.2], [2.2, 1.2]], 1.6, 3400, { at: 500, stands: "floor", motion: "swing", tint: "body" }),
    ...drawRow("wave", [[-1.3, -0.6], [1.3, -0.6]], 1.75, 3400, { at: 1100, stands: "floor", motion: "close", tint: "core" }),
    leave("pool", "center", 4.5, 4800, 1400),
    puff("mist", "center", 2.8, 3600, 1400, { at: 600, strength: 0.4, swirl: 0.6 }),
    ...[500, 1200, 1900].map((at) => toss("grain", "center", "ball", 60, 6, 0.09, { at, lasts: 1100, pull: 7, tint: "core" })),
    { ...lightUp("center", 1.6, 8, 700), at: 1100 },
  ]),
  "wall-of-ice": buildZone(RIME, "frost-blast", [
    build("wall", "center", 5, 2.5, 5200, { matter: "ice", opensMs: 1400, glow: 0.6 }),
    toss("shard", "center", "inward", 70, 2.4, 0.13, { at: 200, lasts: 1500, pull: 0, tint: "core" }),
    { kind: "crystals", from: "impact", at: 700, lasts: 4300, opensMs: 700, amount: 26, size: 0.9, meters: 2.4, matter: "ice" },
    toss("shard", "center", "ball", 40, 4, 0.12, { at: 1450, lasts: 1100, pull: 10, tint: "body" }), { ...lightUp("center", 2.2, 7, 600), at: 1450 },
    puff("frost", "center", 2.6, 3400, 900, { at: 500, strength: 0.45, swirl: 0.3 }), leave("frost", "center", 3.2, 5400, 900),
  ]),
  "wall-of-thorns": buildZone(BRAMBLE, "step-grass", [
    { kind: "crystals", from: "impact", at: 200, lasts: 4400, opensMs: 800, amount: 26, size: 0.75, meters: 2.2, matter: "stone" },
    ...drawRow("arch", [[-1.5, 0], [0, 0.15], [1.5, 0]], 1.3, 4200, { stands: "floor", tint: "body" }, 260),
    ...drawRow("arch", [[-0.75, -0.2], [0.75, -0.2]], 1.05, 3800, { at: 700, stands: "floor", tint: "core" }, 220),
    toss("leaf", "center", "swirl", 40, 1.4, 0.16, { at: 500, lasts: 3400, pull: 0.2, tint: "body" }),
    toss("shard", "center", "ball", 60, 2.4, 0.22, { at: 700, lasts: 3600, pull: 0, tint: "core" }),
    leave("roots", "center", 2.8, 4600, 900),
  ]),
  "breath-of-nightshade": buildFan(BELLADONNA, [say("mist-out", "source", 0.7)], [
    puff("murk", "center", null, 2600, 900, { strength: 0.3, swirl: 2 }),
    toss("petal", "center", "cone", 90, 9, 0.17, { opensMs: 700, lasts: 2200, tint: "body" }),
    toss("petal", "center", "cone", 45, 9, 0.14, { at: 350, opensMs: 900, lasts: 2200, tint: "core" }),
    toss("petal", "center", "swirl", 50, 2.6, 0.15, { at: 300, lasts: 2400, pull: -0.2, tint: "edge" }),
    figure("flower", "targets", 0.45, 2200, { at: 700, motion: "turn", tint: "core" }),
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
    figure("wings", "source", 1.35, 3400, { tint: "body" }),
    figure("wings", "source", 1, 3000, { at: 250, tint: "core" }),
    { ...puff("blaze", "source", 1.1, 2400, 500, { strength: 0.55, swirl: 1 }) },
    circle("wrap", "source", 0.75, 0, 5, 2600),
    burst("source", "rise", 60, 2, { lasts: 1900, pull: -1, size: 0.045, tint: "body" }),
    puff("fire", "center", null, 900, 300, { at: 500, strength: 0.6 }),
    spray(60, 420, { at: 500, tint: "core" }),
    lightUp("source", 2.6, 6, 1600),
  ], [say("fire-gather", "source", 0.5), say("fire-burst", "source", 0.65, { at: 250 })]),
  "investiture-of-ice": present("cone", ERMINE, [
    gather(0.16, 16),
    figure("crown", "source", 0.38, 3200, { stands: "chest", shift: [0, 0, 0.15], tint: "core" }),
    circle("wrap", "source", 0.55, 8, 2, 2600),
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
    figure("spiral", "targets", 0.7, 2800, { at: 500, stands: "chest", motion: "turn", tint: "body" }),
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
    figure("halo", "source", 0.55, 1900, { from: "start", stands: "chest", tint: "core" }),
    figure("halo", "source", 0.34, 1900, { from: "start", stands: "chest", tint: "body" }),
    puff("jet", "center", null, 2000, 240, { strength: 1, swirl: 0 }),
    puff("glow", "center", null, 2400, 300, { strength: 0.35, swirl: 0 }),
    spray(90, 320, { tint: "core" }),
    leave("light", "center", null, 3000, 320),
    lightUp("source", 3.4, 9, 900),
    onHit(lightUp("targets", 2.6, 4, 500)),
  ], [say("radiant-hit", "source", 0.75), say("fire-launch", "source", 0.4)], 420),
  "antimagic-field": present("aura", DISPEL, [
    { ...circle("sigil", "center", 3, 6, 3, 3600), from: "start", breaksAt: 1500 },
    { ...circle("sigil", "center", 2.3, 4, 2, 3200), from: "start", breaksAt: 1700 },
    ...drawRow("gear", ringShifts(2.6, 5), 0.4, 2600, { stands: "floor", motion: "shatter", tint: "body" }, 90),
    toss("blade", "center", "swirl", 70, 0.8, 0.17, { at: 1300, lasts: 3200, pull: 0.3, tint: "body" }),
    toss("grain", "center", "rise", 50, 1, 0.07, { at: 1500, lasts: 2200, pull: 2, tint: "edge" }),
    leave("ring", "center", null, 4200, 800),
  ], [say("weave-cut", "source", 0.7), say("veil-fall", "source", 0.45, { at: 700 })]),
  "globe-of-invulnerability": present("aura", BULWARK, [
    gather(0.2, 16),
    figure("bubble", "source", 2.7, 4600, { stands: "floor", tint: "body" }),
    circle("sigil", "center", 3, 0, 2, 4600),
    ...([[[-2, -0.4], "chest", 800], [[1.8, 0.2], "overhead", 1500], [[0.2, -2.2], "chest", 2200]] as const).flatMap(([shift, stands, at]) =>
      [0.3, 0.6, 0.9].map((size, ring) => figure("halo", "source", size, 1100, { at: at + ring * 180, stands, shift, tint: ring ? "body" : "core" }))),
    ...[800, 1500, 2200].map((at): EffectStep => ({ ...lightUp("center", 1.6, 5, 260), at })),
    leave("ring", "center", null, 2600, 900),
  ], [say("shield-glass", "source", 0.65), say("shield-block", "source", 0.4, { at: 800 }), say("shield-block", "source", 0.3, { at: 1600 })]),
  "holy-aura": present("aura", SERAPH, [
    gather(0.14, 12),
    figure("wings", "source", 1.5, 4200, { tint: "body" }),
    figure("wings", "targets", 1.15, 3800, { at: 500, tint: "core" }),
    figure("halo", "targets", 0.42, 3400, { at: 700, tint: "body" }),
    toss("feather", "targets", "rise", 14, 1, 0.14, { at: 700, lasts: 2400, pull: 0.4, tint: "core" }),
    circle("sigil", "center", 3.4, 0, 2, 4200),
    leave("light", "center", null, 4800, 1200),
    lightUp("source", 2.4, 9, 1600),
  ], [say("radiant-hit", "source", 0.55), say("spirits-rise", "source", 0.55)]),
};
