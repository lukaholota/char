/// O56: розширені списки Космосу, Плоті й Порушника — рядки `spell_classes` з назвою підкласу, як у покровителів PHB.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import { classTranslations } from "../../src/lib/refs/translation";
import {
  type SourceFeature,
  type SpellRow,
  buildFeatureRow,
  findSpellsByEngName,
  linkSubclassSpells,
  upsertBookSpell,
} from "./apothecary";
import {
  type BloodHunterSeedReport as SeedReport,
  type Client,
  type FeatureRow,
  type SubclassRow,
  linkFeatureSpells,
  writeSubclass,
} from "./bloodHunter";
import { translateSubclass2014 } from "./subclassSpellLists2014";

const CARRIER_DIRECTORY = "data/drakkenheim-subclasses";
const RULESET = "RULES_2014" as const;
const SPELL_FILES = { RULES_2014: "data/2014/spells.json", RULES_2024: "data/2024/normalized/spells.json" } as const;

type Ruleset = keyof typeof SPELL_FILES;
type Casting = Pick<SubclassRow, "spellcastingType" | "primaryCastingStat">;

const CASTING_BY_CLASS: Partial<Record<string, Casting>> = {
  BARD_2014: { spellcastingType: "FULL", primaryCastingStat: "CHA" },
  CLERIC_2014: { spellcastingType: "FULL", primaryCastingStat: "WIS" },
  DRUID_2014: { spellcastingType: "FULL", primaryCastingStat: "WIS" },
  PALADIN_2014: { spellcastingType: "HALF", primaryCastingStat: "CHA" },
  RANGER_2014: { spellcastingType: "HALF", primaryCastingStat: "WIS" },
  SORCERER_2014: { spellcastingType: "FULL", primaryCastingStat: "CHA" },
  WARLOCK_2014: { spellcastingType: "PACT", primaryCastingStat: "CHA" },
  WIZARD_2014: { spellcastingType: "FULL", primaryCastingStat: "INT" },
};

const CASTING_BY_SUBCLASS: Partial<Record<string, Casting>> = {
  WAY_OF_THE_ARCANE_HAND: { spellcastingType: "THIRD", primaryCastingStat: "WIS" },
};

type CarrierFeature = SourceFeature & { featureSpellsEng?: string[] };

type CarrierSubclass = {
  enum: string;
  className: string;
  engName: string;
  grantedSpells: Array<{ classLevel: number; spellEng: string }>;
  expandedSpells: Array<{ spellLevel: number; spellEng: string }>;
  features: CarrierFeature[];
};

export type DrakkenheimSource = {
  subclasses: CarrierSubclass[];
  spells: Array<{ engName: string; classes: string[] }>;
};

type UkText = { name: string; shortDescription: string; description: string };

export type DrakkenheimTranslation = {
  subclasses: Record<string, { name: string; description: string; features: Record<string, UkText> }>;
};

export type DrakkenheimSubclassPlan = {
  className: string;
  row: SubclassRow;
  grantedSpells: CarrierSubclass["grantedSpells"];
  featureSpells: Array<{ engName: string; spellsEng: string[] }>;
  expandedList: { label: string; spellsEng: string[] } | null;
};

export type DrakkenheimPlan = {
  spells: Record<Ruleset, SpellRow[]>;
  subclasses: DrakkenheimSubclassPlan[];
};

export function readDrakkenheimSource(root = process.cwd()): DrakkenheimSource {
  return JSON.parse(readFileSync(join(root, CARRIER_DIRECTORY, "subclasses.json"), "utf-8"));
}

export function readDrakkenheimTranslation(root = process.cwd()): DrakkenheimTranslation {
  return JSON.parse(readFileSync(join(root, CARRIER_DIRECTORY, "uk-2014.json"), "utf-8"));
}

export function readDodSpells(source: DrakkenheimSource, ruleset: Ruleset, root = process.cwd()): SpellRow[] {
  const rows = (JSON.parse(readFileSync(join(root, SPELL_FILES[ruleset]), "utf-8")) as Array<Record<string, unknown>>).filter((row) => row.source === "DODK");
  if (rows.length !== source.spells.length) throw new Error(`У ${SPELL_FILES[ruleset]} ${rows.length} заклинань DoDk, у носії ${source.spells.length}`);
  const classesByEng = new Map(source.spells.map((spell) => [spell.engName, spell.classes]));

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
      classesUk: ruleset === "RULES_2024" ? (row.classes as string[]) : carrierClasses.map(translateClass2014),
    };
  });
}

function translateClass2014(className: string): string {
  const name = (classTranslations as Partial<Record<string, string>>)[`${className}_2014`];
  if (!name) throw new Error(`Немає української назви класу ${className}`);
  return name;
}

export function buildDrakkenheimPlan(source: DrakkenheimSource, uk: DrakkenheimTranslation, spells: Record<Ruleset, SpellRow[]>): DrakkenheimPlan {
  return { spells, subclasses: source.subclasses.map((subclass) => buildSubclassPlan(subclass, uk.subclasses[subclass.enum])) };
}

function buildSubclassPlan(subclass: CarrierSubclass, uk: DrakkenheimTranslation["subclasses"][string] | undefined): DrakkenheimSubclassPlan {
  if (!uk) throw new Error(`Немає перекладу підкласу ${subclass.enum}`);
  const toEngName = (engName: string) => `${engName} (${subclass.engName})`;
  const features = subclass.features.map((feature, index) => buildFeatureRow(feature, uk.features[feature.key], RULESET, index, toEngName));

  return {
    className: subclass.className,
    row: { name: subclass.enum, description: uk.description, ...findCasting(subclass), features, choiceGroups: [] },
    grantedSpells: subclass.grantedSpells,
    featureSpells: subclass.features.filter((feature) => feature.featureSpellsEng?.length).map((feature) => ({ engName: toEngName(feature.engName), spellsEng: feature.featureSpellsEng! })),
    expandedList: subclass.expandedSpells.length ? { label: translateSubclass2014(subclass.enum), spellsEng: subclass.expandedSpells.map((spell) => spell.spellEng) } : null,
  };
}

function findCasting(subclass: CarrierSubclass): Casting & { grantsSpells: boolean } {
  const casting = CASTING_BY_SUBCLASS[subclass.enum] ?? CASTING_BY_CLASS[subclass.className];
  return casting ? { ...casting, grantsSpells: true } : { spellcastingType: "NONE", primaryCastingStat: null, grantsSpells: false };
}

export async function seedDrakkenheimSubclasses(prisma: PrismaClient, apply: boolean): Promise<SeedReport[]> {
  const source = readDrakkenheimSource();
  const spells = { RULES_2014: readDodSpells(source, "RULES_2014"), RULES_2024: readDodSpells(source, "RULES_2024") };
  const plan = buildDrakkenheimPlan(source, readDrakkenheimTranslation(), spells);
  return apply ? prisma.$transaction((tx) => writePlan(tx, plan), { timeout: 300_000 }) : describePlan(prisma, plan);
}

async function describePlan(prisma: Client, plan: DrakkenheimPlan): Promise<SeedReport[]> {
  const reports: SeedReport[] = [];
  for (const ruleset of Object.keys(SPELL_FILES) as Ruleset[]) {
    const report: SeedReport = { ruleset, created: [], updated: [] };
    const names = plan.spells[ruleset].map((spell) => spell.engName);
    const existing = new Set((await prisma.spell.findMany({ where: { engName: { in: names }, ruleset }, select: { engName: true } })).map((row) => row.engName));
    for (const engName of names) (existing.has(engName) ? report.updated : report.created).push(`заклинання ${engName}`);
    reports.push(report);
  }

  const report = reports[0];
  const subclassNames = plan.subclasses.map((subclass) => subclass.row.name);
  const existingSubclasses = new Set((await prisma.subclass.findMany({ where: { ruleset: RULESET, name: { in: subclassNames as never[] } }, select: { name: true } })).map((row) => String(row.name)));
  for (const name of subclassNames) (existingSubclasses.has(name) ? report.updated : report.created).push(`підклас ${name}`);

  const featureNames = plan.subclasses.flatMap((subclass) => subclass.row.features.map((feature) => feature.engName));
  const existingFeatures = new Set((await prisma.feature.findMany({ where: { engName: { in: featureNames } }, select: { engName: true } })).map((row) => row.engName));
  for (const engName of featureNames) (existingFeatures.has(engName) ? report.updated : report.created).push(`риса ${engName}`);
  return reports;
}

async function writePlan(tx: Client, plan: DrakkenheimPlan): Promise<SeedReport[]> {
  const reports = (Object.keys(SPELL_FILES) as Ruleset[]).map((ruleset): SeedReport => ({ ruleset, created: [], updated: [] }));
  for (const report of reports) {
    for (const spell of plan.spells[report.ruleset]) await upsertBookSpell(tx, spell, report.ruleset, report, "DODK");
  }

  for (const subclass of plan.subclasses) {
    const classId = await findClassId(tx, subclass.className);
    const subclassId = await writeSubclass(tx, classId, subclass.row, RULESET, reports[0]);
    await linkSubclassSpells(tx, subclassId, subclass.grantedSpells, RULESET);
    for (const feature of subclass.featureSpells) await linkFeatureSpells(tx, await findFeatureId(tx, feature.engName), feature.spellsEng, RULESET);
    if (subclass.expandedList) await syncExpandedList(tx, subclass.expandedList);
  }
  return reports;
}

async function findClassId(tx: Client, className: string): Promise<number> {
  const row = await tx.class.findFirst({ where: { name: className as never, ruleset: RULESET }, select: { classId: true } });
  if (!row) throw new Error(`Класу ${className} немає в базі`);
  return row.classId;
}

async function findFeatureId(tx: Client, engName: FeatureRow["engName"]): Promise<number> {
  const row = await tx.feature.findUnique({ where: { engName }, select: { featureId: true } });
  if (!row) throw new Error(`Риси ${engName} немає в базі`);
  return row.featureId;
}

async function syncExpandedList(tx: Client, list: { label: string; spellsEng: string[] }) {
  const wanted = new Set((await findSpellsByEngName(tx, list.spellsEng, RULESET)).map((spell) => spell.spellId));
  const existing = await tx.spellClasses.findMany({ where: { ruleset: RULESET, className: list.label }, select: { classId: true, spellId: true } });
  const present = new Set(existing.map((row) => row.spellId));

  const missing = [...wanted].filter((spellId) => !present.has(spellId));
  if (missing.length) await tx.spellClasses.createMany({ data: missing.map((spellId) => ({ spellId, className: list.label, ruleset: RULESET, source: null })) });
  const extra = existing.filter((row) => !wanted.has(row.spellId)).map((row) => row.classId);
  if (extra.length) await tx.spellClasses.deleteMany({ where: { classId: { in: extra } } });
}
