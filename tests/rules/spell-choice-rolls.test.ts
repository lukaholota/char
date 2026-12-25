import { describe, expect, it } from "vitest";
import spells2014 from "../../data/2014/spells.json";
import spells2024 from "../../data/2024/normalized/spells.json";
import { buildSpellRollContext } from "@/lib/components/dice/spell-roll-contexts";
import { toEntitySlug } from "@/lib/slug-utils";
import { findSpellDice, planSpellRolls } from "@/rules/spell-dice";
import type { Ruleset } from "@/rules/types";
import { findSpellSaveDamage } from "@/rules/creature-save";
import { listSpellChoices } from "@/rules/world3d/spells/spell-choices";

const CATALOG = { RULES_2014: spells2014, RULES_2024: spells2024 } as Record<Ruleset, readonly { engName: string; level: number }[]>;

const WITHOUT_CHOICE: Record<Ruleset, readonly string[]> = {
  RULES_2014: [
    "Absorb Elements: Шкода —", "Bigby's Hand: Атака —, Шкода FORCE, Стискання BLUDGEONING", "Chaos Bolt: Атака —, Шкода —, Додаткова —", "Chromatic Orb: Атака —, Шкода —",
    "Contaminated Hands: Атака —, Шкода NECROTIC", "Control Water: Шкода BLUDGEONING", "Delerium Orb: Шкода —", "Destructive Wave: Шкода —", "Dragon's Breath: Шкода —", "Elemental Bane: Шкода —",
    "Elemental Weapon: Шкода —", "Fire Shield: Шкода —", "Forbiddance: Шкода —", "Glyph of Warding: Шкода —", "Guardian of Nature: Шкода FORCE", "Healing Spirit: Лікування —", "Illusory Dragon: Шкода —",
    "Pulse Wave: Шкода —", "Spirit Guardians: Шкода —", "Spirit Shroud: Шкода —", "Spiritual Weapon: Атака —, Шкода FORCE", "Symbol: Шкода NECROTIC", "Transmute Rock: Шкода BLUDGEONING",
  ],
  RULES_2024: [
    "Sorcerous Burst: Атака —, Шкода —", "Chromatic Orb: Атака —, Шкода —", "Dragon's Breath: Шкода —", "Spiritual Weapon: Атака —, Шкода FORCE", "Elemental Weapon: Шкода —", "Glyph of Warding: Шкода —",
    "Spirit Guardians: Шкода —", "Conjure Minor Elementals: Шкода —", "Control Water: Шкода BLUDGEONING", "Fire Shield: Шкода —", "Bigby's Hand: Атака —, Шкода FORCE, Стискання BLUDGEONING",
    "Conjure Elemental: Шкода —, Наступні ходи —", "Destructive Wave: Шкода —", "Forbiddance: Шкода —", "Symbol: Шкода NECROTIC", "Contaminated Hands: Атака —, Шкода NECROTIC", "Delerium Orb: Шкода —",
  ],
};

type ChosenSpell = { engName: string; level: number; ruleset: Ruleset; choice?: string };
function describeRoll(spell: ChosenSpell): string | null {
  const dice = findSpellDice(spell);
  if (!dice) return null;
  const plan = planSpellRolls(dice, { spellLevel: spell.level, slotLevel: spell.level, characterLevel: 9, spellcastingModifier: 3 });
  const { actions } = buildSpellRollContext({ spellName: spell.engName, plan, attackBonus: 5, saveDC: 14, spell });
  return `${spell.engName}: ${actions.map(({ label, damageType }) => `${label} ${damageType ?? "—"}`).join(", ")}`;
}

describe("закляття з вибором, коли гравець нічого не обрав", () => {
  it.each(["RULES_2014", "RULES_2024"] as const)("%s: кидки ті самі, що й до появи вибору", (ruleset) => {
    const rolls = CATALOG[ruleset].filter(({ engName }) => listSpellChoices(ruleset, toEntitySlug(engName)).length).map(({ engName, level }) => describeRoll({ engName, level, ruleset })).filter(Boolean);
    expect(rolls).toEqual(WITHOUT_CHOICE[ruleset]);
  });

  it("обраний вид шкоди отримує саме та шкода, якої закляття не називало саме", () => {
    expect(describeRoll({ engName: "Chromatic Orb", level: 1, ruleset: "RULES_2014", choice: "COLD" })).toBe("Chromatic Orb: Атака —, Шкода COLD");
    expect(describeRoll({ engName: "Spirit Guardians", level: 3, ruleset: "RULES_2024", choice: "NECROTIC" })).toBe("Spirit Guardians: Шкода NECROTIC");
    expect(describeRoll({ engName: "Conjure Elemental", level: 5, ruleset: "RULES_2024", choice: "fire" })).toBe("Conjure Elemental: Шкода FIRE, Наступні ходи FIRE");
    expect(describeRoll({ engName: "Bigby's Hand", level: 5, ruleset: "RULES_2014", choice: "grasping" })).toBe("Bigby's Hand: Атака —, Шкода FORCE, Стискання BLUDGEONING");
  });

  it("«Руйнівна хвиля» з вибором бʼє некротичною замість променистої", () => {
    for (const ruleset of ["RULES_2014", "RULES_2024"] as const) {
      expect(findSpellSaveDamage({ engName: "Destructive Wave", level: 5, ruleset, choice: "NECROTIC" })).toMatchObject({ damageType: "thunder", secondDamageType: "necrotic" });
    }
  });

  it("«Руйнівна хвиля» без вибору лишається громовою й променистою", () => {
    for (const ruleset of ["RULES_2014", "RULES_2024"] as const) {
      expect(findSpellSaveDamage({ engName: "Destructive Wave", level: 5, ruleset })).toEqual({ ability: "CON", damageType: "thunder", isHalfOnSave: true, secondDamageType: "radiant" });
    }
  });
});
