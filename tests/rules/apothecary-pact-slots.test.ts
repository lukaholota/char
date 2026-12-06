import { describe, expect, it } from "vitest";
import { SPELL_SLOT_PROGRESSION } from "@/lib/refs/static";
import { findPactProgression, getMaximumPactSpellSlots } from "@/rules/spellcasting";
import { findClassTableSpellSlots } from "@/rules/class-table-spell-slots";
import { getInitialSpellSlots } from "@/rules/character-creation";
import type { SpellcastingCharacter } from "@/rules/types";

const APOTHECARY = { name: "APOTHECARY_2014", spellcastingType: "PACT" as const };
const WARLOCK = { name: "WARLOCK_2014", spellcastingType: "PACT" as const };
const WIZARD = { name: "WIZARD_2014", spellcastingType: "FULL" as const };

function buildApothecary(level: number, multiclasses: SpellcastingCharacter["multiclasses"] = []): SpellcastingCharacter {
  return { level, characterClass: APOTHECARY, multiclasses };
}

describe("O54 — слоти Аптекаря (SCGtD, таблиця класу)", () => {
  it("рахує слоти за таблицею Аптекаря: 1→6 слотів, рівень слота як у пакту", () => {
    const expected = [1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6];
    expect(expected.map((_, index) => getMaximumPactSpellSlots(buildApothecary(index + 1), SPELL_SLOT_PROGRESSION.PACT, "RULES_2014"))).toEqual(expected);
    expect(findPactProgression(buildApothecary(5), SPELL_SLOT_PROGRESSION.PACT)[5]).toEqual({ slots: 3, level: 3 });
    expect(findPactProgression(buildApothecary(20), SPELL_SLOT_PROGRESSION.PACT)[20]).toEqual({ slots: 6, level: 5 });
  });

  it("чорнокнижник і мультиклас Аптекар + чорнокнижник лишаються на таблиці пакту", () => {
    const warlock: SpellcastingCharacter = { level: 5, characterClass: WARLOCK };
    expect(getMaximumPactSpellSlots(warlock, SPELL_SLOT_PROGRESSION.PACT, "RULES_2014")).toBe(2);

    const apothecaryWarlock = buildApothecary(8, [{ classLevel: 3, characterClass: WARLOCK }]);
    expect(findPactProgression(apothecaryWarlock, SPELL_SLOT_PROGRESSION.PACT)).toBe(SPELL_SLOT_PROGRESSION.PACT);
  });

  it("Аптекар у мультикласі з чарівником тримає свої слоти окремо", () => {
    const apothecaryWizard = buildApothecary(9, [{ classLevel: 4, characterClass: WIZARD }]);
    expect(getMaximumPactSpellSlots(apothecaryWizard, SPELL_SLOT_PROGRESSION.PACT, "RULES_2014")).toBe(3);
  });

  it("таблиця класу в каталозі й стартові слоти беруть ту саму таблицю", () => {
    expect(findClassTableSpellSlots({ name: "APOTHECARY_2014", ruleset: "RULES_2014", spellcastingType: "PACT" }, 17)).toEqual([0, 0, 0, 0, 6, 0, 0, 0, 0]);
    expect(findClassTableSpellSlots({ name: "WARLOCK_2014", ruleset: "RULES_2014", spellcastingType: "PACT" }, 17)).toEqual([0, 0, 0, 0, 4, 0, 0, 0, 0]);
    expect(getInitialSpellSlots({
      className: "APOTHECARY_2024",
      spellcastingType: "PACT",
      ruleset: "RULES_2024",
      standardProgression: SPELL_SLOT_PROGRESSION.FULL,
      pactProgression: SPELL_SLOT_PROGRESSION.PACT,
    }).currentPactSlots).toBe(1);
  });
});
