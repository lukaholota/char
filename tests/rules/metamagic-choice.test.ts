import { describe, expect, it } from "vitest";
import { countBookMetamagicPicks, findMetamagicChoiceChange, isMetamagicClassFeature } from "@/rules/metamagic-choice";

describe("вибір метамагії", () => {
  it("дозволяє більше варіантів, ніж дає книга", () => {
    expect(findMetamagicChoiceChange([1, 2], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5])).toEqual({ addIds: [3, 4, 5], removeIds: [] });
  });

  it("міняє і прибирає варіанти", () => {
    expect(findMetamagicChoiceChange([1, 2], [2, 3], [1, 2, 3])).toEqual({ addIds: [3], removeIds: [1] });
  });

  it("не бере чужу або повторену метамагію", () => {
    expect(findMetamagicChoiceChange([], [9], [1, 2])).toEqual({ error: "Такої метамагії немає у вашого класу" });
    expect(findMetamagicChoiceChange([], [1, 1], [1])).toEqual({ error: "Метамагія повторюється" });
  });

  it("рахує вибори за книгою до рівня класу", () => {
    const picks = (level: number) => ({ 3: 2, 10: 1, 17: 1 } as Record<number, number>)[level] ?? 0;
    expect(countBookMetamagicPicks(2, picks)).toBe(0);
    expect(countBookMetamagicPicks(10, picks)).toBe(3);
    expect(countBookMetamagicPicks(20, picks)).toBe(4);
  });

  it("впізнає класову риску метамагії, але не риску «Адепт метамагії»", () => {
    expect(isMetamagicClassFeature("Metamagic")).toBe(true);
    expect(isMetamagicClassFeature("Sorcerer: Metamagic (2024)")).toBe(true);
    expect(isMetamagicClassFeature("Sorcerer: Additional Metamagic L10 (2024)")).toBe(true);
    expect(isMetamagicClassFeature("Metamagic Adept")).toBe(false);
    expect(isMetamagicClassFeature("Quickened Spell")).toBe(false);
    expect(isMetamagicClassFeature(null)).toBe(false);
  });
});
