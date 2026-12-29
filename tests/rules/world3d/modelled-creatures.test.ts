import { expect, it } from "vitest";
import { getCreatureIndex } from "@/lib/bestiaryData";
import { findCreatureFolk } from "@/rules/world3d/creatures/creature-folk";
import { findCreatureModel } from "@/rules/world3d/creatures/creature-registry";
import { listModelledCreatureKeys } from "@/rules/world3d/modelled-creatures";

const hasBodyInWorld = (key: string) => findCreatureModel(key) !== null || findCreatureFolk(key, 1) !== null;

/// Нова істота з тілом потрапляє у фільтр сама: список звіряється з тим, що справді ставить 3D-сцена.
it.each(["RULES_2014", "RULES_2024"] as const)("фільтр показує рівно тих істот %s, які в 3D мають тіло", (ruleset) => {
  const catalog = getCreatureIndex(ruleset).map((entry) => entry.key);
  const listed = new Set(listModelledCreatureKeys());
  const shown = catalog.filter((key) => listed.has(key));

  expect(shown).toEqual(catalog.filter(hasBodyInWorld));
  expect(shown).toEqual(expect.arrayContaining(["dire-wolf", "commoner"]));
  expect(shown.length).toBeLessThan(catalog.length);
});

it("кожен ключ є в бестіарії і трапляється один раз", () => {
  const catalog = new Set((["RULES_2014", "RULES_2024"] as const).flatMap((ruleset) => getCreatureIndex(ruleset).map((entry) => entry.key)));
  const keys = listModelledCreatureKeys();

  expect(keys.filter((key) => !catalog.has(key))).toEqual([]);
  expect(new Set(keys).size).toBe(keys.length);
});
