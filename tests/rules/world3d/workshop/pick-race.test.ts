import { describe, expect, it } from "vitest";
import { findCharacterCreatorOptions } from "@/lib/content/creator-content";
import { findLookRaces } from "@/lib/content/look-races";
import { raceTranslations, subraceTranslations, variantTranslations } from "@/lib/refs/translation";
import { isLineageGroup, readLineageCode } from "@/rules/world3d/heroes/lineages";
import { findSpecies, suggestHeroRecipe } from "@/rules/world3d/heroes/recipe-from-sheet";
import { changesLook, dropTwins, findEdition, findPickedOrigin, listFamily, LOOK_EDITIONS, searchRaces, splitLineages } from "@/rules/world3d/workshop/pick-race";

const races = findLookRaces();
const wear = (race: string, lineage: string | null = null) => suggestHeroRecipe({ seed: 7, race, lineage, className: "RANGER_2014" })!;
const listHits = (edition: (typeof LOOK_EDITIONS)[number], query: string) => searchRaces(races[edition], query).map(({ race, lineage }) => lineage?.code ?? race.code);

describe.each(LOOK_EDITIONS)("раси майстерні й створення персонажа, %s", (edition) => {
  const creator = findCharacterCreatorOptions(edition).races;

  it("кожна раса креатора є в редакторі під тією самою назвою", () => {
    expect(races[edition].map(({ code }) => code).toSorted()).toEqual(creator.map(({ name }) => name).toSorted());
    for (const { code, name } of races[edition]) expect(name).toBe((raceTranslations as Record<string, string>)[code]);
  });

  it("кожна підраса, варіант і родовід теж є", () => {
    for (const race of creator) {
      const { lineages } = races[edition].find(({ code }) => code === race.name)!;
      const names = [
        ...race.subraces.map(({ name }) => (subraceTranslations as Record<string, string>)[name]),
        ...race.raceVariants.map(({ name }) => (variantTranslations as Record<string, string>)[name]),
        ...race.raceChoiceOptions.filter(({ choiceGroupName }) => isLineageGroup(choiceGroupName)).map(({ optionName }) => optionName),
      ];
      expect(names.every(Boolean), race.name).toBe(true);
      expect(lineages.map(({ name }) => name), race.name).toEqual(names);
      expect(new Set(lineages.map(({ code }) => code)).size, race.name).toBe(lineages.length);
    }
  });

  it("кожна раса креатора має 3D-тіло, і підраса його не губить", () => {
    const listed = races[edition].filter(({ code }) => !findSpecies(code)).map(({ code }) => code);
    expect(listed).toEqual([]);
    for (const { code, lineages } of races[edition]) if (findSpecies(code)) for (const lineage of lineages) expect(findSpecies(code, lineage.code), `${code} ${lineage.code}`).not.toBeNull();
  });
});

describe("пошук раси", () => {
  it("«дроу» веде лише на дроу в обох редакціях", () => {
    expect(listHits("RULES_2014", "дроу")).toEqual(["ELF_DARK_DROW_2014"]);
    expect(listHits("RULES_2024", "Дроу")).toEqual(["DROW"]);
    expect(listHits("RULES_2014", "drow")).toEqual(["ELF_DARK_DROW_2014"]);
  });
  it("знаходить расу без тіла, відмінок і нічого для порожнього", () => {
    expect(listHits("RULES_2014", "кенку")).toEqual(["KENKU_MPMM"]);
    expect(listHits("RULES_2014", "темні ельфи")).toContain("ELF_DARK_DROW_2014");
    expect(listHits("RULES_2014", "дракононароджений чорний")).toContain("BLACK");
    expect(listHits("RULES_2014", " ")).toEqual([]);
  });
});

describe("що позначено вибраним", () => {
  it("вибране в редакторі, інакше аркуш, інакше перша раса з таким тілом", () => {
    const drow = wear("ELF_2014", "ELF_DARK_DROW_2014"), sheet = { race: "ELF_2014", lineage: "ELF_DARK_DROW_2014" };
    expect(findPickedOrigin(drow, { race: "HUMAN_2024" }, races)).toEqual(sheet);
    expect(findPickedOrigin({ ...drow, origin: undefined }, sheet, races)).toEqual(sheet);
    expect(findPickedOrigin({ ...wear("ELF_2014"), origin: undefined }, sheet, races)).toEqual({ race: "ELF_2014", lineage: null });
    expect(findPickedOrigin({ ...wear("HUMAN_2014"), origin: undefined }, { race: "KENKU_MPMM" }, races)?.race).toBe("HUMAN_2014");
    expect(findPickedOrigin({ ...wear("ELF_2024", "DROW"), origin: undefined }, { race: "HUMAN_2024" }, races)).toEqual({ race: "ELF_2024", lineage: "DROW" });
  });
  it("редакцію видно з коду", () => {
    expect([findEdition(races, "ELF_2024"), findEdition(races, "KENKU_MPMM"), findEdition(races, "НЕМА")]).toEqual(["RULES_2024", "RULES_2014", null]);
  });
});

describe("родоводи одного тіла", () => {
  const codes = (groups: ReturnType<typeof splitLineages>["shown"]) => groups.flatMap(({ lineages }) => lineages.map(({ code }) => code));
  const findRace = (code: string) => races.RULES_2014.find((race) => race.code === code)!;

  it("дракононароджені 2014 стають однією карткою, а жоден родовід не зникає", () => {
    const shelf = dropTwins(races.RULES_2014);
    expect(shelf.filter(({ code }) => code.startsWith("DRAGONBORN")).map(({ code }) => code)).toEqual(["DRAGONBORN_2014"]);
    expect(shelf.map(({ code }) => code)).toContain("HUMAN_2014");
    const family = listFamily(races.RULES_2014, findRace("DRAGONBORN_2014"));
    const { shown, folded } = splitLineages(family, { race: "DRAGONBORN_2014" });
    expect([...codes(shown), ...codes(folded)].toSorted()).toEqual(family.flatMap(({ lineages }) => lineages.map(({ code }) => code)).toSorted());
    expect(shown[0].lineages.every(({ color }) => color)).toBe(true);
  });

  it("одразу видно лише те, що змінює вигляд, і вибір з аркуша", () => {
    const elf = [findRace("ELF_2014")];
    const main = codes(splitLineages(elf, { race: "ELF_2014" }).shown);
    expect(main).toContain("ELF_DARK_DROW_2014");
    expect(main).not.toContain("ELF_HIGH_2014");
    expect(codes(splitLineages(elf, { race: "ELF_2014", lineage: "ELF_HIGH_2014" }).shown)).toContain("ELF_HIGH_2014");
  });
});

it("чесно каже, коли вибір вигляду не змінює", () => {
  expect(changesLook({ race: "ELF_2014", lineage: "ELF_DARK_DROW_2014" })).toBe(true);
  expect(changesLook({ race: "ELF_2014", lineage: "ELF_WOOD_2014" })).toBe(true);
  expect(changesLook({ race: "GOLIATH_2024", lineage: "HILLS_TUMBLE" })).toBe(false);
  expect(changesLook({ race: "TIEFLING_2014", lineage: "TIEFLING_VARIANT_WINGED_SCAG" })).toBe(true);
});

it("вибір навички родоводом не вважається", () => {
  expect(readLineageCode({ choiceGroupName: "Розмір", optionName: "Малий", optionNameEng: "Small" })).toBeNull();
  expect(readLineageCode({ choiceGroupName: "Родовід дракона", optionName: "Невідомий дракон", optionNameEng: null })).toBeNull();
});
