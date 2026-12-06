/**
 * Скорочений пакет володінь класу, взятого не першим.
 *
 * «When you gain your first level in a class other than your initial class, you gain only some of
 * the new class's starting proficiencies» (SRD 2024, Multiclassing → Proficiencies). Що саме —
 * написано в розділі «As a Multiclass Character» кожного класу
 * (`data/2024/srd/classes.md`); значення нижче зняті звідти, рядок за рядком.
 *
 * Рятівних кидків тут немає **у жодного** класу — їх дає лише початковий клас. Важкого обладунку
 * теж: воїн і паладин починають із ним, а взяті другими дають лише легкий, середній і щити.
 *
 * Чому таблиця тут, а не стовпцем на `Class`: набір **виводиться з редакції**, а не з контенту.
 * Модель `Class` несе рівно один комплект полів володінь, і він описує початковий клас; другий
 * комплект вимагав би DDL у робочій базі, оновлення `data/2024/normalized/classes.json`, сіду й
 * `src/lib/generated/creator-content-2024.json` — усе заради дванадцяти незмінних рядків книги.
 * Обґрунтування записане в docs/o27-multiclass-2024/kr27.2-multiclass-entry.md.
 *
 * KR31.12 дописав таблицю 2014 (`data/2014/srd/03_Characterization/Multiclassing.md:47-63`).
 * Дві редакції розходяться не лише формулюванням: друїд 2014 бере ще й середній обладунок,
 * варвар — просту зброю, чаклун — просту зброю, а монах — короткі мечі, яких у 2024 немає.
 * Тому це дві таблиці, а не одна з винятками.
 */
export type MulticlassArmor = "LIGHT" | "MEDIUM" | "HEAVY" | "SHIELD";
export type MulticlassWeapons = {
  type: Array<"SIMPLE_WEAPON" | "MARTIAL_WEAPON">;
  /** Названа зброя поза категорією: монах 2014 бере короткі мечі окремим рядком книги. */
  specific?: Array<"SHORTSWORD">;
};
export type MulticlassTool = "THIEVES_TOOLS" | "ALCHEMISTS_SUPPLIES";

export type MulticlassProficiencyPackage = {
  armor: MulticlassArmor[];
  weapons: MulticlassWeapons | null;
  tools: MulticlassTool[];
  /** Інструмент на вибір: бард обирає один музичний. */
  toolChoiceCount: number;
  /**
   * Навичка на вибір: бард — будь-яку, слідопит і пройдисвіт — зі списку свого класу.
   * Обирає її крок «Навички» майстра підвищення рівня; сервер перевіряє вибір у
   * `multiclass-skill-choice.ts` і дописує навичку персонажу.
   */
  skillChoiceCount: number;
};

const EMPTY_PACKAGE: MulticlassProficiencyPackage = {
  armor: [],
  weapons: null,
  tools: [],
  toolChoiceCount: 0,
  skillChoiceCount: 0,
};

const MARTIAL_WEAPONS: MulticlassWeapons = { type: ["MARTIAL_WEAPON"] };

const MULTICLASS_PROFICIENCIES_2024: Record<string, MulticlassProficiencyPackage> = {
  BARBARIAN_2024: { ...EMPTY_PACKAGE, armor: ["SHIELD"], weapons: MARTIAL_WEAPONS },
  BARD_2024: { ...EMPTY_PACKAGE, armor: ["LIGHT"], toolChoiceCount: 1, skillChoiceCount: 1 },
  CLERIC_2024: { ...EMPTY_PACKAGE, armor: ["LIGHT", "MEDIUM", "SHIELD"] },
  DRUID_2024: { ...EMPTY_PACKAGE, armor: ["LIGHT", "SHIELD"] },
  FIGHTER_2024: {
    ...EMPTY_PACKAGE,
    armor: ["LIGHT", "MEDIUM", "SHIELD"],
    weapons: MARTIAL_WEAPONS,
  },
  MONK_2024: EMPTY_PACKAGE,
  PALADIN_2024: {
    ...EMPTY_PACKAGE,
    armor: ["LIGHT", "MEDIUM", "SHIELD"],
    weapons: MARTIAL_WEAPONS,
  },
  RANGER_2024: {
    ...EMPTY_PACKAGE,
    armor: ["LIGHT", "MEDIUM", "SHIELD"],
    weapons: MARTIAL_WEAPONS,
    skillChoiceCount: 1,
  },
  ROGUE_2024: {
    ...EMPTY_PACKAGE,
    armor: ["LIGHT"],
    tools: ["THIEVES_TOOLS"],
    skillChoiceCount: 1,
  },
  SORCERER_2024: EMPTY_PACKAGE,
  WARLOCK_2024: { ...EMPTY_PACKAGE, armor: ["LIGHT"] },
  WIZARD_2024: EMPTY_PACKAGE,
};

const SIMPLE_AND_MARTIAL_WEAPONS: MulticlassWeapons = {
  type: ["SIMPLE_WEAPON", "MARTIAL_WEAPON"],
};

const LIGHT_MEDIUM_SHIELD: MulticlassArmor[] = ["LIGHT", "MEDIUM", "SHIELD"];

const MULTICLASS_PROFICIENCIES_2014: Record<string, MulticlassProficiencyPackage> = {
  BARBARIAN_2014: { ...EMPTY_PACKAGE, armor: ["SHIELD"], weapons: SIMPLE_AND_MARTIAL_WEAPONS },
  BARD_2014: { ...EMPTY_PACKAGE, armor: ["LIGHT"], toolChoiceCount: 1, skillChoiceCount: 1 },
  CLERIC_2014: { ...EMPTY_PACKAGE, armor: LIGHT_MEDIUM_SHIELD },
  DRUID_2014: { ...EMPTY_PACKAGE, armor: LIGHT_MEDIUM_SHIELD },
  FIGHTER_2014: {
    ...EMPTY_PACKAGE,
    armor: LIGHT_MEDIUM_SHIELD,
    weapons: SIMPLE_AND_MARTIAL_WEAPONS,
  },
  MONK_2014: {
    ...EMPTY_PACKAGE,
    weapons: { type: ["SIMPLE_WEAPON"], specific: ["SHORTSWORD"] },
  },
  PALADIN_2014: {
    ...EMPTY_PACKAGE,
    armor: LIGHT_MEDIUM_SHIELD,
    weapons: SIMPLE_AND_MARTIAL_WEAPONS,
  },
  RANGER_2014: {
    ...EMPTY_PACKAGE,
    armor: LIGHT_MEDIUM_SHIELD,
    weapons: SIMPLE_AND_MARTIAL_WEAPONS,
    skillChoiceCount: 1,
  },
  ROGUE_2014: {
    ...EMPTY_PACKAGE,
    armor: ["LIGHT"],
    tools: ["THIEVES_TOOLS"],
    skillChoiceCount: 1,
  },
  SORCERER_2014: EMPTY_PACKAGE,
  WARLOCK_2014: { ...EMPTY_PACKAGE, armor: ["LIGHT"], weapons: { type: ["SIMPLE_WEAPON"] } },
  WIZARD_2014: EMPTY_PACKAGE,
};

/// Кривавий мисливець (O45): набір — зі сторінки класу на D&D Beyond («As a multiclass character»),
/// вікі його не показує. Адаптація 2024 бере той самий набір, а не загальний 2024-го іншого класу.
const BLOOD_HUNTER_MULTICLASS: MulticlassProficiencyPackage = {
  ...EMPTY_PACKAGE,
  armor: LIGHT_MEDIUM_SHIELD,
  weapons: SIMPLE_AND_MARTIAL_WEAPONS,
  tools: ["ALCHEMISTS_SUPPLIES"],
};

/// Аптекар (O54): «As a multiclass character» зі SCGtD — легкий обладунок, один інструмент і одна
/// навичка зі списку класу.
const APOTHECARY_MULTICLASS: MulticlassProficiencyPackage = {
  ...EMPTY_PACKAGE,
  armor: ["LIGHT"],
  toolChoiceCount: 1,
  skillChoiceCount: 1,
};

/// Ключі двох таблиць не перетинаються — редакція вшита в назву класу (`FIGHTER_2014`,
/// `FIGHTER_2024`), тож окремого аргументу редакції тут не треба.
const MULTICLASS_PROFICIENCIES: Record<string, MulticlassProficiencyPackage> = {
  ...MULTICLASS_PROFICIENCIES_2014,
  ...MULTICLASS_PROFICIENCIES_2024,
  BLOOD_HUNTER_2014: BLOOD_HUNTER_MULTICLASS,
  BLOOD_HUNTER_2024: BLOOD_HUNTER_MULTICLASS,
  APOTHECARY_2014: APOTHECARY_MULTICLASS,
  APOTHECARY_2024: APOTHECARY_MULTICLASS,
};

/**
 * `null` — клас, для якого книга скороченого набору не дає. Артифіцера немає в жодній
 * редакції: у SRD 2024 його немає взагалі (12 класів проти 13 у базі), а таблиця 2014 — із
 * TCoE, якої в репозиторії теж немає. Вигадувати рядок із голови не можна.
 */
export function findMulticlassProficiencies(className: string): MulticlassProficiencyPackage | null {
  return MULTICLASS_PROFICIENCIES[className] ?? null;
}
