import { describe, expect, it } from "vitest";
import { countCastPicks, isCastPlaced } from "@/rules/world3d/combat/cast-target";

describe("countCastPicks", () => {
  it("asks for one creature for single-target spells", () => {
    for (const spell of ["Hold Person", "Banishment", "Command", "Polymorph", "Mage Armor"]) {
      expect(countCastPicks("RULES_2014", spell), spell).toBe(1);
    }
  });

  it("asks for as many creatures as the lowest slot gives, without an endless list", () => {
    expect(countCastPicks("RULES_2014", "Bless")).toBe(3);
    expect(countCastPicks("RULES_2014", "Beacon of Hope")).toBe(12);
  });

  it("never asks for self, zone, place and unknown spells", () => {
    for (const spell of ["Shield", "Misty Step", "Fireball", "Thunderwave", "Homebrew Thing"]) {
      expect(countCastPicks("RULES_2014", spell), spell).toBe(0);
    }
  });

  it("follows the edition facts", () => {
    expect(countCastPicks("RULES_2014", "True Strike")).toBe(1);
    expect(countCastPicks("RULES_2024", "True Strike")).toBe(0);
  });
});

describe("isCastPlaced", () => {
  it("asks for a place only when the spell has an area away from a plain aura", () => {
    expect(["Web", "Fog Cloud", "Fireball", "Cone of Cold"].map((spell) => isCastPlaced("RULES_2014", spell))).toEqual([true, true, true, true]);
    expect(["Spirit Guardians", "Mage Armor", "Homebrew Thing"].map((spell) => isCastPlaced("RULES_2014", spell))).toEqual([false, false, false]);
  });
});
