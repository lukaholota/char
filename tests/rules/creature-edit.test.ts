import { describe, expect, it } from "vitest";
import { findCreatureByKey, getAllCreatures } from "@/lib/bestiaryData";
import { applyCreatureEdit, findChangedValues, parseCreatureEdit, readCreatureEditValues } from "@/lib/logic/creature-edit";
import { CREATURE_PROSE_FIELDS } from "@/lib/logic/homebrew-input";

const creatures = [...getAllCreatures("RULES_2014"), ...getAllCreatures("RULES_2024")];
const goblin = findCreatureByKey("goblin", "RULES_2014")!;

describe("правка статблока в грі", () => {
  it("змінює лише надіслані поля й перераховує похідні від них", () => {
    const edit = parseCreatureEdit({ strength: "18", challenge: "5", hp: "40", creatureId: 7, persId: 3 })!;
    expect(edit).toEqual({ strength: 18, challenge: "5", hp: "40" });
    expect(applyCreatureEdit(goblin, edit)).toEqual({ ...goblin, strength: "18 (+4)", challenge: "5", hp: "40", xp: expect.stringContaining("1800"), proficiencyBonus: "+3" });
  });

  it("спритність зсуває готову ініціативу картки 2024", () => {
    const creature = { ...goblin, dexterity: "14 (+2)", initiative: "+4 (14)" };
    expect(applyCreatureEdit(creature, { dexterity: 18 }).initiative).toBe("+6 (16)");
    expect(applyCreatureEdit(creature, { strength: 18 }).initiative).toBe("+4 (14)");
  });

  it("відхиляє порожню назву й нечислову характеристику", () => {
    expect(parseCreatureEdit({ name: " " })).toBeNull();
    expect(parseCreatureEdit({ strength: "сильний" })).toBeNull();
  });

  it("будь-яка істота бестіарію відкривається без змін і без зайвих тегів у тексті", () => {
    for (const creature of creatures) {
      const values = readCreatureEditValues(creature);
      expect(findChangedValues(values, { ...values })).toEqual({});
      expect(values.name, creature.nameEng).toBeTruthy();
      for (const field of CREATURE_PROSE_FIELDS) expect(values[field], `${creature.nameEng} ${field}`).not.toMatch(/<\/?(?:p|b|i|ul|li)[\s>]/u);
    }
  });

  it("кожну правку одного поля приймає сервер", () => {
    for (const creature of creatures) {
      const values = readCreatureEditValues(creature);
      for (const field of ["ac", "hp", "speed", "size", "type", "alignment", "senses", "languages", "skills", ...CREATURE_PROSE_FIELDS] as const) {
        expect(parseCreatureEdit({ [field]: values[field] }), `${creature.nameEng} ${field}: ${values[field].slice(0, 80)}`).not.toBeNull();
      }
    }
  });
});
