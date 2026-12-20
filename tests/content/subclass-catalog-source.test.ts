import { describe, expect, it } from "vitest";
import { getAllClasses, type ClassData } from "@/lib/classesData";
import { narrowClassToSources } from "@/lib/class-filter-facets";
import type { SourceSelection } from "@/lib/catalog-source-filter";
import { findSubclassSource } from "../../scripts/generate-classes";
import { findSubclassSource as findListedSubclassSource } from "@/lib/refs/subclass-source";
import { sourceTranslations } from "@/lib/refs/translation";
import classesJson from "@/lib/generated/classes.json";

it("підклас отримує свою книгу, а не книгу батьківського класу", () => {
  expect(findSubclassSource("ARTIFICER_2024", "ALCHEMIST", "RULES_2024")).toBe("EFA");
  expect(findSubclassSource("ARTIFICER_2024", "REANIMATOR", "RULES_2024")).toBe("RHW");
  expect(findSubclassSource("FIGHTER_2024", "CHAMPION", "RULES_2024")).toBe("PHB_2024");
  expect(findSubclassSource("ARTIFICER_2014", "ALCHEMIST", "RULES_2014")).toBe("TCOE");
  expect(findSubclassSource("WARLOCK_2024", "THE_GENIE", "RULES_2024")).toBe("TCOE");
  expect(findSubclassSource("WARLOCK_2014", "THE_GENIE", "RULES_2014")).toBe("TCOE");
  expect(findSubclassSource("BARBARIAN_2014", "PATH_OF_THE_ZEALOT", "RULES_2014")).toBe("XGTE");
  expect(findSubclassSource("FIGHTER_2014", "CHAMPION", "RULES_2014")).toBe("PHB");
  expect(findSubclassSource("BARD_2014", "COLLEGE_OF_SPIRITS", "RULES_2014")).toBe("VRGTR");
  expect(findSubclassSource("BARD_2024", "COLLEGE_OF_SPIRITS", "RULES_2024")).toBe("RHW");
  expect(() => findSubclassSource("ARTIFICER_2024", "UNKNOWN", "RULES_2024")).toThrow("No source");
});

/// Конструктор не читає каталог і бере джерело зі списку — тож для кожного підкласу каталогу
/// список мусить казати те саме, що генератор, і називати книгу, яку знає перемикач.
it("кожен підклас обох редакцій має книгу з назвою, і список збігається з каталогом", () => {
  const mismatches = (classesJson as { key: string; ruleset: "RULES_2014" | "RULES_2024"; subclasses: { key: string; source: string | null }[] }[])
    .flatMap((characterClass) =>
      characterClass.subclasses.map((subclass) => {
        const listed = findListedSubclassSource(characterClass.key, subclass.key, characterClass.ruleset);
        const isMatched = (subclass.source ?? listed) === listed && listed in sourceTranslations;
        return isMatched ? null : `${characterClass.key}/${subclass.key}: ${subclass.source} ≠ ${listed}`;
      }),
    )
    .filter(Boolean);
  expect(mismatches).toEqual([]);
});

describe("каталог класів за книжкою", () => {
  const classes2014 = getAllClasses("RULES_2014");
  const narrow = (selection: Partial<SourceSelection>) =>
    classes2014.flatMap((characterClass) => narrowClassToSources(characterClass, { sources: new Set(), homebrew: false, ...selection }) ?? []);
  const findSubclassKeys = (classes: ClassData[], classKey: string) => classes.find(({ key }) => key === classKey)?.subclasses.map(({ key }) => key) ?? [];

  it("вимкнена книжка ховає свої підкласи 2014, а клас лишається", () => {
    const shown = narrow({ switches: new Set(["XGTE"]) });

    expect(findSubclassKeys(shown, "BARBARIAN_2014")).not.toContain("PATH_OF_THE_ZEALOT");
    expect(findSubclassKeys(shown, "BARBARIAN_2014")).toContain("PATH_OF_THE_BERSERKER");
    expect(shown.flatMap(({ subclasses }) => subclasses).some(({ source }) => source === "XGTE")).toBe(false);
  });

  it("вибрана книжка лишає класи лише з її підкласами", () => {
    const shown = narrow({ sources: new Set(["XGTE"]) });

    expect(findSubclassKeys(shown, "BARBARIAN_2014")).toContain("PATH_OF_THE_ZEALOT");
    expect(shown.flatMap(({ subclasses }) => subclasses).every(({ source }) => source === "XGTE")).toBe(true);
    expect(shown.map(({ key }) => key)).not.toContain("APOTHECARY_2014");
  });

  it("клас вимкненої книжки зникає разом із підкласами тієї ж книжки", () => {
    const shown = narrow({ switches: new Set(["TCOE"]) });

    expect(shown.map(({ key }) => key)).not.toContain("ARTIFICER_2014");
    expect(findSubclassKeys(shown, "FIGHTER_2014")).not.toContain("PSI_WARRIOR");
  });
});
