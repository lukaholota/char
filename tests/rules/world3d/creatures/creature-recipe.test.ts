import { describe, expect, it } from "vitest";
import { DYES } from "@/rules/world3d/creatures/creature-dyes";
import { BODIES, buildModelKey, checkRecipe, findDonors, type BodyName } from "@/rules/world3d/creatures/creature-recipe";
import { findCreatureModel, listCreatureKeys } from "@/rules/world3d/creatures/creature-registry";

const wolf = { body: "wolf", dyes: "timber", scale: 1 };

describe("рецепт істоти", () => {
  it("приймає чужі голову, хвіст і крила на спорідненому скелеті", () => {
    const check = checkRecipe({ ...wolf, head: "griffon", wings: "drake", tail: "wolf" });
    expect(check).toEqual({ isReady: true, recipe: { ...wolf, head: "griffon", wings: "drake" } });
    expect(check.isReady && buildModelKey(check.recipe)).toBe("wolf+head-griffon+wings-drake");
  });

  it.each([
    [null, /порожній/], [{ ...wolf, body: "toString" }, /тіла немає/], [{ ...wolf, dyes: "constructor" }, /забарвлення/], [{ ...wolf, scale: 9 }, /Розмір/], [{ ...wolf, scale: Number.NaN }, /Розмір/], [{ ...wolf, scale: "1" }, /Розмір/],
    [{ ...wolf, head: "unicorn" }, /Невідомо/], [{ ...wolf, wings: "spider" }, /іншому скелеті/], [{ ...wolf, body: "ooze", head: "wolf" }, /не має місця/], [{ ...wolf, body: "drake", tail: "snake" }, /іншому скелеті/],
  ])("пояснює, чому не збереться %j", (input, reason) => {
    const check = checkRecipe(input);
    expect(check.isReady).toBe(false);
    expect(!check.isReady && check.reason).toMatch(reason);
  });

  it("замість несумісної частини радить ті, що підійдуть", () => {
    const check = checkRecipe({ ...wolf, wings: "ogre" });
    expect(!check.isReady && check.instead).toEqual(findDonors("wolf", "wings"));
    expect(findDonors("wolf", "wings")).toEqual(["griffon", "drake"]);
    expect(findDonors("spider", "head")).toEqual([]);
  });

  it("каже, коли донор на тому ж скелеті не має знімної частини", () => {
    const check = checkRecipe({ body: "griffon", dyes: "griffon", scale: 1, wings: "wolf" });
    expect(!check.isReady && check.reason).toMatch(/немає знімної/);
    expect(checkRecipe({ ...wolf, wings: "wolf" }).isReady).toBe(true);
  });
});

describe("моделі бестіарію", () => {
  it("кожен запис — правильний рецепт", () => {
    for (const key of listCreatureKeys()) expect(checkRecipe(findCreatureModel(key))).toMatchObject({ isReady: true });
    expect(new Set(listCreatureKeys().map((key) => findCreatureModel(key)!.body)).size).toBeGreaterThanOrEqual(6);
  });

  it("міконіди ростуть від паростка до володаря, а слуга спор лишається з портретом", () => {
    const scales = ["sprout", "adult", "sovereign"].map((age) => findCreatureModel(`myconid-${age}`)!.scale);
    expect(scales).toEqual([...scales].sort((one, other) => one - other));
    expect(findCreatureModel("myconid-spore-servant")).toBeNull();
  });

  it("істота без моделі лишається з портретом", () => {
    for (const key of [null, undefined, "", "hell-hound", "homebrew-17", "constructor"]) expect(findCreatureModel(key)).toBeNull();
  });

  it("росте разом із розміром на столі", () => {
    const [book, huge] = [findCreatureModel("dire-wolf", "LARGE")!, findCreatureModel("dire-wolf", "HUGE")!];
    expect(book).toEqual(findCreatureModel("dire-wolf"));
    expect(huge.scale).toBeGreaterThan(book.scale * 1.5);
    expect(findCreatureModel("giant-constrictor-snake", "GARGANTUAN")!.scale).toBeLessThanOrEqual(3);
  });

  it("ведмеді ділять одне тіло, а різняться забарвленням і зростом", () => {
    const bears = ["black-bear", "brown-bear", "polar-bear"].map((key) => findCreatureModel(key)!);
    expect(bears.map(({ body }) => body)).toEqual(["bear", "bear", "polarbear"]);
    expect(new Set(bears.map(({ dyes }) => dyes)).size).toBe(3);
    const [black, brown, polar] = bears.map(({ scale }) => scale);
    expect(black).toBeLessThan(brown);
    expect(brown).toBeLessThan(polar);
  });

  it("барвники записані кольорами", () => {
    for (const { main, pale, dark, warm, leather, horn, eye } of Object.values(DYES)) for (const color of [main, pale, dark, warm, leather, horn, eye]) expect(color).toMatch(/^#[0-9a-f]{6}$/);
    expect(Object.keys(BODIES) as BodyName[]).toContain("wolf");
  });
});
