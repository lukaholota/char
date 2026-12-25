import { HERO_DYES, type HeroDye, type HeroRecipe } from "../appearance";
import { FACE_SLIDERS, readSpecies, type FaceSlider, type HeroSpecies } from "../heroes/species";
import { WEAR_SLOTS, type WearSlot } from "../heroes/wardrobe";

/// Кожне поле рецепта належить рівно одній категорії: скидання, замки й порівняння ходять тим самим переліком.
export const LOOK_CATEGORIES = { anatomy: "Анатомія", figure: "Силует", head: "Голова", skin: "Поверхня", hair: "Волосся", wear: "Одяг", manner: "Манера" } as const;
export type LookCategory = keyof typeof LOOK_CATEGORIES;
export const listLookCategories = () => Object.keys(LOOK_CATEGORIES) as LookCategory[];

const EAR_SLIDERS: readonly FaceSlider[] = ["ears_big", "ears_long", "ears_round"];
const isHeadSlider = (name: FaceSlider) => !EAR_SLIDERS.includes(name) && name !== "old";
export const FACE_GROUPS: readonly { title: string; sliders: readonly FaceSlider[] }[] = [
  { title: "Щелепа й вилиці", sliders: ["jaw_wide", "jaw_narrow", "chin_long", "cheeks_full", "cheekbones"] },
  { title: "Ніс", sliders: ["nose_long", "nose_wide", "nose_hook", "nose_up"] },
  { title: "Очі й брови", sliders: ["eyes_big", "eyes_tilt", "brow_heavy"] },
  { title: "Рот", sliders: ["lips_full", "mouth_wide", "smile"] },
];
export { EAR_SLIDERS };

const SLIDERS = Object.keys(FACE_SLIDERS) as FaceSlider[];
const pickMorphs = (morphs: HeroRecipe["morphs"], isWanted: (name: FaceSlider) => boolean) => Object.fromEntries(SLIDERS.filter((name) => isWanted(name) && morphs[name] !== undefined).map((name) => [name, morphs[name]]));
const swapMorphs = (to: HeroRecipe, from: HeroRecipe, isTaken: (name: FaceSlider) => boolean) => ({ ...pickMorphs(to.morphs, (name) => !isTaken(name)), ...pickMorphs(from.morphs, isTaken) });
const pickWear = (parts: HeroRecipe["parts"]) => Object.fromEntries(WEAR_SLOTS.map((slot) => [slot, parts[slot]])) as Pick<HeroRecipe["parts"], WearSlot>;

const COPIERS: Record<LookCategory, (to: HeroRecipe, from: HeroRecipe) => HeroRecipe> = {
  anatomy: (to, from) => ({ ...to, body: { ...to.body, species: from.body.species }, morphs: swapMorphs(to, from, (name) => EAR_SLIDERS.includes(name)) }),
  figure: (to, from) => ({ ...to, body: { ...to.body, femininity: from.body.femininity, heightCm: from.body.heightCm, build: { ...from.body.build, age: to.body.build.age } } }),
  head: (to, from) => ({ ...to, morphs: swapMorphs(to, from, isHeadSlider) }),
  skin: (to, from) => ({ ...to, body: { ...to.body, skin: from.body.skin, eyes: from.body.eyes, stubble: from.body.stubble, build: { ...to.body.build, age: from.body.build.age } }, morphs: swapMorphs(to, from, (name) => name === "old") }),
  hair: (to, from) => ({ ...to, body: { ...to.body, hair: from.body.hair }, parts: { ...to.parts, hair: from.parts.hair, beard: from.parts.beard } }),
  wear: (to, from) => ({ ...to, parts: { ...to.parts, ...pickWear(from.parts) }, dyes: from.dyes, helmetVisible: from.helmetVisible }),
  manner: (to, from) => ({ ...to, slots: from.slots, pose: from.pose }),
};
export const copyCategory = (to: HeroRecipe, from: HeroRecipe, category: LookCategory) => COPIERS[category](to, from);

export const isSameLook = (one: HeroRecipe, other: HeroRecipe) => writeInOrder(one) === writeInOrder(other);
export const hasCategoryChanged = (now: HeroRecipe, base: HeroRecipe, category: LookCategory) => !isSameLook(now, copyCategory(now, base, category));
/// База повертає JSONB з іншим порядком ключів, тож просте порівняння рядків бачило б зміни там, де їх немає.
const writeInOrder = (value: unknown): string => JSON.stringify(value, (_, part: unknown) => (typeof part === "object" && part !== null && !Array.isArray(part) ? Object.fromEntries(Object.entries(part).sort(([one], [other]) => (one < other ? -1 : 1))) : part));

/// Зріст переходить пропорційно, стандартні кольори — на відповідні кольори нового виду; усе підібране вручну лишається.
export function changeSpecies(recipe: HeroRecipe, species: HeroSpecies): HeroRecipe {
  const [old, next] = [readSpecies(recipe.body.species), readSpecies(species)];
  const share = (recipe.body.heightCm - old.heightCm.low) / (old.heightCm.high - old.heightCm.low);
  const swapColor = (color: string, from: readonly string[], to: readonly string[]) => (from.includes(color) && !to.includes(color) ? to[from.indexOf(color) % to.length] : color);
  return {
    ...recipe,
    body: {
      ...recipe.body, species,
      heightCm: Math.round(next.heightCm.low + (next.heightCm.high - next.heightCm.low) * Math.min(1, Math.max(0, share))),
      skin: swapColor(recipe.body.skin, old.skins, next.skins), hair: swapColor(recipe.body.hair, old.hairs, next.hairs), eyes: swapColor(recipe.body.eyes, old.eyes, next.eyes),
    },
  };
}

/// Які барви видно на вдягненому: решту повзунків кольору показувати марно.
const DYES_BY_PART: Record<string, readonly HeroDye[]> = {
  bard: ["jacket", "lining", "leather", "trim", "shirt", "cloth", "cloak"], knight: ["metal", "jacket", "leather"], ranger: ["leather", "shirt", "cloth", "lining", "cloak"],
  wizard: ["jacket", "lining", "trim", "cloth"], cleric: ["jacket", "shirt", "trim", "leather"], barbarian: ["cloth", "leather", "fur"],
};
export const FABRICS = [
  { color: "#7a2a26", name: "Винний" }, { color: "#a3562c", name: "Рудий" }, { color: "#c69547", name: "Золотавий" }, { color: "#2f4430", name: "Лісовий" }, { color: "#17494c", name: "Морський" }, { color: "#26395a", name: "Синій" },
  { color: "#4a2a52", name: "Сливовий" }, { color: "#5d3c24", name: "Коричневий" }, { color: "#b3a27c", name: "Пісочний" }, { color: "#e0d6c0", name: "Лляний" }, { color: "#7d7f86", name: "Сірий" }, { color: "#26262b", name: "Чорний" },
] as const;

export function listWornDyes({ parts }: HeroRecipe): HeroDye[] {
  const seen = new Set(WEAR_SLOTS.flatMap((slot) => DYES_BY_PART[parts[slot]?.split("-")[0] ?? ""] ?? []));
  return HERO_DYES.filter((dye) => seen.has(dye) && (dye !== "cloak" || parts.cloak !== null));
}
