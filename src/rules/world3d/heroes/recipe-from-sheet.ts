import { DEFAULT_APPEARANCE, HERO_RIG, type HeroRecipe } from "../appearance";
import type { HeroItem } from "./items";
import { readSpecies, type FaceSlider, type HeroSpecies } from "./species";
import { BEARDS, OUTFITS, type Beard, type Hairstyle, type Outfit } from "./wardrobe";

/// Те, що аркуш уже знає про героя; назви — коди довідників (DWARF_2014, FIGHTER_2024, CHAIN_MAIL, «Longsword»).
export type SheetLook = {
  /// Однаковий seed дає однаковий вигляд: беремо номер персонажа.
  seed: number;
  race: string;
  className: string;
  armor?: string | null;
  weapons?: readonly string[];
  hasShield?: boolean;
  /// В аркуші статі немає: без явного вибору будова чоловіча.
  femininity?: number;
};

/// null — для цього виду ще немає анатомії (кентавр, кенку, автогном…), і герой лишається фігуркою з портретом.
export function suggestHeroRecipe(sheet: SheetLook): HeroRecipe | null {
  const species = findSpecies(sheet.race);
  if (!species) return null;
  const roll = createDice(sheet.seed);
  const facts = readSpecies(species);
  const outfit = findOutfit(sheet.className, sheet.armor ?? null);
  const femininity = sheet.femininity ?? 0;
  const skin = roll.pick(facts.skins);
  return {
    version: 2, rig: HERO_RIG, model: "bard",
    body: {
      species, femininity, heightCm: Math.round(lerp(facts.heightCm.low, facts.heightCm.high, 0.32 + roll() * 0.36)),
      build: { ...facts.build, muscle: clampShare(facts.build.muscle + (STRONG.has(readName(sheet.className)) ? 0.12 : 0) + (roll() - 0.5) * 0.16), weight: clampShare(facts.build.weight + (roll() - 0.5) * 0.2), age: 0.42 + roll() * 0.4 },
      skin, hair: roll.pick(matchSkin(facts.hairs, skin)), eyes: roll.pick(matchSkin(facts.eyes, skin)), stubble: femininity > 0.5 || !facts.hasHair ? 0 : roll.pick([0, 0.35, 0.75]),
    },
    morphs: rollFace(roll, facts.face),
    parts: { ...OUTFITS[outfit].parts, ...(hasTail(facts.features) ? { cloak: null } : {}), hair: facts.hasHair ? rollHair(roll, femininity) : null, beard: rollBeard(roll, species, femininity) },
    dyes: { ...roll.pick(DYES[outfit]) },
    slots: findSlots(sheet), pose: "rest", helmetVisible: outfit === "wizard" || roll() < 0.3,
  };
}

const DARK_SKIN = 0.4;
/// До темної шкіри сама випадає лише темна масть; у майстерні вибір лишається вільним.
function matchSkin(colors: readonly string[], skin: string): readonly string[] {
  const limit = readBrightness(skin);
  const darker = limit < DARK_SKIN ? colors.filter((color) => readBrightness(color) < limit * 0.8) : [];
  return darker.length > 0 ? darker : colors;
}
const readBrightness = (color: string) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, place) => sum + (weight * parseInt(color.slice(1 + place * 2, 3 + place * 2), 16)) / 255, 0);

/// Плащ лежав би просто на хвості.
const hasTail = (features: readonly string[]) => features.some((feature) => feature.endsWith("-tail"));

const SPECIES_BY_RACE: readonly [RegExp, HeroSpecies][] = [
  [/^HALF_ELF|^KHORAVAR/, "halfElf"], [/^HALF_ORC|^ORC/, "halfOrc"], [/^HALFLING|^KENDER/, "halfling"], [/GNOME/, "gnome"], [/^DWARF|^DUERGAR/, "dwarf"],
  [/ELF|^ELADRIN|^SHADAR_KAI/, "elf"], [/^TIEFLING/, "tiefling"], [/^DRAGONBORN/, "dragonborn"], [/^HUMAN|^KALASHTAR|^CUSTOM_LINEAGE|^REBORN|^DHAMPIR|^AASIMAR/, "human"],
];
export const findSpecies = (race: string): HeroSpecies | null => (/AUTOGNOME/.test(race) ? null : (SPECIES_BY_RACE.find(([name]) => name.test(race))?.[1] ?? null));

const readName = (code: string) => code.replace(/_20(14|24)$/, "");
const STRONG = new Set(["BARBARIAN", "FIGHTER", "PALADIN"]);
const HEAVY = new Set(["PLATE", "HALF_PLATE", "SPLINT", "BREASTPLATE"]);
const OUTFIT_BY_CLASS: Partial<Record<string, Outfit>> = {
  ARTIFICER: "rogue", BARBARIAN: "barbarian", BARD: "bard", CLERIC: "cleric", DRUID: "barbarian", FIGHTER: "knight", MONK: "rogue",
  PALADIN: "knight", RANGER: "ranger", ROGUE: "rogue", SORCERER: "wizard", WARLOCK: "wizard", WIZARD: "wizard",
};

/// Одягнена броня важить більше за клас: жрець у латах виглядає латником.
export function findOutfit(className: string, armor: string | null): Outfit {
  if (armor && HEAVY.has(armor)) return "knight";
  return OUTFIT_BY_CLASS[readName(className)] ?? "ranger";
}

const ITEM_BY_WEAPON: readonly [RegExp, HeroItem][] = [
  [/rapier/i, "rapier"], [/great ?sword|great ?axe|maul|great ?club/i, "greatsword"], [/crossbow/i, "crossbow"], [/bow/i, "bow"], [/dagger|dart|sickle/i, "dagger"], [/axe/i, "axe"],
  [/hammer/i, "hammer"], [/mace|flail|morning ?star|club/i, "mace"], [/staff/i, "staff"], [/spear|javelin|pike|halberd|glaive|lance|trident/i, "spear"], [/sword|scimitar/i, "sword"],
];
const ITEM_BY_CLASS: Partial<Record<string, HeroItem>> = { BARBARIAN: "axe", BARD: "rapier", CLERIC: "mace", DRUID: "staff", MONK: "staff", RANGER: "bow", ROGUE: "dagger", SORCERER: "staff", WARLOCK: "staff", WIZARD: "staff", ARTIFICER: "hammer" };
const TWO_HANDED = new Set<HeroItem>(["greatsword", "bow", "crossbow"]);

export const findItem = (weapon: string): HeroItem | null => ITEM_BY_WEAPON.find(([name]) => name.test(weapon))?.[1] ?? null;

export function findSlots({ className, weapons = [], hasShield = false }: SheetLook): HeroRecipe["slots"] {
  const owned = [...new Set(weapons.map(findItem).filter((item): item is HeroItem => item !== null))];
  const main = (hasShield ? owned.find((item) => !TWO_HANDED.has(item)) : owned[0]) ?? ITEM_BY_CLASS[readName(className)] ?? "sword";
  if (hasShield) return { main, off: "shield" };
  if (readName(className) === "BARD") return { main, off: "lute" };
  return { main, off: owned.find((item) => item !== main && !(TWO_HANDED.has(item) && TWO_HANDED.has(main)) && item !== "staff" && item !== "spear") ?? null };
}

const DYES: Record<Outfit, readonly HeroRecipe["dyes"][]> = {
  bard: [DEFAULT_APPEARANCE.dyes, { ...DEFAULT_APPEARANCE.dyes, jacket: "#6b2f26", cloak: "#2c3a24" }, { ...DEFAULT_APPEARANCE.dyes, jacket: "#3b3560", lining: "#8a8a92", cloak: "#3a3230" }],
  knight: [{ jacket: "#5a2320" }, { jacket: "#26395a" }, { jacket: "#2f4430" }, { jacket: "#4a3a22" }],
  ranger: [
    { leather: "#5d3c24", shirt: "#8b8468", cloth: "#3b3a2e", cloak: "#33402c", lining: "#4a4a34" }, { leather: "#3a2d28", shirt: "#5a5550", cloth: "#26262b", cloak: "#2b2a33", lining: "#5a2a2a" },
    { leather: "#6e4a2c", shirt: "#b3a27c", cloth: "#4a3d2c", cloak: "#4a3524", lining: "#6a5638" },
  ],
  rogue: [{ leather: "#3a2d28", shirt: "#6a5f56", cloth: "#26262b" }, { leather: "#54341f", shirt: "#3e4a4a", cloth: "#2c2a26" }, { leather: "#6a3a26", shirt: "#cdbf9f", cloth: "#3a3430" }],
  wizard: [{ jacket: "#273a63", lining: "#8a6a34", trim: "#c69547" }, { jacket: "#4a2a52", lining: "#6a6f86", trim: "#b8b4a8" }, { jacket: "#2f4a3c", lining: "#8a6a34", trim: "#b98a48" }, { jacket: "#5a2424", lining: "#4a3a34", trim: "#c69547" }],
  cleric: [{ jacket: "#7a2a26", shirt: "#e0d6c0", trim: "#c69547" }, { jacket: "#2c4668", shirt: "#dcd8cc", trim: "#b8b4a8" }, { jacket: "#8a6a2c", shirt: "#e4dcc6", trim: "#c69547" }],
  barbarian: [{ cloth: "#5a4a38", leather: "#5e3a22", fur: "#6a5138" }, { cloth: "#47503c", leather: "#4a3222", fur: "#4a3f36" }, { cloth: "#6a3a2a", leather: "#54341f", fur: "#8a7a66" }],
};

/// Обличчя впізнаване, коли щелепа, ніс і погляд мають по одній сильній рисі, а решта спокійна.
const FACE_AREAS: readonly (readonly FaceSlider[])[] = [
  ["jaw_wide", "jaw_narrow", "chin_long", "cheeks_full", "cheekbones"], ["nose_long", "nose_wide", "nose_hook", "nose_up"], ["brow_heavy", "eyes_big", "eyes_tilt", "lips_full", "mouth_wide"],
];
const rollFace = (roll: Dice, face: Readonly<Record<string, number>>): HeroRecipe["morphs"] =>
  Object.fromEntries(FACE_AREAS.map((area) => [roll.pick(area.filter((name) => !(name in face))), 0.45 + Math.round(roll() * 50) / 100]));

const SHORT: readonly Hairstyle[] = ["mane", "crop", "quiff", "curls", "tail", "knot", "crest", "ring"];
const LONG: readonly Hairstyle[] = ["ringlets", "bob", "long", "tail", "knot", "braid", "curls"];
const rollHair = (roll: Dice, femininity: number) => roll.pick(femininity > 0.5 ? LONG : SHORT);

function rollBeard(roll: Dice, species: HeroSpecies, femininity: number): Beard | null {
  if (femininity > 0.5 || !readSpecies(species).hasHair || species === "elf" || species === "halfling") return null;
  if (species === "dwarf") return roll.pick(["full", "long", "braids"]);
  return roll() < 0.35 ? roll.pick(Object.keys(BEARDS) as Beard[]) : null;
}

const lerp = (low: number, high: number, share: number) => low + (high - low) * share;
const clampShare = (value: number) => Math.min(1, Math.max(0, value));

type Dice = (() => number) & { pick: <Value>(values: readonly Value[]) => Value };
/// mulberry32: той самий герой завжди дістає той самий вигляд.
function createDice(seed: number): Dice {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  return Object.assign(next, { pick: <Value,>(values: readonly Value[]) => values[Math.floor(next() * values.length)] });
}
