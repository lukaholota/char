/**
 * O54 — Аптекар (SCGtD) в обох редакціях за зразком O45. Англійський носій `data/apothecary/apothecary.json`,
 * українські `uk-2014.json` і `uk-2024.json`. Разом із класом пише 54 заклинання книги та список заклинань
 * аптекаря. Сідер лише створює й оновлює — персонажів не чіпає.
 *
 * Клас 2024 не релізимо, доки не прийде офіційна редакція з Eldritch Experiments: у 2024 сідер пише лише
 * заклинання книги — їх беруть інші класи й легасі-підкласи O56.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import { CHOICE_GROUPS } from "../../src/lib/logic/choicePoolRules";
import { classTranslations, toolTranslations } from "../../src/lib/refs/translation";
import {
  type BloodHunterRuleset as Ruleset,
  type BloodHunterSeedReport as SeedReport,
  type ChoiceGroupRow,
  type ChoiceReplacementRow,
  type Client,
  type FeatureRow,
  type StartingEquipmentRow,
  type SubclassRow,
  linkChoiceGroup,
  linkClassFeatures,
  linkSharedFeatures,
  upsertChoiceReplacement,
  upsertClass,
  upsertStartingEquipment,
  writeSubclass,
} from "./bloodHunter";

export const APOTHECARY_RULESETS: readonly Ruleset[] = ["RULES_2014", "RULES_2024"];
export const APOTHECARY_RELEASED_RULESETS: readonly Ruleset[] = ["RULES_2014"];
export const APOTHECARY_CLASS_NAMES = ["APOTHECARY_2014", "APOTHECARY_2024"] as const;
export const APOTHECARY_SUBCLASS_NAMES = [
  "APOTHECARY_ALIENIST",
  "APOTHECARY_CHEMIST",
  "APOTHECARY_EXORCIST",
  "APOTHECARY_MUTAGENIST",
  "APOTHECARY_PATHOGENIST",
  "APOTHECARY_REANIMATOR",
] as const;

export const APOTHECARY_CLASS_NAME_UK = "Аптекар";

const CARRIER_DIRECTORY = "data/apothecary";
const CLASS_ENG_NAME = "Apothecary";
const SEED_INDEX_OFFSET_2024 = 100;
/// Рядки з назвою підкласу (розширені списки Космосу, Плоті, Порушника) належать сідам підкласів.
const BASE_CLASS_NAMES_UK = [...new Set(Object.values(classTranslations))];
const SPELL_RENAMES_2024: Record<string, string> = { Feeblemind: "Befuddlement" };

const CLASS_NAME_UK: Record<string, string> = {
  APOTHECARY: APOTHECARY_CLASS_NAME_UK,
  WIZARD: "Чарівник",
  SORCERER: "Чародій",
  WARLOCK: "Чорнокнижник",
  DRUID: "Друїд",
  CLERIC: "Клірик",
  RANGER: "Слідопит",
  BARD: "Бард",
  PALADIN: "Паладин",
};

type UsesSpecial = FeatureRow["data"]["usesCountSpecial"];

export type SourceMechanics = {
  skillProficiencies?: string[];
  skillExpertises?: string[];
  weaponProficiencies?: string[];
  armorProficiencies?: string[];
  toolProficiencies?: string[];
  savingThrows?: string[];
  damageResistances?: string[];
  languagesToChooseCount?: number;
  givesLanguages?: string[];
  weaponProficienciesSpecific?: string[];
};

export type SourceFeature = SourceMechanics & {
  key: string;
  level: number;
  rulesets?: Ruleset[];
  sharedFeature?: Partial<Record<Ruleset, string>>;
  engName: string;
  displayType: string[];
  limitedUsesPer?: "SHORT_REST" | "LONG_REST";
  usesCount?: number;
  usesCountSpecial?: UsesSpecial;
  usesPoolKey?: string;
  grantsSpellSlots?: boolean;
  cantripsEng?: string[];
  spellsEng?: string[];
};

type SourceOption = SourceMechanics & {
  key: string;
  engName: string;
  prerequisites?: { level: number };
  displayType?: string[];
  limitedUsesPer?: "SHORT_REST" | "LONG_REST";
  usesCount?: number;
  spellsEng?: string[];
};

type SourceChoiceGroup = {
  key: string;
  groupNameEng: string;
  picksAtLevel: Record<string, number>;
  options?: SourceOption[];
  spellChoice?: unknown;
};

type SourceSubclass = {
  enum: string;
  engName: string;
  preparedSpells: Array<{ classLevel: number; spellEng: string }>;
  features: SourceFeature[];
  choiceGroups?: SourceChoiceGroup[];
};

export type ApothecarySpell = {
  engName: string;
  level: number;
  classes: string[];
};

export type ApothecarySource = {
  class: {
    enumByRuleset: Record<Ruleset, string>;
    hitDie: number;
    primaryCastingStat: string;
    subclassLevel: number;
    sortOrder: number;
    savingThrows: string[];
    armorProficiencies: string[];
    weaponProficiencies: string[];
    weaponProficienciesSpecific: string[];
    toolChoice: { anyCount: number; oneOf: string[] };
    skillProficiencies: { options: string[]; choiceCount: number };
    multiclassReqs: { score: number; required: string[] };
    byRuleset: Record<Ruleset, { abilityScoreUpLevels: number[]; epicBoonLevel?: number }>;
  };
  features: SourceFeature[];
  choiceGroups: SourceChoiceGroup[];
  choiceReplacements: Array<{ key: string; groupKey: string; subclass?: string; levels: number[]; seedIndex: number }>;
  startingEquipment: Record<Ruleset, StartingEquipmentRow[]> & { firstSeedIndexByRuleset: Record<Ruleset, number> };
  spells: ApothecarySpell[];
  subclasses: SourceSubclass[];
};

type UkText = { name: string; shortDescription?: string; description?: string; descriptionByRuleset?: Partial<Record<Ruleset, string>> };
type UkChoiceGroup = { groupName: string; options: Record<string, UkText> };

export type ApothecaryTranslation = {
  class: { name: string; description: string; adaptationNote?: string };
  features: Record<string, UkText>;
  choiceGroups: Record<string, UkChoiceGroup>;
  choiceReplacements: Record<string, string>;
  subclasses: Record<string, { name: string; description: string; features: Record<string, UkText>; choiceGroups?: Record<string, UkChoiceGroup> }>;
};

export type SpellRow = {
  engName: string;
  name: string;
  level: number;
  school: string;
  castingTime: string;
  range: string;
  components: string;
  duration: string;
  description: string;
  hasRitual: string;
  hasConcentration: string;
  classesUk: string[];
};

export type ApothecarySubclassRow = SubclassRow & {
  spells: Array<{ classLevel: number; spellEng: string }>;
};

export type ApothecaryPlan = {
  ruleset: Ruleset;
  classRow: Record<string, unknown> & { name: string };
  features: FeatureRow[];
  sharedFeatureLinks: Array<{ engName: string; level: number }>;
  choiceGroups: ChoiceGroupRow[];
  subclasses: ApothecarySubclassRow[];
  choiceReplacements: ChoiceReplacementRow[];
  startingEquipment: Array<StartingEquipmentRow & { seedIndex: number }>;
  bookSpells: SpellRow[];
  classListSpellsEng: string[];
};

export function readApothecarySource(root = process.cwd()): ApothecarySource {
  return JSON.parse(readFileSync(join(root, CARRIER_DIRECTORY, "apothecary.json"), "utf-8"));
}

export function readApothecaryTranslation(ruleset: Ruleset, root = process.cwd()): ApothecaryTranslation {
  const file = ruleset === "RULES_2024" ? "uk-2024.json" : "uk-2014.json";
  return JSON.parse(readFileSync(join(root, CARRIER_DIRECTORY, file), "utf-8"));
}

/// Основні (PHB) заклинання зі списку класу; заклинання самої книги несуть свої класи в носії.
export function readClassListCoreSpells(root = process.cwd()): string[] {
  const raw = JSON.parse(readFileSync(join(root, CARRIER_DIRECTORY, "source-5etools.json"), "utf-8"));
  return (raw.class.classSpells as string[]).filter((entry) => !entry.includes("|"));
}

export function readBookSpells(source: ApothecarySource, ruleset: Ruleset, root = process.cwd()): SpellRow[] {
  const file = ruleset === "RULES_2024" ? "data/2024/normalized/spells.json" : "data/2014/spells.json";
  const rows = (JSON.parse(readFileSync(join(root, file), "utf-8")) as Array<Record<string, unknown>>).filter((row) => row.source === "SCGTD");
  const classesByEng = new Map(source.spells.map((spell) => [spell.engName, spell.classes]));
  if (rows.length !== source.spells.length) throw new Error(`У ${file} ${rows.length} заклинань SCGtD, у носії ${source.spells.length}`);

  return rows.map((row) => {
    const engName = String(row.engName);
    const carrierClasses = classesByEng.get(engName);
    if (!carrierClasses) throw new Error(`Заклинання ${engName} немає в носії`);
    return {
      engName,
      name: String(row.name),
      level: Number(row.level),
      school: String(row.school),
      castingTime: String(row.castingTime),
      range: String(row.range),
      components: String(row.components),
      duration: String(row.duration),
      description: String(row.description),
      hasRitual: String(row.hasRitual),
      hasConcentration: String(row.hasConcentration),
      classesUk: ruleset === "RULES_2024" ? (row.classes as string[]) : carrierClasses.map(translateClassName),
    };
  });
}

function translateClassName(className: string): string {
  const name = CLASS_NAME_UK[className];
  if (!name) throw new Error(`Немає української назви класу ${className}`);
  return name;
}

export function buildApothecaryPlan(source: ApothecarySource, uk: ApothecaryTranslation, ruleset: Ruleset, bookSpells: SpellRow[], coreSpells: string[]): ApothecaryPlan {
  const ownFeatures = source.features.filter((feature) => isInRuleset(feature, ruleset) && !feature.sharedFeature?.[ruleset]);

  return {
    ruleset,
    classRow: buildClassRow(source, uk, ruleset),
    features: ownFeatures.map((feature, index) => buildFeatureRow(feature, uk.features[feature.key], ruleset, index, buildClassFeatureEngName)),
    sharedFeatureLinks: collectSharedFeatureLinks(source.features, ruleset),
    choiceGroups: [
      ...source.choiceGroups.map((group) => buildChoiceGroupRow(group, uk.choiceGroups[group.key], ruleset)),
      buildToolChoiceGroup(source, ruleset),
    ],
    subclasses: source.subclasses.map((subclass) => buildSubclassRow(subclass, uk.subclasses[subclass.enum], ruleset)),
    choiceReplacements: source.choiceReplacements.map((replacement) => buildChoiceReplacementRow(source, uk, replacement, ruleset)),
    startingEquipment: source.startingEquipment[ruleset].map((row, index) => ({
      ...row,
      seedIndex: source.startingEquipment.firstSeedIndexByRuleset[ruleset] + index,
    })),
    bookSpells,
    classListSpellsEng: coreSpells.map((engName) => resolveSpellEngName(engName, ruleset)),
  };
}

export function resolveSpellEngName(engName: string, ruleset: Ruleset): string {
  return ruleset === "RULES_2024" ? (SPELL_RENAMES_2024[engName] ?? engName) : engName;
}

function isInRuleset(feature: SourceFeature, ruleset: Ruleset): boolean {
  return !feature.rulesets || feature.rulesets.includes(ruleset);
}

function buildClassRow(source: ApothecarySource, uk: ApothecaryTranslation, ruleset: Ruleset) {
  const shape = source.class;
  const edition = shape.byRuleset[ruleset];
  const description = [uk.class.description, ruleset === "RULES_2024" ? uk.class.adaptationNote : null].filter(Boolean).join("\n\n");
  const multiclassReqs = ruleset === "RULES_2024"
    ? { score: shape.multiclassReqs.score, choice: shape.multiclassReqs.required }
    : shape.multiclassReqs;

  return {
    name: shape.enumByRuleset[ruleset],
    ruleset,
    hitDie: shape.hitDie,
    primaryCastingStat: shape.primaryCastingStat,
    spellcastingType: "PACT",
    subclassLevel: shape.subclassLevel,
    abilityScoreUpLevels: edition.abilityScoreUpLevels,
    epicBoonLevel: edition.epicBoonLevel ?? null,
    weapon_mastery_progression: [],
    multiclassReqs,
    savingThrows: shape.savingThrows,
    skillProficiencies: shape.skillProficiencies,
    toolProficiencies: [],
    toolToChooseCount: shape.toolChoice.anyCount,
    armorProficiencies: shape.armorProficiencies,
    weaponProficiencies: ruleset === "RULES_2024" ? { type: shape.weaponProficiencies } : shape.weaponProficiencies,
    weaponProficienciesSpecial: { specific: shape.weaponProficienciesSpecific },
    sortOrder: shape.sortOrder,
    description,
  };
}

function buildClassFeatureEngName(engName: string, ruleset: Ruleset): string {
  return ruleset === "RULES_2024" ? `${CLASS_ENG_NAME}: ${engName} (2024)` : `${engName} (${CLASS_ENG_NAME})`;
}

export function buildFeatureRow(
  feature: Omit<SourceFeature, "level"> & { level: number },
  text: UkText | undefined,
  ruleset: Ruleset,
  displayOrder: number,
  toEngName: (engName: string, ruleset: Ruleset) => string,
): FeatureRow {
  if (!text) throw new Error(`Немає перекладу ${feature.key} (${ruleset})`);
  const description = text.descriptionByRuleset?.[ruleset] ?? text.description;
  if (!description) throw new Error(`Немає опису ${feature.key} (${ruleset})`);

  const data: FeatureRow["data"] & ReturnType<typeof buildMechanics> = {
    name: text.name,
    description,
    shortDescription: text.shortDescription ?? text.name,
    displayType: feature.displayType,
    limitedUsesPer: feature.limitedUsesPer ?? null,
    usesCount: feature.usesCount ?? null,
    usesCountSpecial: feature.usesCountSpecial ?? null,
    speedBonus: null,
    usesPoolKey: feature.usesPoolKey ?? null,
    ruleset,
    ...buildMechanics(feature),
  };

  return {
    engName: toEngName(feature.engName, ruleset),
    level: feature.level,
    displayOrder,
    grantsSpellSlots: feature.grantsSpellSlots ?? false,
    data,
  };
}

/// Bedside Manner і Medical Expertise дають і володіння, і подвоєний бонус без вибору — `fixed` каже серверу нарахувати їх самому.
function buildMechanics(source: SourceMechanics) {
  return {
    skillProficiencies: source.skillProficiencies ?? Prisma.DbNull,
    skillExpertises: source.skillExpertises ? { count: source.skillExpertises.length, options: source.skillExpertises, fixed: true } : Prisma.DbNull,
    weaponProficiencies: source.weaponProficiencies ? { type: source.weaponProficiencies } : Prisma.DbNull,
    armorProficiencies: source.armorProficiencies ?? [],
    toolProficiencies: source.toolProficiencies ?? [],
    savingThrows: source.savingThrows ?? [],
    damageResistances: source.damageResistances ?? [],
    languagesToChooseCount: source.languagesToChooseCount ?? 0,
    givesLanguages: source.givesLanguages ?? [],
    weaponProficienciesSpecial: source.weaponProficienciesSpecific ? { specific: source.weaponProficienciesSpecific } : Prisma.DbNull,
  };
}

function collectSharedFeatureLinks(features: SourceFeature[], ruleset: Ruleset) {
  return features.flatMap((feature) => {
    const engName = feature.sharedFeature?.[ruleset];
    return engName && isInRuleset(feature, ruleset) ? [{ engName, level: feature.level }] : [];
  });
}

function buildChoiceGroupRow(group: SourceChoiceGroup, uk: UkChoiceGroup | undefined, ruleset: Ruleset): ChoiceGroupRow {
  if (!uk) throw new Error(`Немає перекладу групи виборів ${group.key}`);
  if (!group.options) throw new Error(`Група ${group.key} без варіантів`);

  return {
    groupName: uk.groupName,
    levelsGranted: Object.keys(group.picksAtLevel).map(Number).sort((a, b) => a - b),
    options: group.options.map((option, index) => {
      const optionNameEng = `${group.groupNameEng}: ${option.engName}${ruleset === "RULES_2024" ? " (2024)" : ""}`;
      const feature = buildFeatureRow(
        { ...option, level: 0, engName: optionNameEng, displayType: option.displayType ?? ["PASSIVE"] },
        uk.options[option.key],
        ruleset,
        index,
        (engName) => (ruleset === "RULES_2024" ? `${CLASS_ENG_NAME} Choice: ${engName}` : engName),
      );
      return {
        optionNameEng,
        optionName: uk.options[option.key].name,
        groupName: uk.groupName,
        prerequisites: option.prerequisites ?? null,
        effectAbility: null,
        spellsEng: (option.spellsEng ?? []).map((engName) => resolveSpellEngName(engName, ruleset)),
        feature,
      };
    }),
  };
}

function buildToolChoiceGroup(source: ApothecarySource, ruleset: Ruleset): ChoiceGroupRow {
  const className = source.class.enumByRuleset[ruleset];

  return {
    groupName: CHOICE_GROUPS.CLASS_TOOLS,
    levelsGranted: [1],
    options: source.class.toolChoice.oneOf.map((tool, index) => {
      const name = toolTranslations[tool as keyof typeof toolTranslations] ?? tool;
      return {
        optionNameEng: `${ruleset === "RULES_2024" ? "Class Tool 2024" : "Class Tool"} (${className}: ${tool})`,
        optionName: name,
        groupName: CHOICE_GROUPS.CLASS_TOOLS,
        prerequisites: null,
        effectAbility: null,
        spellsEng: [],
        feature: buildFeatureRow(
          { key: tool, level: 0, engName: `Tool Proficiency: ${tool}`, displayType: ["PASSIVE"], toolProficiencies: [tool] },
          { name, description: `Ви володієте цим інструментом: ${name}.`, shortDescription: name },
          ruleset,
          index,
          (engName) => (ruleset === "RULES_2024" ? `${engName} (2024)` : engName),
        ),
      };
    }),
  };
}

function buildSubclassRow(subclass: SourceSubclass, uk: ApothecaryTranslation["subclasses"][string] | undefined, ruleset: Ruleset): ApothecarySubclassRow {
  if (!uk) throw new Error(`Немає перекладу підкласу ${subclass.enum}`);
  const toEngName = (engName: string, edition: Ruleset) =>
    edition === "RULES_2024" ? `${CLASS_ENG_NAME} ${subclass.engName}: ${engName} (2024)` : `${engName} (${CLASS_ENG_NAME} ${subclass.engName})`;
  const optionGroups = (subclass.choiceGroups ?? []).filter((group) => group.options);
  const isPact2014 = ruleset === "RULES_2014";

  return {
    name: subclass.enum,
    description: uk.description,
    spellcastingType: isPact2014 ? "PACT" : "NONE",
    primaryCastingStat: isPact2014 ? "INT" : null,
    grantsSpells: isPact2014,
    features: subclass.features.map((feature, index) => buildFeatureRow(feature, uk.features[feature.key], ruleset, index, toEngName)),
    choiceGroups: optionGroups.map((group) => buildChoiceGroupRow(group, uk.choiceGroups?.[group.key], ruleset)),
    spells: collectSubclassSpells(subclass).map((spell) => ({ ...spell, spellEng: resolveSpellEngName(spell.spellEng, ruleset) })),
  };
}

function collectSubclassSpells(subclass: SourceSubclass) {
  const featureSpells = subclass.features.flatMap((feature) =>
    [...(feature.cantripsEng ?? []), ...(feature.spellsEng ?? [])].map((spellEng) => ({ classLevel: feature.level, spellEng })),
  );
  return [...subclass.preparedSpells, ...featureSpells];
}

function buildChoiceReplacementRow(
  source: ApothecarySource,
  uk: ApothecaryTranslation,
  replacement: ApothecarySource["choiceReplacements"][number],
  ruleset: Ruleset,
): ChoiceReplacementRow {
  const group = findChoiceGroupRow(source, uk, replacement.groupKey, ruleset);
  const title = uk.choiceReplacements[replacement.key];
  if (!title) throw new Error(`Немає перекладу заміни ${replacement.key}`);

  return {
    seedIndex: replacement.seedIndex + (ruleset === "RULES_2024" ? SEED_INDEX_OFFSET_2024 : 0),
    title,
    grantedOnLevels: replacement.levels,
    replacesChoiceGroup: group.groupName,
    appearsOnlyIfOptionNamesEng: group.options.map((option) => option.optionNameEng),
  };
}

function findChoiceGroupRow(source: ApothecarySource, uk: ApothecaryTranslation, groupKey: string, ruleset: Ruleset): ChoiceGroupRow {
  const classGroup = source.choiceGroups.find((group) => group.key === groupKey);
  if (classGroup) return buildChoiceGroupRow(classGroup, uk.choiceGroups[groupKey], ruleset);

  for (const subclass of source.subclasses) {
    const subclassGroup = subclass.choiceGroups?.find((group) => group.key === groupKey);
    if (subclassGroup) return buildChoiceGroupRow(subclassGroup, uk.subclasses[subclass.enum]?.choiceGroups?.[groupKey], ruleset);
  }
  throw new Error(`Немає групи виборів ${groupKey}`);
}

export async function seedApothecary(prisma: PrismaClient, apply: boolean): Promise<SeedReport[]> {
  const source = readApothecarySource();
  const coreSpells = readClassListCoreSpells();
  const reports: SeedReport[] = [];

  for (const ruleset of APOTHECARY_RULESETS) {
    const plan = buildApothecaryPlan(source, readApothecaryTranslation(ruleset), ruleset, readBookSpells(source, ruleset), coreSpells);
    const released = APOTHECARY_RELEASED_RULESETS.includes(ruleset);
    const write = released ? writePlan : writeBookSpells;
    reports.push(apply ? await prisma.$transaction((tx) => write(tx, plan), { timeout: 300_000 }) : await describePlan(prisma, plan, released));
  }

  return reports;
}

async function describePlan(prisma: Client, plan: ApothecaryPlan, released: boolean): Promise<SeedReport> {
  const report: SeedReport = { ruleset: plan.ruleset, created: [], updated: [] };
  const spellNames = plan.bookSpells.map((spell) => spell.engName);
  const existingSpells = new Set((await prisma.spell.findMany({ where: { engName: { in: spellNames }, ruleset: plan.ruleset }, select: { engName: true } })).map((row) => row.engName));
  for (const engName of spellNames) (existingSpells.has(engName) ? report.updated : report.created).push(`заклинання ${engName}`);
  if (!released) return report;

  const classExists = await prisma.class.findFirst({ where: { name: plan.classRow.name as never, ruleset: plan.ruleset } });
  (classExists ? report.updated : report.created).push(`клас ${plan.classRow.name}`);
  const featureNames = collectPlanFeatures(plan).map((feature) => feature.engName);
  const existing = new Set((await prisma.feature.findMany({ where: { engName: { in: featureNames } }, select: { engName: true } })).map((row) => row.engName));
  for (const engName of featureNames) (existing.has(engName) ? report.updated : report.created).push(`риса ${engName}`);

  return report;
}

function collectPlanFeatures(plan: ApothecaryPlan): FeatureRow[] {
  const optionFeatures = (groups: ChoiceGroupRow[]) => groups.flatMap((group) => group.options.map((option) => option.feature));
  return [
    ...plan.features,
    ...optionFeatures(plan.choiceGroups),
    ...plan.subclasses.flatMap((subclass) => [...subclass.features, ...optionFeatures(subclass.choiceGroups)]),
  ];
}

async function writeBookSpells(tx: Client, plan: ApothecaryPlan): Promise<SeedReport> {
  const report: SeedReport = { ruleset: plan.ruleset, created: [], updated: [] };
  for (const spell of plan.bookSpells) await upsertBookSpell(tx, spell, plan.ruleset, report);
  return report;
}

async function writePlan(tx: Client, plan: ApothecaryPlan): Promise<SeedReport> {
  const report = await writeBookSpells(tx, plan);
  await addClassToCoreSpells(tx, plan.classListSpellsEng, plan.ruleset);

  const classId = await upsertClass(tx, plan, report);
  await linkClassFeatures(tx, classId, plan, report);
  await linkSharedFeatures(tx, classId, plan);
  for (const group of plan.choiceGroups) await linkChoiceGroup(tx, { classId }, group, plan.ruleset, report);

  for (const subclass of plan.subclasses) {
    const subclassId = await writeSubclass(tx, classId, subclass, plan.ruleset, report);
    await linkSubclassSpells(tx, subclassId, subclass.spells, plan.ruleset);
  }
  for (const replacement of plan.choiceReplacements) await upsertChoiceReplacement(tx, classId, replacement, plan.ruleset, report);
  for (const row of plan.startingEquipment) await upsertStartingEquipment(tx, classId, row, plan.ruleset);
  return report;
}

export async function upsertBookSpell(tx: Client, spell: SpellRow, ruleset: Ruleset, report: SeedReport, source: "SCGTD" | "DODK" = "SCGTD") {
  const where = { engName_ruleset: { engName: spell.engName, ruleset } };
  const existing = await tx.spell.findUnique({ where, select: { spellId: true } });
  const { classesUk, ...fields } = spell;
  const data = { ...fields, source, ruleset };
  const row = await tx.spell.upsert({ where, update: data, create: data });
  (existing ? report.updated : report.created).push(`заклинання ${spell.engName}`);

  await tx.spellClasses.deleteMany({ where: { spellId: row.spellId, className: { in: BASE_CLASS_NAMES_UK } } });
  if (classesUk.length) {
    await tx.spellClasses.createMany({ data: classesUk.map((className) => ({ spellId: row.spellId, className, ruleset, source: null })) });
  }
}

async function addClassToCoreSpells(tx: Client, spellsEng: string[], ruleset: Ruleset) {
  const spells = await findSpellsByEngName(tx, spellsEng, ruleset);
  const listed = new Set(
    (await tx.spellClasses.findMany({
      where: { spellId: { in: spells.map((spell) => spell.spellId) }, className: APOTHECARY_CLASS_NAME_UK, ruleset },
      select: { spellId: true },
    })).map((row) => row.spellId),
  );
  const missing = spells.filter((spell) => !listed.has(spell.spellId));
  if (missing.length) {
    await tx.spellClasses.createMany({ data: missing.map((spell) => ({ spellId: spell.spellId, className: APOTHECARY_CLASS_NAME_UK, ruleset, source: null })) });
  }
}

export async function linkSubclassSpells(tx: Client, subclassId: number, spells: ApothecarySubclassRow["spells"], ruleset: Ruleset) {
  const rows = await findSpellsByEngName(tx, spells.map((spell) => spell.spellEng), ruleset);
  const idByEngName = new Map(rows.map((row) => [row.engName.toLowerCase(), row.spellId]));

  for (const spell of spells) {
    const spellId = idByEngName.get(spell.spellEng.toLowerCase())!;
    await tx.subclassSpell.upsert({
      where: { unique_subclass_spell: { subclassId, spellId } },
      update: { classLevel: spell.classLevel, ruleset },
      create: { subclassId, spellId, classLevel: spell.classLevel, ruleset },
    });
  }
}

export async function findSpellsByEngName(tx: Client, spellsEng: string[], ruleset: Ruleset) {
  const spells = await tx.spell.findMany({
    where: { ruleset, OR: spellsEng.map((engName) => ({ engName: { equals: engName, mode: "insensitive" as const } })) },
    select: { spellId: true, engName: true },
  });
  const found = new Set(spells.map((spell) => spell.engName.toLowerCase()));
  const missing = spellsEng.filter((engName) => !found.has(engName.toLowerCase()));
  if (missing.length) throw new Error(`Заклинань ${missing.join(", ")} (${ruleset}) немає в базі`);
  return spells;
}

