import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, listFaceShares, listWear, parseHeroAppearance, showsHair, type HeroRecipe } from "@/rules/world3d/appearance";

const { body, parts, slots } = DEFAULT_APPEARANCE;
const change = (patch: Partial<HeroRecipe>): HeroRecipe => ({ ...DEFAULT_APPEARANCE, ...patch });

describe("зовнішність героя", () => {
  it("приймає рецепт, який сама віддала", () => {
    expect(parseHeroAppearance(JSON.parse(JSON.stringify(DEFAULT_APPEARANCE)))).toEqual(DEFAULT_APPEARANCE);
  });

  it.each([
    ["нічого", null],
    ["чужа версія", { ...DEFAULT_APPEARANCE, version: 7 }],
    ["невідома модель", { ...DEFAULT_APPEARANCE, model: "dragon" }],
    ["зріст поза межами", change({ body: { ...body, heightCm: 900 } })],
    ["колір не кольором", change({ body: { ...body, hair: "red" } })],
    ["чоботи на голові", change({ parts: { ...parts, helm: "bard-boots" } })],
    ["голий торс", change({ parts: { ...parts, torso: null } })],
    ["босий", change({ parts: { ...parts, feet: null } })],
    ["дві однакові речі", change({ slots: { main: "sword", off: "sword" } })],
    ["щит у правій руці", change({ slots: { ...slots, main: "shield" } })],
    ["невідомий повзунок", { ...DEFAULT_APPEARANCE, morphs: { wings: 1 } }],
    ["повзунок поза межами", change({ morphs: { jaw_wide: 3 } })],
  ])("зіпсований рецепт не ламає сцену: %s", (_name, recipe) => {
    expect(parseHeroAppearance(recipe)).toBeNull();
  });

  it.each([["rapier", "armed"], ["lute", "play"], ["stowed", "rest"]])("рецепт першої версії читається далі: %s → %s", (carry, pose) => {
    const { species, femininity, ...look } = body;
    const upgraded = parseHeroAppearance({ version: 1, model: "bard", ...look, heightCm: 171, dyes: { jacket: "#112233" }, carry });
    expect(upgraded).toMatchObject({ version: 2, model: "bard", pose, body: { species, femininity, heightCm: 171 }, dyes: { jacket: "#112233" }, parts });
  });

  it("складає обличчя з виду, статі, віку й повзунків; повзунок сильніший", () => {
    const shares = listFaceShares(change({ body: { ...body, species: "elf", femininity: 0.8, build: { ...body.build, age: 1 } }, morphs: { cheekbones: 0.1, smile: 0 } }));
    expect(shares).toMatchObject({ ears_long: 1, female: 0.8, old: 1, cheekbones: 0.1 });
    expect(shares).not.toHaveProperty("smile");
  });

  it("одягає частини за слотами", () => {
    expect(listWear(DEFAULT_APPEARANCE)).toEqual(["bard-doublet", "bard-trousers", "bard-boots", "bard-bracers", "bard-cloak"]);
    expect(showsHair(DEFAULT_APPEARANCE)).toBe(true);
  });

  const helmed = (helm: HeroRecipe["parts"]["helm"], species: HeroRecipe["body"]["species"] = "elf", helmetVisible = true) => change({ body: { ...body, species }, parts: { ...parts, helm }, helmetVisible });

  it("шолом ховає волосся й довгі вуха, а знятий нічого не ховає", () => {
    expect(listWear(helmed("knight-helm"))).toContain("knight-helm");
    expect(showsHair(helmed("knight-helm"))).toBe(false);
    expect(showsHair(helmed("ranger-hood"))).toBe(true);
    expect(listFaceShares(helmed("ranger-hood"))).not.toHaveProperty("ears_long");
    expect(listFaceShares(helmed("wizard-hat"))).toHaveProperty("ears_long");
    expect(listWear(helmed("knight-helm", "elf", false))).not.toContain("knight-helm");
    expect(showsHair(helmed("knight-helm", "elf", false))).toBe(true);
  });

  it.each(["tiefling", "dragonborn"] as const)("на роги й драконячу голову шолом не налазить: %s", (species) => {
    expect(listWear(helmed("knight-helm", species))).not.toContain("knight-helm");
  });

  it("плащ лягає лише на одяг під плащ і не лежить поверх наплічників", () => {
    expect(listWear(change({ parts: { ...parts, torso: "knight-cuirass" } }))).not.toContain("bard-cloak");
    expect(listWear(change({ parts: { ...parts, shoulders: "ranger-pauldrons" } }))).not.toContain("bard-cloak");
    expect(listWear(change({ parts: { ...parts, torso: "ranger-jerkin" } }))).toContain("bard-cloak");
  });

  it("рукавиці закривають кігті, а мантія — штани", () => {
    const dragon = { ...body, species: "dragonborn" as const };
    expect(listWear(change({ body: dragon }))).toContain("dragon-hands");
    expect(listWear(change({ body: dragon, parts: { ...parts, arms: "knight-gauntlets" } }))).not.toContain("dragon-hands");
    expect(listWear(change({ parts: { ...parts, torso: "wizard-robe" } }))).not.toContain("bard-trousers");
  });
});
