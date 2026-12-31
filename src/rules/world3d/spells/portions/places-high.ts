import type { EffectPresentation, EffectSound, FigureStep, SlashStep } from "../effect-steps";
import { SHAFT_FALLS_MS } from "../effect-timing";
import { build, buildZone, burst, circle, figure, gather, leave, paint, present, puff, rift, say, toss, drape, limb, lightUp, summon } from "../presentation-parts";

type Shift = NonNullable<FigureStep["shift"]>;

const standGlyph = (form: FigureStep["form"], size: number, at: number, lasts: number, shift: Shift = [0, 0], more: Partial<FigureStep> = {}) =>
  figure(form, "center", size, lasts, { at, shift, stands: "floor", ...more });
const layGlyph = (form: FigureStep["form"], size: number, at: number, lasts: number, shift: Shift = [0, 0], more: Partial<FigureStep> = {}) =>
  standGlyph(form, size, at, lasts, shift, { stands: "ground", ...more });
const slash = (form: SlashStep["form"], size: number, at: number, lasts: number): SlashStep => ({ kind: "slash", from: "impact", at, lasts, form, size });
const withSounds = (shown: EffectPresentation, ...sounds: readonly EffectSound[]): EffectPresentation => ({ ...shown, sounds: [...shown.sounds, ...sounds] });

export const PLACES_HIGH_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "arcane-gate": buildZone(paint("#e8fbff", "#30b8ff", "#8040e0", "#08102c"), "weave-hold", [
    ...([-1.5, 1.5] as const).flatMap((side) => [
      standGlyph("bubble", 1.15, 0, 3600, [side, 0], { tint: "body" }),
      standGlyph("bubble", 0.95, 350, 3200, [side, 0.15], { motion: "turn", tint: "edge" }),
      standGlyph("spiral", 0.65, 700, 2800, [side, 0], { motion: "turn", tint: "core" }),
    ]),
    burst("center", "swirl", 50, 2.6, { at: 500, lasts: 2200, pull: -0.2, tint: "core" }),
    leave("ring", "center", 2.4, 3600),
  ]),
  "blade-of-disaster": withSounds(buildZone(paint("#d9dbe6", "#2b2c36", "#6c6f80", "#020203"), "blade-swing", [
    puff("murk", "center", 0.8, 3600, 300, { strength: 0.6, swirl: -2 }), toss("grain", "center", "inward", 70, 2, 0.04, { lasts: 1000, pull: 0, tint: "dark" }),
    limb("sword", "smoke", "center", 2.4, 4200, { opensMs: 700, rise: 0.35, glow: 0.6 }), slash("cut", 1.5, 1000, 1100), slash("cut", 1.2, 1700, 1100),
    rift("slit", "void", "center", 0.45, 2.3, 3600, { at: 1050, opensMs: 300, aside: -0.75, turn: 0.35, glow: 1.2 }), rift("slit", "void", "center", 0.35, 1.7, 2900, { at: 1750, opensMs: 300, aside: 0.8, turn: -0.4, glow: 1.2 }),
    { ...lightUp("center", 1.8, 5, 260), at: 1000 }, { ...leave("cracks", "center", 1.8, 4000, 200), at: 1000 }, toss("shard", "center", "ball", 30, 4, 0.1, { at: 1000, lasts: 1000, pull: 9, tint: "edge" }),
  ]), say("weave-cut", "center", 0.6, { at: 1000 })),
  "bones-of-the-earth": withSounds(buildZone(paint("#e0d4bc", "#9a8666", "#665440", "#2c2218"), "body-fall", [
    { kind: "crystals", from: "impact", at: 0, lasts: 4200, opensMs: 500, amount: 9, size: 3.4, meters: 2.6, matter: "stone" },
    { kind: "crystals", from: "impact", at: 250, lasts: 3800, opensMs: 400, amount: 22, size: 0.45, meters: 3.2, matter: "stone", breaks: true },
    toss("grain", "center", "ball", 70, 4.5, 0.11, { pull: 10, lasts: 1300, tint: "dark" }),
    leave("cracks", "center", 4, 4400, 300),
    puff("mist", "center", 2.4, 1800, 500, { strength: 0.4 }),
  ]), say("step-gravel", "center", 0.7, { at: 250 })),
  "clone": buildZone(paint("#fff0b8", "#f0a018", "#a86408", "#2c1a02"), "ice-settle", [
    standGlyph("bubble", 1.15, 0, 4200, [1.5, 0], { tint: "body" }),
    standGlyph("person", 0.75, 600, 3600, [1.5, 0], { motion: "rise", tint: "core" }),
    standGlyph("drop", 0.28, 150, 900, [1.5, 0], { motion: "drop", tint: "core" }),
    puff("glow", "center", 0.9, 3200, 900, { at: 300, swirl: 0.15, strength: 0.6 }),
    leave("slick", "center", 1.6, 4200, 1100),
    toss("coin", "center", "rise", 26, 0.5, 0.05, { lasts: 2600, pull: -0.15, tint: "core" }),
  ]),
  "demiplane": buildZone(paint("#dcdce4", "#6c6a78", "#38363f", "#050406"), "door-open", [
    drape("murk", "upright", "center", 1.7, 2.6, 2000, { motion: "rise", opacity: 0.95, tint: "dark" }), build("door", "center", 1.4, 2.3, 5200, { at: 350, opensMs: 1000, glow: 0.2 }),
    rift("arch", "void", "center", 1, 1.95, 4200, { at: 1300, opensMs: 700, glow: 0.8 }), puff("murk", "center", 1.4, 4200, 900, { at: 900, swirl: 0.1, strength: 0.8 }),
    toss("grain", "center", "inward", 60, 1.4, 0.04, { at: 1500, lasts: 2400, pull: 0, tint: "core" }), leave("slick", "center", 1.7, 5000, 700), { ...leave("dust", "center", 1.6, 3000, 300), at: 1200 },
  ]),
  "drawmijs-instant-summons": buildZone(paint("#e0ecff", "#2860f0", "#1830a0", "#060c30"), "shield-glass", [
    standGlyph("gem", 0.65, 0, 800, [0, 0], { motion: "drop", tint: "body" }),
    standGlyph("gem", 0.7, 700, 1100, [0, 0], { motion: "shatter", tint: "edge" }),
    toss("shard", "center", "ball", 30, 2.6, 0.08, { at: 750, pull: 5, lasts: 1100, tint: "body" }),
    standGlyph("key", 0.8, 900, 2400, [0, 0], { motion: "rise", tint: "core" }),
    { ...lightUp("center", 2, 4, 900), at: 800 },
    leave("ring", "center", 0.9, 2800, 600),
  ]),
  "druid-grove": buildZone(paint("#e8ffc0", "#60a840", "#2c6020", "#101c08"), "step-grass", [
    leave("roots", "center", 4.2, 5200, 1500),
    ...([[-1.6, -0.6], [-0.5, -0.1], [0.5, 0.4], [1.6, 0.9], [1.3, -0.8], [-1.2, 1]] as const).map((shift, index) => layGlyph("footprints", 0.4, index * 220, 3600, shift, { tint: "core" })),
    ...([[-2.2, 0.8], [2.2, 0.2], [0.3, 2]] as const).map((shift, index) => standGlyph("tree", 0.9, 500 + index * 250, 3400, shift, { tint: index ? "edge" : "body" })),
    puff("mist", "center", 3.2, 4200, 1600, { at: 500, swirl: 0.3, strength: 0.3 }),
    toss("leaf", "center", "swirl", 34, 1.2, 0.12, { lasts: 2800, pull: -0.1 }),
  ]),
  "fire-storm": withSounds(buildZone(paint("#fff4b0", "#ff2e08", "#b00800", "#2a0800"), "fire-burst", [
    ...[-1.4, 0, 1.4].flatMap((ahead, row) => (row % 2 ? [-0.75, 0.75] : [-1.5, 0, 1.5]).map((side) => standGlyph("flame", 0.6, row * 420, 2400, [side, ahead], { tint: row % 2 ? "core" : "body" }))),
    ...[0, 420, 840].map((at) => burst("center", "fan", 40, 4.2, { at, lasts: 900, pull: 2, size: 0.07, tint: "edge" })),
    ...[0, 420, 840].map((at) => ({ ...lightUp("center", 3.2, 9, 320), at })),
    puff("blaze", "center", 2.8, 2200, 900, { at: 600, strength: 0.55 }),
    leave("scorch", "center", 3.4, 4400, 1100),
  ]), say("fire-hit", "center", 0.55, { at: 420 }), say("fire-embers", "center", 0.45, { at: 900 })),
  "forbiddance": withSounds(buildZone(paint("#fff8e0", "#e8c040", "#a07010", "#241a04"), "shield-block", [
    circle("sigil", "center", 2.4, 0, 1, 4200),
    leave("light", "center", 2.6, 4400, 1400),
    ...[0, 1, 2, 3, 4, 5].map((index) => {
      const turn = (index * Math.PI) / 3;
      return layGlyph("cross", 0.45, (index % 3) * 450, 3000, [Math.cos(turn) * 2.4, Math.sin(turn) * 2.4], { tint: "core" });
    }),
    ...[0, 450, 900].map((at, index) => standGlyph("shield", 0.45, at + 700, 2200, [(index - 1) * 1.1, 0.3], { tint: "body" })),
  ]), say("weave-hold", "center", 0.45, { at: 450 })),
  "gate": withSounds(buildZone(paint("#fff4d8", "#a89078", "#f0b45a", "#1c1410"), "door-open", [
    burst("center", "inward", 90, 3.4, { lasts: 1100, pull: 0, tint: "core" }),
    rift("round", "passage", "center", 2.7, 2.7, 4600, { at: 250, opensMs: 900 }),
    { ...lightUp("center", 3.6, 9, 1600), at: 700 },
    toss("shard", "center", "ball", 22, 3.4, 0.11, { at: 900, lasts: 1500, pull: 9, tint: "body" }),
    burst("center", "rise", 40, 1.2, { at: 1400, lasts: 2600, pull: -0.3, size: 0.02, tint: "edge" }),
    leave("light", "center", 2.2, 3800, 800),
    { ...leave("dust", "center", 2.4, 2600, 500), at: 3900 },
  ]), say("arcane-gather", "center", 0.55, { at: 500 }), say("heavy-thump", "center", 0.6, { at: 950 })),
  "guards-and-wards": withSounds(buildZone(paint("#e8f0f8", "#8898b0", "#4a5870", "#161c28"), "door-close", [
    puff("mist", "center", 2.6, 5200, 1400, { swirl: 0.2, strength: 0.35 }),
    standGlyph("ladder", 1.1, 0, 3400, [-0.2, 0.7], { motion: "rise", tint: "core" }),
    ...[-1.7, 0, 1.7].map((side, index) => standGlyph("lock", 0.55, 600 + index * 450, 2800 - index * 300, [side, -0.5], { motion: "close", tint: "core" })),
  ]), ...[1050, 1500].map((at) => say("door-close", "center", 0.5, { at }))),
  "heroes-feast": present("summon", paint("#fffae0", "#ffc850", "#c8781c", "#2e1c06"), [
    gather(0.16, 14),
    ...(["bread", "jug", "cup", "fish"] as const).flatMap((form, index) => [
      standGlyph("flame", 0.2, index * 380, 3800 - index * 300, [(index - 1.5) * 1.4, 0, 1.35], { tint: "body" }),
      standGlyph(form, 0.65, index * 380 + 200, 3600 - index * 300, [(index - 1.5) * 1.4, 0], { tint: "core" }),
    ]),
    ...[0, 380, 760, 1140].map((at) => ({ ...lightUp("center", 2, 4, 420), at })),
    burst("center", "rise", 60, 1.1, { at: 300, lasts: 3200, pull: -0.3, size: 0.04, tint: "core" }),
    leave("light", "center", 2.6, 4200, 1200),
  ], [say("spirits-rise", "center", 0.5), say("shield-glass", "center", 0.35, { at: 380 })], 240),
  "illusory-dragon": withSounds(buildZone(paint("#eef0f4", "#8b8f9c", "#50545f", "#121318"), "mist-in", [
    puff("murk", "center", 1.6, 1500, 500, { swirl: 2.4, strength: 0.5 }), toss("grain", "center", "inward", 90, 2.6, 0.03, { lasts: 1200, pull: 0 }),
    summon("drake", "smoke", "center", 1.5, 5200, { at: 200, opensMs: 1500, rise: 0.25, turn: 0.35, glow: 0.7 }), leave("slick", "center", 2.4, 5200, 1200),
    puff("mist", "center", 1.3, 900, 300, { at: 2200, swirl: 0.3, strength: 0.4 }), burst("center", "ball", 60, 5, { at: 2150, lasts: 1300, pull: 0.4, size: 0.04, tint: "core" }), { ...lightUp("center", 2, 7, 700), at: 2150 }, { ...leave("ring", "center", 3, 900, 500), at: 2150 },
  ]), say("mock-voice", "center", 0.55, { at: 2100 })),
  "miasma": withSounds(buildZone(paint("#f0ff90", "#a8c020", "#687808", "#222804"), "necrotic-hit", [
    puff("murk", "center", 3, 5600, 1200, { swirl: 0.5, strength: 0.85 }),
    puff("mist", "center", 2.2, 5200, 1600, { at: 400, swirl: -0.4, strength: 0.75 }),
    ...[-1.8, -0.6, 0.6, 1.8].map((side, index) => standGlyph("bricks", 0.62, index * 180, 4000, [side, 0], { motion: "rise", tint: index % 2 ? "core" : "body" })),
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
  "mirage-arcane": withSounds(buildZone(paint("#fff0ff", "#50d8d0", "#e070d0", "#10283a"), "mist-in", [
    standGlyph("mountain", 1.3, 0, 4200, [0, 2.2], { motion: "rise", tint: "edge" }),
    ...[-1.6, 1.6].map((side) => standGlyph("wave", 0.8, 350, 3800, [side, 1], { motion: "swing", tint: "body" })),
    ...[-0.9, 1.2].map((side, index) => standGlyph("tree", 0.65, 700 + index * 200, 3400, [side, -0.2], { motion: "rise", tint: "core" })),
    ...[0, 500, 1000].map((at, index) => ({ ...circle("sigil", "center", 3 - index * 0.8, 0, 1, 2400), at })),
    puff("glow", "center", 2.8, 3200, 1400, { at: 300, swirl: 1.2, strength: 0.4 }),
    leave("light", "center", 3.6, 4600, 1500),
  ]), say("weave-hum", "center", 0.45, { at: 400 })),
  "mordenkainens-magnificent-mansion": withSounds(buildZone(paint("#fff8d8", "#ffcc60", "#b07820", "#201404"), "door-open", [
    standGlyph("lock", 0.6, 0, 900, [0, 0], { tint: "core" }),
    standGlyph("lock", 0.65, 750, 900, [0, 0], { motion: "shatter", tint: "body" }),
    standGlyph("arch", 1.6, 900, 3400, [0, 0], { motion: "rise", tint: "body" }),
    standGlyph("door", 1.05, 1300, 3000, [0, 0.2], { motion: "rise", tint: "core" }),
    puff("glow", "center", 1.4, 3000, 700, { at: 1400, swirl: 0.2, strength: 0.75 }),
    { ...lightUp("center", 3.2, 8, 1800), at: 1300 },
    leave("light", "center", 2, 4000, 1600),
  ]), say("weave-cut", "center", 0.5, { at: 750 })),
  "mordenkainens-sword": withSounds(buildZone(paint("#f0f4ff", "#7890ff", "#5830d0", "#0c0830"), "arcane-gather", [
    ...([[-1.2, 0], [1.2, 0.2], [0.2, 1.1]] as const).map((shift, index) => standGlyph("pane", 0.45, index * 130, 1000, shift, { motion: "close", tint: index % 2 ? "edge" : "body" })),
    toss("shard", "center", "inward", 40, 2.6, 0.1, { lasts: 900, pull: 0, tint: "core" }),
    standGlyph("sword", 1.45, 800, 3000, [0, 0], { motion: "rise", tint: "core" }),
    slash("parry", 1, 1500, 900),
    circle("sigil", "center", 1, 4, 2, 3600),
  ]), say("force-hit", "center", 0.6, { at: 1400 })),
  "move-earth": withSounds(buildZone(paint("#e8c890", "#a87838", "#6c4818", "#241604"), "step-gravel", [
    drape("rock", "plate", "center", 7.5, 7.5, 4600, { motion: "roll", bend: 0.6, opacity: 0.9, tint: "edge", trim: "body" }),
    ...[0, 450, 900].map((at) => toss("grain", "center", "fan", 40, 3, 0.1, { at, lasts: 1100, pull: 9, tint: "body" })),
    leave("dust", "center", 4.2, 4600, 1600),
  ]), say("heavy-thump", "center", 0.55, { at: 450 })),
  "octarine-sword": buildZone(paint("#f4ffd0", "#c0ff50", "#d030ff", "#1a0428"), "blade-hit", [
    standGlyph("sword", 1.3, 0, 3000, [-0.18, 0], { motion: "swing", tint: "edge" }),
    standGlyph("sword", 1.3, 0, 3000, [0.18, 0], { motion: "swing", tint: "body" }),
    slash("cut", 1.5, 650, 1000),
    ...[-0.9, 0.9].map((side) => standGlyph("pane", 0.75, 850, 1900, [side, 0.3], { motion: "shatter", tint: side < 0 ? "body" : "edge" })),
    toss("shard", "center", "swirl", 36, 2, 0.08, { at: 700, lasts: 2000, pull: -0.1, tint: "body" }),
    { ...lightUp("center", 2.6, 6, 700), at: 600 },
    leave("ring", "center", 1.3, 3000, 700),
  ]),
  "programmed-illusion": withSounds(buildZone(paint("#fff0fa", "#f088d0", "#8858c0", "#241028"), "weave-hold", [
    figure("hourglass", "center", 0.6, 1400),
    standGlyph("bell", 0.6, 800, 1300, [1.1, 0], { motion: "swing", tint: "core" }),
    puff("glow", "center", 1.1, 2400, 500, { at: 1500, strength: 0.65 }),
    standGlyph("mask", 1, 1600, 2600, [0, 0], { motion: "rise", tint: "body" }),
    standGlyph("bird", 0.45, 1900, 2300, [-1.2, 0], { motion: "rise", tint: "core" }),
    circle("sigil", "center", 1.2, 3, 1, 4200),
  ]), say("missile-note", "center", 0.7, { at: 850 })),
  "project-image": withSounds(buildZone(paint("#f0ffff", "#80e0e8", "#3888b0", "#082030"), "spell-pass", [
    ...([[-1.8, 0], [1.8, 0], [0, 1.8], [0, -1.4]] as const).map((shift, index) => standGlyph("arrow", 0.4, index * 120, 1100, shift, { motion: "close", tint: "body" })),
    burst("center", "inward", 110, 3.2, { lasts: 1400, pull: 0, tint: "core" }),
    { ...circle("wrap", "center", 0.6, 0, 2, 2800), at: 900 },
    standGlyph("person", 0.85, 1100, 2600, [0, 0], { motion: "rise", tint: "core" }),
    puff("mist", "center", 0.7, 2600, 700, { at: 900, swirl: 0.3, strength: 0.5 }),
    leave("light", "center", 1.3, 3400, 900),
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
    standGlyph("cauldron", 1.05, 0, 4200, [0, 0], { motion: "rise", tint: "core" }),
    ...([[-0.9, 0.1], [-0.45, 0.8], [0.45, 0.8], [0.9, 0.1], [0.3, -0.6], [-0.35, -0.6]] as const).map((shift, index) => standGlyph("bubble", 0.22 + (index % 3) * 0.08, 400 + index * 230, 1700, shift, { motion: "rise", tint: "body" })),
    ...[-0.6, 0.6].map((side) => standGlyph("flame", 0.35, 700, 3200, [side, -0.5], { tint: "edge" })),
    burst("center", "rise", 46, 1.4, { at: 500, lasts: 2800, pull: -0.3, size: 0.06, tint: "body" }),
    puff("blaze", "center", 0.8, 2600, 900, { at: 700, strength: 0.6 }),
    leave("slick", "center", 1.3, 4400, 1000),
  ]), say("fire-gather", "center", 0.45, { at: 700 })),
  "temple-of-the-gods": withSounds(buildZone(paint("#fffef0", "#f3e2ae", "#c2a05a", "#4a3c20"), "spirits-rise", [
    build("temple", "center", 5, 3.4, 6200, { opensMs: 1900, glow: 0.5 }), leave("light", "center", 3.2, 6000, 1500), leave("dust", "center", 3.4, 3200, 700),
    ...[0, 500, 1000].map((at) => toss("grain", "center", "ball", 40, 3.4, 0.07, { at, lasts: 1100, pull: 9, tint: "dark" })), puff("glow", "center", 1.6, 2400, 300, { at: 1900, strength: 0.4 }),
    { ...lightUp("center", 3, 10, 2200), at: 1900 }, burst("center", "rise", 60, 1.4, { at: 1900, lasts: 2800, pull: -0.4, size: 0.035, tint: "core" }),
  ]), say("heavy-thump", "center", 0.6, { at: 500 }), say("radiant-hit", "center", 0.5, { at: 1900 })),
  "transport-via-plants": withSounds(buildZone(paint("#f0ffc8", "#88c048", "#7a5028", "#14200a"), "step-wood", [
    standGlyph("tree", 1.6, 0, 3600, [0, 0.3], { motion: "rise", tint: "edge" }),
    ...[-0.75, 0.75].map((side) => standGlyph("pane", 0.95, 800, 1600, [side, 0], { motion: "shatter", tint: "edge" })),
    standGlyph("arch", 1.25, 1200, 2800, [0, 0], { tint: "body" }),
    standGlyph("tree", 0.85, 1500, 2500, [0, -0.1], { motion: "rise", tint: "core" }),
    toss("leaf", "center", "ball", 50, 2.2, 0.13, { at: 1100, lasts: 2200, pull: 1.2, tint: "body" }),
    leave("roots", "center", 2, 3800, 900),
  ]), say("mist-in", "center", 0.5, { at: 1100 })),
};
