import { describe, expect, it } from "vitest";
import spells2014 from "../../data/2014/spells.json";
import spells2024 from "../../data/2024/normalized/spells.json";
import { findSpellSaveDamage } from "@/rules/creature-save";
import { resolveTypedDamage } from "@/rules/damage-parts";
import { findSpellDamageType } from "@/rules/spell-damage-types";
import { findSpellDice, type SpellDice } from "@/rules/spell-dice";
import type { DamageTypeKey } from "@/rules/types";

type Ruleset = "RULES_2014" | "RULES_2024";
type CatalogSpell = { engName: string; level: number; description: string };
const CATALOG: Record<Ruleset, readonly CatalogSpell[]> = { RULES_2014: spells2014 as CatalogSpell[], RULES_2024: spells2024 as CatalogSpell[] };

/// Тип обирає гравець чи к8, дає зброя, або кидок змішує два типи.
const WITHOUT_ONE_TYPE: Record<Ruleset, readonly string[]> = {
  RULES_2014: [
    "Absorb Elements", "Chaos Bolt", "Chromatic Orb", "Conjure Barrage", "Conjure Volley", "Corpse Explosion", "Delerium Orb", "Dragon's Breath", "Elemental Bane", "Elemental Weapon", "Fire Shield", "Forbiddance",
    "Glyph of Warding", "Hunter's Mark", "Illusory Dragon", "Investiture of Wind", "Mephitic Vapors", "Plague Wind", "Spirit Guardians", "Spirit Shroud",
  ],
  RULES_2024: [
    "Chromatic Orb", "Conjure Elemental", "Conjure Minor Elementals", "Corpse Explosion", "Delerium Orb", "Dragon's Breath", "Elemental Weapon", "Fire Shield", "Forbiddance", "Glyph of Warding", "Mephitic Vapors", "Plague Wind",
    "Sorcerous Burst", "Spirit Guardians",
  ],
};
const TYPE_WORDS: Record<DamageTypeKey, RegExp> = {
  ACID: /кислот/i, BLUDGEONING: /дроб/i, COLD: /холод/i, FIRE: /вогн/i, FORCE: /силовим полем|чистою енергією/i, LIGHTNING: /блискав|електр/i, NECROTIC: /некрот/i,
  PIERCING: /колюч/i, POISON: /отру/i, PSYCHIC: /психічн/i, RADIANT: /промен/i, SLASHING: /рубляч/i, THUNDER: /гром|звук/i,
};

/// Український опис 2014 каже просто «отримує шкоду 4к4», а книжка — рублячу.
const UNNAMED_IN_TEXT_2014 = ["Cloud of Daggers: SLASHING"];

const listDamageLabels = (dice: SpellDice) => dice.rolls.map((roll) => roll.label).filter((label) => label === "Шкода" || label === "Влучання");
const listUnsavedDamage = (ruleset: Ruleset) => CATALOG[ruleset].flatMap((spell) => {
  const ref = { engName: spell.engName, level: spell.level, ruleset };
  const dice = findSpellDice(ref);
  return dice && (dice.attack || !findSpellSaveDamage(ref)) ? listDamageLabels(dice).map((label) => ({ ...spell, label, type: findSpellDamageType(ref, label) })) : [];
});

describe.each(["RULES_2014", "RULES_2024"] as const)("тип шкоди заклинань без ряткидка від шкоди, %s", (ruleset) => {
  it("кожне закляття каталогу називає тип або свідомо лишає його майстрові", () => {
    const untyped = new Set(listUnsavedDamage(ruleset).filter((spell) => !spell.type).map((spell) => spell.engName));
    expect([...untyped].sort()).toEqual([...WITHOUT_ONE_TYPE[ruleset]].sort());
  });

  it("названий тип є в описі самого закляття", () => {
    const strangers = listUnsavedDamage(ruleset).filter(({ type, description }) => type && !TYPE_WORDS[type].test(description)).map(({ engName, type }) => `${engName}: ${type}`);
    expect(strangers).toEqual(ruleset === "RULES_2014" ? UNNAMED_IN_TEXT_2014 : []);
  });

  it("опір, вразливість та імунітет до вогню змінюють шкоду «Вогняного заряду»", () => {
    const damageType = findSpellDamageType({ engName: "Fire Bolt", ruleset }, "Шкода")!;
    const roll = { damageType, groups: [{ values: [9] }], extra: [], bonus: 0, total: 9 };
    const hurtWith = (defense: "resistant" | "vulnerable" | "immune") => resolveTypedDamage(roll, (type) => (type === "FIRE" ? defense : null)).damage;
    expect([hurtWith("resistant"), hurtWith("vulnerable"), hurtWith("immune")]).toEqual([4, 18, 0]);
  });
});

describe("findSpellDamageType", () => {
  it("редакції розходяться там, де змінився опис", () => {
    const listTypes = (engName: string) => (["RULES_2014", "RULES_2024"] as const).map((ruleset) => findSpellDamageType({ engName, ruleset }, "Шкода"));
    expect(listTypes("Wrathful Smite")).toEqual(["PSYCHIC", "NECROTIC"]);
    expect(listTypes("Mordenkainen's Faithful Hound")).toEqual(["PIERCING", "FORCE"]);
    expect(listTypes("Hunter's Mark")).toEqual([null, "FORCE"]);
  });

  it("другий кидок має власний тип, а лікування й шкода собі — жодного", () => {
    expect(findSpellDamageType({ engName: "Ice Knife" }, "Влучання")).toBe("PIERCING");
    expect(findSpellDamageType({ engName: "Ice Knife" }, "Вибух")).toBe("COLD");
    expect(findSpellDamageType({ engName: "Conjure Celestial", ruleset: "RULES_2024" }, "Лікування")).toBeNull();
    expect(findSpellDamageType({ engName: "Enervation" }, "Шкода вам")).toBeNull();
  });
});
