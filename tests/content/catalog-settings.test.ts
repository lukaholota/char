import { describe, expect, it } from "vitest";
import drakkenheimSubclasses from "../../data/drakkenheim-subclasses/subclasses.json";
import legacySubclasses from "../../data/2024/legacy-subclasses.json";
import backgrounds from "@/lib/generated/backgrounds.json";
import classes from "@/lib/generated/classes.json";
import creatures from "@/lib/generated/creatures.json";
import creatures2024 from "@/lib/generated/creatures2024.json";
import spells from "@/lib/generated/spells.json";
import { ALL_SOURCES_SHOWN, countSwitchItems, findCatalogSetting, isHiddenBySwitch, DEFAULT_SOURCE_SWITCHES } from "@/lib/catalog-settings";
import { includeAllSources, listVisibleSources, matchesSourceSelection } from "@/lib/catalog-source-filter";
import { filterSourcesByQuery } from "@/lib/refs/source-search";

const DRAKKENHEIM_BOOKS = new Set(["SCGTD", "DODK"]);
const nothingSelected = { sources: new Set<string>(), homebrew: false };

type Sourced = { source?: string | null };
const catalogs: [string, Sourced[]][] = [
  ["заклинання", spells as Sourced[]],
  ["передісторії", backgrounds as Sourced[]],
  ["істоти 2014", creatures as Sourced[]],
  ["істоти 2024", creatures2024 as Sourced[]],
];

describe("вміст сетингу за замовчуванням прихований", () => {
  it.each(catalogs)("%s: книги Драккенгайму зникають, решта лишається", (_name, items) => {
    const official = items.filter((item) => item.source !== "HOMEBREW");
    const fromSetting = official.filter((item) => DRAKKENHEIM_BOOKS.has(item.source ?? ""));

    expect(fromSetting.length).toBeGreaterThan(0);
    expect(official.filter((item) => !matchesSourceSelection(item.source, nothingSelected))).toEqual(fromSetting);
    expect(official.every((item) => matchesSourceSelection(item.source, includeAllSources(nothingSelected)))).toBe(true);
  });

  it("кожен підклас Драккенгайму з обох джерел даних належить сетингу", () => {
    const enums = [
      ...drakkenheimSubclasses.subclasses.map((subclass) => subclass.enum),
      ...legacySubclasses.subclasses.filter(({ source }) => DRAKKENHEIM_BOOKS.has(source)).map(({ subclass }) => subclass),
    ];

    expect(new Set(enums).size).toBe(15);
    expect(enums.filter((name) => !isHiddenBySwitch(name, DEFAULT_SOURCE_SWITCHES))).toEqual([]);
  });

  it("підкласи каталогу з книг сетингу приховані за ключем, а підкласи самого Аптекаря — ні", () => {
    const apothecary = classes.find((entry) => entry.key === "APOTHECARY_2014")!;

    expect(isHiddenBySwitch(apothecary.key, DEFAULT_SOURCE_SWITCHES)).toBe(true);
    expect(apothecary.subclasses.length).toBeGreaterThan(0);
    expect(apothecary.subclasses.filter((subclass) => findCatalogSetting(subclass.key))).toEqual([]);
  });

  it("список, у якому є лише заклинання сетингу, теж належить сетингу", () => {
    const booksByList = new Map<string, Set<string>>();
    for (const spell of spells as unknown as { source: string; spellClasses?: { className: string }[] }[]) {
      for (const { className } of spell.spellClasses ?? []) {
        booksByList.set(className, (booksByList.get(className) ?? new Set()).add(spell.source));
      }
    }
    const onlySetting = [...booksByList].filter(([, books]) => [...books].every((book) => DRAKKENHEIM_BOOKS.has(book))).map(([name]) => name);

    expect(onlySetting).toContain("Порушник");
    expect(onlySetting.filter((name) => !findCatalogSetting(name))).toEqual([]);
  });
});

describe("сетинг поруч із книжками", () => {
  const available = { official: ["PHB", "SCGTD"], hasHomebrew: false };

  it("увімкнений сетинг додається до стандартного вмісту, а не замінює його", () => {
    const withSetting = { ...nothingSelected, switches: ALL_SOURCES_SHOWN };

    expect(matchesSourceSelection("SCGTD", withSetting)).toBe(true);
    expect(matchesSourceSelection("PHB", withSetting)).toBe(true);
    expect(matchesSourceSelection("HOMEBREW", withSetting)).toBe(false);
    expect(listVisibleSources(available, withSetting)).toEqual(["PHB", "SCGTD"]);
  });

  it("книга вимкненого сетингу не стоїть серед джерел, доки її не вибрано посиланням", () => {
    expect(listVisibleSources(available, nothingSelected)).toEqual(["PHB"]);

    const fromLink = { sources: new Set(["SCGTD"]), homebrew: false };
    expect(listVisibleSources(available, fromLink)).toEqual(["PHB", "SCGTD"]);
    expect(matchesSourceSelection("SCGTD", fromLink)).toBe(true);
  });
});

describe("перемикачі книжок", () => {
  it("книжка типово видна, вимкнена ховається, а збережений раніше сетинг лишається ввімкненим", () => {
    const tashaOff = { ...nothingSelected, switches: new Set(["DRAKKENHEIM", "TCOE"]) };

    expect(matchesSourceSelection("TCOE", nothingSelected)).toBe(true);
    expect(matchesSourceSelection("TCOE", tashaOff)).toBe(false);
    expect(matchesSourceSelection("PHB", tashaOff)).toBe(true);
    expect(matchesSourceSelection("SCGTD", tashaOff)).toBe(true);
    expect(matchesSourceSelection("TCOE", includeAllSources(tashaOff))).toBe(true);
    expect(listVisibleSources({ official: ["PHB", "TCOE"], hasHomebrew: false }, tashaOff)).toEqual(["PHB"]);
  });

  it("біля списку стоять сетинг і лише вимкнені книжки", () => {
    const found = countSwitchItems(["PHB", "TCOE", "TCOE", "XGTE", "SCGTD"], new Set(["TCOE"]));

    expect(found.map(({ sourceSwitch, count }) => [sourceSwitch.key, count])).toEqual([
      ["DRAKKENHEIM", 1],
      ["TCOE", 2],
    ]);
  });
});

describe("пошук джерела", () => {
  const books = ["PHB", "PHB_2024", "TCOE", "XGTE", "SCGTD", "DODK", "VRGTR", "EGTW", "SatO", "AitFR_AVT", "FRAiF", "QFTIS", "Казан Таші з усім"];

  it.each([
    ["таша", ["TCOE", "Казан Таші з усім"]],
    ["tce", ["TCOE", "Казан Таші з усім"]],
    ["Tasha", ["TCOE", "Казан Таші з усім"]],
    ["Tasha’s Cauldron of Everything", ["TCOE", "Казан Таші з усім"]],
    ["Tashas Cauldron of Everything", ["TCOE", "Казан Таші з усім"]],
    ["Player's Handbook (2024)", ["PHB_2024"]],
    ["xphb", ["PHB_2024"]],
    ["xge", ["XGTE"]],
    ["пхб", ["PHB", "PHB_2024"]],
    ["дракенхайм", ["SCGTD", "DODK"]],
    ["drakkenheim", ["SCGTD", "DODK"]],
    ["vrgr", ["VRGTR"]],
    ["egw", ["EGTW"]],
    ["Sigil and the Outlands", ["SatO"]],
    ["AitFR-AVT", ["AitFR_AVT"]],
    ["Forgotten Realms: Adventures in Faerun", ["FRAiF"]],
    ["Quests from the Infinite Staircase", ["QFTIS"]],
    ["немає такої книги", []],
  ])("«%s»", (query, expected) => {
    expect(filterSourcesByQuery(books, query)).toEqual(expected);
  });

  it("порожній запит лишає всі книги", () => {
    expect(filterSourcesByQuery(books, "  ")).toEqual(books);
  });
});
