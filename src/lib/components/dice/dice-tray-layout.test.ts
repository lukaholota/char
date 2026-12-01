import { describe, expect, it } from "vitest";
import { findDiceFieldInsets, findDiceScale } from "./dice-tray-layout";

describe("findDiceFieldInsets", () => {
  it("keeps dice above a full-width phone tray", () => {
    expect(findDiceFieldInsets({ top: 520, left: 0 }, { width: 375, height: 812 })).toEqual({ bottom: 292, right: 0 });
  });

  it("moves dice beside a tall desktop tray card", () => {
    expect(findDiceFieldInsets({ top: 260, left: 1010 }, { width: 1440, height: 900 })).toEqual({ bottom: 0, right: 430 });
  });

  it("keeps dice above a short tray on a narrow tablet", () => {
    expect(findDiceFieldInsets({ top: 600, left: 330 }, { width: 800, height: 1000 })).toEqual({ bottom: 400, right: 0 });
  });
});

describe("findDiceScale", () => {
  const desktop = { width: 1440, height: 900 };

  it("keeps the usual scale above the tray", () => {
    expect(findDiceScale("roll", desktop, { right: 1440, height: 500 })).toBe(8);
    expect(findDiceScale("free", { width: 375, height: 812 }, { right: 375, height: 812 })).toBe(5);
    expect(findDiceScale("roll", desktop, null)).toBe(8);
  });

  it("shrinks dice in a full-height field beside the tray", () => {
    expect(findDiceScale("roll", desktop, { right: 1000, height: 900 })).toBe(5);
    expect(findDiceScale("roll", desktop, { right: 1000, height: 400 })).toBe(8);
  });
});
