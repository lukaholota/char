import { limitRollTotal, pickD20Value, type D20Mode } from "./dice-roll";
import { isDamageTypeKey, type DamageBonusPart } from "./damage-parts";
import type { DamageTypeKey } from "./types";
import type { WorldCue } from "./world3d/cue";

export const GAME_ROLL_VISIBILITIES = ["PUBLIC", "GM", "SELF", "SECRET"] as const;
export type GameRollVisibility = (typeof GAME_ROLL_VISIBILITIES)[number];

export const GAME_ROLL_SOURCES = ["CHARACTER", "FREE"] as const;
export type GameRollSource = (typeof GAME_ROLL_SOURCES)[number] | "CREATURE" | "MESSAGE";

export type GameRollDiceGroup = { sides: number; values: number[] };
export type GameRollExtraDie = { sides: number; sign: 1 | -1; label: string; value: number; damageType?: DamageTypeKey };

export type GameRoll = {
  d20Mode: D20Mode | null;
  modeSources: string[];
  groups: GameRollDiceGroup[];
  extra: GameRollExtraDie[];
  bonus: number;
  total: number;
  check: { dc: number; isSuccess: boolean } | null;
  damageType?: DamageTypeKey;
  bonusParts?: DamageBonusPart[];
  mood?: RollMood;
  critical?: CriticalDamage;
  damageMultiplier?: DamageMultiplier;
  worldCue?: WorldCue;
  /// За цим закляттям витратили слот: скасування кидка його не повертає.
  isSlotSpent?: true;
};

/// Критичне влучання за правилами кампанії: подвоєні кубики (за книгою) або подвоєна сума шкоди.
export type CriticalDamage = "DICE" | "TOTAL";
export type DamageMultiplier = 0.5 | 2;

export function scaleDamage(total: number, multiplier: DamageMultiplier | undefined): number {
  return multiplier === undefined ? total : Math.floor(total * multiplier);
}

export const CRITICAL_DAMAGE_LABELS: Record<CriticalDamage, string> = { DICE: "Критичне влучання: кубики ×2", TOTAL: "Критичне влучання: шкода ×2" };

function isCriticalDamage(value: unknown): value is CriticalDamage {
  return value === "DICE" || value === "TOTAL";
}

function applyCriticalTotal(total: number, critical: CriticalDamage | undefined): number {
  return critical === "TOTAL" ? total * 2 : total;
}

/// Настрій, з яким гравець кидає: емодзі бачать усі в журналі кімнати.
export const ROLL_MOODS = {
  ANGRY: { emoji: "😤", label: "Зі злістю" },
  SCARED: { emoji: "😨", label: "Зі страхом" },
  PRAYING: { emoji: "🙏", label: "З молитвою" },
  LUCKY: { emoji: "🍀", label: "На удачу" },
  CONFIDENT: { emoji: "😎", label: "Впевнено" },
  DESPERATE: { emoji: "😭", label: "У відчаї" },
  CLOWNING: { emoji: "🤡", label: "По-клоунськи" },
  SWEARING: { emoji: "🤬", label: "З матюками" },
} as const;
export type RollMood = keyof typeof ROLL_MOODS;

export function isRollMood(value: unknown): value is RollMood {
  return typeof value === "string" && Object.hasOwn(ROLL_MOODS, value);
}

export const GAME_ROLL_LIMITS = { dice: 50, extraDice: 32, label: 120, textItem: 60, modeSources: 6, sides: [2, 3, 4, 6, 8, 10, 12, 20, 100], bonus: 1000 } as const;

export const JOURNAL_MESSAGE_LENGTH = 300;
export const EMPTY_GAME_ROLL: GameRoll = { d20Mode: null, modeSources: [], groups: [], extra: [], bonus: 0, total: 0, check: null };

export function parseJournalMessage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const text = raw.trim().replace(/\n{3,}/g, "\n\n");
  return text.length > 0 && text.length <= JOURNAL_MESSAGE_LENGTH ? text : null;
}

type RolledDice = Pick<GameRoll, "d20Mode" | "bonus" | "critical" | "damageMultiplier"> & { groups: readonly { values: readonly number[] }[]; extra: readonly { sign: 1 | -1; value: number }[] };

export function computeGameRollTotal(roll: RolledDice): number {
  const mainValues = roll.groups.flatMap((group) => group.values);
  const base = roll.d20Mode ? pickD20Value(mainValues, roll.d20Mode) : mainValues.reduce((sum, value) => sum + value, 0);
  const extraTotal = roll.extra.reduce((sum, die) => sum + die.sign * die.value, 0);
  return scaleDamage(applyCriticalTotal(limitRollTotal(base + extraTotal + roll.bonus, roll.d20Mode !== null, extraTotal), roll.critical), roll.damageMultiplier);
}

export function findNaturalD20(roll: Pick<GameRoll, "d20Mode" | "groups">): "NAT_20" | "NAT_1" | null {
  if (!roll.d20Mode) return null;
  const kept = pickD20Value(roll.groups.flatMap((group) => group.values), roll.d20Mode);
  if (kept === 20) return "NAT_20";
  if (kept === 1) return "NAT_1";
  return null;
}

export function canSeeGameRoll(visibility: GameRollVisibility, viewer: { isAuthor: boolean; isGm: boolean }): boolean {
  if (viewer.isAuthor || visibility === "PUBLIC") return true;
  return (visibility === "GM" || visibility === "SECRET") && viewer.isGm;
}

export function canSeeGameRollValues(visibility: GameRollVisibility, viewer: { isGm: boolean }): boolean {
  return visibility !== "SECRET" || viewer.isGm;
}

/// Ряткидок без шкоди не має ні кубиків, ні числа; «Зцілення» має саме число без кубиків.
export function hasRollResult(roll: Pick<GameRoll, "groups" | "bonus">): boolean {
  return roll.groups.length > 0 || roll.bonus > 0;
}

type CastFacts = { roll: Pick<GameRoll, "groups" | "bonus" | "worldCue"> | null; target?: unknown; saves?: unknown; heroTarget?: unknown };

/// Заклинання без кубиків у 3D-світі: ні числа, ні цілі — лише мить чаклування, яку бачить увесь стіл.
export function isBareCast({ roll, target, saves, heroTarget }: CastFacts): boolean {
  return !!roll?.worldCue?.spell && !hasRollResult(roll) && !target && !saves && !heroTarget;
}

export function buildSecretRollLabel(roll: Pick<GameRoll, "groups">): string {
  if (!roll.groups.length) return "Секретний кидок";
  return `Секретний кидок · ${roll.groups.map((group) => `${group.values.length}к${group.sides}`).join(" + ")}`;
}

/// Істота, невидима гравцям на мить кидка: у журналі її бачать лише майстер і гравець, що нею керує.
export type HiddenCreature = { ownerUserId?: number };

export function canSeeHiddenCreature(hidden: HiddenCreature | null | undefined, viewer: { isGm: boolean; userId?: number }): boolean {
  return !hidden || viewer.isGm || (hidden.ownerUserId !== undefined && hidden.ownerUserId === viewer.userId);
}

/// Кидок зі статблоку починається з назви істоти, а копії ще й з номером: «Крук 2 · Дзьоб» чи «Скасовано: Крук · Дзьоб».
/// Без name (давні рядки журналу) назвою вважається все до першого розділювача.
export function hideRollerName(label: string, name?: string): string {
  const [, prefix, rest] = label.match(/^((?:Скасовано: |Підтверджено: )?)([\s\S]*)$/)!;
  return prefix + (((name ? cutKnownName(rest, name) : null) ?? cutToSeparator(rest)) || "Кидок");
}

function cutKnownName(label: string, name: string): string | null {
  const ending = label.startsWith(name) ? label.slice(name.length).match(/^(?: \d+)?(?: · |: |$)/) : null;
  return ending && label.slice(name.length + ending[0].length);
}

function cutToSeparator(label: string): string {
  const separator = [" · ", ": "].find((mark) => label.includes(mark));
  return separator ? label.slice(label.indexOf(separator) + separator.length) : "";
}

export function isGameRollVisibility(value: unknown): value is GameRollVisibility {
  return GAME_ROLL_VISIBILITIES.includes(value as GameRollVisibility);
}

/// Кубики кидає клієнт (dice-box не вміє наперед задані грані), тож сервер перевіряє форму й суму, а не чесність.
/// isDiceless — ряткидок цілі без шкоди: кидає кімната, у самого кидка кубиків немає.
export function findGameRollProblem(roll: unknown, { isDiceless = false } = {}): string | null {
  if (!isRecord(roll)) return "roll is not an object";
  const shapeProblem = findShapeProblem(roll, isDiceless);
  if (shapeProblem) return shapeProblem;
  const typed = roll as GameRoll;
  if (typed.d20Mode && !isD20Group(typed)) return "d20 mode needs one d20 group with 1–2 dice";
  if (computeGameRollTotal(typed) !== typed.total) return "total does not match dice";
  if (typed.check && typed.check.isSuccess !== typed.total >= typed.check.dc) return "check result does not match total";
  return null;
}

function findShapeProblem(roll: Record<string, unknown>, isDiceless: boolean): string | null {
  if (roll.d20Mode !== null && !["NORMAL", "ADVANTAGE", "DISADVANTAGE"].includes(roll.d20Mode as string)) return "bad d20 mode";
  if (!isTextList(roll.modeSources, GAME_ROLL_LIMITS.modeSources)) return "bad mode sources";
  if (!Array.isArray(roll.groups) || (roll.groups.length === 0 ? !isDiceless && !isFlatAmount(roll) : isDiceless) || !roll.groups.every(isDiceGroup)) return "bad dice groups";
  if (isDiceless && (roll.d20Mode !== null || roll.bonus !== 0 || !Array.isArray(roll.extra) || roll.extra.length > 0)) return "a save without damage has no dice";
  if (!Array.isArray(roll.extra) || roll.extra.length > GAME_ROLL_LIMITS.extraDice || !roll.extra.every(isExtraDie)) return "bad extra dice";
  const diceCount = (roll.groups as GameRollDiceGroup[]).reduce((sum, group) => sum + group.values.length, 0) + roll.extra.length;
  if (diceCount > GAME_ROLL_LIMITS.dice) return "too many dice";
  if (!isWholeNumber(roll.bonus) || Math.abs(roll.bonus) > GAME_ROLL_LIMITS.bonus) return "bad bonus";
  if (!isWholeNumber(roll.total)) return "bad total";
  if (roll.check !== null && !isCheck(roll.check)) return "bad check";
  if (roll.damageType !== undefined && !isDamageTypeKey(roll.damageType)) return "bad damage type";
  if (roll.bonusParts !== undefined && !isBonusPartList(roll.bonusParts)) return "bad bonus parts";
  if (roll.mood !== undefined && !isRollMood(roll.mood)) return "bad mood";
  if (roll.damageMultiplier !== undefined && (isDiceless || roll.d20Mode !== null || (roll.damageMultiplier !== 0.5 && roll.damageMultiplier !== 2))) return "bad damage multiplier";
  if (roll.critical !== undefined && (roll.d20Mode !== null || !isCriticalDamage(roll.critical))) return "bad critical";
  return null;
}

/// Число без кубиків («Зцілення» — 70 хітів): уся сума в bonus.
function isFlatAmount(roll: Record<string, unknown>): boolean {
  return roll.d20Mode === null && isWholeNumber(roll.bonus) && roll.bonus > 0 && Array.isArray(roll.extra) && roll.extra.length === 0;
}

function isD20Group(roll: GameRoll): boolean {
  const [group, ...rest] = roll.groups;
  const expectedCount = roll.d20Mode === "NORMAL" ? 1 : 2;
  return !rest.length && group.sides === 20 && group.values.length === expectedCount;
}

function isDiceGroup(value: unknown): value is GameRollDiceGroup {
  if (!isRecord(value) || !isAllowedSides(value.sides) || !Array.isArray(value.values) || !value.values.length) return false;
  const sides = value.sides;
  return value.values.every((face) => isWholeNumber(face) && face >= 1 && face <= sides);
}

function isExtraDie(value: unknown): value is GameRollExtraDie {
  if (!isRecord(value) || !isAllowedSides(value.sides) || (value.sign !== 1 && value.sign !== -1)) return false;
  if (typeof value.label !== "string" || value.label.length > GAME_ROLL_LIMITS.textItem) return false;
  if (value.damageType !== undefined && !isDamageTypeKey(value.damageType)) return false;
  return isWholeNumber(value.value) && value.value >= 1 && value.value <= value.sides;
}

function isBonusPartList(value: unknown): value is DamageBonusPart[] {
  if (!Array.isArray(value) || value.length > GAME_ROLL_LIMITS.extraDice) return false;
  return value.every((part) => isRecord(part) && typeof part.label === "string" && part.label.length <= GAME_ROLL_LIMITS.textItem && isWholeNumber(part.value) && Math.abs(part.value) <= GAME_ROLL_LIMITS.bonus && (part.damageType === undefined || isDamageTypeKey(part.damageType)));
}

function isCheck(value: unknown): boolean {
  return isRecord(value) && isWholeNumber(value.dc) && typeof value.isSuccess === "boolean";
}

function isTextList(value: unknown, maxItems: number): boolean {
  return Array.isArray(value) && value.length <= maxItems && value.every((item) => typeof item === "string" && item.length <= GAME_ROLL_LIMITS.textItem);
}

function isAllowedSides(value: unknown): value is number {
  return (GAME_ROLL_LIMITS.sides as readonly unknown[]).includes(value);
}

/// Більше число впало б уже в запиті до бази: номери рядків там integer.
const LARGEST_ROW_ID = 2_147_483_647;
export const isRowId = (value: unknown): value is number => isWholeNumber(value) && value >= 1 && value <= LARGEST_ROW_ID;

function isWholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
