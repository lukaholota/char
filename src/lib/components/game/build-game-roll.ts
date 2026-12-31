import type { DiceRollAction, DiceRollContext, TargetSaveRequest } from "@/lib/stores/diceUIStore";
import { computeGameRollTotal, GAME_ROLL_LIMITS, type GameRoll } from "@/rules/game-roll";
import { findGameRollKind, type GameRollKind } from "@/rules/game-roll-target";
import { findCreatureRollKind, isHealingAction, type HeroRollKind } from "@/rules/game-roll-hero-target";
import { findSpellSaveDamage, type SaveEffect } from "@/rules/creature-save";
import type { RollTargets } from "@/rules/map-target-picks";
import type { SaveSpellRef } from "@/rules/game-roll-saves";
import type { D20Mode } from "@/rules/dice-roll";
import type { WorldCue } from "@/rules/world3d/cue";
import { describeTargetSave, type DiceRollOutcome } from "@/lib/components/dice/roll-contexts";

/// save — шкода з ряткидком (заклинання з листа чи дія статблоку): кімната кидає ряткидки цілей (зони або обраної) замість повної шкоди.
export type PublishedSave = { spell: SaveSpellRef; dc: number } | { spell: null; effect: SaveEffect; dc: number };
export type GameRollPublication = { label: string; roll: GameRoll; isFromSheet: boolean; kind: HeroRollKind | null; save?: PublishedSave; areaTargets?: RollTargets; castTargets?: RollTargets; isInitiative?: boolean };

type ActionRequest = { context: DiceRollContext; action: DiceRollAction; d20Mode: D20Mode };

export function buildActionGameRoll({ context, action, d20Mode }: ActionRequest, outcome: DiceRollOutcome): GameRollPublication {
  const isD20 = outcome.d20Mode !== null;
  const kind = findActionRollKind(context, action);
  const worldCue = kind === null || (isD20 && context.worldCue?.volume) ? null : completeWorldCue(context);
  const dice = {
    d20Mode: outcome.d20Mode,
    modeSources: isD20 && d20Mode !== "NORMAL" && d20Mode === action.mode ? clipList(action.modeSources ?? []) : [],
    groups: buildDiceGroups(action, outcome.dieValues),
    extra: outcome.extraValues.slice(0, GAME_ROLL_LIMITS.extraDice).map((die) => ({ sides: die.sides, sign: die.sign, label: clip(die.label, GAME_ROLL_LIMITS.textItem), value: die.value, ...(die.damageType ? { damageType: die.damageType } : {}) })),
    bonus: outcome.bonus,
    ...(!isD20 && outcome.damageType ? { damageType: outcome.damageType } : {}),
    ...(!isD20 && outcome.damageMultiplier ? { damageMultiplier: outcome.damageMultiplier } : {}),
    ...(!isD20 && outcome.critical ? { critical: outcome.critical } : {}),
    ...(!isD20 && outcome.bonusParts?.length ? { bonusParts: outcome.bonusParts.slice(0, GAME_ROLL_LIMITS.extraDice).map((part) => ({ ...part, label: clip(part.label, GAME_ROLL_LIMITS.textItem) })) } : {}),
    ...(worldCue ? { worldCue } : {}),
    ...(context.isSlotSpent ? { isSlotSpent: context.isSlotSpent } : {}),
  };
  const total = computeGameRollTotal(dice);
  const roll: GameRoll = { ...dice, total, check: isD20 && context.check ? { dc: context.check.dc, isSuccess: total >= context.check.dc } : null };
  const saveText = isD20 || !context.targetSave ? null : describeTargetSave(context.targetSave);
  const scale = outcome.damageMultiplier === 2 ? "×2" : outcome.damageMultiplier === 0.5 ? "÷2" : null;
  const labelParts = context.isCreatureRoll ? [context.title, context.subtitle, action.label, scale, saveText] : [context.title, action.label, scale, saveText];
  const save = kind === "damage" ? findPublishedSave(context.targetSave) : undefined;
  const isInitiative = !context.isCreatureRoll && action.key === "initiative";
  return { label: clip(labelParts.filter(Boolean).join(" · "), GAME_ROLL_LIMITS.label), roll, isFromSheet: !context.isCreatureRoll, kind, ...(isInitiative ? { isInitiative } : {}), ...(save ? { save } : {}), ...(save && context.areaTargets ? { areaTargets: context.areaTargets } : {}) };
}

/// Друга група — шкода другого типу (Крижаний шторм); число без кубиків («Зцілення») груп не має.
function buildDiceGroups(action: DiceRollAction, dieValues: number[]): GameRoll["groups"] {
  if (action.isD20) return [{ sides: 20, values: dieValues }];
  if (!dieValues.length) return [];
  if (!action.secondDice) return [{ sides: action.sides, values: dieValues }];
  return [
    { sides: action.sides, values: dieValues.slice(0, action.count) },
    { sides: action.secondDice.sides, values: dieValues.slice(action.count) },
  ];
}

/// Кубики ряткидка кидає сервер за статами цілі, тож у самому кидку їх немає.
export function buildTargetSaveGameRoll(context: DiceRollContext, targetSave: TargetSaveRequest): GameRollPublication {
  const label = [context.title, context.subtitle, describeTargetSave(targetSave)].filter(Boolean).join(" · ");
  const worldCue = completeWorldCue(context);
  const roll: GameRoll = { d20Mode: null, modeSources: [], groups: [], extra: [], bonus: 0, total: 0, check: null, ...(worldCue ? { worldCue } : {}) };
  return { label: clip(label, GAME_ROLL_LIMITS.label), roll, isFromSheet: false, kind: null, save: { spell: null, effect: targetSave.effect, dc: targetSave.dc }, ...(context.areaTargets ? { areaTargets: context.areaTargets } : {}) };
}

/// Істоту-нападника називає сервер (`fromCreatureId`), і лише тим, хто її бачить: тут її id розкрив би схованку.
function completeWorldCue({ worldCue, spell, targetSave, actions, range }: DiceRollContext): WorldCue | null {
  if (!worldCue) return null;
  const source = spell ?? targetSave?.spell;
  const damageType = actions.find((action) => action.damageType)?.damageType;
  return { ...worldCue, from: worldCue.from?.startsWith("creature:") ? null : worldCue.from, spell: worldCue.spell ?? source?.engName ?? null, ...(source ? { ruleset: source.ruleset } : {}), ...(source?.choice ? { choice: source.choice } : {}), ...(damageType ? { damageType } : {}), ...(!source && range?.reachFeet === null ? { isShot: true } : {}) };
}

export const ADDED_DAMAGE_KEY = "added-damage";

export function findActionRollKind(context: Pick<DiceRollContext, "isCreatureRoll">, action: DiceRollAction): HeroRollKind | null {
  if (action.key === ADDED_DAMAGE_KEY) return "damage";
  if (context.isCreatureRoll) return findCreatureRollKind(action);
  return findGameRollKind(action) ?? (isHealingAction(action) ? "heal" : null);
}

/// Лікування й ряткидки ворога ціллю не беруть: лоток не має показувати ворога, у якого вони нібито підуть.
/// Монстр майстра бʼє героїв; фамільяр чи прикликаний гравця — ворогів, як герой.
export function isAimedAtHeroes(context: Pick<DiceRollContext, "isCreatureRoll" | "fromCreatureId">): boolean {
  return Boolean(context.isCreatureRoll && !context.fromCreatureId);
}

export function canRollTakeTarget(context: Pick<DiceRollContext, "isCreatureRoll" | "actions">): boolean {
  return context.actions.some((action) => action.targetSave !== undefined || isEnemyRollKind(findActionRollKind(context, action)));
}

function isEnemyRollKind(kind: HeroRollKind | null): kind is GameRollKind {
  return kind === "attack" || kind === "damage";
}

function findPublishedSave(targetSave: DiceRollContext["targetSave"]): PublishedSave | undefined {
  if (!targetSave) return undefined;
  if (targetSave.spell) return findSpellSaveDamage(targetSave.spell) ? { spell: targetSave.spell, dc: targetSave.dc } : undefined;
  return targetSave.effect ? { spell: null, effect: targetSave.effect, dc: targetSave.dc } : undefined;
}

export function buildFreeGameRoll(dice: ReadonlyArray<{ sides: number; value: number }>): GameRollPublication | null {
  const groups = groupBySides(dice);
  if (!groups.length) return null;
  const total = dice.reduce((sum, die) => sum + die.value, 0);
  const label = groups.map((group) => `${group.values.length}к${group.sides}`).join(" + ");
  return { label: clip(label, GAME_ROLL_LIMITS.label), roll: { d20Mode: null, modeSources: [], groups, extra: [], bonus: 0, total, check: null }, isFromSheet: false, kind: null };
}

/// dice-box лічить rollId від нуля після кожного очищення, тож «нові» кубики — ті, яких ще не бачили з останнього очищення.
/// Кубик, докинутий до пулу, публікується сам; новий кидок усього пулу публікує всі кубики заново.
export function takeDiceToPublish<T extends { rollId?: number | string }>(dice: readonly T[], publishedKeys: Set<string>, isAppend: boolean): T[] {
  const fresh = isAppend ? dice.filter((die, index) => !publishedKeys.has(keyOfDie(die, index))) : [...dice];
  if (!isAppend) publishedKeys.clear();
  dice.forEach((die, index) => publishedKeys.add(keyOfDie(die, index)));
  return fresh;
}

function keyOfDie(die: { rollId?: number | string }, index: number): string {
  return die.rollId === undefined || die.rollId === null ? `#${index}` : String(die.rollId);
}

function groupBySides(dice: ReadonlyArray<{ sides: number; value: number }>) {
  const bySides = new Map<number, number[]>();
  for (const die of dice) bySides.set(die.sides, [...(bySides.get(die.sides) ?? []), die.value]);
  return [...bySides.entries()].sort((a, b) => a[0] - b[0]).map(([sides, values]) => ({ sides, values }));
}

function clipList(items: readonly string[]): string[] {
  return items.slice(0, GAME_ROLL_LIMITS.modeSources).map((item) => clip(item, GAME_ROLL_LIMITS.textItem));
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
