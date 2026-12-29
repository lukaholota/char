import { describe, expect, it } from "vitest";
import { armorTranslations, weaponTranslations } from "@/lib/refs/translation";
import { findLootShape, findOwnShape, isRealItem, LOOT_SHAPES, type LootShape, type LootSource } from "@/rules/world3d/loot-shapes";

const WEAPONS: Partial<Record<LootShape | "none", string>> = {
  mace: "CLUB MACE FLAIL MORNINGSTAR", dagger: "DAGGER SICKLE DART", greatclub: "GREATCLUB", axe: "HANDAXE BATTLEAXE", greataxe: "GREATAXE",
  spear: "JAVELIN SPEAR GLAIVE HALBERD LANCE PIKE TRIDENT", hammer: "LIGHT_HAMMER WAR_PICK WARHAMMER", maul: "MAUL", staff: "QUARTERSTAFF",
  crossbow: "LIGHT_CROSSBOW HAND_CROSSBOW HEAVY_CROSSBOW", bow: "SHORTBOW LONGBOW", greatsword: "GREATSWORD", sword: "LONGSWORD SCIMITAR SHORTSWORD", rapier: "RAPIER", rope: "WHIP",
};
const ARMORS: Partial<Record<LootShape, string>> = {
  leather: "PADDED LEATHER STUDDED_LEATHER", hide: "HIDE", plate: "CHAIN_SHIRT SCALE_MAIL BREASTPLATE HALF_PLATE RING_MAIL CHAIN_MAIL SPLINT PLATE", shield: "SHIELD",
};
const readTable = (table: Partial<Record<string, string>>) => Object.fromEntries(Object.entries(table).flatMap(([shape, names]) => names!.split(" ").map((name) => [name, shape])));
const listShapes = (kind: "weapon" | "armor", names: string[]) => Object.fromEntries(names.filter(isRealItem).flatMap((name) => {
  const shape = findOwnShape({ kind, name });
  return shape ? [[name, shape]] : [];
}));
const magic = (type: string, name: string, base?: string): LootSource => ({ kind: "magic", type, name, base });

describe("форма речі на землі", () => {
  it("кожна зброя й обладунок довідника мають свою форму, а рушниці, праща, сітка й духова трубка — торбину", () => {
    expect(listShapes("weapon", Object.keys(weaponTranslations))).toEqual(readTable(WEAPONS));
    expect(listShapes("armor", Object.keys(armorTranslations))).toEqual(readTable(ARMORS));
  });

  it("магічна річ бере форму з роду, основи й назви", () => {
    const EXPECTED: [string, string, LootShape | null, string?][] = [
      ["WEAPON", "Vorpal Sword", "sword"], ["WEAPON", "Dwarven Thrower", "hammer"], ["WEAPON", "Vicious Weapon", "greataxe", "GREATAXE"], ["WEAPON", "Hell Hound Weapon", "sword"],
      ["ARMOR", "Animated Shield", "shield"], ["ARMOR", "Armor of Resistance", "leather", "STUDDED_LEATHER"], ["STAFF", "Staff of Fire", "staff"], ["WAND", "Wand of Web", "wand"], ["ROD", "Rod of Rulership", "wand"],
      ["POTION", "Potion of Healing", "potion"], ["SCROLL", "Spell Scroll", "scroll"], ["RING", "Ring of Warmth", "ring"],
      ["WONDROUS", "Bag of Holding", "bag"], ["WONDROUS", "Carpet of Flying", "carpet"], ["WONDROUS", "Crystal Ball", "orb"], ["WONDROUS", "Pearl of Power", "gem"], ["WONDROUS", "Boots of Speed", "boots"],
      ["WONDROUS", "Tome of Clear Thought", "book"], ["WONDROUS", "Belt of Dwarvenkind", null], ["WONDROUS", "Deck of Many Things", null],
    ];
    expect(EXPECTED.map(([type, name, , base]) => [name, findOwnShape(magic(type, name, base))])).toEqual(EXPECTED.map(([, name, shape]) => [name, shape]));
  });

  it("річ невідомого роду лягає торбиною, а не падає", () => {
    expect(findOwnShape({ kind: "magic", name: "" })).toBeNull();
    expect(findLootShape(magic("NEW_KIND", "Щось"), { look: "bundle", isUnidentified: false }, false)).toBe("bag");
  });

  it("невпізнане гравець бачить торбиною, хоч який вигляд обрав майстер; майстер бачить справжнє", () => {
    const sword = magic("WEAPON", "Sword of Vengeance", "LONGSWORD");
    for (const look of ["weapon", "bundle", "jewel"] as const) {
      expect(findLootShape(sword, { look, isUnidentified: true }, false)).toBe("bag");
      expect(findLootShape(sword, { look, isUnidentified: true }, true)).toBe("sword");
    }
  });

  it("вигляд, який майстер змінив, сильніший за справжню форму впізнаної речі", () => {
    const axe: LootSource = { kind: "weapon", name: "GREATAXE" };
    expect(findLootShape(axe, { look: "weapon", isUnidentified: false }, false)).toBe("greataxe");
    expect(findLootShape(axe, { look: "bundle", isUnidentified: false }, false)).toBe("bag");
    expect(findLootShape(axe, { look: "scroll", isUnidentified: false }, true)).toBe("scroll");
  });

  it("із пошуку випадають лише рядки, що речами не є", () => {
    const hidden = [...Object.keys(weaponTranslations), ...Object.keys(armorTranslations)].filter((name) => !isRealItem(name));
    expect(new Set(hidden).size).toBe(9);
    expect(hidden.every((name) => /^(UNARMED|UNARMORED|NATURAL|DRACONIC|HOMEBREW)/.test(name))).toBe(true);
    expect(new Set(LOOT_SHAPES).size).toBe(LOOT_SHAPES.length);
  });
});
