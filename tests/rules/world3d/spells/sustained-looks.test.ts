import { describe, expect, it } from "vitest";
import type { Ruleset } from "@/rules/types";
import { findSpatialProfile, PROFILED_SPELLS } from "@/rules/world3d/spells/spatial-profile";
import { chooseShownAuras, findSustainedLook } from "@/rules/world3d/spells/sustained-looks";

const wish = (spell: string, ruleset: Ruleset = "RULES_2014") => ({ spell, ruleset });

describe("тривала аура", () => {
  it.each(["RULES_2014", "RULES_2024"] as const)("показує кожну прикріплену зону розміром із правила, крім самого виявлення: %s", (ruleset) => {
    const attached = PROFILED_SPELLS.filter((spell) => findSpatialProfile(ruleset, spell)?.isAttached);
    expect(attached.length).toBeGreaterThan(10);
    for (const spell of attached) {
      const look = findSustainedLook(ruleset, spell);
      if (spell.startsWith("detect-")) expect(look).toBeNull();
      else expect(look?.form, spell).toEqual(findSpatialProfile(ruleset, spell)?.shape);
    }
  });

  it("духи ходять лише за Духами-охоронцями", () => {
    expect(findSustainedLook("RULES_2014", "spirit-guardians")).toMatchObject({ spirits: 7, form: { shape: "sphere", sizeFeet: 15 } });
    expect(findSustainedLook("RULES_2014", "crusaders-mantle")?.spirits).toBe(0);
  });

  it("звичайна концентрація та незнайоме закляття аури не мають", () => {
    expect(findSustainedLook("RULES_2014", "bless")).toBeNull();
    expect(findSustainedLook("RULES_2014", "unlisted-spell")).toBeNull();
  });

  it("за браку місця лишає ту, якої стережуться, а решту — за порядком", () => {
    const auras = [wish("bless"), wish("aura-of-life"), wish("crusaders-mantle"), wish("spirit-guardians")];
    expect(chooseShownAuras(auras, 2).map(({ spell }) => spell)).toEqual(["spirit-guardians", "aura-of-life"]);
    expect(chooseShownAuras(auras, 6)).toHaveLength(3);
  });
});
