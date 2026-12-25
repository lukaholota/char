import { expect, it } from "vitest";
import { isLeapProfile, isLeapSpell } from "@/rules/world3d/combat/leap";
import { findSpatialProfile, PROFILED_SPELLS } from "@/rules/world3d/spells/spatial-profile";

it("заклинання перенесення названо рівно ті, що їх переносить довідник, з однаковою дальністю в обох редакціях", () => {
  for (const key of PROFILED_SPELLS) {
    const [old, fresh] = (["RULES_2014", "RULES_2024"] as const).map((ruleset) => findSpatialProfile(ruleset, key)!);
    expect([key, isLeapProfile(old), isLeapProfile(fresh)]).toEqual([key, isLeapSpell(key), isLeapSpell(key)]);
    if (isLeapSpell(key)) expect(fresh.rangeFeet).toBe(old.rangeFeet);
  }
});
