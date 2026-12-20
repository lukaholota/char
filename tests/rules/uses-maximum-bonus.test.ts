import { describe, expect, it } from "vitest";
import { applyUsesMaximumBonus, findUsesMaxBonusKey, isUsesMaxBonus, readUsesMaxBonuses } from "@/rules/uses-maximum-bonus";

const FONT_OF_MAGIC = { featureId: 10, usesPoolKey: "SORCERY_POINTS" };
const ADEPT = [{ feat: { name: "METAMAGIC_ADEPT" } }];

describe("бонус до максимуму використань", () => {
  it("спільний запас має один ключ, окрема риса — свій", () => {
    expect(findUsesMaxBonusKey(FONT_OF_MAGIC)).toBe("pool:SORCERY_POINTS");
    expect(findUsesMaxBonusKey({ featureId: 7 })).toBe("feature:7");
    expect(findUsesMaxBonusKey({})).toBeNull();
  });

  it("«Адепт метамагії» додає 2 очки чародійства, а не інші запаси", () => {
    expect(applyUsesMaximumBonus(5, { feats: ADEPT }, FONT_OF_MAGIC)).toBe(7);
    expect(applyUsesMaximumBonus(3, { feats: ADEPT }, { featureId: 4, usesPoolKey: "KI" })).toBe(3);
    expect(applyUsesMaximumBonus(5, { feats: [] }, FONT_OF_MAGIC)).toBe(5);
  });

  it("нечародій з «Адептом» має 2 очки, а риса без лічильника лічильника не отримує", () => {
    expect(applyUsesMaximumBonus(null, { feats: ADEPT }, FONT_OF_MAGIC)).toBe(2);
    expect(applyUsesMaximumBonus(null, { usesMaxBonuses: { "feature:7": 3 } }, { featureId: 7 })).toBeNull();
  });

  it("ручний бонус гравця додається й не опускає максимум нижче нуля", () => {
    expect(applyUsesMaximumBonus(5, { feats: ADEPT, usesMaxBonuses: { "pool:SORCERY_POINTS": 1 } }, FONT_OF_MAGIC)).toBe(8);
    expect(applyUsesMaximumBonus(2, { usesMaxBonuses: { "feature:7": -5 } }, { featureId: 7 })).toBe(0);
  });

  it("зіпсований JSON бонусів читається як порожній", () => {
    expect(readUsesMaxBonuses(null)).toEqual({});
    expect(readUsesMaxBonuses([1])).toEqual({});
    expect(readUsesMaxBonuses({ "feature:1": 2, "feature:2": "3", "feature:3": 1.5, "feature:4": 0, "feature:5": 500 })).toEqual({ "feature:1": 2 });
    expect(isUsesMaxBonus(-99)).toBe(true);
    expect(isUsesMaxBonus(100)).toBe(false);
  });
});
