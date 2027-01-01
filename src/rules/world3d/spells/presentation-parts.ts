import type { BreathStep, Chip, CirclesStep, CloudLook, CloudStep, EffectPalette, EffectPresentation, EffectRecipe, EffectSound, EffectStep, FigureStep, FlameMatter, FlashStep, FlightStep, GatherStep, GrowthStep, PlatesStep, PropStep, ReactStep, RibbonStep, SparksStep, SwarmStep, SkinStep, TonguesStep, WashStep, SurfaceStep, BeastForm, BodyStep, DoubleStep, LimbForm, LiquidStep, RiftStep, SignStep, StructureStep, ThreadStep, VolumeLook } from "./effect-steps";
import { SHAFT_FALLS_MS } from "./effect-timing";

/// Складники показів: кожна будівнича — один тип механіки, а сам показ міняє колір, розмір і ритм.
export const paint = (core: string, body: string, edge: string, dark: string): EffectPalette => ({ core, body, edge, dark });
export const FLAME = paint("#fff0c2", "#ff7a1c", "#c22a06", "#4d4139");
export const FROST = paint("#f6fcff", "#b4e2fa", "#5fb0e6", "#5d7c90");
export const POISON = paint("#e6f7ae", "#8fb84a", "#476a2a", "#26331a");
export const ACID = paint("#f4ffc0", "#a8d62f", "#54791a", "#2b3a0e");
export const RADIANT = paint("#fffdf0", "#ffe08a", "#e0a63a", "#6a542a");
export const MOON = paint("#f7fbff", "#b9d4ff", "#6d8fd8", "#28324a");
export const THUNDER = paint("#f6f3ff", "#c3c8dd", "#7d86ab", "#3a3733");
export const GRAVE = paint("#d9d3e6", "#7b6a96", "#3b2b4d", "#0b0810");
export const VIOLET = paint("#f0d9ff", "#a35bd6", "#5b2494", "#120819");
export const LIFE = paint("#fff6d2", "#ffbe48", "#f08a12", "#6b5a32");
export const ARCANE = paint("#f4f6ff", "#8fb4ff", "#4a5fe0", "#141a38");
export const FOREST = paint("#e9ffc2", "#8ccf55", "#3f7d2c", "#1d2a12");

export const STEEL = paint("#ffffff", "#c9d2dc", "#76808c", "#23272d");
export const RIFT = paint("#efffd8", "#9be06a", "#8a4fd0", "#1a0f26");
export const FEY = paint("#fff4d8", "#ff9fd8", "#6fc05a", "#23301c");
export const DREAD = paint("#c9b8ea", "#3a2752", "#1a0f28", "#06030a");
export const PULSE = paint("#eef0ff", "#8c86ff", "#4a36c8", "#120f30");
export const BREW = paint("#fbffa8", "#cfd832", "#77801a", "#2b3008");

export const present = (recipe: EffectRecipe, palette: EffectPalette, steps: readonly EffectStep[], sounds: readonly EffectSound[], windupMs = 200): EffectPresentation => ({ recipe, palette, windupMs, steps, sounds, lightShare: 0.5 });

export const gather = (size: number, motes: number, lasts = 210): GatherStep => ({ kind: "gather", from: "start", at: 0, lasts, size, motes, swirl: 1 });
export const say = (name: string, place: EffectSound["place"], gain: number, more: Partial<EffectSound> = {}): EffectSound => ({ name, from: "impact", at: 0, gain, place, ...more });
export const burst = (place: SparksStep["place"], form: SparksStep["form"], amount: number, speed: number, more: Partial<SparksStep> = {}): SparksStep => ({ kind: "sparks", from: "impact", at: 0, lasts: 700, place, form, amount, speed, pull: 4, size: 0.026, tint: "body", ...more });
export const lightUp = (place: CloudStep["place"], strength: number, meters: number, lasts = 300, more: Partial<FlashStep> = {}): EffectStep => ({ kind: "flash", from: "impact", at: 0, lasts, place, strength, meters, ...more });
export const puff = (look: CloudLook | VolumeLook, place: CloudStep["place"], meters: number | null, lasts: number, opensMs: number, more: Partial<CloudStep> = {}): CloudStep => ({ kind: "cloud", from: "impact", at: 0, lasts, place, look, meters, opensMs, swirl: 0.6, strength: 0.7, ...more });
export const leave = (look: WashStep["look"], place: WashStep["place"], meters: number | null, lasts: number, opensMs = 450): WashStep => ({ kind: "wash", from: "impact", at: 0, lasts, place, look, meters, opensMs });
export const circle = (form: CirclesStep["form"], place: CirclesStep["place"], radius: number, corners: number, count: number, lasts: number): CirclesStep => ({ kind: "circles", from: "impact", at: 0, lasts, place, form, radius, corners, count });

/// Наслідок удару на землі за видом шкоди: слід і уламки. Холод не ламає каменю, а вкриває його інеєм.
const GROUND_BREAKERS: Readonly<Record<string, { mark: "cracks" | "frost" | null; debris: number }>> = {
  FIRE: { mark: "cracks", debris: 1 }, LIGHTNING: { mark: "cracks", debris: 0.6 }, THUNDER: { mark: "cracks", debris: 1.3 },
  FORCE: { mark: "cracks", debris: 0.8 }, COLD: { mark: "frost", debris: 0 }, BLUDGEONING: { mark: "cracks", debris: 1 },
  SLASHING: { mark: null, debris: 0.5 }, PIERCING: { mark: null, debris: 0.5 },
};
const DAMAGE_RECIPES: readonly EffectRecipe[] = ["projectile", "beam", "cone", "burst", "touch", "strike", "pillar"];
export type GroundImpactFacts = { damageType: string | null; isSpell: boolean; hasVolume: boolean; isHealing: boolean };

/// Зброя лише кришить: слід лишають тільки чари.
export function listImpactLayers(recipe: EffectRecipe, { damageType, isSpell, hasVolume, isHealing }: GroundImpactFacts): EffectStep[] {
  const breaker = damageType && !isHealing && DAMAGE_RECIPES.includes(recipe) ? GROUND_BREAKERS[damageType] : undefined;
  if (!breaker) return [];
  const place = hasVolume ? "center" : "targets";
  const when = hasVolume ? {} : { when: "hit" as const };
  return [
    ...(breaker.mark && isSpell ? [{ ...leave(breaker.mark, place, hasVolume ? null : breaker.mark === "frost" ? 1.8 : 1.3, 3600, 140), ...when }] : []),
    ...(breaker.debris ? [burst(place, "ball", Math.round(breaker.debris * (hasVolume ? 24 : 10)), hasVolume ? 5 : 3.4, { lasts: 950, pull: 12, size: 0.09, tint: "dark", chip: "grain", ...when })] : []),
  ];
}

/// Струмінь із рук: фронт, хмара й іскри йдуть одним відліком і не виходять за межу зони.
export function buildSpray(palette: EffectPalette, look: "jet" | "frost", sound: string, tints: readonly SparksStep["tint"][], mark?: "scorch"): EffectPresentation {
  const front = { from: "impact", at: 0, opensMs: 320 } as const;
  return present("cone", palette, [
    gather(0.15, 16),
    { ...puff(look, "center", null, look === "jet" ? 1150 : 1500, 320, { strength: look === "jet" ? 1 : 0.5 }), ...front },
    ...tints.map((tint) => burst("center", "cone", Math.ceil(110 / tints.length), 14, { ...front, lasts: 800, pull: 1, size: 0.03, tint })),
    lightUp("source", look === "jet" ? 2.6 : 1.3, 7, look === "jet" ? 700 : 450),
    ...(mark ? [leave(mark, "center", null, 2400, 420)] : []),
  ], [say(sound, "source", 0.75)]);
}

export type BoltLook = { palette: EffectPalette; head: FlightStep["head"]; width: number; tailMs: number; speed: number; gapMs?: number; cloud: CloudLook; meters?: number; form: SparksStep["form"]; launch: string; hit: string; after?: readonly EffectStep[] };
/// Снаряд у ціль: влучання має власний слід, промах летить повз.
export const buildBolt = ({ palette, head, width, tailMs, speed, gapMs = 120, cloud, meters = 0.7, form, launch, hit, after = [] }: BoltLook) => present("projectile", palette, [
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
export const PILLAR_FALLS = 240;
export const buildPillar = (palette: EffectPalette, lasts: number, strength: number, sound: string, after: readonly EffectStep[] = []) => present("pillar", palette, [
  gather(0.18, 16),
  puff("pillar", "center", null, lasts + PILLAR_FALLS, PILLAR_FALLS, { from: "start", swirl: 0, strength }),
  burst("center", "rise", 50, 2.2, { lasts: lasts * 0.7, pull: -0.8 }),
  lightUp("center", 3.4, 10, Math.min(1400, lasts * 0.5)),
  ...after,
], [say(sound, "center", 0.8)], PILLAR_FALLS);

/// Те, що лягає на місце й тримається.
export const buildZone = (palette: EffectPalette, sound: string, steps: readonly EffectStep[]) => present("zone", palette, [gather(0.16, 14), ...steps], [say(sound, "center", 0.6)], 240);
export const buildHaze = (palette: EffectPalette, look: CloudLook, strength: number, sound: string, more: readonly EffectStep[] = []) => buildZone(palette, sound, [puff(look, "center", null, 6200, 1300, { swirl: 0.12, strength }), ...more]);

/// Чари на тілі: кола обіймають героя, корона лишається над головою.
export const buildBoon = (palette: EffectPalette, circles: readonly CirclesStep[], more: readonly EffectStep[] = [], sound = "arcane-hit", recipe: "boon" | "curse" = "boon") => present(recipe, palette, [
  gather(0.14, 12), ...circles,
  burst("targets", "swirl", 26, 1.5, { lasts: 1300, pull: -0.3, size: 0.018, tint: "core" }),
  ...more,
], [say(sound, "targets", 0.55)]);

export const buildCurse = (palette: EffectPalette, corners: number, sound: string) => buildBoon(palette, [circle("crown", "targets", 0.34, corners, 2, 2200)], [
  puff("murk", "targets", 0.8, 900, 220, { swirl: -1.4, strength: 0.5 }), burst("targets", "inward", 26, 1.4, { pull: 0 }),
], sound, "curse");

/// Прикликання: печать на землі, туман над нею, світло зсередини.
export const buildSummon = (palette: EffectPalette, radius: number, corners: number, sound: string, after: readonly EffectStep[] = []) => present("summon", palette, [
  gather(0.18, 18), circle("sigil", "center", radius, corners, 2, 2600),
  leave("light", "center", radius * 1.15, 2300, 500),
  puff("mist", "center", radius * 0.95, 1900, 600, { at: 350, swirl: 2.4, strength: 0.6 }),
  burst("center", "rise", 46, 1.6, { at: 250, lasts: 1700, pull: -0.5, tint: "core" }),
  lightUp("center", 2, 5, 1400), ...after,
], [say(sound, "center", 0.65)]);

export const buildBlast = (palette: EffectPalette, form: "ball" | "cone", place: "center" | "source", sound: string, after: readonly EffectStep[] = []) => present("burst", palette, [
  gather(0.2, 16),
  { ...puff("mist", "center", null, 950, 240, { swirl: 0.2, strength: 0.28 }) },
  burst("center", form, 120, 12, { opensMs: 240, lasts: 650, pull: 1, size: 0.028, tint: "core" }),
  leave("ring", "center", null, 620), lightUp(place, 2.6, 8, 260), ...after,
], [say(sound, place, 0.95)]);

export const buildHealing = (more: readonly EffectStep[] = []) => present("touch", LIFE, [
  gather(0.14, 14), circle("wrap", "targets", 0.5, 0, 2, 1300),
  burst("targets", "rise", 40, 0.9, { lasts: 1400, pull: -0.3, size: 0.034 }),
  puff("glow", "targets", 0.95, 1200, 420, { strength: 0.3 }), leave("light", "targets", 1.05, 1400), lightUp("targets", 1.8, 3, 1000), ...more,
], [say("heal-breath", "targets", 0.65)]);

/// Хвиля грому вивертає бруківку по всій зоні.
export const heaveStones = (amount: number): EffectStep => ({ kind: "crystals", from: "impact", at: 0, lasts: 1600, opensMs: 240, amount, size: 0.26, matter: "stone", breaks: true });

export const drawStrands = (form: "web" | "vines" | "thorns", amount: number, width: number): EffectStep => ({ kind: "strands", from: "impact", at: 0, lasts: 5200, place: "center", form, amount, width });

/// Хмара сили, що летить із рук до межі зони; усе інше додає саме закляття.
export const buildFan = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present("cone", palette, [gather(0.16, 16), ...steps], sounds);
/// Частинки, що за opensMs доходять до межі зони.
export const spray = (amount: number, opensMs: number, more: Partial<SparksStep> = {}): SparksStep => burst("center", "cone", amount, 14, { opensMs, lasts: opensMs + 480, pull: 1, size: 0.03, ...more });
/// Прибуття істоти: печать чи вихор на її місці, далі стоїть вона сама.
export const buildArrival = (palette: EffectPalette, sound: string, steps: readonly EffectStep[], windupMs?: number) => present("summon", palette, [gather(0.18, 18), ...steps], [say(sound, "center", 0.65)], windupMs);
export const onHit = <Step extends EffectStep>(step: Step): Step => ({ ...step, when: "hit" });

/// Звук самого накладання, ще до дотику.
export const cast = (name: string, gain: number): EffectSound => ({ name, from: "start", at: 40, gain, place: "source" });
/// Чари, що беруться просто на тілі: ні польоту, ні променя.
export const enchant = (palette: EffectPalette, sounds: readonly EffectSound[], steps: readonly EffectStep[], recipe: "boon" | "curse" = "boon") => present(recipe, palette, [gather(0.14, 12), ...steps], sounds);
export const speak = (palette: EffectPalette, count: number, sounds: readonly EffectSound[], steps: readonly EffectStep[]) => present("voice", palette, [{ kind: "syllables", from: "start", at: 40, lasts: 900, count }, ...steps], sounds);
/// Нитка між заклиначем і ціллю.
export const tie = (width: number, lasts: number): EffectStep => ({ kind: "beam", from: "impact", at: 0, lasts, path: "woven", along: "targets", width, branches: 0 });
export const fly = (path: FlightStep["path"], head: FlightStep["head"], width: number, tailMs: number, metersPerSecond: number, more: Partial<FlightStep> = {}): FlightStep => ({ kind: "flight", from: "flight", at: 0, path, head, width, tailMs, metersPerSecond, minMs: 130, maxMs: 460, gapMs: 120, ...more });
/// Снаряд, чиє влучання описане повністю окремо; промах завжди проходить повз.
export const buildShot = (palette: EffectPalette, flights: FlightStep | readonly FlightStep[], launch: string, steps: readonly EffectStep[], sounds: readonly EffectSound[]) => present("projectile", palette, [
  gather(0.17, 14), ...[flights].flat(), ...steps, burst("targets", "fan", 9, 2.6, { size: 0.016, lasts: 320, tint: "edge", when: "miss" }),
], [{ name: launch, from: "flight", at: 0, gain: 0.5, place: "source" }, ...sounds, say("spell-pass", "targets", 0.35, { when: "miss" })], 170);
/// Руна спалахує лише в мить накладання; далі закляття тримає речовина, світло або рух.
const RUNE_MS = 380;
export const rune = (form: CirclesStep["form"], place: CirclesStep["place"], radius: number, corners: number, count: number): CirclesStep => ({ kind: "circles", from: "impact", at: 0, lasts: RUNE_MS, place, form, radius, corners, count, isRune: true });
/// Шматки речовини, а не іскри: непрозорі, тож видні й опівдні.
export const toss = (chip: Chip, place: SparksStep["place"], form: SparksStep["form"], amount: number, speed: number, size: number, more: Partial<SparksStep> = {}): SparksStep => burst(place, form, amount, speed, { chip, size, lasts: 1700, pull: 0.6, ...more });
/// Річ зі світла: size — у метрах.
/// Заповнене полотно, плита чи купол; без уточнень — одне, рівно на місці.
/// Кольори семи шарів, згори донизу.
export const PRISM_HUES = ["#ff2a2a", "#ff8a14", "#ffe11c", "#2fdc4a", "#1cc8ff", "#3a52ff", "#a93cff"] as const;
export const drape = (look: SurfaceStep["look"], form: SurfaceStep["form"], place: SurfaceStep["place"], width: number, height: number, lasts: number, more: Partial<SurfaceStep> = {}): SurfaceStep =>
  ({ kind: "surface", from: "impact", at: 0, lasts, place, look, form, motion: "fade", width, height, count: 1, radius: 0, rise: 0, turn: 0, bend: 0, opacity: 0.8, tint: "body", trim: "edge", ...more });
export const figure = (form: FigureStep["form"], place: FigureStep["place"], size: number, lasts: number, more?: Partial<FigureStep>): FigureStep => ({ kind: "figure", from: "impact", at: 0, lasts, place, form, size, ...more });
/// Струмінь полумʼя від руки до цілі. thickness 0.03–0.15 м: вужче не видно зі столу, ширше — вже конус. burnsMs — скільки горить після дотику.
export const stream = (burns: FlameMatter, thickness: number, burnsMs: number, metersPerSecond = 26, more: Partial<FlightStep> = {}): FlightStep => fly("straight", "stream", thickness, burnsMs, metersPerSecond, { burns, ...more });
/// Язики полумʼя: у руці size 0.08–0.2 і spread до 0.05, на тілі size 0.25–0.6 і spread 0.15–0.3, стіна (row) — size 1.5–6 і spread 0.25. amount до 24.
export const lick = (burns: FlameMatter, place: TonguesStep["place"], amount: number, size: number, spread: number, lasts: number, more: Partial<TonguesStep> = {}): TonguesStep => ({ kind: "tongues", from: "impact", at: 0, lasts, place, burns, amount, size, spread, ...more });
/// Рослини: одна на долоні — radius 0 і size 0.1–0.2, кільце довкола постаті — amount 8–24, size 0.2–0.6, radius 0.4–0.8.
export const grow = (form: GrowthStep["form"], place: GrowthStep["place"], amount: number, size: number, radius: number, lasts: number, more: Partial<GrowthStep> = {}): GrowthStep => ({ kind: "growth", from: "impact", at: 0, lasts, place, form, amount, size, radius, opensMs: Math.round(lasts * 0.35), glow: 0.4, ...more });
/// Зміна на поверхні: cover 0.3–0.6 для острівців і жилок, 1 для суцільного. Менш як за 1500 мс її не встигають роздивитися.
export const overgrow = (pattern: SkinStep["pattern"], on: SkinStep["on"], cover: number, lasts: number, more: Partial<SkinStep> = {}): SkinStep => ({ kind: "skin", from: "impact", at: 0, lasts, place: "targets", pattern, course: "spots", on, cover, glow: 0.6, opensMs: Math.round(lasts * 0.5), ...more });
/// Річ із матерії. size: на долоні 0.06–0.2, на голові 0.24–0.34, перед тілом чи над ним 0.3–0.9, за спиною до 2. Кільце — more { count 3–16, radius 0.5–2.5 }. Менш як за 900 мс річ не роздивитися.
export const standAt = (aside: number, ahead: number) => ({ turn: Math.atan2(aside, ahead), radius: Math.hypot(aside, ahead) });
export const prop = (form: PropStep["form"], matter: PropStep["matter"], place: PropStep["place"], stands: PropStep["stands"], size: number, lasts: number, more: Partial<PropStep> = {}): PropStep =>
  ({ kind: "prop", from: "impact", at: 0, lasts, place, form, matter, stands, size, count: 1, radius: 0, tall: 0, turns: 0, points: "up", motion: "hang", ends: "melt", tint: "body", trim: "edge", glow: 0, opensMs: 350, ...more });
/// Накладки на тілі: opensMs 500–1500, lasts від 1800. Лише для людських постатей; решта отримує їх на приблизних висотах.
export const plate = (set: PlatesStep["set"], matter: PlatesStep["matter"], place: PlatesStep["place"], lasts: number, more: Partial<PlatesStep> = {}): PlatesStep => ({ kind: "plates", from: "impact", at: 0, lasts, place, set, matter, tint: "body", trim: "edge", glow: 0, ends: "melt", opensMs: 900, ...more });
/// Рій: amount 60–2000, size 0.04–0.14, meters до 6 (null — уся зона), height 0.8–3, whirls 1–6.
export const swarm = (form: SwarmStep["form"], place: SwarmStep["place"], amount: number, size: number, lasts: number, more: Partial<SwarmStep> = {}): SwarmStep => ({ kind: "swarm", from: "impact", at: 0, lasts, place, form, course: "whirl", whirls: 1, amount, meters: null, height: 2, size, tint: "body", trim: "edge", opensMs: 700, ...more });
/// Стрічки: count 1–6, radius 0.45–0.9 довкола тіла й до 1.3 довкола місця, width 0.06–0.3, turns 0.2–1.2. Для front: count 1–3, radius 1.5–9 (шлях), width 0.2–0.5, to 0.6–1.2.
export const wind = (course: RibbonStep["course"], place: RibbonStep["place"], count: number, radius: number, width: number, lasts: number, more: Partial<RibbonStep> = {}): RibbonStep => ({ kind: "ribbon", from: "impact", at: 0, lasts, place, course, count, radius, width, to: 0.82, turns: 0.5, tint: "core", opensMs: 900, ...more });
/// З чого лійка вітру: густина, власне світло і те, що вона несе. Решту барв дає палітра.
const WINDBORNE = {
  dust: { strength: 1, glow: 0, form: "debris", amount: 320, size: 0.055, tint: "edge", trim: "dark" },
  sand: { strength: 1.4, glow: 0, form: "debris", amount: 420, size: 0.04, tint: "body", trim: "edge" },
  snow: { strength: 0.9, glow: 0, form: "debris", amount: 520, size: 0.045, tint: "core", trim: "body" },
  leaves: { strength: 0.5, glow: 0, form: "leaf", amount: 460, size: 0.12, tint: "edge", trim: "body" },
  fire: { strength: 1, glow: 1, form: "debris", amount: 240, size: 0.05, tint: "edge", trim: "body" },
  ash: { strength: 1.2, glow: 0.12, form: "debris", amount: 380, size: 0.045, tint: "dark", trim: "edge" },
} as const satisfies Record<string, Pick<CloudStep, "strength" | "glow"> & Pick<SwarmStep, "form" | "amount" | "size" | "tint" | "trim">>;
/// Лійка вітру разом із тим, що вона несе, і здутою землею. meters 0.5–4 — радіус угорі, tall 1.5–7.
export const whirl = (matter: keyof typeof WINDBORNE, place: CloudStep["place"], meters: number, tall: number, lasts: number, at = 0): EffectStep[] => {
  const { strength, glow, form, amount, size, tint, trim } = WINDBORNE[matter];
  const lean = tall * 0.12;
  return [
    puff("funnel", place, meters, lasts, 900, { at, tall, lean, strength, glow, swirl: 1 }),
    swarm(form, place, amount, size, lasts, { at, course: "funnel", meters, height: tall, lean, tint, trim, opensMs: 900 }),
    { ...leave("blown", place, meters, lasts, 900), at },
  ];
};
/// Важкий газ: повзе по підлозі, довкола постатей рідшає. meters до 8 (null — уся зона), tall 0.6–3.
export const fume = (place: CloudStep["place"], meters: number | null, tall: number, lasts: number, more: Partial<CloudStep> = {}): CloudStep => puff("gas", place, meters, lasts, 1600, { tall, strength: 1, swirl: 0.5, ...more });
/// Мряка повзе від тіла до тіла; place "source" — від заклинача до цілей, "targets" — від першої цілі далі. wide 0.4..1, tall 0.35..0.8, lasts від 3000.
export const creep = (place: "source" | "targets", wide: number, tall: number, lasts: number, more: Partial<CloudStep> = {}) => fume(place, wide, tall, lasts, { form: "creep", opensMs: 1300, ...more });
/// Нічна хмара вінцем на голові й плечах, стікає спиною; за головою розходиться небо: edge і dark — ніч, core — зорі й місяць за хмарами. lasts від 3000.
export const dreamOver = (lasts: number, more: Partial<CloudStep> = {}) => fume("targets", 0.8, 1.8, lasts, { form: "window", ...more });
/// Стовп світла з пилом у ньому, плямою на землі й світлом на тих, хто всередині. meters 0.4–4, tall 4–12.
export const shine = (place: CloudStep["place"], meters: number, tall: number, lasts: number, more: Partial<CloudStep> = {}): EffectStep[] => [
  puff("shaft", place, meters, lasts, 420, { tall, lean: tall * 0.16, strength: 1, swirl: 0, ...more }),
  { ...leave("pool", place, meters * 1.25, lasts, 420), at: more.at ?? 0 },
  lightUp(place, 1.1, meters * 1.8, lasts, { at: more.at ?? 0 }),
];
/// Відповідь тіла: strength 0.3 — легкий здриг, 1 — важкий удар. lasts важить лише для freeze (до 4000), shake (400–2000) і vanish (600–4000: разом із розсипанням і поверненням).
export const react = (motion: ReactStep["motion"], strength: number, lasts = 300, more: Partial<ReactStep> = {}): ReactStep => ({ kind: "react", from: "impact", at: 0, lasts, place: "targets", motion, strength, when: "hit", ...more });
/// Видимий подих: meters 0.3–1 (для across — висота дуги), lasts 500–1200 на один.
export const breath = (place: BreathStep["place"], course: BreathStep["course"], meters: number, lasts: number, more: Partial<BreathStep> = {}): BreathStep => ({ kind: "breath", from: "impact", at: 0, lasts, place, course, meters, breaths: 1, gapMs: 0, ...more });
/// Іскра від цілі в долоню. crossings 1–5 (непарне — закінчується в долоні), metersPerSecond 4–30, maxMs до 1000 на один переліт.
export const flyBack = (path: FlightStep["path"], head: "flame" | "dart" | "void", width: number, tailMs: number, metersPerSecond: number, crossings = 1, more: Partial<FlightStep> = {}): FlightStep => fly(path, head, width, tailMs, metersPerSecond, { course: "back", crossings, when: "hit", maxMs: 900, ...more });

/// width 0.004..0.035, sag 0..0.3, radius 0.1..1.5, count до 8 на ціль, glow 0..1.5.
export const thread = (way: ThreadStep["way"], place: ThreadStep["place"], count: number, width: number, lasts: number, more: Partial<ThreadStep> = {}): ThreadStep => ({ kind: "thread", from: "impact", at: 0, lasts, place, way, count, width, sag: 0.08, radius: 0.35, motion: "grow", opensMs: 400, pulse: 0, glow: 0.4, ...more });

/// count 1..4, shift до 2 м, size 0.5..2.5, glow 0..1.
export const double = (look: DoubleStep["look"], place: DoubleStep["place"], motion: DoubleStep["motion"], shift: DoubleStep["shift"], lasts: number, more: Partial<DoubleStep> = {}): DoubleStep => ({ kind: "double", from: "impact", at: 0, lasts, place, look, pose: "live", motion, count: 1, shift, size: 1, opensMs: 600, glow: 0.4, ...more });

/// size: корона 0.15..0.7, струмінь 0.02..0.12, патьок 0.008..0.03, бульбашка 0.3..2, калюжа 0.3..3, куля води (globe) 0.6..2 з lift 0..0.6; amount до 12, clear, foam і glow 0..1.
export const pour = (form: LiquidStep["form"], place: LiquidStep["place"], amount: number, size: number, lasts: number, more: Partial<LiquidStep> = {}): LiquidStep => ({ kind: "liquid", from: "impact", at: 0, lasts, place, form, amount, size, radius: 0, opensMs: 300, clear: 0.5, foam: 0, glow: 0, ...more });

/// width 0.3..3, height 0.6..3.5, rise 0..3, opensMs 300..1200, glow 0.5..1.6; разом до 12.
export const rift = (shape: RiftStep["shape"], inside: RiftStep["inside"], place: RiftStep["place"], width: number, height: number, lasts: number, more: Partial<RiftStep> = {}): RiftStep => ({ kind: "rift", from: "impact", at: 0, lasts, place, shape, inside, width, height, rise: shape === "arch" ? 0 : 0.15, opensMs: 700, glow: 1, ...more });

/// wall: meters 1.5..8, tall 0.8..3; tower: 0.6..1.5 на 1.5..4; fort: 3..6 на 1.2..3; dome: 2..6 на 1..3; door: 0.8..1.8 на 1.6..2.6; cage: 1.5..4 на 1.5..3.2; temple: 3..6 на 2..3.5. opensMs 600..2200, lasts від opensMs + 2000.
export const build = (form: StructureStep["form"], place: StructureStep["place"], meters: number, tall: number, lasts: number, more: Partial<StructureStep> = {}): StructureStep => ({ kind: "structure", from: "impact", at: 0, lasts, place, form, matter: "stone", meters, tall, opensMs: 1200, glow: 0.4, ...more });

/// Істота на місці: tall 0.4..3, opensMs 700..1800, lasts від opensMs + 1800, rise 0..1.5, glow 0..1; разом до 6.
export const summon = (form: BeastForm, matter: BodyStep["matter"], place: BodyStep["place"], tall: number, lasts: number, more: Partial<BodyStep> = {}): BodyStep => ({ kind: "body", from: "impact", at: 0, lasts, place, form, matter, tall, rise: 0, opensMs: 1100, glow: 0.3, ...more });
/// Частина тіла: рука 0.3..3, крила 1..5 на розмах, паща й око 0.4..2, tentacles 0.8..3, horse 1.6..2.6, sword 0.8..2.6, skeleton 1.4..2.4; opensMs 400..1400, lasts від opensMs + 1300.
export const limb = (form: LimbForm, matter: BodyStep["matter"], place: BodyStep["place"], tall: number, lasts: number, more: Partial<BodyStep> = {}): BodyStep => ({ kind: "body", from: "impact", at: 0, lasts, place, form, matter, tall, rise: 0, opensMs: 800, glow: 0.3, ...more });

/// meters 0.3..5, drawMs 300..2500, count до 6, glow 0..1.
export const inscribe = (form: SignStep["form"], matter: SignStep["matter"], place: SignStep["place"], meters: number, lasts: number, more: Partial<SignStep> = {}): SignStep => ({ kind: "sign", from: "impact", at: 0, lasts, place, form, matter, meters, drawMs: 900, glow: 0.3, ...more });
