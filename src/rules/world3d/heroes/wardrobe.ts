import type { HeroItem } from "./items";

export const WEAR_SLOTS = ["torso", "legs", "feet", "arms", "shoulders", "cloak", "helm"] as const;
export type WearSlot = (typeof WEAR_SLOTS)[number];

/// Тільки готові частини: рецепт не може послатися на те, чого немає в public/world3d/figures.
/// closesHair — зачіски під ним не видно; closesEars — довгі вуха сховано; closesHands — кисті повністю вкриті; closesLegs — штани під ним зайві; takesCloak — комір і плечі скроєні під плащ.
type Part = { slot: WearSlot; name: string; closesHair?: true; closesEars?: true; closesHands?: true; closesLegs?: true; takesCloak?: true };
export const WARDROBE = {
  "bard-doublet": { slot: "torso", name: "Оксамитовий дублет", takesCloak: true },
  "bard-trousers": { slot: "legs", name: "Вузькі штани" },
  "bard-boots": { slot: "feet", name: "Високі чоботи" },
  "bard-bracers": { slot: "arms", name: "Шкіряні наручі" },
  "bard-cloak": { slot: "cloak", name: "Дорожній плащ" },
  "knight-cuirass": { slot: "torso", name: "Кіраса з кольчугою" },
  "knight-pauldrons": { slot: "shoulders", name: "Латні наплічники" },
  "knight-gauntlets": { slot: "arms", name: "Латні рукавиці", closesHands: true },
  "knight-greaves": { slot: "legs", name: "Латні поножі" },
  "knight-sabatons": { slot: "feet", name: "Сабатони" },
  "knight-helm": { slot: "helm", name: "Барбют", closesHair: true, closesEars: true },
  "ranger-jerkin": { slot: "torso", name: "Шкіряна безрукавка", takesCloak: true },
  "ranger-pauldrons": { slot: "shoulders", name: "Шкіряні наплічники" },
  "wizard-robe": { slot: "torso", name: "Мантія чарівника", closesLegs: true },
  "cleric-vestment": { slot: "torso", name: "Жрецьке облачення" },
  "barbarian-harness": { slot: "torso", name: "Ремінна збруя зі шкурами" },
  "barbarian-fur": { slot: "shoulders", name: "Хутряне наплічне" },
  "barbarian-wraps": { slot: "arms", name: "Обмотки з наручами" },
  "barbarian-boots": { slot: "feet", name: "Хутряні чоботи" },
  "wizard-hat": { slot: "helm", name: "Гостроверхий капелюх" },
  "ranger-hood": { slot: "helm", name: "Каптур", closesEars: true },
} as const satisfies Record<string, Part>;
export type WearPart = keyof typeof WARDROBE;
export const readPart = (part: WearPart): Part => WARDROBE[part];

export const HAIRSTYLES = { mane: "Грива", crop: "Коротка стрижка", quiff: "Зачіс", curls: "Кучері", ringlets: "Довгі кучері", bob: "Каре", long: "Довге пряме", tail: "Хвіст", knot: "Вузол", braid: "Коса", crest: "Гребінь", ring: "Вінець" } as const;
export const BEARDS = { short: "Коротка", full: "Повна", long: "Довга", braids: "З косами", goatee: "Цапина", whiskers: "Вуса" } as const;
export type Hairstyle = keyof typeof HAIRSTYLES;
export type Beard = keyof typeof BEARDS;

export type OutfitParts = Record<WearSlot, WearPart | null>;
const NOTHING: OutfitParts = { torso: null, legs: null, feet: null, arms: null, shoulders: null, cloak: null, helm: null };

/// Готові комплекти: стартові точки, з яких частини беруться окремо.
export const OUTFITS = {
  bard: { name: "Мандрівний митець", parts: { ...NOTHING, torso: "bard-doublet", legs: "bard-trousers", feet: "bard-boots", arms: "bard-bracers", cloak: "bard-cloak" } },
  knight: { name: "Латник", parts: { ...NOTHING, torso: "knight-cuirass", shoulders: "knight-pauldrons", arms: "knight-gauntlets", legs: "knight-greaves", feet: "knight-sabatons", helm: "knight-helm" } },
  ranger: { name: "Слідопит", parts: { ...NOTHING, torso: "ranger-jerkin", legs: "bard-trousers", feet: "bard-boots", arms: "bard-bracers", cloak: "bard-cloak", helm: "ranger-hood" } },
  wizard: { name: "Чарівник", parts: { ...NOTHING, torso: "wizard-robe", legs: "bard-trousers", feet: "bard-boots", helm: "wizard-hat" } },
  rogue: { name: "Пройдисвіт", parts: { ...NOTHING, torso: "ranger-jerkin", legs: "bard-trousers", feet: "bard-boots", arms: "bard-bracers", shoulders: "ranger-pauldrons" } },
  cleric: { name: "Жрець", parts: { ...NOTHING, torso: "cleric-vestment", legs: "bard-trousers", feet: "bard-boots", arms: "bard-bracers" } },
  barbarian: { name: "Варвар", parts: { ...NOTHING, torso: "barbarian-harness", shoulders: "barbarian-fur", arms: "barbarian-wraps", legs: "bard-trousers", feet: "barbarian-boots" } },
} as const satisfies Record<string, { name: string; parts: OutfitParts }>;
export type Outfit = keyof typeof OUTFITS;

export const HERO_ITEM_NAMES: Record<HeroItem, string> = {
  rapier: "Рапіра", sword: "Меч", dagger: "Кинджал", axe: "Сокира", hammer: "Молот", mace: "Булава", greatsword: "Дворучний меч",
  spear: "Спис", staff: "Посох", bow: "Лук", crossbow: "Арбалет", shield: "Щит", lute: "Лютня",
};
