import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listWear, parseHeroAppearance } from "@/rules/world3d/appearance";
import { HERO_ITEMS } from "@/rules/world3d/heroes/items";
import { findItem, findOutfit, findSlots, findSpecies, suggestHeroRecipe } from "@/rules/world3d/heroes/recipe-from-sheet";
import { HERO_SPECIES, listSpecies } from "@/rules/world3d/heroes/species";
import { BEARDS, HAIRSTYLES, OUTFITS, WARDROBE, readPart, WEAR_SLOTS } from "@/rules/world3d/heroes/wardrobe";

const RACES = ["HUMAN_2014", "ELF_2024", "HALF_ELF_2014", "DWARF_2014", "GNOME_2014", "HALFLING_2014", "HALF_ORC_2014", "TIEFLING_2014", "DRAGONBORN_2014"];
const CLASSES = ["BARBARIAN", "BARD", "CLERIC", "DRUID", "FIGHTER", "MONK", "PALADIN", "RANGER", "ROGUE", "SORCERER", "WARLOCK", "WIZARD", "ARTIFICER"];
const isShipped = (file: string) => existsSync(`public/world3d/figures/${file}.bin`);

describe("вигляд героя з даних аркуша", () => {
  it("для кожного виду й класу виходить справний одягнений рецепт", () => {
    for (const [at, race] of RACES.entries())
      for (const [seed, name] of CLASSES.entries()) {
        const made = suggestHeroRecipe({ seed: at * 100 + seed, race, className: `${name}_2014`, femininity: seed % 2, hasShield: seed % 3 === 0 });
        expect(made && parseHeroAppearance(made), `${race} ${name}`).toEqual(made);
      }
  });

  it("той самий персонаж завжди однаковий, а різні різняться", () => {
    const make = (seed: number) => suggestHeroRecipe({ seed, race: "HUMAN_2014", className: "FIGHTER_2014" });
    expect(make(7)).toEqual(make(7));
    expect(new Set(Array.from({ length: 12 }, (_, seed) => JSON.stringify(make(seed)))).size).toBe(12);
  });

  it("до темної шкіри випадає темна масть, а обличчя має рису щелепи, носа й погляду", () => {
    const people = Array.from({ length: 60 }, (_, seed) => suggestHeroRecipe({ seed, race: "HUMAN_2014", className: "FIGHTER_2014" })!);
    const dark = people.filter(({ body }) => body.skin === "#4c3629");
    expect(dark.length).toBeGreaterThan(0);
    for (const { body } of dark) expect(["#2a1d17", "#3a2a1c"]).toEqual([body.hair, body.eyes]);
    for (const { morphs } of people) expect(Object.keys(morphs)).toHaveLength(3);
  });

  it("вид без анатомії лишається фігуркою", () => {
    expect(suggestHeroRecipe({ seed: 1, race: "CENTAUR_2014", className: "FIGHTER_2014" })).toBeNull();
    expect(findSpecies("AUTOGNOME")).toBeNull();
    expect(findSpecies("SEA_ELF_2014")).toBe("elf");
  });

  it("одягнена броня важить більше за клас", () => {
    expect(findOutfit("CLERIC_2014", "PLATE")).toBe("knight");
    expect(findOutfit("FIGHTER_2024", null)).toBe("knight");
    expect(findOutfit("WIZARD_2014", "LEATHER")).toBe("wizard");
    expect(findOutfit("NOBODY", null)).toBe("ranger");
  });

  it("бере в руки те, що є в аркуші, а щит лишає вільну руку", () => {
    expect(findSlots({ seed: 1, race: "", className: "FIGHTER_2014", weapons: ["Longbow", "Longsword"], hasShield: true })).toEqual({ main: "sword", off: "shield" });
    expect(findSlots({ seed: 1, race: "", className: "ROGUE_2014", weapons: ["Shortsword", "Dagger"] })).toEqual({ main: "sword", off: "dagger" });
    expect(findSlots({ seed: 1, race: "", className: "BARD_2014" })).toEqual({ main: "rapier", off: "lute" });
    expect(findSlots({ seed: 1, race: "", className: "NOBODY" })).toEqual({ main: "sword", off: null });
    expect(findItem("Net")).toBeNull();
  });
});

describe("рецепт посилається лише на готове", () => {
  it("кожна частина, зачіска, борода й риса виду має файли всіх рівнів", () => {
    const parts = [...Object.keys(WARDROBE), ...listSpecies().flatMap((species) => HERO_SPECIES[species].features)];
    const strands = [...Object.keys(HAIRSTYLES).map((name) => `hair-${name}`), ...Object.keys(BEARDS).map((name) => `beard-${name}`)];
    const files = [...[...parts.map((part) => `wear/${part}`), ...HERO_ITEMS.map((item) => `props/${item}`)].flatMap((name) => [0, 1, 2, 3].map((level) => `${name}-${level}`)), ...strands.flatMap((name) => [`strands/${name}`, `strands/${name}-light`])];
    expect(files.filter((file) => !isShipped(file))).toEqual([]);
  });

  it("частина комплекту стоїть у своєму слоті", () => {
    for (const { parts } of Object.values(OUTFITS)) for (const slot of WEAR_SLOTS) if (parts[slot]) expect(readPart(parts[slot]).slot).toBe(slot);
  });

  it("хвостатий герой без плаща, а без шолома видно обличчя", () => {
    const made = suggestHeroRecipe({ seed: 3, race: "TIEFLING_2014", className: "BARD_2014" });
    expect(made?.parts.cloak).toBeNull();
    const seen = Array.from({ length: 30 }, (_, seed) => suggestHeroRecipe({ seed, race: "HUMAN_2014", className: "FIGHTER_2014" })?.helmetVisible);
    expect(seen.filter(Boolean).length).toBeLessThan(18);
  });
});
