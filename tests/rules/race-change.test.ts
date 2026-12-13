import { describe, expect, it } from "vitest";
import {
  changeScoresByRace,
  countRaceSkills,
  findRaceNaturalArmorName,
  findRaceSelectionProblem,
  findRacialBonusProblem,
  listOpenRaceOptions,
  listRaceSkills,
  pickRaceOrigin,
  type RaceOrigin,
  type RaceWithChoices,
  type RacialBonusChoice,
} from "@/rules/race-change";
import type { AbilityScores } from "@/rules/types";

const SKILLS = ["ARCANA", "HISTORY", "PERCEPTION", "STEALTH"];
const SCORES = { STR: 16, DEX: 10, CON: 12, INT: 8, WIS: 19, CHA: 10 };
const NOTHING = { subraceId: null, raceVariantId: null, optionIds: [] };

const buildRace = (race: Partial<RaceWithChoices> = {}): RaceWithChoices => ({ ASI: {}, skillProficiencies: null, subraces: [], raceVariants: [], raceChoiceOptions: [], ...race });
const buildOption = (optionId: number, choiceGroupName: string, change = {}) => ({ optionId, choiceGroupName, subraceId: null, ASI: null, skillProficiencies: null, ...change });
const buildSubrace = (subraceId: number, additionalASI: unknown, replacesASI = false) => ({ subraceId, name: `SUB_${subraceId}`, additionalASI, replacesASI, skillProficiencies: null });

const human = buildRace({
  ASI: { STR: 1, DEX: 1, CON: 1, INT: 1, WIS: 1, CHA: 1 },
  raceVariants: [{ raceVariantId: 5, name: "HUMAN_VARIANT", overridesRaceASI: { basic: { flexible: { groups: [{ groupName: "+1 до двох", value: 1, choiceCount: 2 }] } } } }],
});
const elf = buildRace({ ASI: { DEX: 2 }, skillProficiencies: ["PERCEPTION"], subraces: [buildSubrace(1, { INT: 1 }), buildSubrace(2, { WIS: 1 })] });

describe("вибір раси", () => {
  it("вимагає підрасу або варіант, коли вони є, і не приймає обидва", () => {
    expect(findRaceSelectionProblem(elf, NOTHING)).toBe("Оберіть підрасу");
    expect(findRaceSelectionProblem(elf, { ...NOTHING, subraceId: 1 })).toBeNull();
    expect(findRaceSelectionProblem(elf, { ...NOTHING, subraceId: 9 })).toContain("іншій расі");
    expect(findRaceSelectionProblem(elf, { ...NOTHING, raceVariantId: 5 })).toContain("іншій расі");
    expect(findRaceSelectionProblem(human, NOTHING)).toBeNull();

    const both = { ...elf, raceVariants: human.raceVariants };
    expect(findRaceSelectionProblem(both, NOTHING)).toBe("Оберіть підрасу або варіант");
    expect(findRaceSelectionProblem(both, { ...NOTHING, raceVariantId: 5 })).toBeNull();
    expect(findRaceSelectionProblem(both, { ...NOTHING, subraceId: 1, raceVariantId: 5 })).toContain("або підрасу, або варіант");
  });

  it("у кожній відкритій групі — рівно один вибір, групи чужої підраси закриті", () => {
    const race = buildRace({
      subraces: [buildSubrace(1, null), buildSubrace(2, null)],
      raceChoiceOptions: [buildOption(10, "Розмір"), buildOption(11, "Розмір"), buildOption(20, "Дар", { subraceId: 2 })],
    });
    expect(listOpenRaceOptions(race, { subraceId: 1, raceVariantId: null }).map((group) => group.groupName)).toEqual(["Розмір"]);
    expect(findRaceSelectionProblem(race, { ...NOTHING, subraceId: 1 })).toBe("Оберіть одне: Розмір");
    expect(findRaceSelectionProblem(race, { ...NOTHING, subraceId: 1, optionIds: [10, 11] })).toBe("Оберіть одне: Розмір");
    expect(findRaceSelectionProblem(race, { ...NOTHING, subraceId: 1, optionIds: [10, 20] })).toContain("недоступний");
    expect(findRaceSelectionProblem(race, { ...NOTHING, subraceId: 2, optionIds: [10, 20] })).toBeNull();
  });
});

describe("навички раси", () => {
  it("сталі навички йдуть списком, а вибір — лише числом", () => {
    expect(listRaceSkills(pickRaceOrigin(elf, { ...NOTHING, subraceId: 1 }), SKILLS)).toEqual(["PERCEPTION"]);
    expect(countRaceSkills(pickRaceOrigin(elf, { ...NOTHING, subraceId: 1 }), SKILLS)).toBe(1);

    const picky = pickRaceOrigin(buildRace({ skillProficiencies: { options: ["ARCANA", "HISTORY", "STEALTH"], choiceCount: 2 } }), NOTHING);
    expect(listRaceSkills(picky, SKILLS)).toEqual([]);
    expect(countRaceSkills(picky, SKILLS)).toBe(2);
  });

  it("варіантна людина має одну навичку на вибір", () => {
    expect(countRaceSkills(pickRaceOrigin(human, NOTHING), SKILLS)).toBe(0);
    expect(countRaceSkills(pickRaceOrigin(human, { ...NOTHING, raceVariantId: 5 }), SKILLS)).toBe(1);
  });
});

describe("характеристики після заміни", () => {
  const DEFAULT_BONUS = { isDefaultASI: true, choices: [] };
  const plain = pickRaceOrigin(buildRace(), NOTHING);
  const changeFrom = (scores: AbilityScores, previous: RaceOrigin, next: RaceOrigin, nextBonus: RacialBonusChoice = DEFAULT_BONUS) =>
    changeScoresByRace(scores, { previous, previousBonus: DEFAULT_BONUS, next, nextBonus });

  it("знімає сталі бонуси старої раси й додає бонуси нової з підрасою", () => {
    expect(changeFrom(SCORES, pickRaceOrigin(human, NOTHING), pickRaceOrigin(elf, { ...NOTHING, subraceId: 2 }))).toEqual({ STR: 15, DEX: 11, CON: 11, INT: 7, WIS: 19, CHA: 9 });
  });

  it("не піднімає вище 20, але й не зрізає те, що вже вище", () => {
    const strong = pickRaceOrigin(buildRace({ ASI: { STR: 2 } }), NOTHING);
    expect(changeFrom({ ...SCORES, STR: 19 }, plain, strong).STR).toBe(20);
    expect(changeFrom({ ...SCORES, STR: 24 }, plain, strong).STR).toBe(24);
  });

  it("варіантна людина замість +1 до всього дає +1 до двох обраних", () => {
    const variant = pickRaceOrigin(human, { ...NOTHING, raceVariantId: 5 });
    const bonus: RacialBonusChoice = { isDefaultASI: true, choices: [{ groupIndex: 0, choiceCount: 2, selectedAbilities: ["STR", "WIS"] }] };
    expect(findRacialBonusProblem(variant, DEFAULT_BONUS)).toBe("Розподіліть усі расові бонуси.");
    expect(findRacialBonusProblem(variant, bonus)).toBeNull();
    expect(changeFrom(SCORES, pickRaceOrigin(human, NOTHING), variant, bonus)).toEqual({ STR: 16, DEX: 9, CON: 11, INT: 7, WIS: 19, CHA: 9 });
    expect(changeScoresByRace(SCORES, { previous: variant, previousBonus: bonus, next: pickRaceOrigin(human, NOTHING), nextBonus: DEFAULT_BONUS })).toEqual({ STR: 16, DEX: 11, CON: 13, INT: 9, WIS: 19, CHA: 11 });
  });

  it("підраса, що замінює бонуси раси, не рахується двічі", () => {
    const replacing = pickRaceOrigin(buildRace({ ASI: { DEX: 2 }, subraces: [buildSubrace(3, { CHA: 2 }, true)] }), { ...NOTHING, subraceId: 3 });
    expect(changeFrom(SCORES, plain, replacing)).toEqual({ ...SCORES, CHA: 12 });
  });
});

it.each([
  [{ base: 17 }, "NATURAL_ARMOR_TORTLE"],
  [{ base: 13, bonus: "DEX" }, "NATURAL_ARMOR_13_DEX"],
  [{ base: 12, bonus: "DEX" }, "NATURAL_ARMOR_12_DEX"],
  [{ base: 12, bonus: "CON" }, "NATURAL_ARMOR_12_CON"],
  [{ base: 12, bonus: "WIS" }, null],
  [{ consistentBonus: 1 }, null],
  [null, null],
])("природний захист %j → %s", (raceArmorClass, expected) => {
  expect(findRaceNaturalArmorName(raceArmorClass)).toBe(expected);
});
