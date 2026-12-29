import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, listWear, type HeroRecipe } from "@/rules/world3d/appearance";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";
import { CAT_BREED_NAMES, CAT_EARS, CAT_FACES, CAT_FLUFFS, CAT_PATTERNS } from "@/rules/world3d/heroes/cat-traits";
import { CAT_BREEDS, findBreed, listCatParts, wearBreed } from "@/rules/world3d/heroes/cats";
import { readSpecies } from "@/rules/world3d/heroes/species";

const TABAXI: HeroRecipe = { ...DEFAULT_APPEARANCE, body: { ...DEFAULT_APPEARANCE.body, species: "tabaxi" } };
/// Ті самі назви, що PARTS у scripts/world3d/figures/heroes/cats.py, і типовий хвіст із beasts.py.
const SCULPTED = new Set([
  ...["usual", "round", "flat", "long"].flatMap((face) => [`cat-head-${face}`, `cat-whiskers-${face}`]),
  ...["usual", "small", "large", "tufted"].map((ears) => `cat-ears-${ears}`),
  "cat-ruff-half", "cat-ruff-long", "cat-tail-slim", "cat-tail-half", "cat-tail-plume", "tabaxi-tail",
]);
const save = (recipe: unknown) => parseHeroAppearance(JSON.parse(JSON.stringify(recipe)));

describe("домашні кішки табаксі", () => {
  it.each(CAT_BREED_NAMES)("%s: рецепт переживає збереження й упізнається", (name) => {
    const bred = wearBreed(TABAXI, name);
    expect(save(bred)).toEqual(bred);
    expect(findBreed(bred)).toBe(name);
    expect(bred.body).toMatchObject({ species: "tabaxi", skin: CAT_BREEDS[name].skin, heightCm: CAT_BREEDS[name].heightCm });
  });

  it("змінена риса вже не є породою, а барви породу не міняють", () => {
    const bred = wearBreed(TABAXI, "british");
    expect(findBreed({ cat: { ...bred.cat!, color: "#17130f" } })).toBe("british");
    expect(findBreed({ cat: { ...bred.cat!, ears: "tufted" } })).toBeNull();
    expect(findBreed(TABAXI)).toBeNull();
  });

  it("будь-яке поєднання рис складається з виліплених частин", () => {
    for (const pattern of CAT_PATTERNS) for (const fluff of CAT_FLUFFS) for (const face of CAT_FACES) for (const ears of CAT_EARS) {
      expect(listCatParts({ pattern, color: "#000000", fluff, face, ears }).filter((part) => !SCULPTED.has(part))).toEqual([]);
    }
  });

  it("без поля cat табаксі лишається таким, як був", () => {
    const worn = listWear(save(TABAXI)!);
    expect(worn).toEqual(expect.arrayContaining([...readSpecies("tabaxi").features]));
    expect(worn.filter((part) => part.startsWith("cat-"))).toEqual([]);
  });

  it("зіпсована кішка зникає сама, решта героя лишається", () => {
    for (const cat of [{ ...CAT_BREEDS.persian.cat, fluff: "curly" }, { pattern: "plain" }, "persian"]) {
      expect(save({ ...TABAXI, cat })).toEqual(TABAXI);
    }
  });
});
