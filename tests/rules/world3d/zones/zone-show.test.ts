import { describe, expect, it } from "vitest";
import { METERS_PER_FOOT } from "@/rules/cast-show";
import { FEET_PER_CELL } from "@/rules/game-grid";
import { listZoneSpells } from "@/rules/world3d/spells/zone-rules";
import { buildZoneShows, findFlatZoneForm, HELD_MS } from "@/rules/zone-show";

const ORIGIN = { x: 10, y: 10 };
const show = (ruleset: "RULES_2014" | "RULES_2024", spell: string) => buildZoneShows({ ruleset, spell }, { ...findFlatZoneForm(ruleset, spell)!, angle: 90 }, ORIGIN, 7);

describe("пласка форма зони", () => {
  it("стіна лягає лінією своєї довжини, решта — своєю фігурою", () => {
    expect(findFlatZoneForm("RULES_2014", "wall-of-fire")).toEqual({ shape: "line", sizeFeet: 60 });
    expect(findFlatZoneForm("RULES_2014", "fog-cloud")).toEqual({ shape: "circle", sizeFeet: 20 });
    expect(findFlatZoneForm("RULES_2014", "fog-cloud", 3)?.sizeFeet).toBe(60);
  });

  it("закляття без зони форми не має", () => {
    expect(findFlatZoneForm("RULES_2014", "fireball")).toBeNull();
  });
});

describe("показ зони без заклинача", () => {
  it.each(["RULES_2014", "RULES_2024"] as const)("%s: кожна зона має що показати й тримається", (ruleset) => {
    const empty = listZoneSpells(ruleset).filter((spell) => findFlatZoneForm(ruleset, spell) && !show(ruleset, spell).length);
    expect(empty).toEqual([]);
    for (const spell of listZoneSpells(ruleset).filter((key) => findFlatZoneForm(ruleset, key))) {
      for (const { show: { presentation, source, marks }, isRecurring } of show(ruleset, spell)) {
        expect(source).toBeNull();
        expect(marks).toEqual([]);
        expect(presentation.steps.every((step) => step.at === 0 && step.from === "start"), spell).toBe(true);
        if (!isRecurring) expect(presentation.steps.every((step) => "lasts" in step && step.lasts === HELD_MS), spell).toBe(true);
        else expect(presentation.steps.every((step) => "lasts" in step && step.lasts < HELD_MS), spell).toBe(true);
      }
    }
  });

  it("тонка стіна на мапі завширшки в клітинку й тягнеться від точки в бік кута", () => {
    const [{ show: wall }] = show("RULES_2014", "wall-of-fire");
    expect(wall.isWall).toBe(true);
    expect(wall.field?.width).toBeCloseTo(FEET_PER_CELL * METERS_PER_FOOT);
    expect(wall.aim.x).toBeCloseTo(ORIGIN.x);
    expect(wall.aim.y).toBeCloseTo(ORIGIN.y + 30 * METERS_PER_FOOT);
  });

  it("вихор іде окремим повторюваним показом", () => {
    expect(show("RULES_2014", "flaming-sphere").map(({ isRecurring }) => isRecurring)).toContain(true);
  });
});
