import { describe, expect, it } from "vitest";
import { findSpellPresentation } from "@/rules/world3d/spells/spell-presentations";
import { chooseShownZones, findZoneLook, isZoneStep, type ZoneLook } from "@/rules/world3d/spells/zone-looks";
import { listZoneSpells } from "@/rules/world3d/spells/zone-rules";

const zone = (id: number, spell: string) => ({ id, spell, ruleset: "RULES_2014" as const });
const nameSteps = ({ steps, added }: Pick<ZoneLook, "steps" | "added">) => [...steps, ...added].map((step) => ("look" in step ? `${step.kind}:${step.look}` : "form" in step ? `${step.kind}:${step.form}` : step.kind));
const hasCloud = (look: ZoneLook) => nameSteps(look).some((name) => name.startsWith("cloud"));

describe("вигляд тривалої зони", () => {
  it("тримає ті самі кроки, що лишає накладання", () => {
    const water = findSpellPresentation("RULES_2014", "wall-of-water")!;
    const look = findZoneLook("RULES_2014", "wall-of-water");
    expect(look).toMatchObject({ palette: water.palette, lightShare: water.lightShare });
    look.steps.forEach((step) => expect(water.steps).toContainEqual(step));
    expect(nameSteps(look)).toContain("liquid:breaker");
    expect(nameSteps(findZoneLook("RULES_2014", "web"))).toContain("strands:web");
    expect(nameSteps(findZoneLook("RULES_2014", "fog-cloud"))).toContain("cloud:mist");
    expect(nameSteps(findZoneLook("RULES_2014", "darkness"))).toContain("cloud:murk");
  });

  it("закриває всю зону там, де правила ховають її від погляду", () => {
    expect(nameSteps(findZoneLook("RULES_2014", "sleet-storm"))).toContain("cloud:mist");
    expect(nameSteps(findZoneLook("RULES_2014", "maddening-darkness"))).toContain("cloud:murk");
    expect(nameSteps(findZoneLook("RULES_2014", "storm-sphere"))).toContain("wash:light");
  });

  it("лишає накладанню те, що зоні задорого або не видно під хмарою", () => {
    expect(nameSteps(findZoneLook("RULES_2014", "wall-of-fire"))).toEqual(expect.arrayContaining(["cloud:blaze", "wash:scorch"]));
    expect(nameSteps(findZoneLook("RULES_2014", "wall-of-fire"))).not.toContain("tongues");
    expect(nameSteps(findZoneLook("RULES_2014", "hunger-of-hadar"))).not.toContain("wash:frost");
    const tongues = findSpellPresentation("RULES_2014", "wall-of-fire")!.steps.find(({ kind }) => kind === "tongues")!;
    expect(isZoneStep({ ruleset: "RULES_2014", spell: "wall-of-fire" }, tongues)).toBe(false);
    expect(nameSteps(findZoneLook("RULES_2014", "conjure-the-deep-haze"))).toContain("wash:cracks");
    expect(nameSteps(findZoneLook("RULES_2014", "conjure-the-deep-haze", null, true))).not.toContain("wash:cracks");
  });

  it("стоїть давньою зоною там, де нова слабша чи не вміщається в кадр", () => {
    expect(nameSteps(findZoneLook("RULES_2014", "spike-growth", null, true))).toEqual(expect.arrayContaining(["strands:thorns", "wash:roots"]));
    expect(nameSteps(findZoneLook("RULES_2014", "cloudkill"))).toEqual(["cloud:mist"]);
    expect(nameSteps(findZoneLook("RULES_2014", "blade-barrier"))).toContain("prop:sword");
    expect(nameSteps(findZoneLook("RULES_2014", "blade-barrier", null, true))).toEqual(["wash:light"]);
    const sword = findSpellPresentation("RULES_2014", "blade-barrier")!.steps.find(({ kind }) => kind === "prop")!;
    expect(isZoneStep({ ruleset: "RULES_2014", spell: "blade-barrier" }, sword)).toBe(true);
    expect(isZoneStep({ ruleset: "RULES_2014", spell: "blade-barrier" }, sword, true)).toBe(false);
  });

  it.each(["RULES_2014", "RULES_2024"] as const)("%s: кожна зона має що показати, а незнайома — хоча б межу", (ruleset) => {
    for (const spell of [...listZoneSpells(ruleset), "no-such-spell"]) expect(nameSteps(findZoneLook(ruleset, spell)).length, spell).toBeGreaterThan(0);
    expect(nameSteps(findZoneLook(ruleset, "no-such-spell"))).toContain("wash:light");
  });

  it("спалах, кільце й слід на цілях — справа самого накладання", () => {
    const listKept = (spell: string) => findSpellPresentation("RULES_2014", spell)!.steps.filter((step) => isZoneStep({ ruleset: "RULES_2014", spell }, step));
    expect(listKept("fireball").every(({ kind }) => kind === "wash")).toBe(true);
    expect(listKept("fog-cloud").length).toBeGreaterThan(0);
    expect(listKept("silence").some((step) => step.kind === "wash" && step.look === "ring")).toBe(false);
    expect(listKept("grease").some((step) => step.kind === "liquid" && step.form === "crown")).toBe(false);
    expect(isZoneStep({ ruleset: "RULES_2014", spell: null }, findSpellPresentation("RULES_2014", "fog-cloud")!.steps[0])).toBe(false);
  });

  it("понад межу хмар лишає обрис, а першими бере ті, що затуляють вид", () => {
    const shown = chooseShownZones([zone(1, "zone-of-truth"), zone(2, "fog-cloud"), zone(3, "cloudkill"), zone(4, "darkness")], { zones: 3, clouds: 2 });
    expect(shown.map(({ id }) => id)).toEqual([2, 3, 4]);
    expect(shown.map(({ look }) => [hasCloud(look), look.isReduced])).toEqual([[true, false], [true, false], [false, true]]);
    expect(nameSteps(shown[2].look)).toContain("wash:light");
    expect(nameSteps(chooseShownZones([zone(1, "create-bonfire")], { zones: 1, clouds: 0 })[0].look)).toEqual(["wash:scorch"]);
  });
});
