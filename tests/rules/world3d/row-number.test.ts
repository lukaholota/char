import { describe, expect, it } from "vitest";
import { parseRowNumber, rowNumber } from "@/rules/world3d/row-number";

describe("номер рядка бази", () => {
  it.each([["1", 1], ["2147483647", 2_147_483_647]])("%s приймає", (raw, value) => {
    expect([parseRowNumber(raw), rowNumber.parse(value)]).toEqual([value, value]);
  });

  it.each([null, "", " ", "0", "-1", "1.5", "2147483648", "5000000000", "1e3", "0x10", "01", "12a", "гоблін"])("%j відхиляє", (raw) => {
    expect(parseRowNumber(raw)).toBeNull();
  });

  it.each([0, -1, 1.5, 2_147_483_648, 5e9, 1e12, NaN, Infinity, "1", null, undefined])("%s у тілі запиту відхиляє", (value) => {
    expect(rowNumber.safeParse(value).success).toBe(false);
  });
});
