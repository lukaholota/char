import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, parseHeroAppearance, type HeroRecipe } from "@/rules/world3d/appearance";
import { FACE_SLIDERS, listSpecies, type FaceSlider } from "@/rules/world3d/heroes/species";
import { changeSpecies, copyCategory, FACE_GROUPS, EAR_SLIDERS, hasCategoryChanged, isSameLook, listLookCategories, listWornDyes } from "@/rules/world3d/workshop/look-categories";
import { endStroke, recordLook, redoLook, startHistory, undoLook } from "@/rules/world3d/workshop/look-history";
import { READY_LOOKS, rollLook, suggestStart } from "@/rules/world3d/workshop/roll-look";

const knight = READY_LOOKS[1].recipe;
const tiefling = READY_LOOKS[4].recipe;
const withAge = (recipe: HeroRecipe): HeroRecipe => ({ ...recipe, morphs: { ...recipe.morphs, old: 0.4, ears_big: 0.3 } });

describe("категорії вигляду", () => {
  it("разом накривають увесь рецепт: скопіювати всі — отримати інший вигляд цілком", () => {
    const all = listLookCategories().reduce((look, category) => copyCategory(look, withAge(tiefling), category), knight);
    expect(isSameLook({ ...all, model: tiefling.model }, withAge(tiefling))).toBe(true);
  });
  it("кожна змінює лише своє", () => {
    for (const category of listLookCategories()) {
      const changed = listLookCategories().filter((other) => hasCategoryChanged(copyCategory(withAge(knight), tiefling, category), withAge(knight), other));
      expect(changed.filter((other) => other !== category)).toEqual([]);
    }
  });
  it("кожен повзунок обличчя має місце в інтерфейсі", () => {
    const shown = [...FACE_GROUPS.flatMap(({ sliders }) => sliders), ...EAR_SLIDERS, "old"].sort();
    expect(shown).toEqual((Object.keys(FACE_SLIDERS) as FaceSlider[]).sort());
  });
  it("порядок ключів із бази не вважається зміною", () => {
    expect(isSameLook(knight, Object.fromEntries(Object.entries(knight).reverse()) as HeroRecipe)).toBe(true);
  });
  it("фарби показує лише для вдягненого", () => {
    expect(listWornDyes(knight)).toContain("metal");
    expect(listWornDyes(knight)).not.toContain("fur");
    expect(listWornDyes(knight)).not.toContain("cloak");
    expect(listWornDyes(DEFAULT_APPEARANCE)).toContain("cloak");
  });
});

describe("зміна виду", () => {
  it("лишає ручне й дає чинний рецепт для кожного виду", () => {
    const tuned: HeroRecipe = { ...knight, body: { ...knight.body, skin: "#123456" }, morphs: { nose_long: 0.8 } };
    for (const species of listSpecies()) {
      const next = changeSpecies(tuned, species);
      expect(next).toMatchObject({ body: { species, skin: "#123456" }, morphs: { nose_long: 0.8 }, parts: tuned.parts });
      expect(parseHeroAppearance(next)).not.toBeNull();
    }
  });
  it("стандартну шкіру міняє на шкіру нового виду, а зріст — на місце в його межах", () => {
    const orc = changeSpecies({ ...knight, body: { ...knight.body, skin: "#d9ab92", heightCm: 205 } }, "halfOrc");
    expect(orc.body).toMatchObject({ skin: "#7c8563", heightCm: 218 });
  });
});

describe("генератор", () => {
  it("тримає замкнені категорії, вид і стать", () => {
    const rolled = rollLook(knight, new Set(["head", "wear"]), 77);
    expect(hasCategoryChanged(rolled, knight, "head")).toBe(false);
    expect(hasCategoryChanged(rolled, knight, "wear")).toBe(false);
    expect(hasCategoryChanged(rolled, knight, "skin")).toBe(true);
    expect(rolled.body).toMatchObject({ species: "human", femininity: 1 });
  });
  it("завжди дає рецепт, який прийме сервер", () => {
    for (let seed = 0; seed < 120; seed += 1) {
      const now = READY_LOOKS[seed % READY_LOOKS.length].recipe;
      const locked = new Set(listLookCategories().filter((_, index) => (seed >> index) & 1));
      expect(parseHeroAppearance(rollLook(now, locked, seed * 7919))).not.toBeNull();
    }
    READY_LOOKS.forEach(({ recipe }) => expect(parseHeroAppearance(recipe)).toEqual(recipe));
  });
  it("починає з аркуша, а раса без анатомії — з людини того самого класу", () => {
    expect(suggestStart({ seed: 5, race: "DWARF_2014", className: "FIGHTER_2014" }, 5).body.species).toBe("dwarf");
    expect(suggestStart({ seed: 5, race: "KENKU_MPMM", className: "WIZARD_2014" }, 5)).toMatchObject({ body: { species: "human" }, parts: { torso: "wizard-robe" } });
    expect(suggestStart(null, 5).model).toBe("bard");
  });
});

describe("історія", () => {
  it("рух повзунка — один крок", () => {
    let history = startHistory(knight);
    for (const heightCm of [150, 160, 170]) history = recordLook(history, { ...knight, body: { ...knight.body, heightCm } }, "height");
    history = recordLook(endStroke(history), { ...knight, body: { ...knight.body, heightCm: 180 } }, "height");
    expect(history.past).toHaveLength(2);
    expect(undoLook(history).now.body.heightCm).toBe(170);
    expect(undoLook(undoLook(history)).now).toEqual(knight);
    expect(redoLook(undoLook(history)).now.body.heightCm).toBe(180);
  });
  it("на краях стоїть на місці, а нова зміна стирає повернене", () => {
    const history = startHistory(knight);
    expect(undoLook(history).now).toBe(knight);
    expect(redoLook(history).now).toBe(knight);
    const back = undoLook(recordLook(history, tiefling));
    expect(recordLook(back, tiefling).future).toEqual([]);
  });
});
