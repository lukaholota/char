import type { DiceRollAction, DiceRollContext } from "@/lib/stores/diceUIStore";
import type { SaveSpellRef } from "@/rules/game-roll-saves";
import { parseSpellRange } from "@/rules/roll-range";
import type { SpellRollPlan } from "@/rules/spell-dice";
import { findSpellDamageType } from "@/rules/spell-damage-types";
import { ABILITY_GENITIVE, buildD20Action, type RollStateView } from "./roll-contexts";

/// Шкода, що приходить пізніше (Мітка мисливця, зони), не кидається сама: панель чекає натискання.
export function buildSpellRollContext(input: {
  spellName: string;
  plan: SpellRollPlan;
  slotLabel?: string;
  attackBonus: number;
  saveDC: number;
  attackState?: RollStateView;
  spell?: SaveSpellRef;
  rangeText?: string | null;
}): DiceRollContext {
  const { plan } = input;
  const range = parseSpellRange(input.rangeText);
  const actions = [
    ...(plan.attack ? [buildD20Action("spell-attack", "Атака", input.attackBonus, input.attackState)] : []),
    ...plan.rolls.map((roll): DiceRollAction => {
      const damageType = input.spell && !roll.secondDice ? findSpellDamageType(input.spell, roll.label) : null;
      return { key: roll.key, label: roll.label, count: roll.count, sides: roll.sides, bonus: roll.bonus, isD20: false, ...(roll.secondDice ? { secondDice: roll.secondDice } : {}), ...(damageType ? { damageType } : {}) };
    }),
  ];
  const pieces = plan.pieces ? `${plan.pieces.label}: ${plan.pieces.count}` : null;
  const targetPicks = plan.pieces ? { count: plan.pieces.count, isSummed: false } : plan.darts ? { count: plan.darts, isSummed: true } : null;
  return {
    title: input.spellName,
    subtitle: [input.slotLabel, pieces].filter(Boolean).join(" · ") || undefined,
    actions,
    autoRollKey: plan.rollsLater ? undefined : actions[0]?.key,
    ...(input.spell ? { spell: input.spell } : {}),
    ...(range ? { range } : {}),
    targetSave: plan.save ? { abilityName: ABILITY_GENITIVE[plan.save], dc: input.saveDC, ...(input.spell ? { spell: input.spell } : {}) } : undefined,
    ...(targetPicks && targetPicks.count > 1 ? { targetPicks } : {}),
  };
}

/// Заклинання монстра в журналі підписане монстром, а панель одразу кидає те, що натиснули.
export function buildCreatureSpellRollContext(input: { creatureName: string; spellName: string; plan: SpellRollPlan; attackBonus: number; saveDC: number; spell: SaveSpellRef; pressedKey: string }): DiceRollContext {
  const { creatureName, spellName, pressedKey, ...spellRoll } = input;
  const context = buildSpellRollContext({ ...spellRoll, spellName: creatureName });
  return { ...context, subtitle: [spellName, context.subtitle].filter(Boolean).join(" · "), autoRollKey: pressedKey, isCreatureRoll: true };
}
