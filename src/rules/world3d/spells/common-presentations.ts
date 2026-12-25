import type { CirclesStep, CloudLook, CloudStep, EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep, FlightStep, GatherStep, SparksStep, WashStep } from "./effect-steps";
import { SHAFT_FALLS_MS } from "./effect-timing";

/// Найуживаніші закляття обох редакцій. Кожна будівнича нижче — один тип механіки; рядок таблиці міняє лише колір, розмір і ритм.
const paint = (core: string, body: string, edge: string, dark: string): EffectPalette => ({ core, body, edge, dark });
const FLAME = paint("#fff0c2", "#ff7a1c", "#c22a06", "#4d4139");
const FROST = paint("#f6fcff", "#b4e2fa", "#5fb0e6", "#5d7c90");
const POISON = paint("#e6f7ae", "#8fb84a", "#476a2a", "#26331a");
const ACID = paint("#f4ffc0", "#a8d62f", "#54791a", "#2b3a0e");
const RADIANT = paint("#fffdf0", "#ffe08a", "#e0a63a", "#6a542a");
const MOON = paint("#f7fbff", "#b9d4ff", "#6d8fd8", "#28324a");
const THUNDER = paint("#f6f3ff", "#c3c8dd", "#7d86ab", "#30344a");
const GRAVE = paint("#d9d3e6", "#7b6a96", "#3b2b4d", "#0b0810");
const VIOLET = paint("#f0d9ff", "#a35bd6", "#5b2494", "#120819");
const LIFE = paint("#fff6d2", "#ffbe48", "#f08a12", "#6b5a32");
const ARCANE = paint("#f4f6ff", "#8fb4ff", "#4a5fe0", "#141a38");
const FOREST = paint("#e9ffc2", "#8ccf55", "#3f7d2c", "#1d2a12");

const present = (recipe: EffectRecipe, palette: EffectPalette, steps: readonly EffectStep[], sounds: readonly EffectSound[], windupMs = 200): EffectPresentation => ({ recipe, palette, windupMs, steps, sounds, lightShare: 0.5 });

const gather = (size: number, motes: number, lasts = 210): GatherStep => ({ kind: "gather", from: "start", at: 0, lasts, size, motes, swirl: 1 });
const say = (name: string, place: EffectSound["place"], gain: number, more: Partial<EffectSound> = {}): EffectSound => ({ name, from: "impact", at: 0, gain, place, ...more });
const burst = (place: SparksStep["place"], form: SparksStep["form"], amount: number, speed: number, more: Partial<SparksStep> = {}): SparksStep => ({ kind: "sparks", from: "impact", at: 0, lasts: 700, place, form, amount, speed, pull: 4, size: 0.026, tint: "body", ...more });
const lightUp = (place: CloudStep["place"], strength: number, meters: number, lasts = 300): EffectStep => ({ kind: "flash", from: "impact", at: 0, lasts, place, strength, meters });
const puff = (look: CloudLook, place: CloudStep["place"], meters: number | null, lasts: number, opensMs: number, more: Partial<CloudStep> = {}): CloudStep => ({ kind: "cloud", from: "impact", at: 0, lasts, place, look, meters, opensMs, swirl: 0.6, strength: 0.7, ...more });
const leave = (look: WashStep["look"], place: WashStep["place"], meters: number | null, lasts: number, opensMs = 450): WashStep => ({ kind: "wash", from: "impact", at: 0, lasts, place, look, meters, opensMs });
const circle = (form: CirclesStep["form"], place: CirclesStep["place"], radius: number, corners: number, count: number, lasts: number): CirclesStep => ({ kind: "circles", from: "impact", at: 0, lasts, place, form, radius, corners, count });

/// Струмінь із рук: фронт, хмара й іскри йдуть одним відліком і не виходять за межу зони.
function buildSpray(palette: EffectPalette, look: "jet" | "frost", sound: string, tints: readonly SparksStep["tint"][], mark?: "scorch"): EffectPresentation {
  const front = { from: "impact", at: 0, opensMs: 320 } as const;
  return present("cone", palette, [
    gather(0.15, 16),
    { ...puff(look, "center", null, look === "jet" ? 1150 : 1500, 320, { strength: look === "jet" ? 1 : 0.5 }), ...front },
    ...tints.map((tint) => burst("center", "cone", Math.ceil(110 / tints.length), 14, { ...front, lasts: 800, pull: 1, size: 0.03, tint })),
    lightUp("source", look === "jet" ? 2.6 : 1.3, 7, look === "jet" ? 700 : 450),
    ...(mark ? [leave(mark, "center", null, 2400, 420)] : []),
  ], [say(sound, "source", 0.75)]);
}

type BoltLook = { palette: EffectPalette; head: FlightStep["head"]; width: number; tailMs: number; speed: number; gapMs?: number; cloud: CloudLook; meters?: number; form: SparksStep["form"]; launch: string; hit: string; after?: readonly EffectStep[] };
/// Снаряд у ціль: влучання має власний слід, промах летить повз.
const buildBolt = ({ palette, head, width, tailMs, speed, gapMs = 120, cloud, meters = 0.7, form, launch, hit, after = [] }: BoltLook) => present("projectile", palette, [
  gather(0.17, 14),
  { kind: "flight", from: "flight", at: 0, path: "straight", head, width, tailMs, metersPerSecond: speed, minMs: 130, maxMs: 460, gapMs },
  puff(cloud, "targets", meters, 680, 130, { when: "hit" }),
  burst("targets", form, 34, 4.6, { when: "hit" }),
  burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" }),
  { kind: "flash", from: "impact", at: 0, lasts: 260, place: "targets", strength: 1.9, meters: 3.6, when: "hit" },
  ...after,
], [
  { name: launch, from: "flight", at: 0, gain: 0.5, place: "source" },
  say(hit, "targets", 0.75, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" }),
], 170);

/// Стовп згори в межах циліндра правила; падає під час замаху й торкається землі разом із числом.
const PILLAR_FALLS = 240;
const buildPillar = (palette: EffectPalette, lasts: number, strength: number, sound: string, after: readonly EffectStep[] = []) => present("pillar", palette, [
  gather(0.18, 16),
  puff("pillar", "center", null, lasts + PILLAR_FALLS, PILLAR_FALLS, { from: "start", swirl: 0, strength }),
  burst("center", "rise", 50, 2.2, { lasts: lasts * 0.7, pull: -0.8 }),
  lightUp("center", 3.4, 10, Math.min(1400, lasts * 0.5)),
  ...after,
], [say(sound, "center", 0.8)], PILLAR_FALLS);

/// Те, що лягає на місце й тримається.
const buildZone = (palette: EffectPalette, sound: string, steps: readonly EffectStep[]) => present("zone", palette, [gather(0.16, 14), ...steps], [say(sound, "center", 0.6)], 240);
const buildHaze = (palette: EffectPalette, look: CloudLook, strength: number, sound: string) => buildZone(palette, sound, [puff(look, "center", null, 6200, 1300, { swirl: 0.12, strength })]);

/// Чари на тілі: кола обіймають героя, корона лишається над головою.
const buildBoon = (palette: EffectPalette, circles: readonly CirclesStep[], more: readonly EffectStep[] = [], sound = "arcane-hit", recipe: "boon" | "curse" = "boon") => present(recipe, palette, [
  gather(0.14, 12), ...circles,
  burst("targets", "swirl", 26, 1.5, { lasts: 1300, pull: -0.3, size: 0.018, tint: "core" }),
  ...more,
], [say(sound, "targets", 0.55)]);

const buildCurse = (palette: EffectPalette, corners: number, sound: string) => buildBoon(palette, [circle("crown", "targets", 0.34, corners, 2, 2200)], [
  puff("murk", "targets", 0.8, 900, 220, { swirl: -1.4, strength: 0.5 }), burst("targets", "inward", 26, 1.4, { pull: 0 }),
], sound, "curse");

/// Прикликання: печать на землі, туман над нею, світло зсередини.
const buildSummon = (palette: EffectPalette, radius: number, corners: number, sound: string, after: readonly EffectStep[] = []) => present("summon", palette, [
  gather(0.18, 18), circle("sigil", "center", radius, corners, 2, 2600),
  leave("light", "center", radius * 1.15, 2300, 500),
  puff("mist", "center", radius * 0.95, 1900, 600, { at: 350, swirl: 2.4, strength: 0.6 }),
  burst("center", "rise", 46, 1.6, { at: 250, lasts: 1700, pull: -0.5, tint: "core" }),
  lightUp("center", 2, 5, 1400), ...after,
], [say(sound, "center", 0.65)]);

const buildBlast = (palette: EffectPalette, form: "ball" | "cone", place: "center" | "source", sound: string) => present("burst", palette, [
  gather(0.2, 16),
  { ...puff("mist", "center", null, 950, 240, { swirl: 0.2, strength: 0.28 }) },
  burst("center", form, 120, 12, { opensMs: 240, lasts: 650, pull: 1, size: 0.028, tint: "core" }),
  leave("ring", "center", null, 620), lightUp(place, 2.6, 8, 260),
], [say(sound, place, 0.95)]);

const buildHealing = (more: readonly EffectStep[] = []) => present("touch", LIFE, [
  gather(0.14, 14), circle("wrap", "targets", 0.5, 0, 2, 1300),
  burst("targets", "rise", 40, 0.9, { lasts: 1400, pull: -0.3, size: 0.034 }),
  puff("glow", "targets", 0.95, 1200, 420, { strength: 0.3 }), leave("light", "targets", 1.05, 1400), lightUp("targets", 1.8, 3, 1000), ...more,
], [say("heal-breath", "targets", 0.65)]);

const drawStrands = (form: "web" | "vines" | "thorns", amount: number, width: number): EffectStep => ({ kind: "strands", from: "impact", at: 0, lasts: 5200, place: "center", form, amount, width });
const FIRE_BOLT: BoltLook = { palette: FLAME, head: "flame", width: 0.07, tailMs: 240, speed: 52, cloud: "fire", form: "rise", launch: "fire-launch", hit: "fire-hit" };
const SLICK_SPLASH = leave("slick", "targets", 0.9, 2600, 160);
const ACID_SPLASH = buildBolt({ palette: ACID, head: "dart", width: 0.09, tailMs: 200, speed: 26, gapMs: 40, cloud: "mist", meters: 0.6, form: "fan", launch: "spell-pass", hit: "acid-hit", after: [SLICK_SPLASH] });

export const COMMON_SPELLS: Readonly<Record<string, EffectPresentation>> = {
  "burning-hands": buildSpray(FLAME, "jet", "fire-burst", ["body"], "scorch"),
  "dragons-breath": buildSpray({ ...FLAME, body: "#ff9a2e" }, "jet", "fire-burst", ["body"], "scorch"),
  "aganazzars-scorcher": buildSpray({ ...FLAME, body: "#ff641a" }, "jet", "fire-burst", ["body", "core"], "scorch"),
  "color-spray": buildSpray(paint("#ffe36e", "#ff5fae", "#4fc3ff", "#3a3350"), "frost", "arcane-hit", ["core", "body", "edge"]),
  "fire-bolt": buildBolt(FIRE_BOLT),
  "scorching-ray": buildBolt({ ...FIRE_BOLT, width: 0.055, tailMs: 380, speed: 64, gapMs: 210 }),
  "ray-of-frost": buildBolt({ palette: FROST, head: "dart", width: 0.085, tailMs: 460, speed: 46, cloud: "frost", form: "ball", launch: "frost-gather", hit: "frost-hit", after: [{ ...leave("frost", "targets", 1.3, 2600), when: "hit" }] }),
  "guiding-bolt": buildBolt({ palette: RADIANT, head: "dart", width: 0.13, tailMs: 420, speed: 44, cloud: "glow", meters: 0.95, form: "swirl", launch: "spell-pass", hit: "radiant-hit", after: [{ ...circle("crown", "targets", 0.36, 0, 2, 2200), when: "hit" }] }),
  "poison-spray": buildBolt({ palette: POISON, head: "shaft", width: 0.16, tailMs: 420, speed: 14, cloud: "mist", meters: 1.15, form: "fan", launch: "mist-out", hit: "acid-hit" }),
  "acid-splash": ACID_SPLASH,
  "sacred-flame": present("pillar", RADIANT, [
    gather(0.14, 12), { kind: "slash", from: "impact", at: -SHAFT_FALLS_MS, lasts: 900 + SHAFT_FALLS_MS, form: "shaft", size: 1.1, when: "hit" },
    burst("targets", "rise", 40, 2.4, { lasts: 1000, pull: -1.2, when: "hit" }), puff("glow", "targets", 0.8, 800, 160, { strength: 0.5, when: "hit" }), leave("light", "targets", 1, 1100, 160), lightUp("targets", 2.4, 4, 700),
  ], [say("radiant-hit", "targets", 0.7, { when: "hit" }), say("spell-pass", "targets", 0.35, { when: "miss" })]),
  "flame-strike": buildPillar(paint("#ffcf80", "#ff8a2a", "#d8420c", "#4d4139"), 1700, 1, "fire-burst", [puff("fire", "center", 2.6, 1500, 320, { at: 120, strength: 0.9 }), leave("scorch", "center", null, 6500, 200)]),
  "moonbeam": buildPillar(MOON, 4200, 0.95, "radiant-hit", [leave("light", "center", null, 4200, 200)]),
  "web": buildZone(paint("#ffffff", "#d9dde4", "#8d94a3", "#7d828c"), "veil-fall", [drawStrands("web", 96, 0.022)]),
  "entangle": buildZone({ ...FOREST, core: "#b5cc6a", edge: "#2f5a24" }, "step-grass", [drawStrands("vines", 80, 0.06), leave("roots", "center", null, 5600, 800)]),
  "spike-growth": buildZone(paint("#e0c99a", "#8b7442", "#454520", "#1d2110"), "step-grass", [drawStrands("thorns", 230, 0.11), leave("roots", "center", null, 5600, 800)]),
  "grease": buildZone(paint("#f3e8c4", "#8a7544", "#4a3c1e", "#1a150b"), "acid-hit", [leave("slick", "center", null, 5600, 700)]),
  "fog-cloud": buildHaze(paint("#f3f6f8", "#cfd8df", "#97a5b1", "#5f6b76"), "mist", 1.3, "mist-in"),
  "cloudkill": buildHaze(paint("#e9f3a0", "#a9b83c", "#59671c", "#262c0c"), "mist", 1.4, "mist-in"),
  "darkness": buildHaze(paint("#2a2438", "#0d0a16", "#07050c", "#020103"), "murk", 3.6, "necrotic-hit"),
  "bless": buildBoon(RADIANT, [circle("wrap", "targets", 0.5, 0, 2, 1500), circle("crown", "targets", 0.27, 0, 1, 2200)], [leave("light", "targets", 0.9, 1500)], "radiant-hit"),
  "guidance": buildBoon(LIFE, [circle("crown", "targets", 0.25, 0, 2, 1800)]),
  "shield-of-faith": buildBoon(RADIANT, [circle("wrap", "targets", 0.62, 0, 4, 1900)], [puff("glow", "targets", 1.05, 1300, 260, { strength: 0.3 })], "shield-glass"),
  "mage-armor": buildBoon(ARCANE, [circle("wrap", "targets", 0.52, 6, 4, 1900)], [puff("glow", "targets", 0.95, 1200, 260, { strength: 0.25 })]),
  "haste": buildBoon(paint("#fffbe0", "#ffd24f", "#3fc7d8", "#2b3a3c"), [circle("wrap", "targets", 0.55, 0, 3, 1100)], [
    { kind: "vortex", from: "impact", at: 0, lasts: 700, place: "targets", turn: -1 }, lightUp("targets", 1.5, 3),
  ]),
  "hex": buildCurse(VIOLET, 3, "necrotic-hit"),
  "hunters-mark": buildCurse(paint("#fff0c4", "#e07b2c", "#7e2d12", "#1c0d07"), 4, "arcane-hit"),
  "toll-the-dead": buildCurse(GRAVE, 0, "necrotic-hit"),
  "find-familiar": buildSummon(ARCANE, 0.9, 3, "arcane-hit"),
  "conjure-animals": buildSummon(FOREST, 1.7, 4, "spirits-rise", [leave("roots", "center", 2.2, 3600, 800)]),
  "spiritual-weapon": buildSummon(RADIANT, 0.62, 4, "radiant-hit"),
  "thunderwave": buildBlast(THUNDER, "cone", "source", "thunder-hit"),
  "shatter": buildBlast(paint("#ffffff", "#d3c9f2", "#8a78c8", "#30344a"), "ball", "center", "thunder-hit"),
  "healing-word": buildHealing(),
  "mass-healing-word": buildHealing(),
  "mass-cure-wounds": buildHealing([leave("light", "center", null, 1700, 600)]),
};

/// 2024: кислота бризкає зоною, а не в дві обрані істоти.
export const COMMON_2024: Readonly<Record<string, EffectPresentation>> = {
  "acid-splash": buildZone(ACID, "acid-hit", [burst("center", "ball", 70, 5, { pull: 8 }), puff("mist", "center", null, 900, 180, { strength: 0.5 }), leave("slick", "center", null, 2600, 200)]),
};
