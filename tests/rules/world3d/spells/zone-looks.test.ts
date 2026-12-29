import { describe, expect, it } from "vitest";
import { findSpellPresentation } from "@/rules/world3d/spells/spell-presentations";
import { chooseShownZones, findZoneLook, isZoneStep } from "@/rules/world3d/spells/zone-looks";

const zone = (id: number, spell: string) => ({ id, spell, ruleset: "RULES_2014" as const });

describe("вигляд тривалої зони", () => {
  it("бере те, що лишає по собі саме накладання", () => {
    const web = findSpellPresentation("RULES_2014", "web")!;
    expect(findZoneLook("RULES_2014", "web")).toMatchObject({ palette: web.palette, strands: { form: "web" }, cloud: null });
    expect(findZoneLook("RULES_2014", "fog-cloud").cloud).toMatchObject({ look: "mist" });
    expect(findZoneLook("RULES_2014", "darkness").cloud).toMatchObject({ look: "murk" });
    expect(findZoneLook("RULES_2024", "moonbeam").cloud).toMatchObject({ look: "pillar" });
    expect(findZoneLook("RULES_2014", "grease").wash).toBe("slick");
  });

  it("стіни горять, а незнайоме має хоча б межу", () => {
    expect(findZoneLook("RULES_2014", "wall-of-fire").cloud?.look).toBe("blaze");
    expect(findZoneLook("RULES_2014", "no-such-spell")).toMatchObject({ wash: "light", cloud: null, strands: null });
  });

  it("спалах і слід на цілях — справа самого накладання", () => {
    expect(findSpellPresentation("RULES_2014", "fireball")!.steps.some(isZoneStep)).toBe(false);
    expect(findSpellPresentation("RULES_2014", "fog-cloud")!.steps.some(isZoneStep)).toBe(true);
  });

  it("понад межу хмар лишає обрис, а першими бере ті, що затуляють вид", () => {
    const shown = chooseShownZones([zone(1, "zone-of-truth"), zone(2, "fog-cloud"), zone(3, "wall-of-fire"), zone(4, "darkness")], { zones: 3, clouds: 2 });
    expect(shown.map(({ id }) => id)).toEqual([2, 3, 4]);
    expect(shown.map(({ look }) => look.cloud !== null)).toEqual([true, true, false]);
    expect(shown[2].look.wash).toBe("light");
    const crowded = [zone(1, "insect-plague"), zone(2, "moonbeam"), zone(3, "zone-of-truth"), zone(4, "cloudkill"), zone(5, "fog-cloud")];
    expect(chooseShownZones(crowded, { zones: 4, clouds: 2 }).map(({ id, look }) => [id, look.cloud !== null])).toEqual([[4, true], [5, true], [1, false], [2, false]]);
    expect(chooseShownZones([zone(1, "create-bonfire")], { zones: 1, clouds: 0 })[0].look).toMatchObject({ cloud: null, wash: "scorch" });
  });
});
