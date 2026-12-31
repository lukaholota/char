import type { PersWithRelations } from "@/lib/actions/pers";
import type { RollStateView } from "@/lib/components/dice/roll-contexts";
import { buildSpellRollContext } from "@/lib/components/dice/spell-roll-contexts";
import { calculateFinalModifier } from "@/lib/logic/bonus-calculator";
import { isHomebrewCatalogId } from "@/lib/logic/homebrew-view";
import type { SpellcastingStatRow } from "@/lib/logic/spellcasting-stats";
import type { DiceRollContext } from "@/lib/stores/diceUIStore";
import { toEntitySlug } from "@/lib/slug-utils";
import { describeCharges, findSpellLevelForCharges, type ItemSpellUse } from "@/rules/magic-item-spell-uses";
import type { Ruleset } from "@/rules/types";
import { findChosenDamageType } from "@/rules/spell-damage-types";
import { findSpellDice, planSpellRolls } from "@/rules/spell-dice";
import { listSpellChoices, type SpellChoice } from "@/rules/world3d/spells/spell-choices";
import { getPersSpellId } from "./sheet-spell-links";

type SheetSpellRow = {
  spellId?: unknown;
  badgeText?: unknown;
  spell?: { spellId?: unknown; name?: unknown; engName?: unknown; level?: unknown; ruleset?: unknown; range?: unknown } | null;
};

export type CastSlot = { slotLevel: number; slotLabel: string; isSlotSpent?: true; choice?: string };

/// Домашні заклинання не мають кубиків, навіть якщо їхня англійська назва збігається з книжною.
export function buildSheetSpellRoll(input: {
  pers: PersWithRelations;
  persSpell: SheetSpellRow;
  statRows: readonly SpellcastingStatRow[];
  slot: CastSlot | null;
  attackState?: RollStateView;
}): DiceRollContext | null {
  const { pers, persSpell, slot } = input;
  const spellId = getPersSpellId(persSpell);
  const spell = persSpell.spell;
  if (!spell || spellId === null || isHomebrewCatalogId(spellId)) return null;
  const spellLevel = Number(spell.level ?? 0);
  const ruleset = findSheetSpellRuleset(pers, spell);
  const engName = String(spell.engName ?? "");
  const dice = findSpellDice({ engName, level: spellLevel, ruleset });
  if (!dice) return null;
  const row = findStatRow(input.statRows, persSpell.badgeText);
  const plan = planSpellRolls(dice, {
    spellLevel,
    slotLevel: slot?.slotLevel ?? spellLevel,
    characterLevel: pers.level,
    spellcastingModifier: row?.ability ? calculateFinalModifier(pers, row.ability) : 0,
  });
  const roll = buildSpellRollContext({
    spellName: String(spell.name ?? ""),
    plan,
    slotLabel: slot?.slotLabel,
    attackBonus: row?.attackBonus ?? 0,
    saveDC: row?.saveDC ?? 0,
    attackState: input.attackState,
    spell: { engName, level: spellLevel, ruleset, ...(slot?.choice ? { choice: slot.choice } : {}) },
    rangeText: typeof spell.range === "string" ? spell.range : null,
  });
  return slot?.isSlotSpent ? { ...roll, isSlotSpent: true } : roll;
}

const findSheetSpellRuleset = (pers: Pick<PersWithRelations, "ruleset">, spell: { ruleset?: unknown }): Ruleset =>
  spell.ruleset === "RULES_2024" || (!spell.ruleset && pers.ruleset === "RULES_2024") ? "RULES_2024" : "RULES_2014";

/// Домашнє заклинання може носити книжну назву, тож чужого вигляду йому не даємо.
export function buildSheetSpellCast(pers: Pick<PersWithRelations, "ruleset">, persSpell: SheetSpellRow) {
  const { spell } = persSpell;
  const spellId = getPersSpellId(persSpell);
  const isHomebrew = spellId === null || isHomebrewCatalogId(spellId);
  return { engName: (!isHomebrew && String(spell?.engName ?? "")) || "homebrew", name: String(spell?.name ?? "Заклинання"), ruleset: findSheetSpellRuleset(pers, spell ?? {}), ...(typeof spell?.range === "string" ? { rangeText: spell.range } : {}) };
}

/// Вид шкоди гравець обирає завжди, а дію, форму й колір показує лише 3D-світ. «Стріла хаосу» визначає вид шкоди кубиком.
export function listCastChoices(pers: Pick<PersWithRelations, "ruleset">, persSpell: SheetSpellRow, isWorldOpen: boolean): SpellChoice[] {
  const { engName, ruleset } = buildSheetSpellCast(pers, persSpell);
  if (engName === "Chaos Bolt") return [];
  return listSpellChoices(ruleset, toEntitySlug(engName)).filter(({ key }) => isWorldOpen || findChosenDamageType({ engName, ruleset }, key) !== null);
}

/// Заклинання з предмета має власний СК і не залежить від характеристик персонажа.
export function buildItemSpellRoll(input: { pers: Pick<PersWithRelations, "level" | "ruleset">; itemName: string; use: ItemSpellUse; charges: number }): DiceRollContext | null {
  const { pers, use, charges } = input;
  const spell = { engName: use.spellEngName, level: use.baseLevel, ruleset: pers.ruleset };
  const dice = findSpellDice(spell);
  if (!dice) return null;
  const slotLevel = findSpellLevelForCharges(use, charges);
  const plan = planSpellRolls(dice, { spellLevel: use.baseLevel, slotLevel, characterLevel: pers.level, spellcastingModifier: 0 });
  return buildSpellRollContext({ spellName: input.itemName, plan, slotLabel: `${describeCharges(use, charges)} · ${slotLevel} рівень`, attackBonus: 0, saveDC: use.saveDC ?? 0, spell });
}

/// Заклинання з бейджем класу бере СК цього класу; інакше — перше джерело.
function findStatRow(rows: readonly SpellcastingStatRow[], badgeText: unknown): SpellcastingStatRow | undefined {
  const badge = String(badgeText ?? "").trim().toLocaleLowerCase("uk");
  return (badge ? rows.find((row) => row.label.toLocaleLowerCase("uk") === badge) : undefined) ?? rows[0];
}
