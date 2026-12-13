import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackgroundCategory, Classes, Races, Ruleset } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { changeBackgroundOfPers } from "@/lib/actions/background-actions";
import { createCharacter } from "@/lib/actions/character";
import { changeRaceOfPers } from "@/lib/actions/race-actions";
import { readFormerBackground, readFormerRace, type RaceWithTraits } from "@/lib/components/originChange/former-origin";
import { buildBackgroundChange, buildRaceChange, readNextBackground, readNextRace } from "@/lib/components/originChange/next-origin";
import type { BackgroundI, FeatPrisma } from "@/lib/types/model-types";
import type { PersFormData } from "@/lib/zod/schemas/persCreateSchema";
import { findOriginChangePers } from "@/server/db/origin-change-pers";
import { duplicatePers } from "@/server/db/pers-actions";
import { minimalForm } from "../helpers/build-form";
import { findRequiredClassChoices2024 } from "../helpers/seed-lookup";

vi.setConfig({ testTimeout: 60_000 });

const BASE_SCORES = { STR: 15, DEX: 14, CON: 13, INT: 12, WIS: 10, CHA: 8 };
const EMPTY_SKILLS = { race: [], selectedClass: [], background: [] };

beforeEach(async () => {
  await resetUserData();
  const user = await prisma.user.create({ data: { email: "origin-choices@holota.family" } });
  vi.mocked(auth).mockResolvedValue({ user: { email: user.email } } as never);
});
afterAll(disconnectDatabase);

describe("персонаж пам'ятає, що дали раса й передісторія", () => {
  it("фея → людина: сайт сам знімає бонуси, обрані під час створення, і запам'ятовує нові", async () => {
    const persId = await create("FAIRY_MPMM", "FIGHTER_2014", "SAGE", {
      racialBonusChoiceSchema: { basicChoices: [pick(0, "WIS", "CHA"), pick(1, "WIS")], tashaChoices: [] },
    });
    const created = await findPers(persId);
    expect(created.scores).toEqual({ ...BASE_SCORES, WIS: 12, CHA: 9 });

    const former = await readFormer(persId);
    expect(former).toMatchObject({ bonusProblem: null, isBonusRecorded: true });

    const human = await loadRace("HUMAN_2014");
    const formData = { raceId: human.raceId } as PersFormData;
    expect(await changeRaceOfPers(persId, buildRaceChange(readNextRace(created, human, [], former, formData), former, formData))).toMatchObject({ success: true });

    const changed = await findPers(persId);
    expect(changed.scores).toEqual({ STR: 16, DEX: 15, CON: 14, INT: 13, WIS: 11, CHA: 9 });
    expect(changed.originChoices).toEqual({ race: { bonus: { isDefaultASI: true, choices: [] }, skills: [], featIds: [] }, background: created.originChoices.background });
  });

  it("варіант людини: пам'ятає навичку й рису, хоч на листі є й інші", async () => {
    const [variant, alert] = await Promise.all([
      prisma.raceVariant.findFirstOrThrow({ where: { name: "HUMAN_VARIANT" } }),
      prisma.feat.findFirstOrThrow({ where: { name: "ALERT", ruleset: "RULES_2014" } }),
    ]);
    const persId = await create("HUMAN_2014", "FIGHTER_2014", "SAGE", {
      raceVariantId: variant.raceVariantId,
      featId: alert.featId,
      racialBonusChoiceSchema: { basicChoices: [pick(0, "STR", "CON")], tashaChoices: [] },
      skillsSchema: { isTasha: false, tashaChoices: [], basicChoices: { ...EMPTY_SKILLS, race: ["STEALTH"], selectedClass: ["ATHLETICS", "SURVIVAL"] } } as never,
    });
    const actor = await prisma.feat.findFirstOrThrow({ where: { name: "ACTOR", ruleset: "RULES_2014" } });
    await prisma.persFeat.create({ data: { persId, featId: actor.featId } });

    expect(await readFormer(persId)).toMatchObject({ removedSkills: ["STEALTH"], chosenSkillCount: 0, removedFeatIds: [alert.featId], hasChosenFeat: false, bonusProblem: null });
    const background = (await findPers(persId)).originChoices.background;
    expect(background?.skills?.toSorted()).toEqual(["ARCANA", "HISTORY"]);
  });

  it("вільний розподіл навичок за Ташею: джерело навичок невідоме, тож сайт його не вигадує", async () => {
    const persId = await create("ELF_2014", "FIGHTER_2014", "SAGE", {
      skillsSchema: { isTasha: true, tashaChoices: ["STEALTH", "ARCANA"], basicChoices: EMPTY_SKILLS } as never,
    });
    const { originChoices } = await findPers(persId);
    expect(originChoices.race).toEqual({ bonus: { isDefaultASI: true, choices: [] } });
    expect(originChoices.background).toEqual({ asi: null });
  });

  it("2024: заміна передісторії знімає записаний розподіл і не чіпає записаного про вид; копія його зберігає", async () => {
    const fighter = await prisma.class.findFirstOrThrow({ where: { name: "FIGHTER_2024" } });
    const persId = await create("ORC_2024", "FIGHTER_2024", "SOLDIER_2024", {
      ruleset: "RULES_2024",
      backgroundAsiChoice: { mode: "+2/+1", plusTwo: "STR", plusOne: "CON" },
      languagesSchema: { languages: ["DWARVISH", "ELVISH"] },
      classChoiceSelections: await findRequiredClassChoices2024(fighter.classId, 1),
    });
    const created = await findPers(persId);
    expect(created.scores).toMatchObject({ STR: 17, CON: 14 });

    const [backgrounds, feats] = await Promise.all([loadBackgrounds("RULES_2024"), loadFeats()]);
    const criminal = backgrounds.find((background) => background.name === "CRIMINAL_2024")!;
    const former = readFormerBackground(created, backgrounds, feats, criminal, null);
    expect(former).toMatchObject({ bonusProblem: null, isBonusRecorded: true, backgroundAsi: { plusTwo: "STR", plusOne: "CON" } });

    const formData = { backgroundAsiChoice: { mode: "+2/+1", plusTwo: "DEX", plusOne: "INT" }, skills: [] } as unknown as PersFormData;
    const change = buildBackgroundChange(created, readNextBackground(created, criminal, feats, former, formData), former, formData);
    expect(await changeBackgroundOfPers(persId, change)).toMatchObject({ success: true });

    const changed = await findPers(persId);
    expect(changed.scores).toEqual({ ...BASE_SCORES, DEX: 16, INT: 13 });
    expect(changed.originChoices).toEqual({ race: created.originChoices.race, background: { asi: formData.backgroundAsiChoice, skills: [] } });

    await duplicatePers(persId);
    const copy = await prisma.pers.findFirstOrThrow({ where: { persId: { not: persId } }, select: { persId: true } });
    expect((await findPers(copy.persId)).originChoices).toEqual(changed.originChoices);
  });
});

function pick(groupIndex: number, ...selectedAbilities: (keyof typeof BASE_SCORES)[]) {
  return { groupIndex, choiceCount: selectedAbilities.length, selectedAbilities };
}

async function create(raceName: Races, className: Classes, backgroundName: BackgroundCategory, overrides: Partial<PersFormData>): Promise<number> {
  const [race, characterClass, background] = await Promise.all([
    prisma.race.findFirstOrThrow({ where: { name: raceName } }),
    prisma.class.findFirstOrThrow({ where: { name: className } }),
    prisma.background.findFirstOrThrow({ where: { name: backgroundName } }),
  ]);
  const created = await createCharacter(minimalForm({ raceId: race.raceId, classId: characterClass.classId, backgroundId: background.backgroundId, ruleset: "RULES_2014", ...overrides }));
  if (!created.persId) throw new Error(`не створився: ${JSON.stringify(created)}`);
  return created.persId;
}

async function findPers(persId: number) {
  return (await findOriginChangePers(persId))!;
}

async function readFormer(persId: number) {
  const pers = await findPers(persId);
  const race = await prisma.race.findUniqueOrThrow({ where: { raceId: pers.race.raceId }, select: { name: true } });
  return readFormerRace(pers, [await loadRace(race.name)], await loadFeats(), null);
}

async function loadRace(name: Races) {
  return (await prisma.race.findFirstOrThrow({ where: { name }, include: { subraces: true, raceVariants: true, raceChoiceOptions: { include: { traits: true } } } })) as unknown as RaceWithTraits;
}

async function loadBackgrounds(ruleset: Ruleset) {
  return (await prisma.background.findMany({ where: { ruleset }, include: { gainsFeats: true } })) as unknown as BackgroundI[];
}

async function loadFeats() {
  return (await prisma.feat.findMany({ include: { grantsFeature: true, featChoiceOptions: true } })) as unknown as FeatPrisma[];
}
