import { HERO_DYES, type HeroDye, type HeroRecipe } from "../appearance";
import { suggestGreying } from "../heroes/recipe-from-sheet";
import { readOrigin, type HeroOrigin } from "../heroes/lineages";
import { FACE_SLIDERS, readSpecies, type FaceSlider, type HeroSpecies, type SpeciesFacts } from "../heroes/species";
import { WEAR_SLOTS, type WearSlot } from "../heroes/wardrobe";

/// Кожне поле рецепта належить рівно одній категорії: скидання, замки й порівняння ходять тим самим переліком.
export const LOOK_CATEGORIES = { anatomy: "Раса", figure: "Тіло", head: "Обличчя", skin: "Шкіра", hair: "Волосся", wear: "Одяг", manner: "Поза" } as const;
export type LookCategory = keyof typeof LOOK_CATEGORIES;
export const listLookCategories = () => Object.keys(LOOK_CATEGORIES) as LookCategory[];

const isHeadSlider = (name: FaceSlider) => name !== "old";
export const FACE_GROUPS: readonly { title: string; sliders: readonly FaceSlider[] }[] = [
  { title: "Щелепа й вилиці", sliders: ["jaw_wide", "chin_long", "cheeks_full", "cheekbones"] },
  { title: "Ніс", sliders: ["nose_long", "nose_wide", "nose_hook"] },
  { title: "Очі й брови", sliders: ["eyes_big", "eyes_tilt", "brow_heavy"] },
  { title: "Рот", sliders: ["lips_full", "mouth_wide", "smile"] },
  { title: "Вуха", sliders: ["ears_big", "ears_long", "ears_round"] },
];

const SLIDERS = Object.keys(FACE_SLIDERS) as FaceSlider[];
const pickMorphs = (morphs: HeroRecipe["morphs"], isWanted: (name: FaceSlider) => boolean) => Object.fromEntries(SLIDERS.filter((name) => isWanted(name) && morphs[name] !== undefined).map((name) => [name, morphs[name]]));
const swapMorphs = (to: HeroRecipe, from: HeroRecipe, isTaken: (name: FaceSlider) => boolean) => ({ ...pickMorphs(to.morphs, (name) => !isTaken(name)), ...pickMorphs(from.morphs, isTaken) });
const pickWear = (parts: HeroRecipe["parts"]) => Object.fromEntries(WEAR_SLOTS.map((slot) => [slot, parts[slot]])) as Pick<HeroRecipe["parts"], WearSlot>;

const COPIERS: Record<LookCategory, (to: HeroRecipe, from: HeroRecipe) => HeroRecipe> = {
  anatomy: (to, from) => ({ ...to, origin: from.origin, head: from.head, horns: from.horns, crest: from.crest, cat: from.cat, body: { ...to.body, species: from.body.species } }),
  figure: (to, from) => ({ ...to, body: { ...to.body, femininity: from.body.femininity, heightCm: from.body.heightCm, build: from.body.build }, aging: from.aging, morphs: swapMorphs(to, from, (name) => name === "old") }),
  head: (to, from) => ({ ...to, face: from.face, styling: from.styling, otherEye: from.otherEye, body: { ...to.body, eyes: from.body.eyes }, morphs: swapMorphs(to, from, isHeadSlider) }),
  skin: (to, from) => ({ ...to, marks: from.marks, body: { ...to.body, skin: from.body.skin } }),
  hair: (to, from) => ({ ...to, greying: from.greying, hairAccent: from.hairAccent, body: { ...to.body, hair: from.body.hair, stubble: from.body.stubble }, parts: { ...to.parts, hair: from.parts.hair, beard: from.parts.beard } }),
  wear: (to, from) => ({ ...to, parts: { ...to.parts, ...pickWear(from.parts) }, dyes: from.dyes, helmetVisible: from.helmetVisible }),
  manner: (to, from) => ({ ...to, slots: from.slots, pose: from.pose }),
};
export const copyCategory = (to: HeroRecipe, from: HeroRecipe, category: LookCategory) => COPIERS[category](to, from);

export const isSameLook = (one: HeroRecipe, other: HeroRecipe) => writeInOrder(one) === writeInOrder(other);
export const hasCategoryChanged = (now: HeroRecipe, base: HeroRecipe, category: LookCategory) => !isSameLook(now, copyCategory(now, base, category));
/// База повертає JSONB з іншим порядком ключів, тож просте порівняння рядків бачило б зміни там, де їх немає.
const writeInOrder = (value: unknown): string => JSON.stringify(value, (_, part: unknown) => (typeof part === "object" && part !== null && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([one], [other]) => (one < other ? -1 : 1))) : part));

/// Окремо підібрані зморшки поступаються віку: інакше обличчя не йшло б за повзунком. Сивина йде за віком, доки її не змінили вручну.
export const setAge = (recipe: HeroRecipe, age: number): HeroRecipe => ({
  ...recipe,
  ...(!recipe.styling && { aging: 2 as const }),
  greying: isGreyByAge(recipe) ? suggestGreying(age).greying : recipe.greying,
  body: { ...recipe.body, build: { ...recipe.body.build, age } },
  morphs: pickMorphs(recipe.morphs, (name) => name !== "old"),
});

/// До цього віку сивини або ще немає, або вона ледь помітна: порожнє поле — не відмова гравця від неї.
const LATEST_FIRST_GREY = 0.68;
const isGreyByAge = ({ body, greying }: HeroRecipe) => readSpecies(body.species).hasHair && (writeInOrder(greying) === writeInOrder(suggestGreying(body.build.age).greying) || (!greying && body.build.age <= LATEST_FIRST_GREY));

/// Скільки людині років на вигляд: середина шкали — сорок.
export const readAgeYears = (age: number) => Math.round(age <= 0.5 ? 18 + 44 * age : 40 + 60 * (age - 0.5));

/// Зріст переходить пропорційно, стандартні кольори — на відповідні кольори нового виду; усе підібране вручну лишається, крім людського тону на лусці, хутрі чи металі й навпаки.
export function changeSpecies(recipe: HeroRecipe, species: HeroSpecies, origin?: HeroOrigin): HeroRecipe {
  const [old, next] = [readOrigin(recipe.body.species, recipe.origin), readOrigin(species, origin)];
  const share = (recipe.body.heightCm - old.heightCm.low) / (old.heightCm.high - old.heightCm.low);
  const keepsSkin = species === recipe.body.species || (hasHumanSkin(old) && hasHumanSkin(next)) || old.skins.includes(recipe.body.skin);
  const swapColor = (color: string, from: readonly string[], to: readonly string[]) => (from.includes(color) && !to.includes(color) ? to[from.indexOf(color) % to.length] : color);
  return {
    ...recipe, origin, head: species === recipe.body.species ? recipe.head : undefined, marks: hasOwnMarks(recipe, old) ? next.marks?.[0] : recipe.marks,
    body: {
      ...recipe.body, species,
      heightCm: Math.round(next.heightCm.low + (next.heightCm.high - next.heightCm.low) * Math.min(1, Math.max(0, share))),
      skin: keepsSkin ? swapColor(recipe.body.skin, old.skins, next.skins) : next.skins[0], hair: swapColor(recipe.body.hair, old.hairs, next.hairs), eyes: swapColor(recipe.body.eyes, old.eyes, next.eyes),
    },
  };
}

const HUMAN_TONE_GAP = 25;
const readChannels = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
const measureGap = (one: string, other: string) => Math.hypot(...readChannels(one).map((channel, index) => channel - readChannels(other)[index]));
const hasHumanSkin = ({ metal, pelt, features, skins }: SpeciesFacts) =>
  !metal && !pelt && !features.some((feature) => feature.endsWith("-head")) && skins.some((skin) => readSpecies("human").skins.some((human) => measureGap(skin, human) <= HUMAN_TONE_GAP));

/// Розпис голіафа приходить і йде разом із расою; те, що додала людина, лишається.
const hasOwnMarks = ({ marks }: HeroRecipe, { marks: typical }: SpeciesFacts) => !marks || Boolean(typical?.some((each) => writeInOrder(each) === writeInOrder(marks)));

/// Які барви видно на вдягненому: решту повзунків кольору показувати марно.
const DYES_BY_PART: Record<string, readonly HeroDye[]> = {
  bard: ["jacket", "lining", "leather", "trim", "shirt", "cloth"], knight: ["metal", "jacket", "leather"], ranger: ["leather", "shirt", "cloth", "lining"],
  wizard: ["jacket", "lining", "trim", "cloth"], cleric: ["jacket", "shirt", "trim", "leather"], barbarian: ["cloth", "leather", "fur"],
  sorcerer: ["jacket", "fur", "lining", "leather", "trim", "cloth"], warlock: ["jacket", "lining", "fur", "leather", "trim", "cloth"], druid: ["jacket", "cloth", "fur", "leather", "trim"],
  monk: ["shirt", "jacket", "cloth", "leather"], paladin: ["shirt", "trim", "metal", "jacket", "leather"],
  hunter: ["leather", "cloak", "cloth", "shirt", "trim"], apothecary: ["leather", "cloth", "shirt", "trim"], artificer: ["shirt", "leather", "trim", "cloth"], workshop: ["leather"], rogue: ["cloak", "cloth"],
  "fiend-harness": ["leather", "metal"], "fiend-corset": ["jacket", "leather", "satin"], "fiend-cuffs": ["leather", "metal"], "rag-loincloth": ["cloth", "leather"],
  "bard-cloak": ["cloak"], "ranger-cloak": ["cloak", "cloth"], "ranger-hood": ["cloak", "trim"], circlet: ["metal"],
};
export const FABRICS = [
  { color: "#7a2a26", name: "Винний" }, { color: "#a3562c", name: "Рудий" }, { color: "#c69547", name: "Золотавий" }, { color: "#2f4430", name: "Лісовий" }, { color: "#17494c", name: "Морський" }, { color: "#26395a", name: "Синій" },
  { color: "#4a2a52", name: "Сливовий" }, { color: "#5d3c24", name: "Коричневий" }, { color: "#b3a27c", name: "Пісочний" }, { color: "#e0d6c0", name: "Лляний" }, { color: "#7d7f86", name: "Сірий" }, { color: "#26262b", name: "Чорний" },
] as const;

const findPartDyes = (part: string) => DYES_BY_PART[part] ?? DYES_BY_PART[part.split("-")[0]] ?? [];
export function listWornDyes({ parts }: HeroRecipe): HeroDye[] {
  const seen = new Set(WEAR_SLOTS.flatMap((slot) => findPartDyes(parts[slot] ?? "")));
  return HERO_DYES.filter((dye) => seen.has(dye));
}
