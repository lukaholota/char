import { describe, expect, it } from "vitest";
import { DYES } from "@/rules/world3d/creatures/creature-dyes";
import { BODIES, checkRecipe, findDonors, CREATURE_PARTS, type BodyName, type CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import { buildStartingLook, changeBody, changePart, DYE_TITLES, isSameCreature, listPartHosts } from "@/rules/world3d/workshop/creature-look";

const bodies = Object.keys(BODIES) as BodyName[];
const chimera: CreatureRecipe = { body: "wolf", dyes: "redScale", scale: 1.4, head: "drake", wings: "griffon" };

describe("вигляд істоти", () => {
  it("нове тіло завжди дає придатний рецепт і чесно називає втрачене", () => {
    for (const body of bodies) {
      const { recipe, lost } = changeBody(chimera, body);
      expect(checkRecipe(recipe)).toEqual({ isReady: true, recipe });
      expect(recipe).toMatchObject({ dyes: "redScale", scale: 1.4 });
      if (BODIES[body].takes.length === 0) expect(lost).toEqual(["head", "wings"]);
    }
  });
  it("частина від самого себе стає власною, а решта лишається", () => {
    expect(changeBody(chimera, "griffon")).toEqual({ recipe: { body: "griffon", dyes: "redScale", scale: 1.4, head: "drake" }, lost: [] });
  });
  it("кожен запропонований донор проходить перевірку, null повертає своє", () => {
    for (const body of listPartHosts()) for (const part of CREATURE_PARTS) for (const donor of findDonors(body, part)) expect(checkRecipe(changePart(buildStartingLook(body), part, donor)).isReady).toBe(true);
    expect(changePart(chimera, "head", null)).toEqual({ body: "wolf", dyes: "redScale", scale: 1.4, wings: "griffon" });
  });
  it("порівняння бачить частини, колір і розмір", () => {
    expect(isSameCreature(chimera, { ...chimera })).toBe(true);
    expect(isSameCreature(chimera, { ...chimera, dyes: "goldScale" })).toBe(false);
    expect(isSameCreature(chimera, { ...chimera, scale: 1 })).toBe(false);
    expect(isSameCreature(chimera, changePart(chimera, "wings", null))).toBe(false);
    expect(isSameCreature(chimera, null)).toBe(false);
    expect(isSameCreature(null, null)).toBe(true);
  });
  it("кожне тіло стартує зі своїм забарвленням і придатним рецептом", () => {
    for (const body of bodies) expect(checkRecipe(buildStartingLook(body))).toEqual({ isReady: true, recipe: buildStartingLook(body) });
    expect(buildStartingLook("drake")).toEqual({ body: "drake", dyes: "redScale", scale: 1 });
  });
  it("кожне забарвлення має свою назву", () => {
    expect(new Set(Object.values(DYE_TITLES)).size).toBe(Object.keys(DYES).length);
  });
});
