import { describe, expect, it } from "vitest";
import { describeMagicItemName, isMagicItemQuantity, isStackableMagicItem } from "@/rules/magic-item-quantity";

describe("кількість магічних предметів", () => {
  it("складає в стос лише зілля й сувої", () => {
    expect(isStackableMagicItem({ itemType: "POTION" })).toBe(true);
    expect(isStackableMagicItem({ itemType: "SCROLL" })).toBe(true);
    expect(isStackableMagicItem({ itemType: "RING" })).toBe(false);
  });

  it("приймає цілу кількість від 1 до 99", () => {
    expect(isMagicItemQuantity(1)).toBe(true);
    expect(isMagicItemQuantity(99)).toBe(true);
    expect(isMagicItemQuantity(0)).toBe(false);
    expect(isMagicItemQuantity(100)).toBe(false);
    expect(isMagicItemQuantity(2.5)).toBe(false);
    expect(isMagicItemQuantity("3")).toBe(false);
  });

  it("дописує кількість до назви лише для кількох", () => {
    expect(describeMagicItemName("Зілля лікування", 1)).toBe("Зілля лікування");
    expect(describeMagicItemName("Зілля лікування", 3)).toBe("Зілля лікування ×3");
  });
});
