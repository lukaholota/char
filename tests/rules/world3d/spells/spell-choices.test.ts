import { describe, expect, it } from "vitest";
import { damageTypeTranslations } from "@/lib/refs/translation";
import { buildSpellKey, getAllSpells } from "@/lib/spellsData";
import { isSpellChoice, listSpellChoices } from "@/rules/world3d/spells/spell-choices";
import type { Ruleset } from "@/rules/types";

const RULESETS: readonly Ruleset[] = ["RULES_2014", "RULES_2024"];
const catalog = [...new Set(RULESETS.flatMap((ruleset) => getAllSpells(ruleset).map(buildSpellKey)))];
const listKeys = (ruleset: Ruleset, spell: string) => listSpellChoices(ruleset, spell).map(({ key }) => key);
const findSpellsWithChoices = (ruleset: Ruleset) => catalog.filter((spell) => listSpellChoices(ruleset, spell).length > 0);

describe("вибір варіанта закляття", () => {
  /// Описка в ключі не знайде свого закляття в каталозі, і число зменшиться.
  it("кожен ключ реєстру є в каталозі", () => {
    expect(findSpellsWithChoices("RULES_2014")).toHaveLength(55);
    expect(findSpellsWithChoices("RULES_2024")).toHaveLength(60);
  });

  it("варіанти мають різні назви, а сервер приймає саме їх", () => {
    for (const ruleset of RULESETS) {
      for (const spell of findSpellsWithChoices(ruleset)) {
        const choices = listSpellChoices(ruleset, spell);
        expect(new Set(choices.map(({ name }) => name)).size, spell).toBe(choices.length);
        expect(choices.every(({ key, name }) => name.length > 0 && isSpellChoice(ruleset, spell, key)), spell).toBe(true);
      }
    }
  });

  it("вид шкоди зветься так само, як на всьому сайті", () => {
    const named = [...listSpellChoices("RULES_2014", "chaos-bolt"), ...listSpellChoices("RULES_2024", "resistance")];
    expect(named).toHaveLength(8 + 11);
    for (const { key, name } of named) expect(name).toBe(damageTypeTranslations[key]);
  });

  it("редакція міняє перелік", () => {
    expect(listKeys("RULES_2014", "symbol")).toEqual(["death", "discord", "fear", "hopelessness", "insanity", "pain", "sleep", "stunning"]);
    expect(isSpellChoice("RULES_2024", "symbol", "insanity")).toBe(false);
    for (const spell of ["sorcerous-burst", "resistance", "conjure-minor-elementals", "shillelagh", "elementalism"]) {
      expect(listKeys("RULES_2014", spell), spell).toEqual([]);
      expect(listKeys("RULES_2024", spell).length, spell).toBeGreaterThan(0);
    }
    expect(listKeys("RULES_2024", "pulse-wave")).toEqual(["pull", "push"]);
  });

  it("чужого варіанта й закляття без вибору не приймає", () => {
    expect(isSpellChoice("RULES_2014", "chromatic-orb", "RADIANT")).toBe(false);
    expect(isSpellChoice("RULES_2014", "chromatic-orb", "toString")).toBe(false);
    expect(listKeys("RULES_2014", "fireball")).toEqual([]);
    expect(listKeys("RULES_2024", "constructor")).toEqual([]);
  });
});
