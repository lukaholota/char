import { describe, expect, it } from "vitest";
import {
  changeHitPointsByConstitution,
  changeScoresByBackground,
  countBackgroundSkills,
  findAddedSkillProblem,
  findBackgroundFeatsToRemove,
  findDefaultSkillsToRemove,
  listBackgroundFeatIds,
  listSkillsOpenToAdd,
  replaceTextLine,
} from "@/rules/background-change";

const SKILLS = ["ARCANA", "HISTORY", "INSIGHT", "RELIGION", "STEALTH"];
const SCORES = { STR: 10, DEX: 14, CON: 13, INT: 16, WIS: 12, CHA: 8 };

describe("навички під час заміни передісторії", () => {
  it("рахує сталі навички й навички на вибір", () => {
    expect(countBackgroundSkills(["ARCANA", "HISTORY"], SKILLS)).toBe(2);
    expect(countBackgroundSkills({ fixed: ["ARCANA"], options: ["HISTORY", "INSIGHT"], choiceCount: 1 }, SKILLS)).toBe(2);
    expect(countBackgroundSkills(null, SKILLS)).toBe(0);
  });

  it("пропонує прибрати лише володіння, а не експертизу чи навичку, якої немає", () => {
    const owned = [{ name: "ARCANA", proficiencyType: "PROFICIENT" }, { name: "HISTORY", proficiencyType: "EXPERTISE" }];
    expect(findDefaultSkillsToRemove(["ARCANA", "HISTORY", "INSIGHT"], owned, SKILLS)).toEqual(["ARCANA"]);
  });

  it("прибрану навичку можна взяти знову, а наявну — ні", () => {
    const owned = [
      { name: "ARCANA", proficiencyType: "PROFICIENT" },
      { name: "HISTORY", proficiencyType: "EXPERTISE" },
      { name: "INSIGHT", proficiencyType: "HALF" },
      { name: "STEALTH", proficiencyType: "PROFICIENT" },
    ];
    expect(listSkillsOpenToAdd(owned, ["ARCANA"], SKILLS)).toEqual(["ARCANA", "INSIGHT", "RELIGION"]);
  });

  it("відхиляє повтор, зайняту навичку й зайву кількість", () => {
    expect(findAddedSkillProblem(["ARCANA", "ARCANA"], SKILLS, 2)).toContain("двічі");
    expect(findAddedSkillProblem(["HISTORY"], ["ARCANA"], 2)).toContain("уже володіє");
    expect(findAddedSkillProblem(["ARCANA", "HISTORY"], SKILLS, 1)).toContain("обрано 2");
    expect(findAddedSkillProblem(["ARCANA"], SKILLS, 2)).toBeNull();
  });
});

describe("риси передісторії", () => {
  const isChosenAnew = (featId: number) => featId === 9;

  it("збирає походжену рису й риси на вибір", () => {
    expect(listBackgroundFeatIds({ originFeatId: 1, gainsFeats: [{ featId: 2 }] })).toEqual([1, 2]);
    expect(listBackgroundFeatIds({ originFeatId: null, gainsFeats: [] })).toEqual([]);
    expect(listBackgroundFeatIds(null)).toEqual([]);
  });

  it("прибирає стару рису, а спільну лишає, якщо її вибори не залежать від передісторії", () => {
    expect(findBackgroundFeatsToRemove([1], [2], [1, 5], isChosenAnew)).toEqual([1]);
    expect(findBackgroundFeatsToRemove([1], [1], [1], isChosenAnew)).toEqual([]);
    expect(findBackgroundFeatsToRemove([9], [9], [9], isChosenAnew)).toEqual([9]);
    expect(findBackgroundFeatsToRemove([1], [2, 3], [], isChosenAnew)).toEqual([]);
  });
});

describe("характеристики передісторії", () => {
  it("знімає старі бонуси й додає нові", () => {
    const change = { previous: { mode: "+2/+1", plusTwo: "INT", plusOne: "WIS" }, next: { mode: "+1/+1/+1", abilities: ["CON", "DEX", "WIS"] } } as const;
    expect(changeScoresByBackground(SCORES, { previous: change.previous, next: { ...change.next, abilities: [...change.next.abilities] } }))
      .toEqual({ STR: 10, DEX: 15, CON: 14, INT: 14, WIS: 12, CHA: 8 });
  });

  it("хіти йдуть за модифікатором Статури в обидва боки", () => {
    const tougher = { ...SCORES, CON: 14 };
    const hitPoints = { maxHp: 30, currentHp: 20 };
    expect(changeHitPointsByConstitution(5, hitPoints, SCORES, tougher)).toEqual({ maxHp: 35, currentHp: 25 });
    expect(changeHitPointsByConstitution(5, { maxHp: 35, currentHp: 35 }, tougher, SCORES)).toEqual({ maxHp: 30, currentHp: 30 });
    expect(changeHitPointsByConstitution(5, hitPoints, SCORES, SCORES)).toEqual(hitPoints);
  });
});

describe("рядок володінь", () => {
  it("міняє лише один збіг, додає новий і прибирає старий", () => {
    expect(replaceTextLine("Ліра\nЛіра", "Ліра", "Флейта")).toBe("Флейта\nЛіра");
    expect(replaceTextLine("Ліра", null, "Флейта")).toBe("Ліра\nФлейта");
    expect(replaceTextLine("Ліра\nФлейта", "Ліра", null)).toBe("Флейта");
    expect(replaceTextLine("Своє", "Ліра", null)).toBe("Своє");
  });
});
