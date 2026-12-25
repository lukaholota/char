import { DEFAULT_APPEARANCE, type HeroRecipe } from "../appearance";
import { suggestHeroRecipe, type SheetLook } from "../heroes/recipe-from-sheet";
import type { HeroSpecies } from "../heroes/species";
import { copyCategory, type LookCategory } from "./look-categories";

const RACES: Record<HeroSpecies, string> = { human: "HUMAN", elf: "ELF", halfElf: "HALF_ELF", dwarf: "DWARF", gnome: "GNOME", halfling: "HALFLING", halfOrc: "HALF_ORC", tiefling: "TIEFLING", dragonborn: "DRAGONBORN" };
const CLASSES = ["BARD", "FIGHTER", "RANGER", "WIZARD", "ROGUE", "CLERIC", "BARBARIAN"] as const;
type HeroClass = (typeof CLASSES)[number];

const rollFor = (species: HeroSpecies, className: string, seed: number, femininity: number) => suggestHeroRecipe({ seed, race: RACES[species], className, femininity }) ?? DEFAULT_APPEARANCE;

/// Аркуш не знає статі: беремо чоловічу будову, доки людина не змінить її сама. Раса без анатомії починає з людини.
export function suggestStart(sheet: SheetLook | null, seed: number): HeroRecipe {
  return (sheet && suggestHeroRecipe(sheet)) ?? rollFor("human", sheet?.className ?? "FIGHTER", seed, 0);
}

/// Вид і стать лишаються: випадковим має бути вигляд, а не сам герой.
export function rollLook(now: HeroRecipe, locked: ReadonlySet<LookCategory>, seed: number): HeroRecipe {
  const rolled = { ...rollFor(now.body.species, CLASSES[seed % CLASSES.length], seed, now.body.femininity), model: now.model };
  return [...locked].reduce((look, category) => copyCategory(look, now, category), rolled);
}

const ready = (name: string, species: HeroSpecies, className: HeroClass, femininity: number, seed: number) => ({ name, recipe: rollFor(species, className, seed, femininity) });
export const READY_LOOKS: readonly { name: string; recipe: HeroRecipe }[] = [
  { name: "Мандрівний бард", recipe: { ...DEFAULT_APPEARANCE, model: "bard" } },
  ready("Людина-лицарка", "human", "FIGHTER", 1, 4), ready("Ельфійка-слідопитка", "elf", "RANGER", 1, 8), ready("Дварф-воїн", "dwarf", "FIGHTER", 0, 11),
  ready("Тифлінг-чарівниця", "tiefling", "WIZARD", 1, 3), ready("Напіворк-варвар", "halfOrc", "BARBARIAN", 0, 6), ready("Драконороджений жрець", "dragonborn", "CLERIC", 0, 9), ready("Напіврослик-пройдисвіт", "halfling", "ROGUE", 0, 5),
];
