import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { picksAtLevelForGroup } from "@/lib/logic/choicePoolRules";
import { SPELL_SLOT_PROGRESSION } from "@/lib/refs/static";
import { findSubclassFeatureSpellChoice } from "@/rules/class-option-spell-choices-2024";
import { SPELL_KNOWLEDGE_2014 } from "@/rules/spell-knowledge-2014";
import { SPELL_PREPARATION_2024 } from "@/rules/spell-preparation-2024";
import {
  APOTHECARY_RULESETS,
  buildApothecaryPlan,
  readApothecarySource,
  readApothecaryTranslation,
  readBookSpells,
  readClassListCoreSpells,
  resolveSpellEngName,
  type ApothecaryPlan,
  type ApothecaryTranslation,
} from "../../prisma/seed/apothecary";

/// O54 — носій Аптекаря: джерело англійською, два переклади, і все, що мусить сходитися числами
/// між таблицею класу, слотами, пулами виборів і заклинаннями обох редакцій.
const source = readApothecarySource();
const translations = Object.fromEntries(APOTHECARY_RULESETS.map((ruleset) => [ruleset, readApothecaryTranslation(ruleset)])) as Record<
  (typeof APOTHECARY_RULESETS)[number],
  ApothecaryTranslation
>;
const coreSpells = readClassListCoreSpells();
const plans = APOTHECARY_RULESETS.map((ruleset) => buildApothecaryPlan(source, translations[ruleset], ruleset, readBookSpells(source, ruleset), coreSpells));
const classTable = (source as unknown as { classTable: Record<"cantripsKnown" | "spellSlots" | "slotLevel" | "theoriesKnown", number[]> }).classTable;
const LEVELS = Array.from({ length: 20 }, (_, index) => index + 1);

const allGroups = () => [...source.choiceGroups, ...source.subclasses.flatMap((subclass) => subclass.choiceGroups ?? [])];

function findGroup(key: string) {
  const group = allGroups().find((entry) => entry.key === key);
  if (!group) throw new Error(`Немає групи ${key}`);
  return group;
}

function countAtLevel(steps: Record<string, number>, level: number): number {
  return Object.entries(steps)
    .filter(([from]) => Number(from) <= level)
    .reduce((sum, [, picks]) => sum + picks, 0);
}

function stripLinks(text: string): string {
  return text.replace(/<a [^>]*>(.*?)<\/a>/g, "$1");
}

function readSpellNames(path: string): Set<string> {
  return new Set((JSON.parse(readFileSync(path, "utf-8")) as Array<{ engName: string }>).map((spell) => spell.engName.toLowerCase()));
}

function collectPlanEngNames(plan: ApothecaryPlan): string[] {
  const optionFeatures = (groups: ApothecaryPlan["choiceGroups"]) => groups.flatMap((group) => group.options.map((option) => option.feature.engName));
  return [
    ...plan.features.map((feature) => feature.engName),
    ...optionFeatures(plan.choiceGroups),
    ...plan.subclasses.flatMap((subclass) => [...subclass.features.map((feature) => feature.engName), ...optionFeatures(subclass.choiceGroups)]),
  ];
}

describe("O54 — таблиця класу дорівнює правилам білдера", () => {
  it("слоти пакту Аптекаря: кількість і рівень слотів на кожному рівні — з таблиці книги", () => {
    for (const level of LEVELS) {
      const pact = SPELL_SLOT_PROGRESSION.APOTHECARY_PACT[level as keyof typeof SPELL_SLOT_PROGRESSION.APOTHECARY_PACT];
      expect([pact.slots, pact.level], `рівень ${level}`).toEqual([classTable.spellSlots[level - 1], classTable.slotLevel[level - 1]]);
    }
  });

  it("замовляння й стеля заклинань однакові в 2014 і 2024 й дорівнюють таблиці", () => {
    expect(SPELL_KNOWLEDGE_2014.APOTHECARY_2014.cantrips).toEqual(classTable.cantripsKnown);
    expect(SPELL_PREPARATION_2024.APOTHECARY_2024.cantrips).toEqual(classTable.cantripsKnown);
    expect(SPELL_KNOWLEDGE_2014.APOTHECARY_2014.maxSpellLevel).toEqual(classTable.slotLevel);
    expect(SPELL_PREPARATION_2024.APOTHECARY_2024.maxSpellLevel).toEqual(classTable.slotLevel);
  });

  it("відомі езотеричні теорії на кожному рівні = сума виборів групи", () => {
    const theories = findGroup("esoteric-theories");
    for (const level of LEVELS) expect(countAtLevel(theories.picksAtLevel, level), `рівень ${level}`).toBe(classTable.theoriesKnown[level - 1]);
  });

  it("правила пулів білдера дорівнюють picksAtLevel носія на кожному рівні", () => {
    const uk = translations.RULES_2014;
    const expectPool = (args: { scope: "class" | "subclass"; className?: string; subclassName?: string }, groupName: string, picks: Record<string, number>) => {
      for (const level of LEVELS) {
        expect(picksAtLevelForGroup({ ...args, groupName, levelAfter: level }), `${groupName} на ${level}`).toBe(picks[String(level)] ?? 0);
      }
    };

    for (const className of ["APOTHECARY_2014", "APOTHECARY_2024"]) {
      for (const group of source.choiceGroups) expectPool({ scope: "class", className }, uk.choiceGroups[group.key].groupName, group.picksAtLevel);
    }
    const strains = findGroup("mutant-strains");
    expectPool({ scope: "subclass", subclassName: "APOTHECARY_PATHOGENIST" }, uk.subclasses.APOTHECARY_PATHOGENIST.choiceGroups!["mutant-strains"].groupName, strains.picksAtLevel);
  });

  it("теорії з рівневою вимогою — лише 6, 10 і 14", () => {
    const levels = new Set(findGroup("esoteric-theories").options!.flatMap((option) => (option.prerequisites ? [option.prerequisites.level] : [])));
    expect([...levels].sort((a, b) => a - b)).toEqual([6, 10, 14]);
  });

  it("вибір замовляння хіміка й екзорциста є в реєстрі обох редакцій на рівні групи", () => {
    for (const group of allGroups().filter((entry) => entry.spellChoice)) {
      const subclass = source.subclasses.find((entry) => entry.choiceGroups?.includes(group))!;
      const [level] = Object.keys(group.picksAtLevel).map(Number);
      for (const ruleset of APOTHECARY_RULESETS) {
        expect(findSubclassFeatureSpellChoice({ ruleset, subclassName: subclass.enum, classLevel: level }), `${group.key} ${ruleset}`).not.toBeNull();
      }
    }
  });

  it("риси практик приходять на 1, 3, 6, 10, 14 і 18 рівнях", () => {
    for (const subclass of source.subclasses) {
      expect([...new Set(subclass.features.map((feature) => feature.level))].sort((a, b) => a - b), subclass.enum).toEqual([1, 3, 6, 10, 14, 18]);
    }
  });
});

describe("O54 — заклинання носія існують у каталозі своєї редакції", () => {
  it("54 заклинання SCGtD у джерелах обох редакцій", () => {
    expect(source.spells).toHaveLength(54);
    for (const plan of plans) expect(plan.bookSpells.map((spell) => spell.engName).sort(), plan.ruleset).toEqual(source.spells.map((spell) => spell.engName).sort());
  });

  it("завжди-підготовлені, замовляння рис і список класу знаходяться за англійською назвою", () => {
    const catalogs = { RULES_2014: readSpellNames("data/2014/spells.json"), RULES_2024: readSpellNames("data/2024/normalized/spells.json") };
    const named = [
      ...source.subclasses.flatMap((subclass) => subclass.preparedSpells.map((entry) => entry.spellEng)),
      ...[...source.features, ...source.subclasses.flatMap((subclass) => subclass.features)].flatMap((feature) => [...(feature.cantripsEng ?? []), ...(feature.spellsEng ?? [])]),
      ...allGroups().flatMap((group) => (group.options ?? []).flatMap((option) => option.spellsEng ?? [])),
      ...coreSpells,
    ];
    for (const ruleset of APOTHECARY_RULESETS) {
      const missing = [...new Set(named.map((engName) => resolveSpellEngName(engName, ruleset)))].filter((engName) => !catalogs[ruleset].has(engName.toLowerCase()));
      expect(missing, ruleset).toEqual([]);
    }
  });
});

describe("O54 — два переклади, один текст", () => {
  it("кожна риса, вибір і практика джерела мають переклад, і переклад не має зайвих ключів", () => {
    for (const ruleset of APOTHECARY_RULESETS) {
      const uk = translations[ruleset];
      const ownFeatures = source.features.filter((feature) => !feature.rulesets || feature.rulesets.includes(ruleset));
      expect(Object.keys(uk.features).sort(), ruleset).toEqual(ownFeatures.map((feature) => feature.key).sort());
      for (const group of source.choiceGroups) expect(Object.keys(uk.choiceGroups[group.key].options).sort()).toEqual(group.options!.map((option) => option.key).sort());
      for (const subclass of source.subclasses) {
        const text = uk.subclasses[subclass.enum];
        expect(Object.keys(text.features).sort(), subclass.enum).toEqual(subclass.features.map((feature) => feature.key).sort());
        for (const group of (subclass.choiceGroups ?? []).filter((entry) => entry.options)) {
          expect(Object.keys(text.choiceGroups![group.key].options).sort()).toEqual(group.options!.map((option) => option.key).sort());
        }
      }
    }
  });

  it("без посилань тексти 2014 і 2024 однакові, крім рис своєї редакції — термін правиться в обох файлах разом", () => {
    const editionFeatureKeys = source.features.filter((feature) => feature.rulesets || feature.sharedFeature).map((feature) => feature.key);
    const normalize = (uk: ApothecaryTranslation) => {
      const features = Object.fromEntries(Object.entries(uk.features).filter(([key]) => !editionFeatureKeys.includes(key)));
      const { adaptationNote: _note, ...classText } = uk.class;
      return JSON.parse(stripLinks(JSON.stringify({ ...uk, class: classText, features })));
    };
    expect(editionFeatureKeys).toEqual(["ability-score-improvement", "epic-boon"]);
    expect(normalize(translations.RULES_2024)).toEqual(normalize(translations.RULES_2014));
    expect(translations.RULES_2024.class.adaptationNote).toBeTruthy();
  });

  it("назви рис і варіантів унікальні й влазять у varchar(100)", () => {
    for (const plan of plans) {
      const names = collectPlanEngNames(plan);
      expect(names.filter((name, index) => names.indexOf(name) !== index), plan.ruleset).toEqual([]);
      expect(names.filter((name) => name.length > 100), plan.ruleset).toEqual([]);
      const options = [...plan.choiceGroups, ...plan.subclasses.flatMap((subclass) => subclass.choiceGroups)].flatMap((group) => group.options.map((option) => option.optionNameEng));
      expect(options.filter((name, index) => options.indexOf(name) !== index), plan.ruleset).toEqual([]);
    }
  });

  it("2024 має Епічний Дар на 19 і риси на 4/8/12/16; 2014 — ПХ і на 19", () => {
    const [plan2014, plan2024] = plans;
    const levelOf = (plan: ApothecaryPlan, suffix: string) => plan.features.find((feature) => feature.engName.includes(suffix))?.level ?? null;

    expect(levelOf(plan2024, "Epic Boon")).toBe(19);
    expect(levelOf(plan2014, "Epic Boon")).toBeNull();
    expect(plan2014.classRow.abilityScoreUpLevels).toEqual([4, 8, 12, 16, 19]);
    expect(plan2024.classRow.abilityScoreUpLevels).toEqual([4, 8, 12, 16]);
  });
});
