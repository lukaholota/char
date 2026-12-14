// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { FormerOriginStep } from "@/lib/components/originChange/FormerOriginStep";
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
    originChoices: {},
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

describe("крок зі старими бонусами", () => {
  beforeAll(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }));
  afterEach(cleanup);

  const FLEXIBLE_ASI = { tasha: { flexible: { groups: [{ value: 1, unique: false, groupName: "+1 до Двох", choiceCount: 2 }, { value: 1, unique: false, groupName: "+1 до Однієї", choiceCount: 1 }] } } };
  const FIXED_ASI = { basic: { simple: { DEX: 2 } }, tasha: { flexible: { groups: [{ value: 2, unique: true, groupName: "+2 до Однієї", choiceCount: 1 }] } } };

  function renderStep(race: RaceWithTraits, originChoices: OriginChangePers["originChoices"] = {}) {
    const pers = { ...buildPers("RULES_2014"), originChoices };
    render(<FormerOriginStep pers={pers} former={readFormerRace(pers, [race], [], null)} feats={[]} title="Що дала стара раса" formId="former" onNextDisabledChange={() => {}} />);
  }

  it("раса з вибором: пояснює, чого сайт не знає, показує числа й не дає зайвого перемикача", () => {
    renderStep(buildRace({ name: "FAIRY_MPMM", ASI: FLEXIBLE_ASI }));
    expect(screen.getByText(/Сайт не записав, які характеристики.*позначте її в обох блоках/)).not.toBeNull();
    expect(screen.getAllByRole("button", { name: /СИЛ\s*15/ })).toHaveLength(2);
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("записаний вибір: усе вже позначене, і сайт нічого не питає", () => {
    const choices = [{ groupIndex: 0, choiceCount: 2, selectedAbilities: ["WIS" as const, "CHA" as const] }, { groupIndex: 1, choiceCount: 1, selectedAbilities: ["WIS" as const] }];
    renderStep(buildRace({ name: "FAIRY_MPMM", ASI: FLEXIBLE_ASI }), { race: { bonus: { isDefaultASI: true, choices } } });
    expect(screen.getByText(/Сайт записав, які характеристики/)).not.toBeNull();
    expect(screen.queryByText(/Сайт не записав/)).toBeNull();
    expect(screen.getAllByRole("button", { pressed: true }).map((button) => button.textContent)).toHaveLength(3);
  });

  it("показує втрату: мінус замість плюса і яким стане число, зокрема коли +2 склали з двох блоків", () => {
    const choices = [{ groupIndex: 0, choiceCount: 2, selectedAbilities: ["DEX" as const, "CON" as const] }, { groupIndex: 1, choiceCount: 1, selectedAbilities: ["DEX" as const] }];
    renderStep(buildRace({ name: "FAIRY_MPMM", ASI: FLEXIBLE_ASI }), { race: { bonus: { isDefaultASI: true, choices } } });
    expect(screen.getAllByRole("button", { pressed: true }).map((button) => button.textContent)).toEqual(["СПР13 → 12", "СТА14 → 13", "СПР12 → 11"]);
    expect(screen.getByRole("group", { name: "−1 до Двох" })).not.toBeNull();
    expect(document.body.textContent).not.toContain("+");
  });

  it("записаний вибір іншої раси не підходить: сайт питає, як і раніше", () => {
    const choices = [{ groupIndex: 0, choiceCount: 1, selectedAbilities: ["WIS" as const] }];
    renderStep(buildRace({ name: "FAIRY_MPMM", ASI: FLEXIBLE_ASI }), { race: { bonus: { isDefaultASI: true, choices } } });
    expect(screen.getByText(/Сайт не записав/)).not.toBeNull();
  });

  it("раса зі сталими бонусами: нічого не питає, але дає сказати про правила Таші", () => {
    renderStep(buildRace({ name: "ELF_2014", ASI: FIXED_ASI }));
    expect(screen.queryByText(/Сайт не записав/)).toBeNull();
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true");
    expect(screen.getByText("13 → 11")).not.toBeNull();
    expect(screen.getByText("−2")).not.toBeNull();
  });
});
