import { describe, expect, it } from "vitest";
import { clampElevationFeet, findAirborneLayer, findElevationUnit, formatElevation, parseElevationFeet, parseElevationText } from "@/rules/token-elevation";

const feetGrid = { columns: 20, offsetX: 0, offsetY: 0, isVisible: true, opacity: 0.35 };
const metreGrid = { ...feetGrid, scale: { distance: 1.5, unit: "m" as const } };

describe("висота токена", () => {
  it("приймає лише цілі фути в межах", () => {
    expect([30, -10, 0].map(parseElevationFeet)).toEqual([30, -10, 0]);
    for (const raw of [1001, -1001, 1.5, "30", null, NaN]) expect(parseElevationFeet(raw)).toBeNull();
    expect([5000, -5000, 7.4].map(clampElevationFeet)).toEqual([1000, -1000, 7]);
  });

  it("показує знак і одиниці мапи", () => {
    expect([30, -10, 0].map((feet) => formatElevation(feet, null))).toEqual(["+30", "−10", "0"]);
    expect(formatElevation(10, metreGrid)).toBe("+3");
    expect([findElevationUnit(null), findElevationUnit(feetGrid)]).toEqual(["фт", "фт"]);
  });

  it("читає введене з будь-яким мінусом, комою й плюсом", () => {
    expect(["30", "+30", "-10", "−10", " 1 000 "].map((text) => parseElevationText(text, feetGrid))).toEqual([30, 30, -10, -10, 1000]);
    expect(parseElevationText("1,5", metreGrid)).toBe(5);
    for (const text of ["", "-", "високо"]) expect(parseElevationText(text, null)).toBeNull();
  });

  it("вищий токен лежить на вищому шарі", () => {
    const all = [0, -10, 10, 30, 30, 60, 90, 120];
    expect([10, 30, 60, 90, 120].map((feet) => findAirborneLayer(feet, all))).toEqual([0, 1, 2, 3, 3]);
  });
});
