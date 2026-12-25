import { describe, expect, it } from "vitest";
import { parseWeaponLook } from "@/rules/world3d/assets/weapon-look";

describe("parseWeaponLook", () => {
  const look = { version: 1, item: "sword", metal: "#c0c4c8", grip: "#3a2416" };
  it("приймає повний вигляд і вигляд без моделі", () => {
    expect(parseWeaponLook(look)).toEqual(look);
    expect(parseWeaponLook({ ...look, item: null })).toEqual({ ...look, item: null });
  });
  it.each([null, "sword", { ...look, item: "banana" }, { ...look, metal: "red" }, { ...look, version: 2 }, { ...look, script: "x" }])("відхиляє %j", (raw) => {
    expect(parseWeaponLook(raw)).toBeNull();
  });
});
