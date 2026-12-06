import { describe, expect, it } from "vitest";
import { findBackgroundClassLock } from "@/rules/background-class-prerequisite";
import { listFixedSkillProficiencies } from "@/rules/proficiency";

describe("O55 — передісторії Драккенгайму з вимогою до класу", () => {
  it("Континентальний аристократ закритий для чародія, чорнокнижника й чарівника", () => {
    expect(findBackgroundClassLock("CONTINENTAL_NOBILITY", "WIZARD_2014")?.reason).toMatch(/чарівником/);
    expect(findBackgroundClassLock("CONTINENTAL_NOBILITY", "WARLOCK_2014")).not.toBeNull();
    expect(findBackgroundClassLock("CONTINENTAL_NOBILITY", "FIGHTER_2014")).toBeNull();
  });

  it("Природжений маг відкритий лише бардові, чародієві, чорнокнижникові й чарівникові", () => {
    expect(findBackgroundClassLock("MAGEBORN", "BARD_2014")).toBeNull();
    expect(findBackgroundClassLock("MAGEBORN", "SORCERER_2014")).toBeNull();
    expect(findBackgroundClassLock("MAGEBORN", "APOTHECARY_2014")?.note).toBe("Не для вашого класу");
  });

  it("не блокує передісторію без вимог і ще не обраний клас", () => {
    expect(findBackgroundClassLock("SAGE", "WIZARD_2014")).toBeNull();
    expect(findBackgroundClassLock("MAGEBORN", undefined)).toBeNull();
  });
});

describe("Фіксовані навички передісторії", () => {
  const ALL = ["INVESTIGATION", "STEALTH", "INSIGHT", "PERCEPTION", "ARCANA"] as const;

  it("готовий список — увесь фіксований", () => {
    expect(listFixedSkillProficiencies(["ARCANA", "STEALTH"], ALL)).toEqual(["ARCANA", "STEALTH"]);
  });

  it("вибір із `fixed` дає Шукачеві скарбів Розслідування, а три варіанти лишає на вибір", () => {
    const treasureSeeker = { fixed: ["INVESTIGATION"], choices: ["STEALTH", "INSIGHT", "PERCEPTION"], choiceCount: 1 };
    expect(listFixedSkillProficiencies(treasureSeeker, ALL)).toEqual(["INVESTIGATION"]);
  });

  it("звичайний вибір і порожнє значення фіксованих навичок не дають", () => {
    expect(listFixedSkillProficiencies({ choices: ["ANY"], choiceCount: 2 }, ALL)).toEqual([]);
    expect(listFixedSkillProficiencies(null, ALL)).toEqual([]);
  });
});
