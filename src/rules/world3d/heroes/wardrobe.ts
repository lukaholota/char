import type { HeroItem } from "./items";

export const WEAR_SLOTS = ["torso", "legs", "feet", "arms", "shoulders", "cloak", "helm"] as const;
export type WearSlot = (typeof WEAR_SLOTS)[number];

/// Тільки готові частини: рецепт не може послатися на те, чого немає в public/world3d/figures.
/// closesHair — зачіски під ним не видно; closesEars — довгі вуха сховано; closesHands — кисті повністю вкриті; closesLegs — штани під ним зайві; takesCloak — комір і плечі скроєні під плащ; worn — увесь одяг із цим верхом витертий і в дорожньому бруді, workshop — ще й плями на фартусі; clashes — речі, які з цим верхом пробивають одна одну або лишають діру: їх не видно.
type Part = { slot: WearSlot; name: string; closesHair?: true; closesEars?: true; closesHands?: true; closesLegs?: true; takesCloak?: true; worn?: "road" | "workshop"; clashes?: readonly string[] };
export const WARDROBE = {
  "bard-doublet": { slot: "torso", name: "Оксамитовий дублет", takesCloak: true, clashes: ["rogue-mantle", "ranger-cloak"] },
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
  "wizard-robe": { slot: "torso", name: "Мантія чарівника", closesLegs: true, clashes: ["rogue-mantle"] },
  "cleric-vestment": { slot: "torso", name: "Жрецьке облачення", clashes: ["rogue-mantle"] },
  "barbarian-harness": { slot: "torso", name: "Ремінна збруя зі шкурами", clashes: ["bard-bracers"] },
  "barbarian-fur": { slot: "shoulders", name: "Хутряне наплічне" },
  "barbarian-wraps": { slot: "arms", name: "Обмотки з наручами" },
  "barbarian-boots": { slot: "feet", name: "Хутряні чоботи" },
  "monk-gi": { slot: "torso", name: "Сорочка навхрест із кушаком" },
  "monk-wraps": { slot: "arms", name: "Обмотки на передпліччях" },
  "monk-shins": { slot: "feet", name: "Взуття з обмотками" },
  "paladin-cuirass": { slot: "torso", name: "Лати з накидкою ордену", clashes: ["rogue-mantle"] },
  "sorcerer-coat": { slot: "torso", name: "Розстібнутий каптан із порваними полами" },
  "sorcerer-shreds": { slot: "shoulders", name: "Наплічник із пір'я" },
  "warlock-robe": { slot: "torso", name: "Темна мантія з книгою на ланцюгу", closesLegs: true },
  "warlock-bones": { slot: "shoulders", name: "Пелерина з іклами й черепами" },
  "druid-robe": { slot: "torso", name: "Мантія зі шкіряним нагрудником", closesLegs: true },
  "druid-leaves": { slot: "shoulders", name: "Накидка з дубового листя" },
  "hunter-coat": { slot: "torso", name: "Шкіряне пальто з багряним підбоєм", worn: "road", clashes: ["rogue-mantle"] },
  "hunter-hat": { slot: "helm", name: "Крислатий капелюх" },
  "apothecary-coat": { slot: "torso", name: "Пальто аптекаря з фартухом", worn: "workshop", clashes: ["rogue-mantle", "bard-bracers"] },
  "artificer-apron": { slot: "torso", name: "Шкіряний фартух винахідника", clashes: ["bard-bracers"] },
  "fiend-harness": { slot: "torso", name: "Шкіряна збруя з кільцем" },
  "fiend-corset": { slot: "torso", name: "Корсет зі шнурівкою й спідницею" },
  "fiend-cuffs": { slot: "arms", name: "Манжети з кільцями" },
  "rag-loincloth": { slot: "legs", name: "Рвана пов'язка на стегнах" },
  "workshop-goggles": { slot: "helm", name: "Захисні окуляри на чолі" },
  "ranger-cloak": { slot: "cloak", name: "Рваний похідний плащ" },
  "rogue-mantle": { slot: "shoulders", name: "Рвана накидка з каптуром" },
  "wizard-hat": { slot: "helm", name: "Гостроверхий капелюх" },
  "circlet": { slot: "helm", name: "Обруч із самоцвітом" },
  "ranger-hood": { slot: "helm", name: "Каптур", closesEars: true },
} as const satisfies Record<string, Part>;
export type WearPart = keyof typeof WARDROBE;
export const readPart = (part: WearPart): Part => WARDROBE[part];

export const HAIRSTYLES = { mane: "Грива", crop: "Коротка стрижка", quiff: "Зачіс", curls: "Кучері", ringlets: "Довгі кучері", bob: "Каре", long: "Довге пряме", tail: "Хвіст", knot: "Вузол", braid: "Коса", crest: "Гребінь", ring: "Вінець", wave: "Хвилясте", undercut: "Поголена скроня", bangs: "Чубчик і хвіст" } as const;
export const BEARDS = { short: "Коротка", full: "Повна", long: "Довга", braids: "З косами", goatee: "Цапина", whiskers: "Вуса" } as const;
export type Hairstyle = keyof typeof HAIRSTYLES;
export type Beard = keyof typeof BEARDS;

export type OutfitParts = Record<WearSlot, WearPart | null>;
const NOTHING: OutfitParts = { torso: null, legs: null, feet: null, arms: null, shoulders: null, cloak: null, helm: null };

/// Готові комплекти: стартові точки, з яких частини беруться окремо.
export const OUTFITS = {
  bard: { name: "Мандрівний митець", parts: { ...NOTHING, torso: "bard-doublet", legs: "bard-trousers", feet: "bard-boots", arms: "bard-bracers", cloak: "bard-cloak" } },
  knight: { name: "Латник", parts: { ...NOTHING, torso: "knight-cuirass", shoulders: "knight-pauldrons", arms: "knight-gauntlets", legs: "knight-greaves", feet: "knight-sabatons", helm: "knight-helm" } },
  ranger: { name: "Слідопит", parts: { ...NOTHING, torso: "ranger-jerkin", legs: "bard-trousers", feet: "bard-boots", arms: "bard-bracers", cloak: "ranger-cloak", helm: "ranger-hood" } },
  wizard: { name: "Чарівник", parts: { ...NOTHING, torso: "wizard-robe", legs: "bard-trousers", feet: "bard-boots", helm: "wizard-hat" } },
  rogue: { name: "Пройдисвіт", parts: { ...NOTHING, torso: "ranger-jerkin", legs: "bard-trousers", feet: "bard-boots", arms: "bard-bracers", shoulders: "rogue-mantle" } },
  cleric: { name: "Жрець", parts: { ...NOTHING, torso: "cleric-vestment", legs: "bard-trousers", feet: "bard-boots", arms: "bard-bracers" } },
  barbarian: { name: "Варвар", parts: { ...NOTHING, torso: "barbarian-harness", shoulders: "barbarian-fur", arms: "barbarian-wraps", legs: "bard-trousers", feet: "barbarian-boots" } },
  monk: { name: "Монах", parts: { ...NOTHING, torso: "monk-gi", legs: "bard-trousers", feet: "monk-shins", arms: "monk-wraps" } },
  paladin: { name: "Лицар ордену", parts: { ...NOTHING, torso: "paladin-cuirass", shoulders: "knight-pauldrons", arms: "knight-gauntlets", legs: "knight-greaves", feet: "knight-sabatons", helm: "knight-helm" } },
  sorcerer: { name: "Чародій", parts: { ...NOTHING, torso: "sorcerer-coat", shoulders: "sorcerer-shreds", legs: "bard-trousers", feet: "bard-boots" } },
  warlock: { name: "Чорнокнижник", parts: { ...NOTHING, torso: "warlock-robe", shoulders: "warlock-bones", legs: "bard-trousers", feet: "bard-boots", helm: "ranger-hood" } },
  druid: { name: "Друїд", parts: { ...NOTHING, torso: "druid-robe", shoulders: "druid-leaves", arms: "bard-bracers", legs: "bard-trousers", feet: "bard-boots" } },
  bloodHunter: { name: "Кривавий мисливець", parts: { ...NOTHING, torso: "hunter-coat", legs: "bard-trousers", feet: "bard-boots", helm: "hunter-hat" } },
  apothecary: { name: "Аптекар", parts: { ...NOTHING, torso: "apothecary-coat", legs: "bard-trousers", feet: "bard-boots", helm: "workshop-goggles" } },
  artificer: { name: "Винахідник", parts: { ...NOTHING, torso: "artificer-apron", legs: "bard-trousers", feet: "bard-boots", helm: "workshop-goggles" } },
} as const satisfies Record<string, { name: string; parts: OutfitParts }>;
export type Outfit = keyof typeof OUTFITS;

export const HERO_ITEM_NAMES: Record<HeroItem, string> = {
  rapier: "Рапіра", sword: "Меч", dagger: "Кинджал", axe: "Сокира", hammer: "Молот", mace: "Булава", greatsword: "Дворучний меч",
  spear: "Спис", staff: "Посох", bow: "Лук", crossbow: "Арбалет", shield: "Щит", lute: "Лютня",
};
