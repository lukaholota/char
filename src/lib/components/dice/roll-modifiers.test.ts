import { describe, expect, it } from "vitest";
import { addSituationalDie, applyRollModifiers, changeSituationalBonus, describeRollModifiers, NO_ROLL_MODIFIERS, setSituationalBonus } from "@/lib/components/dice/RollModifiers";
import { listRollNotations } from "@/lib/components/dice/roll-contexts";

const save = { key: "save", label: "Ряткидок", count: 1, sides: 20, bonus: 3, isD20: true, extraDice: [{ sides: 4, sign: 1 as const, label: "Благословення" }] };

describe("ситуативні модифікатори кидка", () => {
  it("кубики й бонус додаються до наступного кидка поверх уже наявних", () => {
    const modifiers = changeSituationalBonus(addSituationalDie(addSituationalDie(NO_ROLL_MODIFIERS, 6, 1), 4, -1), 2);
    const action = applyRollModifiers(save, modifiers);
    expect(action.bonus).toBe(5);
    expect(listRollNotations(action, "ADVANTAGE")).toEqual(["2d20", "1d4", "1d6", "1d4"]);
    expect(action.extraDice?.slice(1)).toEqual([{ sides: 6, sign: 1, label: "Ситуативно" }, { sides: 4, sign: -1, label: "Ситуативно" }]);
    expect(describeRollModifiers(modifiers)).toMatch(/\+.*к6.*−.*к4.*\+2/);
  });

  it("без модифікаторів дія лишається тим самим обʼєктом", () => {
    expect(applyRollModifiers(save, NO_ROLL_MODIFIERS)).toBe(save);
  });

  it("не більше дванадцяти кубиків і бонус у межах ±99", () => {
    let modifiers = NO_ROLL_MODIFIERS;
    for (let i = 0; i < 14; i++) modifiers = addSituationalDie(modifiers, 8, 1);
    expect(modifiers.dice).toHaveLength(12);
    expect(changeSituationalBonus({ ...modifiers, bonus: 99 }, 1).bonus).toBe(99);
    expect(changeSituationalBonus({ ...modifiers, bonus: -99 }, -1).bonus).toBe(-99);
  });

  it("введений бонус стає цілим у межах, а нечислове поле — нулем", () => {
    expect(setSituationalBonus(NO_ROLL_MODIFIERS, 35).bonus).toBe(35);
    expect(setSituationalBonus(NO_ROLL_MODIFIERS, 250).bonus).toBe(99);
    expect(setSituationalBonus(NO_ROLL_MODIFIERS, -7.6).bonus).toBe(-7);
    expect(setSituationalBonus(NO_ROLL_MODIFIERS, Number.NaN).bonus).toBe(0);
  });
});
