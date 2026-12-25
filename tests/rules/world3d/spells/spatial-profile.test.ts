import { describe, expect, it } from "vitest";
import spells2014 from "@/lib/generated/spells.json";
import spells2024 from "../../../../data/2024/normalized/spells.json";
import { buildSpellSlug } from "@/lib/spell-link";
import { findSpellArea } from "@/rules/spell-area";
import type { Ruleset } from "@/rules/types";
import { FACTS_2024 } from "@/rules/world3d/spells/spatial-facts/facts-2024";
import { PLACE_FACTS } from "@/rules/world3d/spells/spatial-facts/place-facts";
import { SELF_FACTS } from "@/rules/world3d/spells/spatial-facts/self-facts";
import { TARGET_FACTS } from "@/rules/world3d/spells/spatial-facts/target-facts";
import { ZONE_FACTS } from "@/rules/world3d/spells/spatial-facts/zone-facts";
import { findCastShape, findGrownSize, findSlotForSize, findSpatialProfile, isVolumeFromCaster, PROFILED_SPELLS } from "@/rules/world3d/spells/spatial-profile";

type CatalogSpell = { engName: string; range: string; description: string };
const listSpells = (data: unknown) => (Array.isArray(data) ? data : Object.values(data as object).find(Array.isArray)) as CatalogSpell[];
const CATALOGS: Record<Ruleset, CatalogSpell[]> = { RULES_2014: listSpells(spells2014), RULES_2024: listSpells(spells2024) };
const EDITIONS = Object.keys(CATALOGS) as Ruleset[];
const listKeys = (batches: readonly { keys: string }[]) => batches.flatMap(({ keys }) => keys.trim().split(/\s+/));
const eachSpell = (ruleset: Ruleset) => CATALOGS[ruleset].map((spell) => ({ spell, key: buildSpellSlug(spell.engName), profile: findSpatialProfile(ruleset, buildSpellSlug(spell.engName))! }));

const MILE = 5280;
function readRange(range: string): { reach: "self" | "touch" | "ranged"; feet: number } {
  if (/^На себе/i.test(range)) return { reach: "self", feet: 0 };
  if (/^Дотик/i.test(range)) return { reach: "touch", feet: 5 };
  const [, amount, unit] = /([\d\s]+)\s*(фут|фт|мил)/i.exec(range) ?? [];
  if (amount) return { reach: "ranged", feet: Number(amount.replace(/\s/g, "")) * (/мил/i.test(unit) ? MILE : 1) };
  return { reach: "ranged", feet: /видим|зору/i.test(range) ? MILE : Infinity };
}

/// Каталог пише дальність інакше, ніж вона працює: герой переносить себе або зона росте від нього самого.
const RANGE_EXCEPTIONS: Record<Ruleset, Record<string, string>> = {
  RULES_2014: {
    "aganazzars-scorcher": "self 0", "dimension-door": "self 500", "earth-tremor": "self 0", "investiture-of-wind": "ranged 60",
    "lightning-lure": "ranged 15", "thunder-step": "self 90", thunderclap: "self 0", "word-of-radiance": "self 0",
  },
  RULES_2024: { "dimension-door": "self 500" },
};
/// Опис має зону, якої не читає `findSpellArea`, або навпаки.
const SHAPE_EXCEPTIONS: Record<Ruleset, readonly string[]> = {
  RULES_2014: ["cloud-of-daggers", "corpse-explosion", "corrupting-spores", "earth-tremor", "entangle", "evards-black-tentacles", "flaming-sphere", "grease", "lightning-lure", "pass-without-trace", "thunderclap", "word-of-radiance"],
  RULES_2024: ["corpse-explosion", "corrupting-spores", "entangle", "evards-black-tentacles", "flaming-sphere", "grease"],
};
const SHAPES = { circle: ["sphere", "cylinder"], cone: ["cone"], line: ["line"], square: ["cube"] };

describe("простір заклинань", () => {
  it("охоплює кожен ключ обох каталогів, без зайвих і повторів", () => {
    const keys = listKeys([...SELF_FACTS, ...TARGET_FACTS, ...PLACE_FACTS, ...ZONE_FACTS]);
    const catalog = new Set(EDITIONS.flatMap((ruleset) => eachSpell(ruleset).map(({ key }) => key)));
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
    expect([...PROFILED_SPELLS].sort()).toEqual([...catalog].sort());
    const changed = listKeys(FACTS_2024);
    expect(changed.filter((key, index) => changed.indexOf(key) !== index)).toEqual([]);
    const catalog2024 = new Set(eachSpell("RULES_2024").map(({ key }) => key));
    expect(changed.filter((key) => !catalog2024.has(key))).toEqual([]);
  });

  it.each(EDITIONS)("дальність збігається з каталогом: %s", (ruleset) => {
    const wrong = eachSpell(ruleset).filter(({ spell, profile }) => {
      const { reach, feet } = readRange(spell.range);
      return profile.reach !== reach || (reach !== "self" && profile.rangeFeet !== feet);
    });
    expect(Object.fromEntries(wrong.map(({ key, profile }) => [key, `${profile.reach} ${profile.rangeFeet}`]))).toEqual(RANGE_EXCEPTIONS[ruleset]);
  });

  it.each(EDITIONS)("форма й розмір збігаються з тим, що каталог малює на мапі: %s", (ruleset) => {
    const wrong = eachSpell(ruleset).filter(({ spell, profile: { shape } }) => {
      const area = findSpellArea(spell);
      if (!area || !shape) return Boolean(area) !== Boolean(shape);
      return !SHAPES[area.shape].includes(shape.shape) || area.sizeFeet !== shape.sizeFeet;
    });
    expect(wrong.map(({ key }) => key).sort()).toEqual([...SHAPE_EXCEPTIONS[ruleset]].sort());
  });

  it.each(EDITIONS)("поля не суперечать одне одному: %s", (ruleset) => {
    for (const { key, profile } of eachSpell(ruleset)) {
      expect(profile.picks, key).toBeGreaterThan(0);
      if (profile.reach === "ranged") expect(profile.rangeFeet, key).toBeGreaterThan(0);
      if (profile.shape) expect(profile.shape.sizeFeet, key).toBeGreaterThan(0);
      if (profile.shape && ["cone", "line"].includes(profile.shape.shape)) expect(["caster", "target"], key).toContain(profile.center);
      if (profile.center === "point") expect(profile.aims, key).toBe("point");
    }
  });

  it.each(EDITIONS)("сервер переносить героя лише за трьома заклинаннями: %s", (ruleset) => {
    const jumps = eachSpell(ruleset).filter(({ profile: { reach, aims, center, shape } }) => reach === "self" && aims === "point" && center === "point" && shape === null);
    const known = new Set(eachSpell(ruleset).map(({ key }) => key));
    expect(jumps.map(({ key }) => key).sort()).toEqual(["dimension-door", "far-step", "misty-step"].filter((key) => known.has(key)));
  });

  it("видає місце заклинача лише зона від нього самого", () => {
    expect(isVolumeFromCaster("RULES_2014", "fireball", "sphere")).toBe(false);
    expect(isVolumeFromCaster("RULES_2014", "cone-of-cold", "cone")).toBe(true);
    expect(isVolumeFromCaster("RULES_2014", "spirit-guardians", "sphere")).toBe(true);
    expect(isVolumeFromCaster("RULES_2014", null, "line")).toBe(true);
    expect(isVolumeFromCaster("RULES_2014", "unlisted-spell", "sphere")).toBe(false);
  });

  it("пласка область каталогу стає обʼємом із правила", () => {
    expect(findCastShape("RULES_2014", "thunderwave", { shape: "square", sizeFeet: 15 })).toEqual({ shape: "cube", sizeFeet: 15, isFromCaster: true });
    expect(findCastShape("RULES_2014", "moonbeam", { shape: "circle", sizeFeet: 5 })).toMatchObject({ shape: "cylinder", heightFeet: 40, isFromCaster: false });
    expect(findCastShape("RULES_2014", "gust-of-wind", { shape: "line", sizeFeet: 60 })).toMatchObject({ shape: "line", widthFeet: 10, isFromCaster: true });
    expect(findCastShape("RULES_2014", "spirit-guardians", { shape: "circle", sizeFeet: 15 })).toMatchObject({ shape: "sphere", isFromCaster: true });
  });

  it("незнайоме закляття чи інший розмір — проста зона того ж розміру", () => {
    expect(findCastShape("RULES_2014", null, { shape: "circle", sizeFeet: 20 })).toEqual({ shape: "sphere", sizeFeet: 20, isFromCaster: false });
    expect(findCastShape("RULES_2014", "unlisted-spell", { shape: "square", sizeFeet: 10 })).toEqual({ shape: "cube", sizeFeet: 10, isFromCaster: false });
    expect(findCastShape("RULES_2014", "moonbeam", { shape: "circle", sizeFeet: 10 })).toMatchObject({ shape: "sphere", sizeFeet: 10 });
  });

  it("туман росте за рівень комірки, решта — ні", () => {
    expect([0, 1, 2, 3, 9, 12].map((level) => findGrownSize("fog-cloud", 20, level))).toEqual([20, 20, 40, 60, 180, 180]);
    expect(findGrownSize("moonbeam", 5, 9)).toBe(5);
    expect([20, 40, 60, 180, 30, 200].map((sizeFeet) => findSlotForSize("fog-cloud", 20, sizeFeet))).toEqual([0, 2, 3, 9, null, null]);
    expect([5, 25].map((sizeFeet) => findSlotForSize("moonbeam", 5, sizeFeet))).toEqual([0, null]);
    expect(findCastShape("RULES_2024", "fog-cloud", { shape: "circle", sizeFeet: 60 })).toEqual({ shape: "sphere", sizeFeet: 60, isFromCaster: false });
  });
});
