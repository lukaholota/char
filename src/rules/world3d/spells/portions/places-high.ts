import type { EffectPresentation, EffectSound, FigureStep, SlashStep } from "../effect-steps";
import { SHAFT_FALLS_MS } from "../effect-timing";
import { buildZone, burst, circle, figure, gather, leave, lick, lightUp, paint, present, puff, say, toss, drape, prop, build, rift, double, pour, grow, thread, inscribe, summon, react, limb, fume, whirl } from "../presentation-parts";

type Shift = NonNullable<FigureStep["shift"]>;

const standGlyph = (form: FigureStep["form"], size: number, at: number, lasts: number, shift: Shift = [0, 0], more: Partial<FigureStep> = {}) =>
  figure(form, "center", size, lasts, { at, shift, stands: "floor", ...more });
const slash = (form: SlashStep["form"], size: number, at: number, lasts: number): SlashStep => ({ kind: "slash", from: "impact", at, lasts, form, size });
const withSounds = (shown: EffectPresentation, ...sounds: readonly EffectSound[]): EffectPresentation => ({ ...shown, sounds: [...shown.sounds, ...sounds] });

export const PLACES_HIGH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "arcane-gate": buildZone(paint("#e8fbff", "#4aa8ec", "#4a34a8", "#08102c"), "weave-hold", [
    prop("lens", "glass", "center", "body", 2, 4200, { at: 250, count: 2, radius: 1.5, turn: 0.35, motion: "open", opensMs: 700, tint: "body", trim: "edge", glow: 1, ends: "break" }),
    burst("center", "inward", 60, 3, { lasts: 900, pull: 0, tint: "core" }), burst("center", "swirl", 50, 2.6, { at: 700, lasts: 2600, pull: -0.2, tint: "core" }),
    puff("glow", "center", 2, 1500, 500, { at: 400, swirl: 1.6, strength: 0.3 }), leave("light", "center", 2.4, 4000, 700), lightUp("center", 3, 7, 1400, { at: 500 }),
  ]),
  "blade-of-disaster": withSounds(buildZone(paint("#d9dbe6", "#2b2c36", "#6c6f80", "#020203"), "blade-swing", [
    puff("murk", "center", 0.8, 3600, 300, { strength: 0.6, swirl: -2 }), toss("grain", "center", "inward", 70, 2, 0.04, { lasts: 1000, pull: 0, tint: "dark" }),
    limb("sword", "smoke", "center", 2.4, 4200, { opensMs: 700, rise: 0.35, glow: 0.6 }), { kind: "crack", from: "impact", at: 1000, lasts: 4000, course: "outward", ways: 2, meters: 1.7, width: 0.55, ember: 0 }, { kind: "crack", from: "impact", at: 1700, lasts: 3300, course: "outward", ways: 2, meters: 1.1, width: 0.35, ember: 0 },
    rift("slit", "void", "center", 0.45, 2.3, 3600, { at: 1050, opensMs: 300, aside: -0.75, turn: 0.35, glow: 1.2 }), rift("slit", "void", "center", 0.35, 1.7, 2900, { at: 1750, opensMs: 300, aside: 0.8, turn: -0.4, glow: 1.2 }),
    { ...lightUp("center", 1.8, 5, 260), at: 1000 }, toss("shard", "center", "ball", 30, 4, 0.1, { at: 1000, lasts: 1000, pull: 9, tint: "edge" }),
  ]), say("weave-cut", "center", 0.6, { at: 1000 })),
  "bones-of-the-earth": withSounds(buildZone(paint("#e0d4bc", "#9a8666", "#665440", "#2c2218"), "body-fall", [
    { kind: "crystals", from: "impact", at: 0, lasts: 4200, opensMs: 500, amount: 9, size: 3.4, meters: 2.6, matter: "stone" },
    { kind: "crystals", from: "impact", at: 250, lasts: 3800, opensMs: 400, amount: 22, size: 0.45, meters: 3.2, matter: "stone", breaks: true },
    toss("grain", "center", "ball", 70, 4.5, 0.11, { pull: 10, lasts: 1300, tint: "dark" }),
    leave("cracks", "center", 4, 4400, 300),
    puff("mist", "center", 2.4, 1800, 500, { strength: 0.4 }),
  ]), say("step-gravel", "center", 0.7, { at: 250 })),
  "clone": buildZone(paint("#fff0b8", "#f0a018", "#a86408", "#2c1a02"), "ice-settle", [
    leave("slick", "center", 1.6, 4600, 1100),
    pour("pool", "center", 1, 0.95, 4600, { opensMs: 900, clear: 0.25 }),
    pour("jets", "center", 8, 0.12, 1800, { at: 300, radius: 0.8, clear: 0.35, foam: 0.2 }),
    double("solid", "center", "stand", [0, 0, 0], 3600, { at: 900, pose: "still", opensMs: 1100, glow: 0.4 }),
    pour("bubble", "center", 1, 1.05, 3300, { at: 1200, opensMs: 1100, clear: 0.75, glow: 0.3 }),
    { ...lightUp("center", 2, 4, 2200), at: 900 },
  ]),
  "demiplane": buildZone(paint("#dcdce4", "#6c6a78", "#38363f", "#050406"), "door-open", [
    build("door", "center", 1.4, 2.3, 5200, { at: 350, opensMs: 1000, glow: 0.2 }), rift("arch", "void", "center", 1, 1.95, 4200, { at: 1300, opensMs: 700, glow: 0.8 }),
    ...[0, 1300, 2000].map((at) => toss("shard", "center", "inward", 26, 2.2, 0.17, { at, lasts: 1300, pull: 0, tint: "body" })), toss("grain", "center", "inward", 50, 2, 0.06, { at: 1400, lasts: 2000, pull: 0, tint: "dark" }),
    puff("murk", "center", 1.2, 4200, 900, { at: 1300, swirl: 0.1, strength: 0.6 }), leave("dust", "center", 1.7, 5000, 700),
  ]),
  "drawmijs-instant-summons": buildZone(paint("#e0ecff", "#2860f0", "#1830a0", "#060c30"), "shield-glass", [
    prop("shard", "glass", "hand", "palm", 0.26, 900, { motion: "open", opensMs: 200, tint: "body", trim: "core", glow: 0.9, ends: "break" }),
    { ...lightUp("hand", 2.4, 4, 800), at: 800 },
    toss("shard", "hand", "ball", 34, 1.8, 0.06, { at: 800, lasts: 1000, pull: 6, tint: "body" }),
    burst("hand", "inward", 50, 1.6, { at: 900, lasts: 800, pull: 0, size: 0.04, tint: "core" }),
    prop("dagger", "metal", "hand", "palm", 0.85, 2800, { at: 1100, motion: "open", opensMs: 500, tint: "core", trim: "body", glow: 0.9, lift: 0.12 }),
  ]),
  "druid-grove": buildZone(paint("#e8ffc0", "#60a840", "#2c6020", "#101c08"), "step-grass", [
    fume("center", 3.6, 0.7, 5200),
    grow("shoot", "center", 14, 1.6, 2.6, 5200, { opensMs: 1800 }),
    grow("shoot", "center", 22, 0.7, 1.6, 4900, { at: 300, opensMs: 1400 }),
    grow("flower", "center", 24, 0.25, 2.2, 4400, { at: 900 }),
    toss("leaf", "center", "swirl", 40, 1.2, 0.13, { lasts: 3200, pull: -0.15 }),
  ]),
  "fire-storm": withSounds(buildZone(paint("#fff0a0", "#ff3a00", "#a80a00", "#1c0602"), "fire-burst", [
    ...whirl("fire", "center", 3.4, 6, 4600),
    puff("murk", "center", 4.5, 4400, 1600, { at: 700, strength: 0.55, swirl: 0.3 }),
    lick("bright", "center", 24, 2.8, 2.7, 4400, { at: 300 }),
    lick("bright", "center", 24, 1.7, 1.4, 4200, { at: 500 }),
    lick("bright", "targets", 24, 0.6, 0.2, 3600, { at: 300 }),
    toss("shard", "center", "ball", 30, 4, 0.13, { at: 250, lasts: 1500, pull: 9, tint: "dark" }),
    { kind: "crack", from: "impact", at: 0, lasts: 4200, course: "outward", ways: 9, meters: 3.4, width: 0.12, ember: 1 },
    ...[0, 420, 840, 1600, 2300].map((at) => burst("center", "rise", 44, 3.6, { at, lasts: 1100, pull: -0.6, size: 0.06, tint: "body" })),
    ...[0, 420, 840, 1300, 1800, 2300, 2800].map((at) => ({ ...lightUp("center", 3.4, 10, 520), at })),
    leave("scorch", "center", 3.4, 4600, 1100),
  ]), say("fire-hit", "center", 0.55, { at: 420 }), say("fire-embers", "center", 0.45, { at: 900 })),
  "forbiddance": withSounds(buildZone(paint("#fff8e0", "#e8c040", "#a07010", "#241a04"), "shield-block", [
    leave("light", "center", 2.6, 4600, 1400),
    ...[0, 900].map((at) => pour("crown", "center", 11, 0.55, 1100, { at, radius: 2.4, clear: 0.5, foam: 0.6 })),
    drape("weave", "dome", "center", 4.8, 2.3, 3600, { at: 900, motion: "rise", opacity: 0.6, tint: "body", trim: "core" }),
    burst("center", "rise", 40, 1, { at: 700, lasts: 2800, pull: -0.3, size: 0.04, tint: "core" }),
    { ...lightUp("center", 2.6, 8, 900), at: 1900 },
  ]), say("weave-hold", "center", 0.45, { at: 450 })),
  "gate": withSounds(buildZone(paint("#fff4d8", "#a89078", "#f0b45a", "#1c1410"), "door-open", [
    burst("center", "inward", 90, 3.4, { lasts: 1100, pull: 0, tint: "core" }),
    rift("round", "sky", "center", 2.7, 2.7, 4600, { at: 250, opensMs: 900 }),
    { ...lightUp("center", 3.6, 9, 1600), at: 700 },
    toss("shard", "center", "ball", 22, 3.4, 0.11, { at: 900, lasts: 1500, pull: 9, tint: "body" }),
    burst("center", "rise", 40, 1.2, { at: 1400, lasts: 2600, pull: -0.3, size: 0.02, tint: "edge" }),
    leave("light", "center", 2.2, 3800, 800),
    { ...leave("dust", "center", 2.4, 2600, 500), at: 3900 },
  ]), say("arcane-gather", "center", 0.55, { at: 500 }), say("heavy-thump", "center", 0.6, { at: 950 })),
  "guards-and-wards": withSounds(buildZone(paint("#e8f0f8", "#8898b0", "#4a5870", "#161c28"), "door-close", [
    fume("center", 3.2, 1, 5400),
    thread("net", "center", 6, 0.04, 4600, { at: 300, radius: 1.3, tall: 2.3, glow: 0.3 }),
    { ...lightUp("center", 2.2, 5, 700), at: 2700 },
  ]), ...[1050, 1500].map((at) => say("door-close", "center", 0.5, { at }))),
  "heroes-feast": present("summon", paint("#fffae0", "#ffc850", "#c8781c", "#2e1c06"), [
    gather(0.16, 14),
    drape("cloth", "plate", "center", 2.6, 1.2, 4600, { rise: 0.74, opacity: 1, tint: "core", trim: "edge" }),
    prop("jug", "metal", "center", "ground", 0.36, 3900, { at: 500, lift: 0.78, motion: "open", tint: "body", trim: "core", glow: 0.3 }),
    prop("candle", "bone", "center", "ground", 0.3, 4200, { at: 250, lift: 0.78, count: 2, radius: 0.95, motion: "open", tint: "core", trim: "body" }),
    prop("orb", "wood", "center", "ground", 0.14, 3600, { at: 800, lift: 0.78, count: 5, radius: 0.42, motion: "open", tint: "edge", trim: "body" }),
    prop("bone", "wood", "center", "ground", 0.32, 3400, { at: 1100, lift: 0.8, count: 3, radius: 0.68, points: "along", motion: "open", tint: "edge", trim: "core" }),
    ...[0, 380, 760, 1140].map((at) => ({ ...lightUp("center", 2, 4, 420), at })),
    burst("center", "rise", 60, 1.1, { at: 300, lasts: 3200, pull: -0.3, size: 0.035, tint: "core" }),
    leave("light", "center", 2.6, 4200, 1200),
  ], [say("spirits-rise", "center", 0.5), say("shield-glass", "center", 0.35, { at: 380 })], 240),
  "illusory-dragon": withSounds(buildZone(paint("#cfe4f6", "#a3a8b4", "#6b707c", "#16181f"), "mist-in", [
    puff("murk", "center", 1.2, 1100, 400, { swirl: 2.4, strength: 0.4 }), toss("grain", "center", "inward", 60, 2.6, 0.03, { lasts: 1100, pull: 0, tint: "dark" }),
    summon("drake", "veil", "center", 1.75, 5200, { at: 200, opensMs: 1500, rise: 0.25, turn: 0.35, glow: 0.9 }),
  ]), say("mock-voice", "center", 0.55, { at: 2100 })),
  "miasma": withSounds(buildZone(paint("#f0ff90", "#a8c020", "#687808", "#222804"), "necrotic-hit", [
    fume("center", 3, 1.9, 5600),
    burst("center", "rise", 70, 1.4, { at: 300, lasts: 3200, pull: -0.5, size: 0.07, tint: "body" }),
    leave("slick", "center", 3, 5400, 1600),
  ]), say("mist-out", "center", 0.5, { at: 300 })),
  "mighty-fortress": withSounds(buildZone(paint("#efe2c8", "#b39c78", "#806a4c", "#2a2014"), "shield-block", [
    build("fort", "center", 4.4, 2.1, 5600, { opensMs: 1900 }),
    ...[0, 500, 1000].map((at) => toss("grain", "center", "ball", 40, 4, 0.1, { at, pull: 11, lasts: 1200, tint: "dark" })),
    toss("shard", "center", "ball", 24, 4.4, 0.13, { at: 1000, pull: 11, lasts: 1300, tint: "body" }),
    leave("cracks", "center", 3.6, 5600, 500),
    leave("dust", "center", 4, 5000, 900),
  ]), say("step-stone", "center", 0.7, { at: 520 }), say("door-close", "center", 0.6, { at: 1100 }), say("heavy-thump", "center", 0.6, { at: 1800 })),
  "mirage-arcane": withSounds(buildZone(paint("#fff0ff", "#72843a", "#b0a078", "#23202a"), "mist-in", [
    puff("mist", "center", 3.2, 3000, 900, { at: 200, swirl: 1.2, strength: 0.2 }),
    grow("grass", "center", 30, 0.55, 1.4, 4600, { at: 200, sown: "patch", opensMs: 800, glow: 0.05 }),
    grow("grass", "center", 45, 0.65, 2.6, 4200, { at: 800, sown: "patch", opensMs: 900, glow: 0.05 }),
    grow("grass", "center", 45, 0.55, 3.6, 3600, { at: 1400, sown: "patch", opensMs: 900, glow: 0.05 }),
    grow("shoot", "center", 12, 0.7, 3.2, 3800, { at: 1200, opensMs: 900, glow: 0 }),
    { kind: "crystals", from: "impact", at: 500, lasts: 4200, opensMs: 1400, amount: 14, size: 0.4, meters: 3.2, matter: "stone" },
    leave("roots", "center", 3.6, 4600, 1500),
  ]), say("weave-hum", "center", 0.45, { at: 400 })),
  "mordenkainens-magnificent-mansion": withSounds(buildZone(paint("#ffd08a", "#9e9280", "#6e4a2a", "#221a12"), "door-open", [
    build("door", "center", 1.6, 2.5, 5200, { opensMs: 1400, glow: 0 }),
    rift("arch", "passage", "center", 1.5, 2.3, 4000, { at: 1100, onWall: 0, opensMs: 1500, glow: 0.8 }),
    prop("candle", "bone", "center", "ground", 0.5, 3800, { at: 1300, count: 2, radius: 1.3, turn: Math.PI / 2, motion: "open", tint: "core", trim: "edge" }),
    { ...lightUp("center", 2.4, 7, 3000), at: 1800 },
    leave("light", "center", 1.8, 3800, 1500),
  ]), say("weave-cut", "center", 0.5, { at: 1100 })),
  "mordenkainens-sword": withSounds(buildZone(paint("#f4faff", "#9cc0ee", "#4a72b8", "#141c34"), "arcane-gather", [
    burst("center", "inward", 50, 1.4, { lasts: 800, pull: -1, size: 0.035, tint: "core" }),
    prop("sword", "glass", "center", "behind", 1.8, 1500, { at: 350, points: "down", motion: "open", tint: "body", trim: "core", glow: 1, opensMs: 350 }),
    prop("sword", "glass", "center", "chest", 1.8, 1300, { at: 1800, motion: "swing", tint: "body", trim: "core", glow: 1, opensMs: 120 }),
    slash("cut", 1.4, 2100, 800),
    react("flinch", 0.9, 300, { at: 2250 }),
    prop("sword", "glass", "center", "behind", 1.8, 1600, { at: 3050, points: "down", motion: "hang", tint: "body", trim: "core", glow: 1, opensMs: 250, ends: "break" }),
    { ...lightUp("center", 2.4, 5, 450), at: 2200 },
  ]), say("force-hit", "center", 0.6, { at: 2200 })),
  "move-earth": withSounds(buildZone(paint("#e8c890", "#a87838", "#6c4818", "#241604"), "step-gravel", [
    drape("rock", "plate", "center", 7.5, 7.5, 4600, { motion: "roll", bend: 0.6, opacity: 0.9, tint: "edge", trim: "body" }),
    ...[0, 450, 900].map((at) => toss("grain", "center", "fan", 40, 3, 0.1, { at, lasts: 1100, pull: 9, tint: "body" })),
    leave("dust", "center", 4.2, 4600, 1600),
  ]), say("heavy-thump", "center", 0.55, { at: 450 })),
  "octarine-sword": buildZone(paint("#e8ffc8", "#3c3450", "#b050e8", "#120c1c"), "blade-hit", [
    prop("sword", "stone", "center", "chest", 1.5, 900, { motion: "open", opensMs: 450, tint: "body", trim: "edge", glow: 0.35 }),
    prop("sword", "stone", "center", "chest", 1.5, 1100, { at: 800, motion: "swing", opensMs: 100, tint: "body", trim: "edge", glow: 0.35, ends: "break" }),
    slash("cut", 1.5, 1150, 800),
    rift("slit", "void", "center", 0.12, 1.9, 2000, { at: 1350, opensMs: 120, rise: 0.25, glow: 1.6 }),
    react("flinch", 0.9, 300, { at: 1300 }),
    { ...lightUp("center", 2, 4, 500), at: 1300 },
  ]),
  "programmed-illusion": withSounds(buildZone(paint("#ead9b4", "#94825a", "#b8c8cc", "#342616"), "weave-hold", [
    burst("center", "rise", 60, 1.1, { lasts: 1800, pull: -0.3, size: 0.025, tint: "core" }),
    summon("ogre", "spirit", "center", 2.6, 4200, { at: 600, opensMs: 1800, glow: 0.25 }),
    burst("center", "rise", 24, 1.2, { at: 2600, lasts: 1600, pull: -0.3, size: 0.02, tint: "core" }),
  ]), say("missile-note", "center", 0.7, { at: 850 })),
  "project-image": withSounds(buildZone(paint("#eef6f6", "#b4c8cc", "#6c8488", "#142024"), "spell-pass", [
    double("solid", "center", "stand", [0, 0, 0], 4600, { from: "start", pose: "lag", opensMs: 900 }),
    ...[700, 1900, 3100].map((at) => burst("center", "rise", 12, 0.6, { at, lasts: 900, pull: -0.2, size: 0.02, tint: "core" })),
  ]), say("veil-fall", "center", 0.55, { at: 900 })),
  "storm-of-vengeance": withSounds(buildZone(paint("#f0f4ff", "#5868a0", "#303860", "#080a18"), "thunder-hit", [
    puff("murk", "center", 4.5, 6000, 1100, { swirl: 1.6, strength: 0.8 }),
    circle("crown", "center", 2.4, 0, 2, 1800),
    { ...circle("crown", "center", 2.8, 6, 2, 1800), at: 1400 },
    { ...circle("crown", "center", 3.2, 3, 3, 2400), at: 2800 },
    slash("shaft", 1.4, -SHAFT_FALLS_MS, 700),
    ...[1200, 2400].map((at) => slash("arcs", 1.6, at, 500)),
    ...[0, 1200, 2400].map((at) => ({ ...lightUp("center", 4.5, 12, 260), at })),
    toss("shard", "center", "fan", 90, 5, 0.07, { at: 1400, lasts: 2400, pull: 12, tint: "core" }),
    { kind: "vortex", from: "impact", at: 0, lasts: 4800, place: "center", turn: 1 },
    leave("dust", "center", 4.5, 5600, 1400),
  ]), ...[0, 1200, 2400].map((at) => say("lightning-crack", "center", 0.75, { at }))),
  "tashas-bubbling-cauldron": withSounds(buildZone(paint("#fbffa8", "#70d840", "#d06818", "#14240a"), "acid-hit", [
    prop("thorn", "metal", "center", "ground", 0.36, 4600, { count: 3, radius: 0.23, points: "down", motion: "open", tint: "dark", trim: "dark", opensMs: 500 }),
    prop("orb", "metal", "center", "ground", 0.7, 4600, { motion: "open", lift: 0.18, tint: "dark", trim: "dark", opensMs: 500 }),
    prop("ring", "metal", "center", "ground", 0.55, 4600, { motion: "open", lift: 0.82, tint: "dark", trim: "dark", opensMs: 500 }),
    lick("bright", "center", 16, 0.22, 0.28, 4000, { at: 450 }),
    drape("murk", "plate", "center", 0.48, 0.48, 4000, { at: 400, rise: 0.92, opacity: 1, tint: "body", trim: "core" }),
    ...[0, 1, 2, 3, 4, 5].map((pop) => prop("orb", "metal", "center", "ground", 0.11, 900, { at: 500 + pop * 420, lift: 0.88, count: 2 + (pop % 3), radius: 0.06 + (pop % 3) * 0.04, motion: "open", tint: "body", trim: "core", glow: 0.3 })),
    drape("murk", "upright", "center", 0.6, 0.9, 3800, { at: 700, rise: 0.95, motion: "rise", opacity: 0.5, tint: "body", trim: "core" }),
    burst("center", "rise", 36, 1, { at: 500, lasts: 2800, pull: -0.3, size: 0.04, tint: "body" }),
    leave("slick", "center", 1, 4400, 1000),
  ]), say("fire-gather", "center", 0.45, { at: 700 })),
  "temple-of-the-gods": withSounds(buildZone(paint("#ffd9a0", "#cdc8be", "#9d968a", "#4a443a"), "spirits-rise", [
    build("temple", "center", 5.4, 3.5, 6200, { matter: "marble", opensMs: 2200, glow: 0 }), leave("dust", "center", 3.4, 3200, 700),
    ...[0, 500, 1000].map((at) => toss("grain", "center", "ball", 40, 3.4, 0.07, { at, lasts: 1100, pull: 9, tint: "dark" })), { ...lightUp("center", 2.4, 8, 3600), at: 2000 },
  ]), say("heavy-thump", "center", 0.6, { at: 500 }), say("radiant-hit", "center", 0.5, { at: 1900 })),
  "transport-via-plants": withSounds(buildZone(paint("#e8dca0", "#9a9a5c", "#38521f", "#10160a"), "step-wood", [
    rift("arch", "hollow", "center", 0.9, 1.9, 3400, { at: 800, opensMs: 1200, glow: 0.6 }),
    grow("bramble", "center", 7, 1.4, 0.95, 4400, { at: 200, opensMs: 900, glow: 0 }),
    grow("shoot", "center", 26, 0.42, 1.1, 4400, { opensMs: 900, glow: 0 }),
    toss("leaf", "center", "swirl", 36, 2, 0.07, { at: 400, lasts: 3600, pull: -0.1, tint: "edge" }),
    react("vanish", 1, 1800, { at: 2200, place: "source" }),
  ]), say("mist-in", "center", 0.5, { at: 1100 })),
};
