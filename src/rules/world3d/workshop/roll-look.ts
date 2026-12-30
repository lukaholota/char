import { DEFAULT_APPEARANCE, type HeroRecipe } from "../appearance";
import { createDice } from "../edit/scatter";
import { CAT_BREED_NAMES, CAT_EARS, CAT_FACES, CAT_FLUFFS, CAT_PATTERNS } from "../heroes/cat-traits";
import { CAT_COATS, CAT_EYES, CAT_MARKINGS, isCat, wearBreed } from "../heroes/cats";
import { findSpecies, suggestHeroRecipe, type SheetLook } from "../heroes/recipe-from-sheet";
import { DRAGON_CRESTS, readSpecies, type HeroSpecies } from "../heroes/species";
import { copyCategory, type LookCategory } from "./look-categories";

const RACES: Record<HeroSpecies, string> = { human: "HUMAN", elf: "ELF", halfElf: "HALF_ELF", dwarf: "DWARF", gnome: "GNOME", halfling: "HALFLING", halfOrc: "HALF_ORC", tiefling: "TIEFLING", dragonborn: "DRAGONBORN", tabaxi: "TABAXI", minotaur: "MINOTAUR", leonin: "LEONIN", aarakocra: "AARAKOCRA", harengon: "HARENGON",
  drow: "DROW", eladrin: "ELADRIN", seaElf: "SEA_ELF", shadarKai: "SHADAR_KAI", astralElf: "ASTRAL_ELF", duergar: "DUERGAR", deepGnome: "DEEP_GNOME", kender: "KENDER", goliath: "GOLIATH", firbolg: "FIRBOLG", aasimar: "AASIMAR", kalashtar: "KALASHTAR",
  githyanki: "GITHYANKI", githzerai: "GITHZERAI", genasiAir: "GENASI_AIR", genasiEarth: "GENASI_EARTH", genasiFire: "GENASI_FIRE", genasiWater: "GENASI_WATER", triton: "TRITON", vedalken: "VEDALKEN", verdan: "VERDAN", changeling: "CHANGELING", yuanTi: "YUAN_TI", shifter: "SHIFTER", goblin: "GOBLIN", hobgoblin: "HOBGOBLIN", hexblood: "HEXBLOOD", fairy: "FAIRY", satyr: "SATYR", bugbear: "BUGBEAR", owlin: "OWLIN", kenku: "KENKU", locathah: "LOCATHAH", simicHybrid: "SIMIC_HYBRID", wingedTiefling: "TIEFLING_VARIANT_WINGED", tortle: "TORTLE", warforged: "WARFORGED", autognome: "AUTOGNOME", kobold: "KOBOLD", centaur: "CENTAUR_MPMM", plasmoid: "PLASMOID_SPELLJAMMER", thriKreen: "THRI_KREEN_SPELLJAMMER", lizardfolk: "LIZARDFOLK", grung: "GRUNG", hadozee: "HADOZEE", loxodon: "LOXODON", giff: "GIFF",
};
const CLASSES = ["BARD", "FIGHTER", "RANGER", "WIZARD", "ROGUE", "CLERIC", "BARBARIAN"] as const;
type HeroClass = (typeof CLASSES)[number];

/// Коди з RACES короткі: у рецепт потрапляє лише справжнє походження героя.
const rollFor = (species: HeroSpecies, className: string, seed: number, femininity: number, origin?: HeroRecipe["origin"]): HeroRecipe =>
  ({ ...(suggestHeroRecipe({ seed, race: RACES[species], ...origin, className, femininity }) ?? DEFAULT_APPEARANCE), origin });

/// Аркуш не знає статі: беремо чоловічу будову, доки людина не змінить її сама. Раса без анатомії починає з людини.
export function suggestStart(sheet: SheetLook | null, seed: number): HeroRecipe {
  return (sheet && suggestHeroRecipe(sheet)) ?? rollFor("human", sheet?.className ?? "FIGHTER", seed, 0);
}

/// Вид і стать лишаються: випадковим має бути вигляд, а не сам герой.
export function rollLook(now: HeroRecipe, locked: ReadonlySet<LookCategory>, seed: number): HeroRecipe {
  const { origin, body: { species, femininity } } = now;
  const own = origin && findSpecies(origin.race, origin.lineage) === species ? origin : undefined;
  const rolled = rollCrest({ ...rollFor(species, CLASSES[seed % CLASSES.length], seed, femininity, own), model: now.model }, seed);
  return [...locked].reduce((look, category) => copyCategory(look, now, category), rollCat(rolled, now, locked, seed));
}

function rollCrest(look: HeroRecipe, seed: number): HeroRecipe {
  if (!readSpecies(look.body.species).features.includes("dragon-head")) return look;
  return { ...look, crest: DRAGON_CRESTS[Math.floor(createDice(seed ^ 0xd7a)() * DRAGON_CRESTS.length)] };
}

/// Кожен другий табаксі з кубиків — домашня кішка; замкнена раса лишає свою, тож шерсть і очі беремо котячі.
function rollCat(look: HeroRecipe, now: HeroRecipe, locked: ReadonlySet<LookCategory>, seed: number): HeroRecipe {
  const isKept = locked.has("anatomy");
  if (!isCat(look.body.species) || (isKept && !now.cat)) return look;
  /// Свій потік: той самий seed уже витрачений на решту вигляду.
  const roll = createDice(seed ^ 0xca7);
  const pick = <Value>(values: readonly Value[]) => values[Math.floor(roll() * values.length)];
  const dress = (bred: HeroRecipe) => ({ ...bred, body: { ...bred.body, skin: pick(CAT_COATS), eyes: pick(CAT_EYES) } });
  if (isKept) return dress(look);
  if (roll() < 0.5) return look;
  const bred = wearBreed(look, pick(CAT_BREED_NAMES));
  if (roll() < 0.5) return bred;
  return dress({ ...bred, cat: { pattern: pick(CAT_PATTERNS), color: pick(CAT_MARKINGS), fluff: pick(CAT_FLUFFS), face: pick(CAT_FACES), ears: pick(CAT_EARS) } });
}

const ready = (name: string, species: HeroSpecies, className: HeroClass, femininity: number, seed: number) => ({ name, recipe: rollFor(species, className, seed, femininity) });
export const READY_LOOKS: readonly { name: string; recipe: HeroRecipe }[] = [
  { name: "Мандрівний бард", recipe: { ...DEFAULT_APPEARANCE, model: "bard" } },
  ready("Людина-лицарка", "human", "FIGHTER", 1, 4), ready("Ельфійка-слідопитка", "elf", "RANGER", 1, 8), ready("Дворф-воїн", "dwarf", "FIGHTER", 0, 11),
  ready("Тифлінг-чарівниця", "tiefling", "WIZARD", 1, 3), ready("Напіворк-варвар", "halfOrc", "BARBARIAN", 0, 6), ready("Драконороджений жрець", "dragonborn", "CLERIC", 0, 9), ready("Напіврослик-пройдисвіт", "halfling", "ROGUE", 0, 5),
];
