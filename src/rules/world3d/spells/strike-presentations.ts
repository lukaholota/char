import type { SchoolLook } from "./school-casting";
import type { CloudLook, CrystalMatter, CrystalsStep, EffectPalette, EffectPresentation, EffectSound, EffectStep, SlashStep, SparksStep } from "./effect-steps";
import { SHAFT_FALLS_MS } from "./effect-timing";

/// Чим шкода відрізняється на вигляд: колір, як летять частинки і що лишається в повітрі.
export type DamageLook = { palette: EffectPalette; form: SparksStep["form"]; pull: number; speed: number; cloud: CloudLook | null; sound: string; mark?: "scorch" | "frost"; slash?: SlashStep["form"]; matter?: CrystalMatter };
const WEAPON_PALETTE = { core: "#fff1cf", body: "#ffc26b", edge: "#b5532a", dark: "#4a1010" };

export const DAMAGE_LOOKS: Readonly<Record<string, DamageLook>> = {
  SLASHING: { palette: WEAPON_PALETTE, form: "fan", pull: 9, speed: 4.6, cloud: null, sound: "blade-hit", slash: "cut" },
  PIERCING: { palette: WEAPON_PALETTE, form: "fan", pull: 9, speed: 5.4, cloud: null, sound: "pierce-hit", slash: "thrust" },
  BLUDGEONING: { palette: { ...WEAPON_PALETTE, core: "#f1e3c8", body: "#b79f7c", edge: "#7a654a" }, form: "ball", pull: 9, speed: 3, cloud: "mist", sound: "blunt-hit", slash: "blow", matter: "stone" },
  FIRE: { palette: { core: "#fff0c2", body: "#ff7a1c", edge: "#c22a06", dark: "#1b1512" }, form: "rise", pull: -1, speed: 2.4, cloud: "fire", sound: "fire-hit", mark: "scorch", matter: "molten" },
  COLD: { palette: { core: "#f3fbff", body: "#a8dcf5", edge: "#4f9ccc", dark: "#5d7c90" }, form: "ball", pull: 6, speed: 3, cloud: "frost", sound: "frost-hit", mark: "frost", slash: "blow", matter: "ice" },
  LIGHTNING: { palette: { core: "#ffffff", body: "#a9d2ff", edge: "#5a72ff", dark: "#0b1020" }, form: "ball", pull: 4, speed: 6.5, cloud: null, sound: "spark-hit", slash: "arcs" },
  THUNDER: { palette: { core: "#f6f3ff", body: "#c3c8dd", edge: "#7d86ab", dark: "#30344a" }, form: "ball", pull: 3, speed: 5, cloud: "mist", sound: "thunder-hit", slash: "blow", matter: "stone" },
  ACID: { palette: { core: "#f4ffc0", body: "#a8d62f", edge: "#54791a", dark: "#2b3a0e" }, form: "fan", pull: 9, speed: 2.6, cloud: "mist", sound: "acid-hit" },
  POISON: { palette: { core: "#d6f0a8", body: "#7fa446", edge: "#3e5a2a", dark: "#26331a" }, form: "rise", pull: -0.2, speed: 0.7, cloud: "mist", sound: "acid-hit" },
  NECROTIC: { palette: { core: "#d9d3e6", body: "#7b6a96", edge: "#3b2b4d", dark: "#0b0810" }, form: "inward", pull: 0, speed: 1.6, cloud: "murk", sound: "necrotic-hit" },
  RADIANT: { palette: { core: "#fffdf0", body: "#ffe08a", edge: "#e0a63a", dark: "#6a542a" }, form: "rise", pull: -1.4, speed: 2.6, cloud: "glow", sound: "radiant-hit", slash: "shaft" },
  FORCE: { palette: { core: "#f4f6ff", body: "#a79bff", edge: "#5b46d8", dark: "#161233" }, form: "ball", pull: 1, speed: 4.2, cloud: "glow", sound: "force-hit", slash: "blow" },
  PSYCHIC: { palette: { core: "#ffe9f4", body: "#ff8dbd", edge: "#a5337a", dark: "#2a1022" }, form: "inward", pull: 0, speed: 1.2, cloud: "murk", sound: "psychic-hit" },
};
export const PRESENTED_DAMAGE = Object.keys(DAMAGE_LOOKS);
const HEALING: DamageLook = { palette: { core: "#fff6d2", body: "#ffbe48", edge: "#f08a12", dark: "#6b5a32" }, form: "rise", pull: -0.3, speed: 0.8, cloud: null, sound: "heal-breath" };

/// school — вигляд школи заклинання; null — удар зброєю.
export type StrikeFacts = { damageType: string | null; school: SchoolLook | null; isHealing: boolean; hasVolume: boolean; hasFlight: boolean; isHidden?: boolean };

/// Показ для всього, що ще не має власного: удар зброєю, постріл, невідоме заклинання, лікування.
/// isHidden — нападника глядач не бачить: лишається наслідок на цілі, без сторони, жесту й польоту.
export function buildStrikePresentation(facts: StrikeFacts): EffectPresentation {
  const look = facts.isHealing ? HEALING : (facts.damageType && DAMAGE_LOOKS[facts.damageType]) || (facts.school ?? DAMAGE_LOOKS.SLASHING);
  return {
    recipe: "strike", palette: look.palette, windupMs: facts.school ? 200 : 0,
    steps: [...listAttackSteps(facts), ...(facts.hasVolume ? listVolumeSteps(look) : look === facts.school ? listSchoolSteps(facts.school) : listContactSteps(look, facts))],
    sounds: listStrikeSounds(look, facts),
    lightShare: 0.6,
  };
}

function listAttackSteps(facts: StrikeFacts): EffectStep[] {
  if (facts.isHidden) return facts.hasVolume || facts.isHealing ? [] : [...MISS_DUST];
  return facts.school ? listCastSteps(facts) : listWeaponSteps(facts);
}

/// Чари без шкоди на комусь: фігура школи обіймає ціль, без удару.
const listSchoolSteps = (look: SchoolLook): EffectStep[] => [
  { kind: "circles", from: "impact", at: 0, lasts: 1300, place: "targets", form: "wrap", radius: 0.5, corners: look.corners, count: 2, when: "hit" },
  { kind: "cloud", from: "impact", at: 0, lasts: 1000, place: "targets", look: look.cloud ?? "glow", meters: 0.8, opensMs: 300, swirl: 0.8, strength: 0.4, when: "hit" },
  { kind: "sparks", from: "impact", at: 0, lasts: 900, place: "targets", form: look.form, amount: 30, speed: look.speed, pull: look.pull, size: 0.022, tint: "body", when: "hit" },
];

/// Промах невидимого: порох біля ніг, однаковий для стріли, леза й чарів.
const MISS_DUST: readonly EffectStep[] = [
  { kind: "cloud", from: "impact", at: 0, lasts: 620, place: "targets", look: "mist", meters: 0.42, opensMs: 130, swirl: 0.6, strength: 0.6, when: "miss" },
  { kind: "sparks", from: "impact", at: 0, lasts: 460, place: "targets", form: "ball", amount: 26, speed: 3.2, pull: 9, size: 0.024, tint: "core", when: "miss" },
];

function listCastSteps({ hasFlight, hasVolume, isHealing }: StrikeFacts): EffectStep[] {
  const gather: EffectStep = { kind: "gather", from: "start", at: 0, lasts: 210, size: 0.18, motes: 14, swirl: 1 };
  if (!hasFlight || hasVolume || isHealing) return [gather];
  return [gather, { kind: "flight", from: "flight", at: 0, path: "straight", head: "dart", width: 0.1, tailMs: 300, metersPerSecond: 40, minMs: 140, maxMs: 420, gapMs: 90 }];
}

/// Постріл лишає тонкий слід; зупинений удар — іскру на зброї чи щиті, без сліду на тілі.
const listWeaponSteps = ({ hasFlight, hasVolume, isHealing }: StrikeFacts): EffectStep[] => {
  if (hasVolume || isHealing) return [];
  if (hasFlight) return [{ kind: "flight", from: "flight", at: 0, path: "arc", head: "shaft", width: 0.018, tailMs: 160, metersPerSecond: 46, minMs: 90, maxMs: 420, gapMs: 120 }];
  return [
    { kind: "slash", from: "impact", at: 0, lasts: 170, form: "parry", size: 0.34, when: "miss" },
    { kind: "sparks", from: "impact", at: 0, lasts: 460, place: "targets", form: "ball", amount: 34, speed: 5.5, pull: 9, size: 0.024, tint: "core", when: "miss" },
    { kind: "flash", from: "impact", at: 0, lasts: 160, place: "targets", strength: 0.8, meters: 2.5, when: "miss" },
  ];
};

const listVolumeSteps = (look: DamageLook): EffectStep[] => [
  { kind: "cloud", from: "impact", at: 0, lasts: 1500, place: "center", look: look.cloud ?? "glow", meters: null, opensMs: 420, swirl: 0.4, strength: 0.7 },
  { kind: "sparks", from: "impact", at: 0, lasts: 1100, place: "center", form: "ball", amount: 80, speed: 8, pull: look.pull / 2, size: 0.026, tint: "body" },
  { kind: "flash", from: "impact", at: 0, lasts: 500, place: "center", strength: 2.5, meters: 9 },
  ...(look.mark ? [{ kind: "wash", from: "impact", at: 60, lasts: 2600, place: "center", look: look.mark, meters: null } as const] : []),
  ...(look.matter ? [buildEruption(look.matter, { opensMs: 420, amount: 40, size: 0.4 })] : []),
];

/// Те, з чого складається шкода, виростає з землі й розлітається.
const buildEruption = (matter: CrystalMatter, more: Pick<CrystalsStep, "opensMs" | "amount" | "size" | "meters" | "when">): CrystalsStep => ({ kind: "crystals", from: "impact", at: 0, lasts: 1700, matter, breaks: true, ...more });

const listContactSteps = (look: DamageLook, { school, isHealing, hasFlight, isHidden }: StrikeFacts): EffectStep[] => {
  const isSpell = school !== null;
  /// Стріла вже намалювала свій шлях: довгий слід уколу поверх неї читався б як світний меч.
  const isTrailed = look.slash === "thrust" && hasFlight && !isSpell;
  const isSided = look.slash === "cut" || look.slash === "thrust";
  const slash = isTrailed || (isHidden && isSided) ? null : look.slash;
  /// Без іскор від такого влучання не лишилося б нічого, тож порох потрібен і спокійному показу.
  const cloud = look.cloud ?? (slash || isHealing ? null : "mist");
  return [
    ...(isHealing ? [
      { kind: "cloud", from: "impact", at: 0, lasts: 1100, place: "targets", look: "glow", meters: 0.95, opensMs: 380, swirl: 0.5, strength: 0.3 },
      { kind: "wash", from: "impact", at: 60, lasts: 1300, place: "targets", look: "light", meters: 1.05 },
      { kind: "sparks", from: "impact", at: 0, lasts: 1500, place: "targets", form: "swirl", amount: 34, speed: 1.3, pull: -0.3, size: 0.026, tint: "core" },
    ] as const : []),
    { kind: "sparks", from: "impact", at: 0, lasts: 560, place: "targets", form: isHidden && look.form === "fan" ? "ball" : look.form, amount: isSpell ? 30 : 26, speed: look.speed, pull: look.pull, size: 0.024, tint: "body", ...(isHealing ? {} : { when: "hit" as const }) },
    ...(slash ? [{ kind: "slash", from: "impact", at: slash === "shaft" ? -SHAFT_FALLS_MS : 0, lasts: slash === "arcs" || slash === "shaft" ? 420 : 230, form: slash, size: 0.62, when: "hit" } as const] : []),
    ...(cloud ? [{ kind: "cloud", from: "impact", at: 0, lasts: 620, place: "targets", look: cloud, meters: isSpell ? 0.6 : look.cloud ? 0.45 : 0.22, opensMs: 120, swirl: 1, strength: 0.65, when: "hit" } as const] : []),
    /// Камінь і жар здіймають лише чари: зброєю ламається тільки те, з чого вона сама, тобто лід.
    ...(look.matter && (isSpell || look.matter === "ice") ? [buildEruption(look.matter, { opensMs: 180, amount: 6, size: 0.95, meters: 0.65, when: "hit" })] : []),
    ...(isHealing ? [] : [{ kind: "flash", from: "impact", at: 0, lasts: 240, place: "targets", strength: isSpell || look.cloud ? 1.4 : 0.8, meters: 3, when: "hit" } as const]),
  ];
};

const listStrikeSounds = (look: DamageLook, facts: StrikeFacts): EffectSound[] => [
  ...listAttackSounds(facts),
  { name: look.sound, from: "impact", at: 0, gain: 0.8, place: facts.hasVolume ? "center" : "targets", ...(facts.isHealing ? {} : { when: "hit" as const }) },
];

function listAttackSounds({ school, isHealing, hasFlight, hasVolume, isHidden }: StrikeFacts): EffectSound[] {
  if (isHidden) return hasVolume || isHealing ? [] : [{ name: "spell-pass", from: "impact", at: 0, gain: 0.35, place: "targets", when: "miss" }];
  return [
    school ? { name: "arcane-gather", from: "start", at: 0, gain: 0.35, place: "source" } : { name: hasFlight ? "arrow-loose" : "blade-swing", from: "start", at: 0, gain: 0.5, place: "source" },
    ...(!school && !isHealing && !hasVolume && !hasFlight ? [{ name: "shield-block", from: "impact", at: 0, gain: 0.45, place: "targets", when: "miss" } as const] : []),
  ];
}
