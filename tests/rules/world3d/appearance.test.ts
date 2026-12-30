import { describe, expect, it } from "vitest";
import { DEFAULT_APPEARANCE, isClashing, listFaceShares, listWear, readPrimeYears, showsHair, type HeroRecipe } from "@/rules/world3d/appearance";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";
import { readSpecies } from "@/rules/world3d/heroes/species";
import { OUTFITS, readPart, WARDROBE, WEAR_SLOTS, type WearPart } from "@/rules/world3d/heroes/wardrobe";
import { setAge } from "@/rules/world3d/workshop/look-categories";
import { endStroke, recordLook, startHistory, undoLook } from "@/rules/world3d/workshop/look-history";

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
    ["повзунок поза межами", change({ morphs: { jaw_wide: 4.5 } })],
  ])("зіпсований рецепт не ламає сцену: %s", (_name, recipe) => {
    expect(parseHeroAppearance(recipe)).toBeNull();
  });

  it("рецепт, збережений до вибору голови, відкривається незмінним", () => {
    const { head: _head, face: _face, ...saved } = JSON.parse(JSON.stringify(DEFAULT_APPEARANCE));
    expect(parseHeroAppearance(saved)).toEqual(saved);
  });

  it.each([["rapier", "armed"], ["lute", "play"], ["stowed", "rest"]])("рецепт першої версії читається далі: %s → %s", (carry, pose) => {
    const { species, femininity, ...look } = body;
    const upgraded = parseHeroAppearance({ version: 1, model: "bard", ...look, heightCm: 171, dyes: { jacket: "#112233" }, carry });
    expect(upgraded).toMatchObject({ version: 2, model: "bard", pose, body: { species, femininity, heightCm: 171 }, dyes: { jacket: "#112233" }, parts });
  });

  it("складає обличчя з виду, статі, віку й повзунків; повзунок сильніший", () => {
    const shares = listFaceShares(change({ body: { ...body, species: "tiefling", femininity: 0.8, build: { ...body.build, age: 1 } }, morphs: { cheekbones: 0.1, smile: 0 } }));
    expect(shares).toMatchObject({ ears_long: 0.6, woman: 0.8, old: 1, cheekbones: 0.1 });
    expect(shares).not.toHaveProperty("smile");
  });

  const aged = (patch: Partial<HeroRecipe>, age: number) => change({ ...patch, body: { ...(patch.body ?? body), build: { ...body.build, age } } });
  const FACES: [string, Partial<HeroRecipe>][] = [["гладке обличчя", { face: "plain" }], ["загартоване", { face: "warrior" }], ["зріле", { face: "matron" }], ["гном", { body: { ...body, species: "gnome" } }]];

  it.each(FACES)("вік рухає обличчя від гладкого до старого, а молодшого за виліплене не буває: %s", (_name, patch) => {
    const youngest = readPrimeYears(change(patch)) > 0 ? 0 : 0.5;
    const years = [0, 0.1, 0.25, 0.42, 0.5, 0.6, 0.75, 1].filter((age) => age >= youngest).map((age) => listFaceShares(setAge(change(patch), age)).old ?? 0);
    expect(years.every((old, at) => at === 0 || old > years[at - 1])).toBe(true);
    expect([years[0], years.at(-1)]).toEqual([0, 1]);
    expect(listFaceShares(setAge(change(patch), 0)).old ?? 0).toBe(0);
  });

  it.each([
    [{ face: "plain" }, [undefined, undefined, undefined, 0.6, 1]],
    [{ face: "matron" }, [undefined, 0.563, 0.67, 0.868, 1]],
    [{ face: "plain", morphs: { old: 0.7 } }, [0.7, 0.7, 0.7, 0.7, 0.7]],
  ] satisfies [Partial<HeroRecipe>, (number | undefined)[]][])("збережений герой не змінюється: %o", (patch, wanted) => {
    const read = (age: number) => { const saved = parseHeroAppearance(JSON.parse(JSON.stringify(aged(patch, age)))); return saved && listFaceShares(saved).old; };
    [0, 0.42, 0.5, 0.8, 1].forEach((age, at) => expect(read(age) ?? 0).toBeCloseTo(wanted[at] ?? 0, 3));
  });

  it("рух віку оживляє обличчя з підібраними зморшками й лишає решту рис", () => {
    const moved = setAge(change({ face: "plain", morphs: { old: 0.7, smile: 0.4 } }), 0.75);
    expect(listFaceShares(moved)).toMatchObject({ old: 0.5, smile: 0.4 });
  });

  it("сивина йде за віком, доки її не змінили вручну; вид без волосся не сивіє", () => {
    const grown = change({ body: { ...body, build: { ...body.build, age: 0.5 } } });
    const old = setAge(grown, 1);
    expect(old.greying?.temples).toBeGreaterThan(0.8);
    expect(setAge(old, 0.5).greying?.temples).toBeLessThan(0.4);
    expect(setAge(old, 0.35).greying).toBeUndefined();
    const own = { ...grown, greying: { hair: 0.4, temples: 0, beard: 0 } };
    expect(setAge(own, 1).greying).toEqual(own.greying);
    expect(setAge({ ...old, greying: undefined }, 0.95).greying).toBeUndefined();
    expect(setAge(change({ body: { ...body, species: "dragonborn", build: { ...body.build, age: 0.5 } } }), 1).greying).toBeUndefined();
  });

  it("скасування одним кроком повертає і вік, і власні зморшки", () => {
    const own = change({ face: "plain", morphs: { old: 0.7, smile: 0.4 } });
    const dragged = [0.4, 0.2, 0.05].reduce((history, age) => recordLook(history, setAge(history.now, age), "age"), startHistory(own));
    expect(dragged.now.morphs).not.toHaveProperty("old");
    expect(undoLook(endStroke(dragged)).now).toEqual(own);
  });

  it("код, що не знає нового поля будови, читає героя без цього поля", () => {
    const later = { ...DEFAULT_APPEARANCE, body: { ...body, build: { ...body.build, fromLaterVersion: 0.5 } } };
    expect(parseHeroAppearance(later)).toEqual(DEFAULT_APPEARANCE);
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
    expect(listFaceShares(helmed("ranger-hood", "halfElf"))).not.toHaveProperty("ears_long");
    expect(listFaceShares(helmed("wizard-hat", "halfElf"))).toHaveProperty("ears_long", readSpecies("halfElf").face.ears_long);
    expect(listWear(helmed("knight-helm", "elf", false))).not.toContain("knight-helm");
    expect(showsHair(helmed("knight-helm", "elf", false))).toBe(true);
  });

  it.each(["tiefling", "dragonborn", "tabaxi", "minotaur", "leonin", "aarakocra", "harengon"] as const)("на роги й нелюдську голову шолом не налазить: %s", (species) => {
    expect(listWear(helmed("knight-helm", species))).not.toContain("knight-helm");
  });

  it("плащ лягає лише на одяг під плащ і не лежить поверх наплічників", () => {
    expect(listWear(change({ parts: { ...parts, torso: "knight-cuirass" } }))).not.toContain("bard-cloak");
    expect(listWear(change({ parts: { ...parts, shoulders: "ranger-pauldrons" } }))).not.toContain("bard-cloak");
    expect(listWear(change({ parts: { ...parts, torso: "ranger-jerkin" } }))).toContain("bard-cloak");
  });

  it("річ, що не сідає разом із верхом, ховається, а решта лишається", () => {
    const wear = (patch: Partial<HeroRecipe["parts"]>) => listWear(change({ parts: { ...parts, ...patch } }));
    expect(wear({ torso: "wizard-robe", shoulders: "rogue-mantle" })).not.toContain("rogue-mantle");
    expect(wear({ torso: "wizard-robe", shoulders: "knight-pauldrons" })).toContain("knight-pauldrons");
    expect(wear({ torso: "ranger-jerkin", shoulders: "rogue-mantle" })).toContain("rogue-mantle");
    expect(wear({ torso: "barbarian-harness" })).not.toContain("bard-bracers");
    expect(wear({ shoulders: "rogue-mantle" })).toContain("bard-cloak");
    expect(wear({ cloak: "ranger-cloak" })).not.toContain("ranger-cloak");
  });

  it("верхи називають лише справжні речі, а готовий комплект видно весь", () => {
    const named = (Object.keys(WARDROBE) as WearPart[]).flatMap((part) => readPart(part).clashes ?? []);
    expect(named.filter((name) => !(name in WARDROBE))).toEqual([]);
    for (const outfit of Object.values(OUTFITS)) expect(WEAR_SLOTS.filter((slot) => isClashing({ ...parts, ...outfit.parts }, slot))).toEqual([]);
  });

  it("крилатий плаща не носить, крила йдуть останніми, а збережений рецепт із плащем відкривається як був", () => {
    const winged = change({ body: { ...body, species: "aarakocra" } });
    expect(winged.parts.cloak).toBe("bard-cloak");
    expect(parseHeroAppearance(JSON.parse(JSON.stringify(winged)))).toEqual(winged);
    expect(listWear(winged)).not.toContain("bard-cloak");
    expect(listWear(winged).at(-1)).toBe("aarakocra-wings");
    expect(listWear(DEFAULT_APPEARANCE).some((name) => name.endsWith("-wings"))).toBe(false);
  });

  it.each([["dragonborn", "dragon-hands"], ["aarakocra", "aarakocra-hands"]] as const)("рукавиці закривають кігті: %s", (species, claws) => {
    expect(listWear(change({ body: { ...body, species } }))).toContain(claws);
    expect(listWear(change({ body: { ...body, species }, parts: { ...parts, arms: "knight-gauntlets" } }))).not.toContain(claws);
  });

  it.each(["aarakocra", "minotaur", "tabaxi", "leonin", "harengon"] as const)("власні ступні стоять замість взуття в кожному вбранні: %s", (species) => {
    const boots = Object.entries(WARDROBE).filter(([, { slot }]) => slot === "feet").map(([name]) => name);
    for (const outfit of Object.values(OUTFITS)) for (const feet of boots) {
      const saved = { ...DEFAULT_APPEARANCE, body: { ...body, species }, parts: { ...parts, ...outfit.parts, feet } };
      const opened = parseHeroAppearance(JSON.parse(JSON.stringify(saved)));
      expect(opened?.parts.feet).toBe(feet);
      expect(listWear(opened!)).toContain(`${species}-feet`);
      expect(listWear(opened!)).not.toContain(feet);
    }
  });

  it.each(["human", "dragonborn", "tiefling"] as const)("решта рас узута: %s", (species) => {
    expect(listWear(change({ body: { ...body, species } }))).toContain("bard-boots");
  });

  it("драконородженому дає вибраний гребінь, а старому рецепту — роги назад", () => {
    const dragonborn = change({ body: { ...body, species: "dragonborn" } });
    expect(listWear(dragonborn)).toContain("dragon-crest-swept");
    expect(listWear(parseHeroAppearance({ ...dragonborn, crest: "ram" })!)).toContain("dragon-crest-ram");
    expect(listWear(parseHeroAppearance({ ...dragonborn, crest: "antlers" })!)).toContain("dragon-crest-swept");
    expect(listWear(DEFAULT_APPEARANCE).some((name) => name.startsWith("dragon-crest-"))).toBe(false);
  });

  it("мантія закриває штани", () => {
    expect(listWear(change({ parts: { ...parts, torso: "wizard-robe" } }))).not.toContain("bard-trousers");
  });
});

it("готові обличчя різняться вдвічі сильніше лише в нового героя", () => {
  const readFace = (styling?: 2) => listFaceShares({ ...DEFAULT_APPEARANCE, styling, face: "lean" })["face-lean"];
  expect([readFace(), readFace(2)]).toEqual([0.4, 0.8]);
});
