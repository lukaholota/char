import { describe, expect, it } from "vitest";
import spells2014 from "@/lib/generated/spells.json";
import spells2024 from "../../../../data/2024/normalized/spells.json";
import { buildSpellSlug } from "@/lib/spell-link";
import { findSpellSchool } from "@/rules/world3d/spells/spell-schools";

const NAMES = { evocation: "Втілення", conjuration: "Виклик", transmutation: "Перетворення", abjuration: "Захист", necromancy: "Некромантія", enchantment: "Причарування", divination: "Ворожіння", illusion: "Ілюзія" } as const;
const CATALOGS = { RULES_2014: spells2014, RULES_2024: spells2024 } as const;

describe("школа заклинання", () => {
  it.each(["RULES_2014", "RULES_2024"] as const)("збігається з каталогом %s", (ruleset) => {
    const wrong = CATALOGS[ruleset].flatMap(({ engName, school }) => {
      const found = findSpellSchool(ruleset, buildSpellSlug(engName));
      return found && NAMES[found] === school ? [] : [`${engName}: ${found}, а в каталозі ${school}`];
    });
    expect(wrong).toEqual([]);
  });

  it("не вигадує школи для чужого ключа", () => expect(findSpellSchool("RULES_2014", "homebrew-spell")).toBeNull());
});
