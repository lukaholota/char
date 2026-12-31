import { describe, expect, it } from "vitest";
import { findPresentation } from "@/rules/world3d/spells/find-presentation";
import { listImpactLayers, type GroundImpactFacts } from "@/rules/world3d/spells/presentation-parts";

const BOLT: GroundImpactFacts = { damageType: "LIGHTNING", isSpell: true, hasVolume: false, isHealing: false };
const list = (facts: Partial<GroundImpactFacts>, recipe: Parameters<typeof listImpactLayers>[0] = "projectile") => listImpactLayers(recipe, { ...BOLT, ...facts });

describe("слід удару по світу", () => {
  it("чари тріскають ґрунт і кидають уламки під ціллю лише по влучанню", () => {
    const layers = list({});
    expect(layers.map(({ kind }) => kind)).toEqual(["wash", "sparks"]);
    expect(layers.every((layer) => layer.when === "hit")).toBe(true);
  });

  it("зона тріскає по всій площі незалежно від влучань", () => {
    const [cracks] = list({ hasVolume: true }, "cone");
    expect(cracks).toMatchObject({ look: "cracks", place: "center", meters: null });
    expect(cracks.when).toBeUndefined();
  });

  it("холод лишає іній замість розломів, і лише там, де закляття не поклало свого", () => {
    expect(list({ damageType: "COLD" })).toMatchObject([{ kind: "wash", look: "frost", when: "hit" }]);
    const listMarks = (spell: string) => findPresentation({ ruleset: "RULES_2014", spell, damageType: "COLD", isHealing: false, hasFlight: true, hasVolume: false }).steps.flatMap((step) => (step.kind === "wash" ? [step.look] : []));
    expect(listMarks("ray-of-frost")).toEqual(["frost"]);
    expect(listMarks("snillocs-snowball-swarm")).toEqual(["frost"]);
    expect(listMarks("unlisted-spell")).toEqual(["frost"]);
  });

  it("зброя ламає лише уламками", () => {
    expect(list({ damageType: "BLUDGEONING", isSpell: false }, "strike").map(({ kind }) => kind)).toEqual(["sparks"]);
  });

  it("без сліду: зцілення, непроломний тип шкоди й власні рецепти", () => {
    expect(list({ isHealing: true })).toEqual([]);
    expect(list({ damageType: "PSYCHIC" })).toEqual([]);
    expect(list({ damageType: null })).toEqual([]);
    expect(list({}, "aura" as never)).toEqual([]);
  });
});
