import { Classes, Ruleset, SpellcastingType } from "@/lib/prisma-enums";
import { SPELL_SLOT_PROGRESSION } from "@/lib/refs/static";
import { calculateCasterLevel as calculateRulesCasterLevel, findPactProgression, getPactMagicSlots } from "@/rules/spellcasting";
import type { SpellcastingCharacter } from "@/rules/types";

export type SpellcastingClassLevel = {
  classLevel: number;
  class?: {
    name?: Classes | string | null;
    spellcastingType?: SpellcastingType | null;
  } | null;
  subclass?: {
    spellcastingType?: SpellcastingType | null;
  } | null;
};

export type SpellcastingPersLike = {
  ruleset: Ruleset;
  level: number;
  class?: { name?: Classes | string | null; spellcastingType?: SpellcastingType | null } | null;
  subclass?: { spellcastingType?: SpellcastingType | null } | null;
  multiclasses?: Array<{
    classLevel: number;
    class?: { name?: Classes | string | null; spellcastingType?: SpellcastingType | null } | null;
    subclass?: { spellcastingType?: SpellcastingType | null } | null;
  }>;
};

export type CasterLevelResult = {
  casterLevel: number; // for standard multiclass spell slots (FULL table)
  pactLevel: number; // total warlock levels (for PACT)
};

export function calculateCasterLevel(pers: SpellcastingPersLike): CasterLevelResult {
  return calculateRulesCasterLevel(toRulesSpellcastingCharacter(pers), pers.ruleset);
}

export function findPactSlots(pers: SpellcastingPersLike): { slots: number; level: number } | null {
  const { pactLevel } = calculateCasterLevel(pers);
  if (pactLevel <= 0) return null;
  return getPactMagicSlots(pactLevel, findPactProgression(toRulesSpellcastingCharacter(pers), SPELL_SLOT_PROGRESSION.PACT));
}

export function toRulesSpellcastingCharacter(pers: SpellcastingPersLike): SpellcastingCharacter {
  return {
    level: pers.level,
    characterClass: toRulesClass(pers.class),
    subclass: toRulesSubclass(pers.subclass),
    multiclasses: pers.multiclasses?.map((multiclass) => ({
      classLevel: multiclass.classLevel,
      characterClass: toRulesClass(multiclass.class),
      subclass: toRulesSubclass(multiclass.subclass),
    })),
  };
}

function toRulesClass(characterClass: SpellcastingClassLevel["class"]): SpellcastingCharacter["characterClass"] {
  if (!characterClass) return null;
  return { name: characterClass.name, spellcastingType: characterClass.spellcastingType ?? undefined };
}

function toRulesSubclass(subclass: SpellcastingClassLevel["subclass"]): SpellcastingCharacter["subclass"] {
  if (!subclass) return null;
  return { spellcastingType: subclass.spellcastingType ?? undefined };
}
