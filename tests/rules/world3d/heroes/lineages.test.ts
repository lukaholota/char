import { describe, expect, it } from "vitest";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";
import { listOriginColors, readOrigin } from "@/rules/world3d/heroes/lineages";
import { suggestHeroRecipe } from "@/rules/world3d/heroes/recipe-from-sheet";
import { readSpecies } from "@/rules/world3d/heroes/species";
import { changeSpecies } from "@/rules/world3d/workshop/look-categories";

const suggest = (race: string, lineage: string | null, seed = 3) => suggestHeroRecipe({ seed, race, lineage, className: "FIGHTER_2014" })!;

describe("підраса з аркуша", () => {
  it("дроу дістає шкіру, волосся й очі дроу, а не звичайного ельфа", () => {
    for (const [race, lineage] of [["ELF_2014", "ELF_DARK_DROW_2014"], ["ELF_2024", "DROW"]] as const) for (let seed = 1; seed < 20; seed += 1) {
      const { body } = suggest(race, lineage, seed), drow = readSpecies("drow");
      expect(body.species).toBe("drow");
      expect([drow.skins.includes(body.skin), drow.hairs.includes(body.hair), drow.eyes.includes(body.eyes)]).toEqual([true, true, true]);
      expect(readSpecies("elf").skins).not.toContain(body.skin);
    }
  });
  it("родовід дракона задає колір луски", () => {
    expect(readOrigin("dragonborn", { race: "DRAGONBORN_2014", lineage: "RED" }).skins).toContain(suggest("DRAGONBORN_2014", "RED").body.skin);
    expect(readOrigin("dragonborn", { race: "DRAGONBORN_2014", lineage: "RED" }).skins).not.toContain(suggest("DRAGONBORN_2014", "BLUE").body.skin);
  });
  it("підраса без видимої різниці нічого не змінює, крім запису про походження", () => {
    for (const [race, lineage] of [["ELF_2014", "ELF_HIGH_2014"], ["DWARF_2014", "DWARF_HILL_2014"], ["HUMAN_2014", "HUMAN_VARIANT"]] as const) {
      expect(readOrigin(suggest(race, lineage).body.species, { race, lineage })).toBe(readSpecies(suggest(race, null).body.species));
      expect({ ...suggest(race, lineage), origin: null }).toEqual({ ...suggest(race, null), origin: null });
    }
  });
});

describe("зміна підраси в майстерні", () => {
  const elf = suggest("ELF_2014", null);
  it("міняє барви тіла, а вибраний вручну колір лишає", () => {
    const origin = { race: "ELF_2014", lineage: "ELF_DARK_DROW_2014" }, painted = { ...elf, body: { ...elf.body, eyes: "#123456" } };
    const drow = changeSpecies(painted, "drow", origin);
    expect(drow.origin).toEqual(origin);
    expect(readSpecies("drow").skins).toContain(drow.body.skin);
    expect(drow.body.eyes).toBe("#123456");
  });
  it("барви підраси йдуть перші, решта виду лишається доступною", () => {
    const wood = { ...elf, origin: { race: "ELF_2014", lineage: "ELF_WOOD_2014" } }, colors = listOriginColors(wood, "skins");
    expect(colors[0]).toBe(readOrigin("elf", wood.origin).skins[0]);
    expect(readSpecies("elf").skins.every((color) => colors.includes(color))).toBe(true);
    expect(new Set(colors).size).toBe(colors.length);
  });
});

it("збережений рецепт без походження читається без змін, а зіпсоване походження відкидається", () => {
  const { origin: _origin, ...old } = suggest("ELF_2014", null);
  expect(parseHeroAppearance(old)).toEqual(old);
  expect(parseHeroAppearance({ ...old, origin: { race: "<b>", lineage: null } })?.origin).toBeUndefined();
});
