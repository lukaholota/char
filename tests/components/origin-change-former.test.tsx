import { describe, expect, it } from "vitest";
import { hasFormerGrants, readFormerRace, type RaceWithTraits } from "@/lib/components/originChange/former-origin";
import type { OriginChangePers } from "@/server/db/origin-change-pers";

const ALERT_ID = 7;

function buildPers(ruleset: OriginChangePers["ruleset"], raceVariantId: number | null = null): OriginChangePers {
  return {
    persId: 1,
    name: "Герой",
    ruleset,
    level: 1,
    scores: { STR: 15, DEX: 13, CON: 14, INT: 12, WIS: 10, CHA: 8 },
    className: "FIGHTER_2014",
    hasSpellcasting: false,
    race: { raceId: 1, subraceId: null, raceVariantId, optionIds: [] },
    backgroundId: 1,
    skills: [{ name: "ATHLETICS", proficiencyType: "PROFICIENT" }],
    featIds: [ALERT_ID],
    choiceOptionIds: [],
    spells: [],
  };
}

function buildRace(overrides: object): RaceWithTraits {
  return { raceId: 1, name: "HUMAN_2014", ASI: null, skillProficiencies: null, subraces: [], raceVariants: [], raceChoiceOptions: [], ...overrides } as unknown as RaceWithTraits;
}

describe("що дала стара раса", () => {
  it("не питає про навички й риси, якщо раса їх не давала", () => {
    const former = readFormerRace(buildPers("RULES_2014"), [buildRace({})], [], null);
    expect(former.ownedSkills).toEqual([]);
    expect(former.removableFeatIds).toEqual([]);
    expect(hasFormerGrants(former, "RULES_2014")).toBe(true);
  });

  it("ховає крок для виду 2024, який нічого з цього не давав", () => {
    const former = readFormerRace(buildPers("RULES_2024"), [buildRace({ name: "DWARF_2024" })], [], null);
    expect(hasFormerGrants(former, "RULES_2024")).toBe(false);
  });

  it("варіант людини: питає, яку навичку взяли, і сам позначає єдину рису", () => {
    const variant = { raceVariantId: 5, name: "HUMAN_VARIANT", skillProficiencies: { options: ["ATHLETICS", "ARCANA"], choiceCount: 1 }, overridesRaceASI: null };
    const former = readFormerRace(buildPers("RULES_2014", 5), [buildRace({ raceVariants: [variant] })], [], null);
    expect(former).toMatchObject({ ownedSkills: ["ATHLETICS"], chosenSkillCount: 1, removedFeatIds: [ALERT_ID], hasChosenFeat: true });
  });

  it("раса поза каталогом: показує всі навички, бо дізнатися її внесок нізвідки", () => {
    const former = readFormerRace(buildPers("RULES_2024"), [], [], null);
    expect(former.ownedSkills).toEqual(["ATHLETICS"]);
    expect(hasFormerGrants(former, "RULES_2024")).toBe(true);
  });
});
