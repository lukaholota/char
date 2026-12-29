import { DEFAULT_APPEARANCE, HERO_RIG, type HeroRecipe } from "../appearance";
import { findOwnHead, readFaceYears, readLimit, type HeadBase } from "./head-bases";
import type { HeroItem } from "./items";
import { readOrigin } from "./lineages";
import { readSpecies, type FaceSlider, type HeroFace, type HeroSpecies } from "./species";
import { BEARDS, OUTFITS, type Beard, type Hairstyle, type Outfit } from "./wardrobe";

/// Те, що аркуш уже знає про героя; назви — коди довідників (DWARF_2014, FIGHTER_2024, CHAIN_MAIL, «Longsword»).
export type SheetLook = {
  /// Однаковий seed дає однаковий вигляд: беремо номер персонажа.
  seed: number;
  race: string;
  /// Підраса, варіант раси чи родовід: код довідника або назва кольору дракона.
  lineage?: string | null;
  className: string;
  armor?: string | null;
  weapons?: readonly string[];
  hasShield?: boolean;
  /// В аркуші статі немає: без явного вибору будова чоловіча.
  femininity?: number;
};

/// null — для цього виду ще немає анатомії (кентавр, кенку, автогном…), і герой лишається фігуркою з портретом.
export function suggestHeroRecipe(sheet: SheetLook): HeroRecipe | null {
  const species = findSpecies(sheet.race, sheet.lineage);
  if (!species) return null;
  const roll = createDice(sheet.seed);
  const facts = readOrigin(species, sheet);
  const outfit = findOutfit(sheet.className, sheet.armor ?? null);
  const femininity = sheet.femininity ?? 0;
  const skin = roll.pick(facts.skins.slice(0, facts.usual));
  const recipe: HeroRecipe = {
    version: 2, rig: HERO_RIG, model: "bard", styling: 2, origin: { race: sheet.race, lineage: sheet.lineage ?? null },
    body: {
      species, femininity, heightCm: Math.round(lerp(facts.heightCm.low, facts.heightCm.high, 0.32 + roll() * 0.36)),
      build: { ...facts.build, muscle: clampShare(facts.build.muscle + (STRONG.has(readName(sheet.className)) ? 0.12 : 0) + (roll() - 0.5) * 0.16), weight: clampShare(facts.build.weight + (roll() - 0.5) * 0.2), age: Math.min(facts.isAgeless ? AGELESS_AGE : 1, favorYouth(0.2 + roll() * 0.55)) },
      skin, hair: roll.pick(matchSkin(facts.hairs, skin)), eyes: roll.pick(matchSkin(facts.eyes, skin)), stubble: femininity > 0.5 || !facts.hasHair ? 0 : roll.pick(facts.stubbles ?? [0, 0.35, 0.75]),
    },
    morphs: { ...pickFriendly(facts.face), ...rollFace(roll, facts.face, findOwnHead(species) ?? "human") },
    parts: { ...OUTFITS[outfit].parts, ...(leavesNoCloak(facts.features) ? { cloak: null } : {}), hair: facts.hasHair ? rollHair(roll, species, femininity) : null, beard: rollBeard(roll, species, femininity) },
    dyes: { ...roll.pick(DYES[outfit]), ...(outfit === "barbarian" && facts.pelt ? { cloth: darken(skin, 0.74) } : {}) },
    slots: findSlots(sheet), pose: "rest", helmetVisible: CASTERS.has(outfit) || roll() < 0.3 || OPEN_FACED.has(outfit),
  };
  // Нові кидки додаємо лише в кінець: доданий раніше змінив би волосся й кольори вже знайомих героїв.
  const faces = listRolledFaces(recipe.body);
  const aged = { ...recipe, ...(facts.hasHair && suggestGreying(recipe.body.build.age)) };
  const faced = faces.length > 0 ? { ...aged, face: roll.pick(faces) } : aged;
  const [newest, known] = femininity > 0.5 ? (["wave", LONG] as const) : (["undercut", SHORT] as const);
  const cut = facts.hasHair && !facts.cuts && roll() < 1 / (known.length + 1) ? { ...faced, parts: { ...faced.parts, hair: newest } } : faced;
  return facts.marks ? { ...cut, marks: roll.pick(facts.marks) } : cut;
}

/// Новий герой привітний і не сонний; збережені вигляди мають власні повзунки.
const FRIENDLY = { smile: 0.22, eyes_big: 0.3 } as const;
/// Рису, що вже є в обличчі виду, вдруге не додаємо.
const pickFriendly = (face: Readonly<Record<string, number>>): HeroRecipe["morphs"] => Object.fromEntries(Object.entries(FRIENDLY).filter(([name]) => !(name in face)));

/// Близько тридцяти шести: у сорок сиві вже скроні й пасма в бороді, решта волосся наздоганяє до сімдесяти.
const GREYING_AGE = 0.42;
/// Сивина — підказка для старшого героя: у майстерні її можна прибрати.
export function suggestGreying(age: number): Pick<HeroRecipe, "greying"> {
  const later = (age - GREYING_AGE) / (1 - GREYING_AGE), share = (part: number) => Math.round(Math.min(1, part) * 100) / 100;
  return later > 0 ? { greying: { hair: share(0.85 * later ** 1.3), temples: share(2.4 * later), beard: share(1.6 * later) } } : {};
}

const HUMAN_FACES: Readonly<Record<"man" | "woman", readonly HeroFace[]>> = { man: ["plain", "bard", "warrior", "lean"], woman: ["plain", "lady", "maiden", "matron"] };
/// Обличчя з власними зморшками молодшому не випадає; у майстерні вибір вільний.
const OLDER_AGE = 0.6;
const AGELESS_AGE = 0.3;
/// Рівний кидок робив сивим кожного другого. Старших не чіпаємо: від їхнього віку залежить, яке обличчя випаде.
const favorYouth = (age: number) => (age < OLDER_AGE ? 0.2 + 0.4 * ((age - 0.2) / 0.4) ** 3 : age);
/// Виліплена голова й вид із власним обличчям лишаються при своєму.
export function listRolledFaces({ species, femininity, build }: HeroRecipe["body"]): readonly HeroFace[] {
  const sex = femininity > 0.5 ? "woman" : "man";
  const { hasHair, people } = readSpecies(species);
  const isHumanFaced = hasHair && !findOwnHead(species) && HUMAN_FACES[sex].includes(people[sex]);
  return isHumanFaced ? HUMAN_FACES[sex].filter((face) => build.age >= OLDER_AGE || readFaceYears(face) === 0) : [];
}

const DARK_SKIN = 0.4;
/// До темної шкіри сама випадає лише темна масть; у майстерні вибір лишається вільним.
function matchSkin(colors: readonly string[], skin: string): readonly string[] {
  const limit = readBrightness(skin);
  const darker = limit < DARK_SKIN ? colors.filter((color) => readBrightness(color) < limit * 0.8) : [];
  return darker.length > 0 ? darker : colors;
}
/// Варвар-звір майже роздягнений: сорочка й штани в барву шерсті, щоб голова не здавалася чужою.
const darken = (color: string, share: number) => `#${[1, 3, 5].map((at) => Math.round(parseInt(color.slice(at, at + 2), 16) * share).toString(16).padStart(2, "0")).join("")}`;
const readBrightness = (color: string) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, place) => sum + (weight * parseInt(color.slice(1 + place * 2, 3 + place * 2), 16)) / 255, 0);

/// Плащ лежав би просто на хвості чи крилах.
const leavesNoCloak = (features: readonly string[]) => features.some((feature) => /-(tail|wings|shell|steed)$/.test(feature));

const SPECIES_BY_RACE: readonly [RegExp, HeroSpecies][] = [
  [/^HALF_ELF|^KHORAVAR/, "halfElf"], [/DROW/, "drow"], [/DUERGAR/, "duergar"], [/DEEP_GNOME|GNOME_DEEP/, "deepGnome"], [/ELADRIN/, "eladrin"], [/SHADAR_KAI/, "shadarKai"], [/SEA_ELF|ELF_SEA/, "seaElf"], [/^ASTRAL_ELF/, "astralElf"], [/^KENDER/, "kender"],
  [/^GOLIATH/, "goliath"], [/^FIRBOLG/, "firbolg"], [/^AASIMAR/, "aasimar"], [/^KALASHTAR/, "kalashtar"], [/^GITHYANKI/, "githyanki"], [/^GITHZERAI/, "githzerai"], [/^GENASI_AIR/, "genasiAir"], [/^GENASI_EARTH/, "genasiEarth"], [/^GENASI_FIRE/, "genasiFire"], [/^GENASI_WATER/, "genasiWater"],
  [/^TRITON/, "triton"], [/^VEDALKEN/, "vedalken"], [/^VERDAN/, "verdan"], [/^CHANGELING/, "changeling"], [/^YUAN_TI/, "yuanTi"], [/^SHIFTER/, "shifter"], [/^GOBLIN/, "goblin"], [/^HOBGOBLIN/, "hobgoblin"], [/^HEXBLOOD/, "hexblood"],
  [/^FAIRY/, "fairy"], [/^SATYR/, "satyr"], [/^BUGBEAR/, "bugbear"], [/^OWLIN/, "owlin"], [/^KENKU/, "kenku"], [/^LOCATHAH/, "locathah"], [/^SIMIC_HYBRID/, "simicHybrid"], [/^TORTLE/, "tortle"], [/^WARFORGED/, "warforged"], [/^AUTOGNOME/, "autognome"], [/^KOBOLD/, "kobold"], [/^CENTAUR/, "centaur"], [/^PLASMOID/, "plasmoid"], [/^THRI_KREEN/, "thriKreen"], [/^LIZARDFOLK/, "lizardfolk"], [/^GRUNG/, "grung"], [/^HADOZEE/, "hadozee"], [/^LOXODON/, "loxodon"], [/^GIFF/, "giff"],
  [/^HALF_ORC|^ORC/, "halfOrc"], [/^HALFLING/, "halfling"], [/GNOME/, "gnome"], [/^DWARF/, "dwarf"], [/ELF/, "elf"], [/TIEFLING_VARIANT_WINGED|^WINGED_TIEFLING/, "wingedTiefling"], [/^TIEFLING/, "tiefling"], [/^DRAGONBORN/, "dragonborn"],
  [/^TABAXI/, "tabaxi"], [/^MINOTAUR/, "minotaur"], [/^LEONIN/, "leonin"], [/^AARAKOCRA/, "aarakocra"], [/^HARENGON/, "harengon"], [/^HUMAN|^CUSTOM_LINEAGE|^REBORN|^DHAMPIR/, "human"],
];
export function findSpecies(race: string, lineage?: string | null): HeroSpecies | null {
  const origin = `${race} ${lineage ?? ""}`;
  return SPECIES_BY_RACE.find(([name]) => name.test(origin))?.[1] ?? null;
}

const readName = (code: string) => code.replace(/_20(14|24)$/, "");
/// Ці троє й раніше не кидали на шолом: зайвий кидок змінив би обличчя знайомих героїв.
const CASTERS = new Set<Outfit>(["wizard", "sorcerer", "warlock"]);
/// Капелюх і окуляри на чолі обличчя не ховають і самі називають клас.
const OPEN_FACED = new Set<Outfit>(["bloodHunter", "apothecary", "artificer"]);
const STRONG = new Set(["BARBARIAN", "FIGHTER", "PALADIN"]);
const HEAVY = new Set(["PLATE", "HALF_PLATE", "SPLINT", "BREASTPLATE"]);
const OUTFIT_BY_CLASS: Partial<Record<string, Outfit>> = {
  APOTHECARY: "apothecary", ARTIFICER: "artificer", BARBARIAN: "barbarian", BLOOD_HUNTER: "bloodHunter", BARD: "bard", CLERIC: "cleric", DRUID: "druid", FIGHTER: "knight", MONK: "monk",
  PALADIN: "paladin", RANGER: "ranger", ROGUE: "rogue", SORCERER: "sorcerer", WARLOCK: "warlock", WIZARD: "wizard",
};

/// Одягнена броня важить більше за клас: жрець у латах виглядає латником. Паладин у латах лишається при накидці ордену.
export function findOutfit(className: string, armor: string | null): Outfit {
  const outfit = OUTFIT_BY_CLASS[readName(className)] ?? "ranger";
  return armor && HEAVY.has(armor) && outfit !== "paladin" ? "knight" : outfit;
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
    { leather: "#5d3c24", shirt: "#6e6a4e", cloth: "#3b3a2e", cloak: "#3a4032", lining: "#4a4a34", jacket: "#3a4032", trim: "#4f4630" }, { leather: "#3a2d28", shirt: "#5a5550", cloth: "#26262b", cloak: "#2b2a33", lining: "#5a2a2a" },
    { leather: "#6e4a2c", shirt: "#b3a27c", cloth: "#4a3d2c", cloak: "#4a3524", lining: "#6a5638" },
  ],
  rogue: [{ leather: "#46352b", shirt: "#6b6254", cloak: "#43454a", cloth: "#4a443d", jacket: "#46352b", lining: "#5a5148", trim: "#7d6446" }, { leather: "#54341f", shirt: "#3e4a4a", cloak: "#33402c", cloth: "#2c2a26" }, { leather: "#6a3a26", shirt: "#cdbf9f", cloak: "#4a2c2a", cloth: "#3a3430" }],
  wizard: [{ jacket: "#2d3a56", lining: "#7a6238", trim: "#8f7648" }, { jacket: "#4a2a52", lining: "#6a6f86", trim: "#b8b4a8" }, { jacket: "#2f4a3c", lining: "#8a6a34", trim: "#87714a" }, { jacket: "#5a2424", lining: "#4a3a34", trim: "#8f7648" }],
  cleric: [{ jacket: "#7a2a26", shirt: "#e0d6c0", trim: "#8f7648" }, { jacket: "#2c4668", shirt: "#dcd8cc", trim: "#b8b4a8" }, { jacket: "#8a6a2c", shirt: "#e4dcc6", trim: "#8f7648" }],
  monk: [{ shirt: "#a89c86", jacket: "#64331f", cloth: "#5f4a35", leather: "#4a3222" }, { shirt: "#a3967c", jacket: "#26395a", cloth: "#4b4d57", leather: "#3a2d28" }, { shirt: "#b87a32", jacket: "#5a2320", cloth: "#674230", leather: "#54341f" }],
  paladin: [{ shirt: "#d2c8b2", trim: "#8f7648", jacket: "#26395a", metal: "#8f949b" }, { shirt: "#d2c8b2", trim: "#8f7648", jacket: "#5a2320", metal: "#8f949b" }, { shirt: "#2f4a72", trim: "#8f7648", jacket: "#26262b", metal: "#8a8f96" }],
  sorcerer: [{ jacket: "#4b3945", fur: "#2b2a33", lining: "#2f2140", leather: "#3a2620", trim: "#86704a", cloth: "#2c2430" }, { jacket: "#6b3036", fur: "#33211f", lining: "#3a1a22", leather: "#33241e", trim: "#8f7648", cloth: "#2a2226" }, { jacket: "#2f4b54", fur: "#1d2a30", lining: "#1c2c3c", leather: "#3a2a22", trim: "#b8b4a8", cloth: "#25282e" }],
  warlock: [{ jacket: "#2a1f2b", cloak: "#211a24", lining: "#5a1f2a", fur: "#26232a", leather: "#4d3a2c", trim: "#6a2a35", cloth: "#1f1b20" }, { jacket: "#1f2622", cloak: "#1a211d", lining: "#2c4a36", fur: "#2c2a26", leather: "#493c2e", trim: "#4a6a48", cloth: "#1b1f1d" }, { jacket: "#22222c", cloak: "#1b1b26", lining: "#33285a", fur: "#2a2a33", leather: "#3d3644", trim: "#5a4a86", cloth: "#1c1c24" }],
  druid: [{ jacket: "#474a33", cloth: "#5a4a32", fur: "#745634", leather: "#3f352a", trim: "#7a6542" }, { jacket: "#5a4a2a", cloth: "#4a4030", fur: "#805238", leather: "#3b3029", trim: "#70643f" }, { jacket: "#2f4430", cloth: "#4a4a3a", fur: "#586136", leather: "#43362a", trim: "#656542" }],
  barbarian: [{ cloth: "#5a4a38", leather: "#5e3a22", fur: "#6a5138" }, { cloth: "#4d4035", leather: "#4a3222", fur: "#4a3f36" }, { cloth: "#6a3a2a", leather: "#54341f", fur: "#8a7a66" }],
  bloodHunter: [{ leather: "#29211e", cloak: "#560f13", cloth: "#262226", shirt: "#8f8069", lining: "#3a1113", trim: "#4a3626" }],
  apothecary: [{ leather: "#40291b", shirt: "#a08f70", cloth: "#4a4336", jacket: "#54326b", cloak: "#54326b", trim: "#7d5a38" }],
  artificer: [{ leather: "#5e3c22", shirt: "#3f4538", cloth: "#6d5a3c", jacket: "#3f4538", lining: "#4a3a2a", trim: "#a07a48" }],
};

/// Обличчя впізнаване, коли щелепа, ніс і погляд мають по одній сильній рисі, а решта спокійна.
const FACE_AREAS: readonly (readonly FaceSlider[])[] = [
  ["jaw_wide", "jaw_narrow", "chin_long", "cheeks_full", "cheekbones"], ["nose_long", "nose_wide", "nose_hook", "nose_up"], ["brow_heavy", "eyes_big", "eyes_tilt", "lips_full", "mouth_wide"],
];
const rollFace = (roll: Dice, face: Readonly<Record<string, number>>, head: HeadBase): HeroRecipe["morphs"] =>
  Object.fromEntries(FACE_AREAS.flatMap((area) => {
    const slider = roll.pick<FaceSlider | undefined>(area.filter((name) => !(name in face))), share = 45 + roll() * 50;
    return slider ? [[slider, Math.round(share * readLimit(head, slider)) / 100]] : [];
  }));

/// Друга «crop» стоїть на місці «Вінця»: лисину обирають лише в майстерні, а довжина списку тримає зачіски решти героїв.
const SHORT: readonly Hairstyle[] = ["mane", "crop", "quiff", "curls", "tail", "knot", "crest", "crop"];
const LONG: readonly Hairstyle[] = ["ringlets", "bob", "long", "tail", "knot", "braid", "curls"];
/// Зібране й дуже коротке здалеку читається чоловічою стрижкою: новій жінці випадає вдесятеро рідше. Кидок той самий один.
const RARE_FOR_WOMEN = new Set<Hairstyle>(["tail", "knot", "curls"]);
const LONG_ROLLS = LONG.flatMap((hair) => Array<Hairstyle>(RARE_FOR_WOMEN.has(hair) ? 1 : 10).fill(hair));
const rollHair = (roll: Dice, species: HeroSpecies, femininity: number): Hairstyle | null =>
  roll.pick(readSpecies(species).cuts?.[femininity > 0.5 ? "woman" : "man"] ?? (femininity > 0.5 ? LONG_ROLLS : SHORT));

function rollBeard(roll: Dice, species: HeroSpecies, femininity: number): Beard | null {
  const { hasHair, beards } = readSpecies(species);
  if (femininity > 0.5 || !hasHair || beards?.length === 0) return null;
  if (beards) return roll.pick(beards);
  const beard = roll() < 0.35 ? roll.pick(Object.keys(BEARDS) as Beard[]) : null;
  // Вуса решти борід перетинають ікла; кидок лишається, щоб знайомі герої не змінились.
  return species === "halfOrc" && beard ? "goatee" : beard;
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
