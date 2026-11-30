import { describe, expect, it } from "vitest";

import {
  REMOVED_CAMPAIGN_SKILL_KIND,
  buildNameKind,
  buildRemovedKind,
  canRemoveFromSheet,
  collectRemovedFeatures,
  findCustomName,
  isRemovedFromSheet,
  readCustomNameInput,
} from "@/rules/sheet-feature-overrides";

const feyAncestry = { kind: "FEATURE", refId: 7 };
const stored = [
  { kind: "FEATURE", refId: 7, description: "Мій опис" },
  { kind: buildNameKind("FEATURE"), refId: 7, description: "Кров предків" },
  { kind: buildRemovedKind("FEATURE"), refId: 8, description: "Темний зір" },
  { kind: buildRemovedKind("FEAT"), refId: 7, description: "Міцний" },
  { kind: REMOVED_CAMPAIGN_SKILL_KIND, refId: 7, description: "" },
];

describe("назва й прибрання здібності на листі", () => {
  it("власна назва знаходиться за своїм типом і номером, опис назвою не вважається", () => {
    expect(findCustomName(stored, feyAncestry)).toBe("Кров предків");
    expect(findCustomName(stored, { kind: "FEAT", refId: 7 })).toBeNull();
    expect(findCustomName(undefined, feyAncestry)).toBeNull();
  });

  it("прибрати можна лише здібність класу, раси чи передісторії", () => {
    expect(isRemovedFromSheet(stored, { kind: "FEATURE", refId: 8 })).toBe(true);
    expect(isRemovedFromSheet(stored, feyAncestry)).toBe(false);
    expect(isRemovedFromSheet(stored, { kind: "FEAT", refId: 7 })).toBe(false);
    expect(canRemoveFromSheet({ kind: "INFUSION", refId: 1 })).toBe(false);
  });

  it("список прибраних має лише здібності з назвою на момент прибрання, без копій кампанії", () => {
    expect(collectRemovedFeatures(stored)).toEqual([{ target: { kind: "FEATURE", refId: 8 }, name: "Темний зір" }]);
    expect(collectRemovedFeatures(undefined)).toEqual([]);
  });

  it("назва стискає пробіли, порожня повертає оригінал, задовга відхиляється", () => {
    expect(readCustomNameInput("  Кров   предків ")).toEqual({ action: "SAVE", name: "Кров предків" });
    expect(readCustomNameInput("  ")).toEqual({ action: "RESET" });
    expect(readCustomNameInput("я".repeat(101))).toMatchObject({ action: "INVALID" });
  });
});
