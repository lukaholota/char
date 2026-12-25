import type { PersWithRelations } from "@/lib/actions/pers";
import { shortenSpellName } from "./spell-name";
import { CONCENTRATION_EFFECT_KEY, isConcentrationSpell } from "@/rules/concentration";
import { buildItemStateKey } from "@/rules/magic-item-states";
import { clampExhaustionLevel, findExhaustionAfterLongRest } from "@/rules/exhaustion";
import {
  doesSpellBuffSurviveShortRest,
  isSpellBuffKey,
  listSpellBuffKeysFor,
  type SpellBuffKey,
} from "@/rules/spell-buffs";

export type PersEffectRow = PersWithRelations["effects"][number];
export type EffectSpell = NonNullable<PersEffectRow["spell"]>;
export type RestKind = "SHORT" | "LONG";

export function findConcentration(pers: PersWithRelations): PersEffectRow | null {
  return (pers.effects ?? []).find((row) => row.effectKey === CONCENTRATION_EFFECT_KEY) ?? null;
}

export function listActiveBuffKeys(pers: PersWithRelations): SpellBuffKey[] {
  return (pers.effects ?? []).map((row) => row.effectKey).filter(isSpellBuffKey);
}

/// Нова концентрація зриває попередню разом із бафами, що на ній трималися.
export function markConcentration(pers: PersWithRelations, spell: EffectSpell | null, spellChoice: string | null = null): PersWithRelations {
  const kept = (pers.effects ?? []).filter((row) => row.effectKey !== CONCENTRATION_EFFECT_KEY && !row.endsWithConcentration);
  if (!spell) return { ...pers, effects: kept };
  return { ...pers, effects: [...kept, { ...buildRow(pers, CONCENTRATION_EFFECT_KEY, spell, false), spellChoice }] };
}

export function markSpellBuff(
  pers: PersWithRelations,
  key: SpellBuffKey,
  isActive: boolean,
  source: { spell: EffectSpell | null; endsWithConcentration: boolean },
): PersWithRelations {
  const kept = (pers.effects ?? []).filter((row) => row.effectKey !== key);
  if (!isActive) return { ...pers, effects: kept };
  return { ...pers, effects: [...kept, buildRow(pers, key, source.spell, source.endsWithConcentration)] };
}

export function markItemState(pers: PersWithRelations, magicItemId: number, isActive: boolean): PersWithRelations {
  const key = buildItemStateKey(magicItemId);
  const kept = (pers.effects ?? []).filter((row) => row.effectKey !== key);
  if (!isActive) return { ...pers, effects: kept };
  const magicItem = (pers.effects ?? []).find((row) => row.effectKey === key)?.magicItem ?? findOwnedEffectItem(pers, magicItemId);
  return { ...pers, effects: [...kept, { ...buildRow(pers, key, null, false), magicItemId, magicItem }] };
}

function findOwnedEffectItem(pers: PersWithRelations, magicItemId: number): PersEffectRow["magicItem"] {
  const item = (pers.magicItems ?? []).find((link) => link.magicItemId === magicItemId)?.magicItem;
  return item ? { magicItemId, name: item.name, engName: item.engName, ruleset: item.ruleset, itemType: item.itemType } : null;
}

export function markExhaustion(pers: PersWithRelations, level: number): PersWithRelations {
  return { ...pers, exhaustionLevel: clampExhaustionLevel(level) };
}

/// Короткий відпочинок — година: концентрація й бафи до години гаснуть, Обладунок мага (8 год)
/// лишається. Довгий знімає все й один рівень виснаження.
export function endEffectsAfterRest(pers: PersWithRelations, rest: RestKind): PersWithRelations {
  if (rest === "LONG") return { ...pers, effects: [], exhaustionLevel: findExhaustionAfterLongRest(pers.exhaustionLevel) };

  const kept = (pers.effects ?? []).filter((row) => isSpellBuffKey(row.effectKey) && doesSpellBuffSurviveShortRest(row.effectKey));
  return { ...pers, effects: kept };
}

function buildRow(pers: PersWithRelations, effectKey: string, spell: EffectSpell | null, endsWithConcentration: boolean): PersEffectRow {
  return {
    persEffectId: -Date.now(),
    persId: pers.persId,
    effectKey,
    spellId: spell?.spellId ?? null,
    spellChoice: null,
    homebrewEntryId: null,
    magicItemId: null,
    endsWithConcentration,
    createdAt: new Date(),
    spell,
    homebrewEntry: null,
    magicItem: null,
  };
}

/// Офлайн-черга несе лише `spellId`; назву для чипа лист бере з уже знайомих йому заклинань.
export function findKnownSpell(pers: PersWithRelations, spellId: number | null): EffectSpell | null {
  if (spellId === null) return null;
  const fromEffects = (pers.effects ?? []).find((row) => row.spell?.spellId === spellId)?.spell;
  if (fromEffects) return fromEffects;
  const fromList = (pers.persSpells ?? []).find((row) => row.spell?.spellId === spellId)?.spell;
  return fromList ? { spellId, name: fromList.name, engName: fromList.engName, hasConcentration: fromList.hasConcentration } : null;
}

/// Кінець стосується лише закляття, яке тримала кімната: гравець міг уже накласти інше.
/// shortcut: кімната несе лише spellId, тож закляття не зі списку героя без назви до перезавантаження — поки його накладає тільки майстер.
export function followRoomConcentration(pers: PersWithRelations, spellId: number | null, heldSpellId: number | null): PersWithRelations {
  const currentSpellId = findConcentration(pers)?.spellId ?? null;
  if (currentSpellId === spellId) return pers;
  if (spellId === null) return currentSpellId === heldSpellId ? markConcentration(pers, null) : pers;
  return markConcentration(pers, findKnownSpell(pers, spellId) ?? { spellId, name: "Заклинання", engName: "", hasConcentration: "так" });
}

/// Що зробити з кастом: концентрація і баф, про який варто спитати гравця (Прискорення може бути
/// й на союзнику). Щит сюди не входить: це реакція в мить атаки, а не стан на листі.
export function planSpellCast(pers: PersWithRelations, spell: EffectSpell) {
  const isConcentration = isConcentrationSpell(spell.hasConcentration);
  const buffKeys = listSpellBuffKeysFor(spell.engName);
  const previous = findConcentration(pers);
  const name = shortenSpellName(spell.name);
  return {
    isConcentration,
    title: isConcentration ? `Концентрація: ${name}` : `«${name}»`,
    endedName: isConcentration && previous && previous.spellId !== spell.spellId ? shortenSpellName(previous.spell?.name ?? "") : null,
    offeredBuff: buffKeys[0] ?? null,
  };
}
