import { describe, expect, it } from "vitest";
import { findCastIntent, LISTED_CAST_KEYS } from "@/rules/world3d/spells/cast-intents";
import { buildCasting, findSchoolLook } from "@/rules/world3d/spells/school-casting";
import { findSpellSchool } from "@/rules/world3d/spells/spell-schools";

const EDITIONS = ["RULES_2014", "RULES_2024"] as const;
const INTENTS = ["ward", "step", "light", "other"] as const;

describe("намір чаклування", () => {
  it("кожен названий ключ є хоч в одній редакції й названий раз", () => {
    expect(LISTED_CAST_KEYS.filter((key) => EDITIONS.every((ruleset) => findSpellSchool(ruleset, key) === null))).toEqual([]);
    expect(new Set(LISTED_CAST_KEYS).size).toBe(LISTED_CAST_KEYS.length);
  });

  it.each([["shield", "ward"], ["mage-armor", "ward"], ["stoneskin", "ward"], ["misty-step", "step"], ["fly", "step"], ["light", "light"], ["daylight", "light"], ["counterspell", "other"], ["charm-person", "other"], ["unlisted-spell", "other"]])("%s — %s", (key, intent) => {
    for (const ruleset of EDITIONS) expect(findCastIntent(ruleset, key)).toBe(intent);
  });

  it("різні наміри мають різну форму, а не лише колір, і видно їх довше за секунду навіть без руху", () => {
    const look = findSchoolLook("evocation");
    const forms = INTENTS.map((intent) => {
      const calm = buildCasting({ look, intent }).steps.filter(({ kind }) => !["flash", "sparks", "vortex", "gather"].includes(kind) );
      expect(Math.max(...calm.map(({ lasts }) => lasts))).toBeGreaterThanOrEqual(1200);
      return calm.map((step) => `${step.kind}:${"form" in step ? step.form : "look" in step ? step.look : ""}`).sort().join();
    });
    expect(new Set(forms).size).toBe(INTENTS.length);
  });
});
