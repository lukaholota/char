import patronSpellLists from "../../data/2014/warlock-expanded-spell-lists.json";
import drakkenheimSubclasses from "../../data/drakkenheim-subclasses/subclasses.json";
import { subclassTranslations } from "@/lib/refs/translation";
import { findLegacySubclass2024, findSpellEngName2024 } from "@/rules/legacy-subclasses-2024";
import type { ExtraSpellList } from "@/rules/spell-choice-filter";

export type ExpandedSpell2014 = { engName: string; level: number; genieKind: string | null };

const EXPANDED_SPELL_LISTS_2014: ReadonlyArray<{ subclass: string; spells: readonly ExpandedSpell2014[] }> = [
  ...patronSpellLists.lists,
  ...drakkenheimSubclasses.subclasses
    .filter((subclass) => subclass.expandedSpells.length > 0)
    .map((subclass) => ({
      subclass: subclass.enum,
      spells: subclass.expandedSpells.map((spell) => ({ engName: spell.spellEng, level: spell.spellLevel, genieKind: null })),
    })),
];

export function findExpandedSpellList2014(subclass: string): readonly ExpandedSpell2014[] | null {
  return EXPANDED_SPELL_LISTS_2014.find((list) => list.subclass === subclass)?.spells ?? null;
}

export function findLegacyPatronSpellList(class2024: string, subclass: string | null): ExtraSpellList | null {
  if (!subclass || !findLegacySubclass2024(class2024, subclass)) return null;
  const spells = findExpandedSpellList2014(subclass);
  if (!spells) return null;

  return {
    name: subclassTranslations[subclass as keyof typeof subclassTranslations] ?? subclass,
    spellEngNames: [...new Set(spells.map((spell) => findSpellEngName2024(spell.engName)))],
  };
}
