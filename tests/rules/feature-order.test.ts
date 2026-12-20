import { describe, expect, it } from "vitest";
import { isFeatureOrder, moveInStoredOrder, readFeatureOrder, sortByStoredOrder, storeCategoryOrder } from "@/rules/feature-order";

const items = (...keys: string[]) => keys.map((key) => ({ key }));
const keysOf = (list: { key: string }[]) => list.map((item) => item.key);

describe("порядок рис на листі", () => {
  it("ставить збережені риси за збереженим порядком, нові — після них у звичному порядку", () => {
    expect(keysOf(sortByStoredOrder(items("a", "b", "c", "d"), ["c", "a"]))).toEqual(["c", "a", "b", "d"]);
    expect(keysOf(sortByStoredOrder(items("a", "b"), []))).toEqual(["a", "b"]);
  });

  it("міняє рису з сусідом і не чіпає чужі категорії", () => {
    expect(moveInStoredOrder(["x", "a", "b"], ["a", "b", "c"], "b", -1)).toEqual(["x", "b", "a", "c"]);
    expect(moveInStoredOrder([], ["a", "b", "c"], "a", 1)).toEqual(["b", "a", "c"]);
  });

  it("на краю списку нічого не міняє", () => {
    expect(moveInStoredOrder(["a"], ["a", "b"], "a", -1)).toEqual(["a"]);
    expect(moveInStoredOrder(["a"], ["a", "b"], "b", 1)).toEqual(["a"]);
    expect(moveInStoredOrder(["a"], ["a", "b"], "z", 1)).toEqual(["a"]);
  });

  it("зберігає перестановку всієї категорії зі збереженням порядку інших", () => {
    expect(storeCategoryOrder(["x", "a", "b", "y"], ["c", "b", "a"])).toEqual(["x", "y", "c", "b", "a"]);
  });

  it("приймає з бази лише список непорожніх рядків у межах", () => {
    expect(readFeatureOrder(["FEAT:1", "CHOICE:Метамагія:option:4:feature:9"])).toEqual(["FEAT:1", "CHOICE:Метамагія:option:4:feature:9"]);
    expect(readFeatureOrder(null)).toEqual([]);
    expect(readFeatureOrder({ a: 1 })).toEqual([]);
    expect(isFeatureOrder(["ok", 3])).toBe(false);
    expect(isFeatureOrder([""])).toBe(false);
    expect(isFeatureOrder(["x".repeat(301)])).toBe(false);
    expect(isFeatureOrder(Array.from({ length: 501 }, (_, index) => `k${index}`))).toBe(false);
  });
});
