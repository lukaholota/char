import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Races } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { getCreationRaceSpellOffer } from "@/lib/actions/class-actions";
import { changeRaceOfPers } from "@/lib/actions/race-actions";
import { listRacialBonusGroupsOf, readFormerRace, type RaceOriginOf, type RaceWithTraits } from "@/lib/components/originChange/former-origin";
import { buildRaceChange, readNextRace } from "@/lib/components/originChange/next-origin";
import { SkillsEnum } from "@/lib/types/enums";
import type { FeatPrisma } from "@/lib/types/model-types";
import { listOpenRaceOptions } from "@/rules/race-change";
import { findOriginChangePers } from "@/server/db/origin-change-pers";
import type { RaceChangeInput } from "@/server/db/race-change";
import { acquire, createFighter, readCharacter } from "../helpers/sheet-feat-fixtures";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(resetUserData);
afterAll(disconnectDatabase);

describe("заміна раси на листі", () => {
  it("2014: людина → дворф міняє бонуси, риси, мови, володіння й хіти від Статури", async () => {
    const persId = await createFighter({ ruleset: "RULES_2014", level: 3 });
    expect(await changeRaceOfPers(persId, await buildChange(persId, "DWARF_2014", { subrace: "DWARF_HILL_2014" }))).toMatchObject({ success: true });

    const after = await readCharacter(persId);
    expect(after).toMatchObject({ str: 14, dex: 12, con: 15, int: 11, wis: 10, cha: 7, customLanguagesKnown: "Загальна\nДворфська", maxHp: 53 });
    expect(after.features).toEqual(expect.arrayContaining(["Darkvision", "Dwarven Resilience", "Stonecunning"]));
    expect(after.customProficiencies).toContain("Усі обладунки\n");
    expect(await findRaceName(persId)).toBe("DWARF_2014");
  });

  it("2014: варіантна людина замість +1 до всього дає +1 до двох, навичку й рису", async () => {
    const persId = await createFighter({ ruleset: "RULES_2014", level: 1 });
    const change = await buildChange(persId, "HUMAN_2014", { variant: "HUMAN_VARIANT", feat: "ALERT", bonus: ["STR", "CON"], skills: ["ARCANA"] });

    expect(await changeRaceOfPers(persId, change)).toMatchObject({ success: true });
    expect(await readCharacter(persId)).toMatchObject({ str: 15, dex: 12, con: 14, int: 11, wis: 9, cha: 7, feats: ["ALERT"], skills: ["ARCANA:PROFICIENT"] });

    const back = await buildChange(persId, "HUMAN_2014", { previousBonus: ["STR", "CON"], removedSkills: ["ARCANA"] });
    expect(await changeRaceOfPers(persId, back)).toMatchObject({ success: true });
    expect(await readCharacter(persId)).toMatchObject({ str: 15, dex: 13, con: 14, int: 12, wis: 10, cha: 8, feats: [], skills: [] });
  });

  it("2014: риса з підвищенням характеристики додає його поверх бонусів раси", async () => {
    const persId = await createFighter({ ruleset: "RULES_2014", level: 1 });
    const change = await buildChange(persId, "CUSTOM_LINEAGE_TCE", { feat: "ACTOR", bonus: ["STR"], options: "first", skills: ["ARCANA"] });
    expect(await changeRaceOfPers(persId, change)).toMatchObject({ success: true });
    expect(await readCharacter(persId)).toMatchObject({ str: 16, dex: 12, cha: 8, feats: ["ACTOR"] });
  });

  it("2014: туди й назад повертає лист до початкового вигляду", async () => {
    const persId = await createFighter({ ruleset: "RULES_2014", level: 5 });
    await changeRaceOfPers(persId, await buildChange(persId, "HUMAN_2014", {}));
    const before = await readCharacter(persId);

    for (const [race, subrace] of [["DWARF_2014", "DWARF_HILL_2014"], ["TORTLE_MPMM", null], ["TIEFLING_2014", null]] as const) {
      expect(await changeRaceOfPers(persId, await buildChange(persId, race, { subrace, skills: race === "TORTLE_MPMM" ? ["SURVIVAL"] : [] }))).toMatchObject({ success: true });
      expect(await changeRaceOfPers(persId, await buildChange(persId, "HUMAN_2014", { removedSkills: ["SURVIVAL"] }))).toMatchObject({ success: true });
      expect({ ...(await readCharacter(persId)), customLanguagesKnown: null }).toEqual({ ...before, customLanguagesKnown: null });
      expect(await prisma.persArmor.count({ where: { persId } })).toBe(0);
    }
  });

  it("2014: тифлінг отримує расові заклинання, тортл — природний панцир", async () => {
    const persId = await createFighter({ ruleset: "RULES_2014", level: 5 });
    await changeRaceOfPers(persId, await buildChange(persId, "TIEFLING_2014", {}));
    expect((await readCharacter(persId)).spells).toEqual(["RACE:Darkness", "RACE:Hellish Rebuke", "RACE:Thaumaturgy"]);

    await changeRaceOfPers(persId, await buildChange(persId, "TORTLE_MPMM", {}));
    expect((await readCharacter(persId)).spells).toEqual([]);
    expect(await prisma.persArmor.findMany({ where: { persId }, select: { equipped: true, armor: { select: { name: true } } } })).toEqual([
      { equipped: true, armor: { name: "NATURAL_ARMOR_TORTLE" } },
    ]);
  });

  it("2024: людина бере рису походження, дворф її прибирає й додає хіт за рівень", async () => {
    const persId = await createFighter({ ruleset: "RULES_2024", level: 4 });
    expect(await changeRaceOfPers(persId, await buildChange(persId, "HUMAN_2024", { options: ["Пильний"] }))).toMatchObject({ success: true });
    expect((await readCharacter(persId)).feats).toEqual(["ALERT"]);

    expect(await changeRaceOfPers(persId, await buildChange(persId, "DWARF_2024", {}))).toEqual({ success: true, notices: [] });
    const dwarf = await readCharacter(persId);
    expect(dwarf).toMatchObject({ feats: [], maxHp: 54, currentHp: 54, str: 15 });
    expect(dwarf.features.some((name) => name.startsWith("Human") || name.includes("Alert"))).toBe(false);

    await changeRaceOfPers(persId, await buildChange(persId, "HUMAN_2024", { options: ["Здоровань"] }));
    expect(await readCharacter(persId)).toMatchObject({ feats: ["TOUGH"], maxHp: 58 });

    await prisma.pers.update({ where: { persId }, data: { currentHp: -12 } });
    await changeRaceOfPers(persId, await buildChange(persId, "HUMAN_2024", { options: ["Пильний"] }));
    expect(await readCharacter(persId)).toMatchObject({ feats: ["ALERT"], currentHp: -12 });
  });

  it("2024: ельф отримує заклинання родоводу за рівнем", async () => {
    const persId = await createFighter({ ruleset: "RULES_2024", level: 3 });
    expect(await changeRaceOfPers(persId, await buildChange(persId, "ELF_2024", { options: ["Дроу", "Уважність", "Мудрість"] }))).toMatchObject({ success: true });
    const elf = await readCharacter(persId);
    expect(elf.spells).toEqual(["RACE:Dancing Lights", "RACE:Faerie Fire"]);
    expect(elf.skills).toEqual(["PERCEPTION:PROFICIENT"]);
  });

  it("хибний вибір не міняє персонажа", async () => {
    const persId = await createFighter({ ruleset: "RULES_2014", level: 3 });
    await acquire(persId, "RULES_2014", "ALERT");
    const alert = await prisma.feat.findFirstOrThrow({ where: { name: "ALERT", ruleset: "RULES_2014" } });
    const before = await readCharacter(persId);
    const dwarf = await buildChange(persId, "DWARF_2014", { subrace: "DWARF_HILL_2014" });
    const variant = await buildChange(persId, "HUMAN_2014", { variant: "HUMAN_VARIANT", feat: "ACTOR", bonus: ["STR", "CON"] });

    for (const change of [
      { ...dwarf, subraceId: null },
      { ...dwarf, optionIds: [1] },
      { ...dwarf, addedSkills: ["ARCANA"] },
      { ...dwarf, removedFeatIds: [alert.featId] },
      { ...dwarf, gainedFeat: { featId: alert.featId, choiceOptionIds: [], featSpellIds: [] } },
      { ...dwarf, spellIds: [1] },
      { ...variant, gainedFeat: null },
      { ...variant, nextBonus: { isDefaultASI: true, choices: [] } },
      { ...variant, gainedFeat: { featId: alert.featId, choiceOptionIds: [], featSpellIds: [] } },
      await buildChange(persId, "DWARF_2024", {}),
    ]) {
      expect(await changeRaceOfPers(persId, change)).toMatchObject({ success: false });
    }
    expect(await readCharacter(persId)).toEqual(before);
    expect(await findRaceName(persId)).toBe("HUMAN_2014");
  });

  it("чужого персонажа не міняє", async () => {
    const persId = await createFighter({ ruleset: "RULES_2014", level: 3 });
    const stranger = await prisma.user.create({ data: { email: "stranger-race@holota.family" } });
    vi.mocked(auth).mockResolvedValue({ user: { email: stranger.email } } as never);
    expect(await changeRaceOfPers(persId, await buildChange(persId, "TORTLE_MPMM", {}))).toMatchObject({ success: false });
    expect(await findRaceName(persId)).toBe("HUMAN_2014");
  });

  it.each(["RULES_2014", "RULES_2024"] as const)("на кожну расу, підрасу й варіант каталогу %s можна перейти", async (ruleset) => {
    const races = await prisma.race.findMany({ where: { ruleset }, select: { name: true, subraces: { select: { name: true } }, raceVariants: { select: { name: true } } } });
    const persId = await createFighter({ ruleset, level: 5 });
    const problems: string[] = [];
    for (const race of races) {
      const branches: ChangeWishes[] = [...race.subraces.map(({ name }) => ({ subrace: name })), ...race.raceVariants.map(({ name }) => ({ variant: name }))];
      for (const branch of race.subraces.length ? branches : [{}, ...branches]) {
        const change = await buildChange(persId, race.name, { ...branch, options: "first", feat: "ALERT", removedSkills: "all" });
        const result = await changeRaceOfPers(persId, change);
        const label = [race.name, branch.subrace, branch.variant].filter(Boolean).join("/");
        if (!result.success) problems.push(`${label}: ${result.error}`);
        else if (!(await ownsSpells(persId, change.spellIds))) problems.push(`${label}: обране замовляння не збереглося`);
      }
    }
    expect(problems).toEqual([]);
  }, 600_000);
});

type ChangeWishes = {
  subrace?: string | null;
  variant?: string;
  options?: string[] | "first";
  feat?: string;
  bonus?: string[];
  previousBonus?: string[];
  skills?: string[];
  removedSkills?: string[] | "all";
};

/** Ті самі функції, що збирають запит на сторінці: розбіжність сторінки й сервера впаде тут. */
async function buildChange(persId: number, raceName: Races, wishes: ChangeWishes): Promise<RaceChangeInput> {
  const pers = (await findOriginChangePers(persId))!;
  const [races, feats] = await Promise.all([loadRaces([raceName], pers.race.raceId), loadFeats()]);
  const race = races.find((candidate) => candidate.name === raceName)!;
  const branch = {
    subraceId: race.subraces.find((subrace) => subrace.name === wishes.subrace)?.subraceId,
    raceVariantId: race.raceVariants.find((variant) => variant.name === wishes.variant)?.raceVariantId ?? null,
  };
  const optionGroups = listOpenRaceOptions(race, { subraceId: branch.subraceId ?? null, raceVariantId: branch.raceVariantId });
  const chosenOptions = optionGroups.flatMap(({ groupName, options }) => {
    const option = wishes.options === "first" ? options[0] : options.find((candidate) => wishes.options?.includes(candidate.optionName));
    return option ? [[groupName, option.optionId, option.optionName] as const] : [];
  });

  const draft = { removedSkills: wishes.removedSkills === "all" ? pers.skills.map((skill) => skill.name) : wishes.removedSkills };
  const formerRace = readFormerRace(pers, races, feats, null).race!;
  const former = readFormerRace(pers, races, feats, { ...draft, racialChoices: fillBonus(formerRace, wishes.previousBonus) });

  const formData = { raceId: race.raceId, ...branch, raceChoiceSelections: Object.fromEntries(chosenOptions.map(([group, id]) => [group, id])), featId: feats.find((feat) => feat.name === wishes.feat && feat.ruleset === pers.ruleset)?.featId };
  const basicChoices = fillBonus(readNextRace(pers, race, feats, former, formData).origin, wishes.bonus);
  const { skillCount, keptSkills } = readNextRace(pers, race, feats, former, formData);
  const skills = wishes.skills ?? SkillsEnum.filter((skill) => !keptSkills.includes(skill)).slice(0, skillCount);
  const spellOffer = pers.ruleset === "RULES_2014" ? await getCreationRaceSpellOffer(race.raceId, branch.subraceId ?? null, chosenOptions.map(([, id]) => id), []) : null;
  const raceSpellIds = spellOffer?.offer.picks.flatMap((pick) => pick.spells.slice(0, pick.count).map((spell) => spell.spellId)) ?? [];
  const filled = { ...formData, skills, raceSpellIds, racialBonusChoiceSchema: { basicChoices, tashaChoices: [] } } as Parameters<typeof readNextRace>[4];
  return buildRaceChange(readNextRace(pers, race, feats, former, filled), former, filled);
}

function fillBonus(origin: RaceOriginOf, wishes: string[] = ["STR", "DEX", "CON", "INT", "WIS", "CHA"]) {
  const free = [...wishes];
  return listRacialBonusGroupsOf(origin, true).map((group, groupIndex) => ({
    groupIndex,
    choiceCount: Number(group.choiceCount),
    selectedAbilities: free.splice(0, Number(group.choiceCount)) as never[],
  }));
}

async function loadRaces(names: Races[], formerRaceId: number) {
  return (await prisma.race.findMany({
    where: { OR: [{ name: { in: names } }, { raceId: formerRaceId }] },
    include: { subraces: true, raceVariants: true, raceChoiceOptions: { include: { traits: true } } },
  })) as unknown as RaceWithTraits[];
}

async function loadFeats() {
  return (await prisma.feat.findMany({ include: { grantsFeature: true, featChoiceOptions: true } })) as unknown as FeatPrisma[];
}

async function ownsSpells(persId: number, spellIds: number[]) {
  return (await prisma.persSpell.count({ where: { persId, origin: "RACE", spellId: { in: spellIds } } })) === spellIds.length;
}

async function findRaceName(persId: number) {
  return (await prisma.pers.findUniqueOrThrow({ where: { persId }, select: { race: { select: { name: true } } } })).race.name;
}
