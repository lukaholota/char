/**
 * O54 — приймання Аптекаря 2014: персонажі будуються справжніми `createCharacter` / `levelUpCharacter`,
 * числа читаються тими самими функціями, що й лист.
 */

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { BackgroundCategory, Classes, Races, Subclasses } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { PersFormData } from "@/lib/zod/schemas/persCreateSchema";
import { minimalForm } from "../helpers/build-form";
import { withCreationSpells, withLevelUpSpells } from "../helpers/creation-spells";
import { minimalLevelUpForm, type LevelUpFormData } from "../helpers/levelup-form";
import { backgroundByName, classByName, raceByName, subclassByName } from "../helpers/seed-lookup";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { auth } from "@/lib/auth";
import { createCharacter } from "@/lib/actions/character";
import { levelUpCharacter } from "@/lib/actions/levelup";
import { PERS_SHEET_INCLUDE } from "@/server/db/pers-sheet-include";
import { loadPersSpellcastingSources } from "@/server/db/spell-sources";
import { applyActiveStates } from "@/lib/logic/active-states";
import { buildSpellcastingStatRows } from "@/lib/logic/spellcasting-stats";
import { findPactSlots, type SpellcastingPersLike } from "@/lib/logic/spell-logic";
import { findPoolProviderForPers } from "@/server/db/resource-pool-provider";
import { calculateMaxUsesForFeature } from "@/lib/logic/feature-resources";
import type { PersWithRelations } from "@/lib/actions/pers";

vi.setConfig({ testTimeout: 120_000 });

const THEORIES = "Езотеричні теорії";
const STRAINS = "Мутантні штами";
const TOO_LOW_LEVEL = "Цей варіант доступний лише з вищого рівня класу";
/// Людина 2014 дає +1 до всього: Інтелект 16 — модифікатор +3, СК 8 + 2 + 3 = 13.
const SCORES = { STR: 9, DEX: 13, CON: 13, INT: 15, WIS: 11, CHA: 9 };

let apothecaryClassId: number;
let spellIdByName: Map<string, number>;
const built: Record<string, number> = {};
let forgedTheoryError: string | null;

beforeAll(async () => {
  await resetUserData();
  const user = await prisma.user.create({ data: { email: "apothecary-2014@holota.family", name: "apothecary" } });
  vi.mocked(auth).mockResolvedValue({ user: { email: user.email } } as never);
  apothecaryClassId = (await classByName(Classes.APOTHECARY_2014)).classId;
  const spells = await prisma.spell.findMany({ where: { ruleset: "RULES_2014" }, select: { spellId: true, engName: true } });
  spellIdByName = new Map(spells.map((spell) => [spell.engName, spell.spellId]));

  built.chemist = await createOrThrow(await buildStart(Subclasses.APOTHECARY_CHEMIST, ["Ray of Frost"]));
  built.exorcist = await createOrThrow(await buildStart(Subclasses.APOTHECARY_EXORCIST, ["Guidance"]));
  forgedTheoryError = await tryLevelUp(built.chemist, { classChoiceSelections: { [THEORIES]: await findOptionIds(["Esoteric Theory: Acquired Tolerance", "Esoteric Theory: Adrenaline Surge"]) } });
  await levelUp(built.chemist, { classChoiceSelections: { [THEORIES]: await findOptionIds(["Esoteric Theory: Acquired Tolerance", "Esoteric Theory: Anatomical Precision"]) } });

  built.pathogenist = await createOrThrow(await buildStart(Subclasses.APOTHECARY_PATHOGENIST));
  await levelUp(built.pathogenist, { classChoiceSelections: { [THEORIES]: await findOptionIds(["Esoteric Theory: Bedside Manner", "Esoteric Theory: Combat Medic"]) } });
  await levelUp(built.pathogenist, { subclassChoiceSelections: { [STRAINS]: await findOptionIds(["Mutant Strain: Fatigue", "Mutant Strain: Shivers"]) } });

  built.alienist = await createOrThrow(await buildStart(Subclasses.APOTHECARY_ALIENIST));
  await levelUp(built.alienist, { classChoiceSelections: { [THEORIES]: await findOptionIds(["Esoteric Theory: Bedside Manner", "Esoteric Theory: Combat Medic"]) } });
  await levelUp(built.alienist, {});
}, 240_000);

afterAll(disconnectDatabase);

describe("AP-001 — Хімік", () => {
  it("слоти пакту за таблицею: 1 на 1-му рівні, 2 на 2-му; СК 13 від Інтелекту", async () => {
    expect(findPactSlots((await readSheetPers(built.exorcist)) as unknown as SpellcastingPersLike)).toEqual({ slots: 1, level: 1 });
    const pers = await readSheetPers(built.chemist);
    expect(findPactSlots(pers as unknown as SpellcastingPersLike)).toEqual({ slots: 2, level: 1 });
    const rows = buildSpellcastingStatRows(pers, await loadPersSpellcastingSources(built.chemist));
    expect(rows.find((row) => row.key === "APOTHECARY_2014")).toMatchObject({ ability: "INT", saveDC: 13 });
  });

  it("Хімічна сполука — обране замовляння втілення з рядком джерела риси", async () => {
    const row = await prisma.persSpell.findFirst({ where: { persId: built.chemist, sourceName: "Chemist: Chemical Compound (2014)" }, select: { spell: { select: { engName: true } } } });
    expect(row?.spell.engName).toBe("Ray of Frost");
  });

  it("сервер не приймає замовляння виклику чи клірика як Хімічну сполуку", async () => {
    for (const engName of ["Acid Splash", "Sacred Flame"]) {
      expect(await tryCreate(await buildStart(Subclasses.APOTHECARY_CHEMIST, [engName])), engName).toBeTruthy();
    }
  });
});

describe("AP-002 — Екзорцист 1", () => {
  it("Духовні студії дають обране замовляння клірика", async () => {
    const row = await prisma.persSpell.findFirst({ where: { persId: built.exorcist, sourceName: "Exorcist: Spiritual Study (2014)" }, select: { spell: { select: { engName: true } } } });
    expect(row?.spell.engName).toBe("Guidance");
  });

  it("замовляння не зі списку клірика сервер відхиляє", async () => {
    expect(await tryCreate(await buildStart(Subclasses.APOTHECARY_EXORCIST, ["Fire Bolt"]))).toBeTruthy();
  });
});

describe("AP-003 — Езотеричні теорії на 2-му", () => {
  it("дві теорії; теорію з 6-го рівня сервер не приймає навіть у підробленому запиті", async () => {
    expect(forgedTheoryError).toBe(TOO_LOW_LEVEL);
    expect(await countChoices(built.chemist, THEORIES)).toBe(2);
  });
});

describe("AP-004 — Патогеніст 3", () => {
  it("два мутантні штами, експертиза Bedside Manner без вибору і два слоти пакту 2-го рівня", async () => {
    expect(await countChoices(built.pathogenist, STRAINS)).toBe(2);
    const expertise = await prisma.persSkill.findMany({ where: { persId: built.pathogenist, proficiencyType: "EXPERTISE" }, select: { name: true } });
    expect(expertise.map((skill) => skill.name).sort()).toEqual(["INSIGHT", "PERSUASION"]);
    const pers = await readSheetPers(built.pathogenist);
    expect(findPactSlots(pers as unknown as SpellcastingPersLike)).toEqual({ slots: 2, level: 2 });
  });
});

describe("AP-005 — Алієніст 3", () => {
  it("психічних очок 4", async () => {
    expect(await findPoolMaximum(built.alienist, "PSYCHIC_POINTS")).toBe(4);
  });
});

describe("AP-006 — риси Аптекаря не спільні з рисами інших класів", () => {
  it("спільна лише Ability Score Improvement — сідер оновлює рису за англійською назвою і переписав би чужу", async () => {
    const classIds = (await prisma.class.findMany({ where: { name: { in: [Classes.APOTHECARY_2014, Classes.APOTHECARY_2024] } }, select: { classId: true } })).map((row) => row.classId);
    const linkedTo = (classId: { in: number[] } | { notIn: number[] }) => ({
      OR: [{ classFeatures: { some: { classId } } }, { subclassFeatures: { some: { subclass: { classId } } } }],
    });
    const shared = await prisma.feature.findMany({ where: { AND: [linkedTo({ in: classIds }), linkedTo({ notIn: classIds })] }, select: { engName: true } });
    expect(shared.map((feature) => feature.engName)).toEqual(["Ability Score Improvement"]);
  });
});

async function buildStart(subclass: Subclasses, featureCantrips?: string[]): Promise<PersFormData> {
  const [race, background, chosenSubclass] = await Promise.all([
    raceByName(Races.HUMAN_2014),
    backgroundByName(BackgroundCategory.HERMIT),
    subclassByName(apothecaryClassId, subclass),
  ]);
  return withCreationSpells(
    minimalForm({
      raceId: race.raceId,
      classId: apothecaryClassId,
      backgroundId: background.backgroundId,
      subclassId: chosenSubclass.subclassId,
      asi: Object.entries(SCORES).map(([ability, value]) => ({ ability, value })),
      ...(featureCantrips ? { classOptionSpellIds: featureCantrips.map(findSpellId) } : {}),
    }),
  );
}

function findSpellId(engName: string): number {
  const id = spellIdByName.get(engName);
  if (!id) throw new Error(`немає заклинання 2014 «${engName}»`);
  return id;
}

async function tryCreate(form: PersFormData): Promise<string | null> {
  const created = await createCharacter(form);
  return "error" in created && created.error ? created.error : null;
}

async function createOrThrow(form: PersFormData): Promise<number> {
  const created = await createCharacter(form);
  if ("error" in created && created.error) throw new Error(`createCharacter: ${created.error}`);
  return created.persId!;
}

async function tryLevelUp(persId: number, extra: Partial<LevelUpFormData>): Promise<string | null> {
  const result = await levelUpCharacter(persId, await withLevelUpSpells(persId, minimalLevelUpForm({ classId: apothecaryClassId, ...extra })));
  return result && "error" in result && result.error ? result.error : null;
}

async function levelUp(persId: number, extra: Partial<LevelUpFormData>) {
  const error = await tryLevelUp(persId, extra);
  if (error) throw new Error(`levelUp: ${error}`);
}

async function findOptionIds(optionNamesEng: string[]): Promise<number[]> {
  const options = await prisma.choiceOption.findMany({ where: { optionNameEng: { in: optionNamesEng }, ruleset: "RULES_2014" }, select: { choiceOptionId: true } });
  if (options.length !== optionNamesEng.length) throw new Error(`Немає варіантів ${optionNamesEng.join(", ")}`);
  return options.map((option) => option.choiceOptionId);
}

async function readSheetPers(persId: number): Promise<PersWithRelations> {
  const pers = await prisma.pers.findUniqueOrThrow({ where: { persId }, include: PERS_SHEET_INCLUDE });
  return applyActiveStates(pers as unknown as PersWithRelations);
}

async function findPoolMaximum(persId: number, poolKey: string): Promise<number | null> {
  const provider = await findPoolProviderForPers({ persId, poolKey });
  const pers = await prisma.pers.findUniqueOrThrow({ where: { persId }, include: { multiclasses: true } });
  return provider ? calculateMaxUsesForFeature(pers, provider) : null;
}

async function countChoices(persId: number, groupName: string): Promise<number> {
  const pers = await prisma.pers.findUniqueOrThrow({ where: { persId }, select: { choiceOptions: { where: { groupName }, select: { choiceOptionId: true } } } });
  return pers.choiceOptions.length;
}
