import { FACE_PAIRS } from "@/rules/world3d/heroes/head-bases";
import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";
import { FACE_SLIDERS, listSpecies, readSpecies, type FaceSlider, type HeroSpecies } from "@/rules/world3d/heroes/species";
import { WARDROBE } from "@/rules/world3d/heroes/wardrobe";
import { changeSpecies, copyCategory, FACE_GROUPS, hasCategoryChanged, isSameLook, listLookCategories, listWornDyes, readAgeYears } from "@/rules/world3d/workshop/look-categories";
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
    const shown = [...FACE_GROUPS.flatMap(({ sliders }) => sliders.flatMap((name) => [name, ...(FACE_PAIRS[name] ? [FACE_PAIRS[name].opposite] : [])])), "old"].sort();
    expect(shown).toEqual((Object.keys(FACE_SLIDERS) as FaceSlider[]).sort());
  });
  it("вік підписано роками: юнак, сорок посередині, старий", () => {
    expect([0, 0.5, 1].map(readAgeYears)).toEqual([18, 40, 70]);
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
  it("підбій пальта й тканину накидки можна перефарбувати й без плаща", () => {
    const wearOnly = (parts: Partial<HeroRecipe["parts"]>) => listWornDyes({ ...knight, parts: { ...knight.parts, torso: null, shoulders: null, cloak: null, helm: null, ...parts } });
    expect(wearOnly({ torso: "hunter-coat" })).toContain("cloak");
    expect(wearOnly({ shoulders: "rogue-mantle" })).toContain("cloak");
    expect(wearOnly({ torso: "ranger-jerkin" })).not.toContain("cloak");
  });
  it("кожна річ гардероба має хоч одну фарбу", () => {
    const bare = { torso: null, legs: null, feet: null, arms: null, shoulders: null, cloak: null, helm: null };
    const plain = Object.entries(WARDROBE).filter(([part, { slot }]) => !listWornDyes({ ...knight, parts: { ...knight.parts, ...bare, [slot]: part } }).length);
    expect(plain.map(([part]) => part)).toEqual([]);
  });
});

describe("зміна виду", () => {
  it("лишає ручні риси й дає чинний рецепт для кожного виду", () => {
    const tuned: HeroRecipe = { ...knight, morphs: { nose_long: 0.8 } };
    for (const species of listSpecies()) {
      const next = changeSpecies(tuned, species);
      expect(next).toMatchObject({ body: { species }, morphs: { nose_long: 0.8 }, parts: tuned.parts });
      expect(parseHeroAppearance(next)).not.toBeNull();
    }
  });
  it("ручний колір шкіри лишає людиноподібним, а луска, хутро й метал беруть свій типовий — і навпаки", () => {
    const paint = (species: HeroSpecies, skin: string): HeroRecipe => ({ ...knight, body: { ...knight.body, species, skin } });
    const human = paint("human", "#d3a48d");
    for (const species of ["elf", "dwarf", "fairy", "satyr", "human"] as const) expect(changeSpecies(human, species).body.skin).toBe("#d3a48d");
    for (const species of ["tortle", "warforged", "autognome", "lizardfolk", "tabaxi", "goblin"] as const) {
      expect(changeSpecies(human, species).body.skin).toBe(readSpecies(species).skins[0]);
      expect(changeSpecies(paint(species, "#3f7f35"), "human").body.skin).toBe(readSpecies("human").skins[0]);
    }
    expect(changeSpecies(paint("tortle", "#3f7f35"), "tortle").body.skin).toBe("#3f7f35");
    expect(copyCategory(changeSpecies(human, "tortle"), human, "skin").body.skin).toBe("#d3a48d");
    expect(undoLook(recordLook(startHistory(human), changeSpecies(human, "tortle"))).now).toEqual(human);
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
    expect(suggestStart({ seed: 5, race: "НЕВІДОМА_РАСА", className: "WIZARD_2014" }, 5)).toMatchObject({ body: { species: "human" }, parts: { torso: "wizard-robe" } });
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
