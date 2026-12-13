import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackgroundCategory, Feats, Ruleset } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { changeBackgroundOfPers } from "@/lib/actions/background-actions";
import type { BackgroundChangeInput } from "@/server/db/background-change";
import { acquire, createFighter, readCharacter } from "../helpers/sheet-feat-fixtures";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(resetUserData);
afterAll(disconnectDatabase);

describe("заміна передісторії на листі", () => {
  it("2014: міняє передісторію, навички й рядок інструментів, решту не чіпає", async () => {
    const persId = await createFighter({ ruleset: "RULES_2014", level: 3 });
    await addSkills(persId, ["INSIGHT", "RELIGION", "ATHLETICS"]);
    const before = await readCharacter(persId);

    const result = await changeBackgroundOfPers(persId, await buildChange("CRIMINAL", "RULES_2014", { removedSkills: ["INSIGHT", "RELIGION"], addedSkills: ["DECEPTION", "STEALTH"] }));

    expect(result).toEqual({ success: true, notices: expect.any(Array) });
    const after = await readCharacter(persId);
    expect(after.skills).toEqual(["ATHLETICS:PROFICIENT", "DECEPTION:PROFICIENT", "STEALTH:PROFICIENT"]);
    expect(after.customProficiencies.split("\n")).toHaveLength(2);
    expect(after.customProficiencies).toContain("Усі обладунки");
    expect({ ...after, skills: null, customProficiencies: null }).toEqual({ ...before, skills: null, customProficiencies: null });
    expect(await findBackgroundName(persId)).toBe("CRIMINAL");
  });

  it("прибирає й той рядок інструментів, який дописав сам лист", async () => {
    const persId = await createFighter({ ruleset: "RULES_2024", level: 1 });
    const criminal = await findBackground("CRIMINAL_2024", "RULES_2024");
    await prisma.pers.update({
      where: { persId },
      data: { backgroundId: criminal.backgroundId, customProficiencies: "Усі обладунки\nІнструменти: Інструменти злодія" },
    });

    const result = await changeBackgroundOfPers(persId, await buildChange("FARMER_2024", "RULES_2024", {}));
    expect(result).toMatchObject({ success: true, notices: [] });
    expect((await readCharacter(persId)).customProficiencies).toBe("Усі обладунки\nІнструменти тесляра");
  });

  it("2024: переносить бонуси, хіти від Статури й рису без виборів", async () => {
    const persId = await createFighter({ ruleset: "RULES_2024", level: 4, con: 15 });
    await acquire(persId, "RULES_2024", "ALERT");
    const alertId = await findFeatId("ALERT", "RULES_2024");
    const criminal = await findBackground("CRIMINAL_2024", "RULES_2024");
    await prisma.pers.update({ where: { persId }, data: { backgroundId: criminal.backgroundId } });

    const target = await prisma.background.findFirstOrThrow({
      where: { ruleset: "RULES_2024", abilityOptions: { has: "CON" }, originFeat: { name: "TOUGH" } },
    });
    const otherAbility = target.abilityOptions.find((ability) => ability !== "CON")!;
    const result = await changeBackgroundOfPers(persId, {
      backgroundId: target.backgroundId,
      removedSkills: [],
      addedSkills: [],
      abilityChange: {
        previous: { mode: "+2/+1", plusTwo: "DEX", plusOne: "INT" },
        next: { mode: "+2/+1", plusTwo: otherAbility, plusOne: "CON" },
      },
      removedFeatIds: [alertId],
      gainedFeat: pickFeat(target.originFeatId!),
    });

    expect(result).toEqual({ success: true, notices: expect.any(Array) });
    const after = await readCharacter(persId);
    expect(after).toMatchObject({ con: 16, feats: ["TOUGH"], maxHp: 50 + 4 + 8 });
  });

  it("рису з виборами додає разом із виборами, а без заклинань відмовляє й нічого не міняє", async () => {
    const persId = await createFighter({ ruleset: "RULES_2024", level: 1 });
    const before = await readCharacter(persId);
    const acolyte = await prisma.background.findFirstOrThrow({ where: { ruleset: "RULES_2024", originFeat: { name: "MAGIC_INITIATE" } }, include: { originFeat: { include: { featChoiceOptions: { include: { choiceOption: true } } } } } });
    const spellList = acolyte.originFeat!.featChoiceOptions.find(({ choiceOption }) => choiceOption.groupName === "Список заклинань")!;
    const refused = await changeBackgroundOfPers(persId, { ...emptyChange(acolyte.backgroundId), addedSkills: ["INSIGHT"], gainedFeat: { ...pickFeat(acolyte.originFeatId!), choiceOptionIds: [spellList.choiceOptionId] } });
    expect(refused).toMatchObject({ success: false, error: expect.stringContaining("Рису не додано") });
    expect(await readCharacter(persId)).toEqual(before);
    expect(await findBackgroundName(persId)).toBe("SAGE_2024");

    const scribe = await prisma.background.findFirstOrThrow({ where: { ruleset: "RULES_2024", originFeat: { name: "SKILLED" } }, include: { originFeat: { include: { featChoiceOptions: { include: { choiceOption: true } } } } } });
    const chosen = pickOnePerGroup(scribe.originFeat!.featChoiceOptions.map(({ choiceOption }) => choiceOption));
    const result = await changeBackgroundOfPers(persId, { ...emptyChange(scribe.backgroundId), gainedFeat: { ...pickFeat(scribe.originFeatId!), choiceOptionIds: chosen } });
    expect(result).toMatchObject({ success: true });
    expect((await readCharacter(persId)).feats).toEqual(["SKILLED"]);
  });

  it("помилка в будь-якій частині не міняє персонажа", async () => {
    const persId = await createFighter({ ruleset: "RULES_2014", level: 3 });
    await addSkills(persId, ["STEALTH"]);
    const before = await readCharacter(persId);
    const criminal = await buildChange("CRIMINAL", "RULES_2014", {});
    const alertId = await findFeatId("ALERT", "RULES_2014");
    const foreign = await findBackground("SAGE_2024", "RULES_2024");

    for (const change of [
      { ...criminal, addedSkills: ["STEALTH"] },
      { ...criminal, addedSkills: ["ARCANA", "HISTORY", "NATURE"] },
      { ...criminal, removedFeatIds: [alertId] },
      { ...criminal, gainedFeat: pickFeat(alertId) },
      { ...criminal, backgroundId: foreign.backgroundId },
      { ...criminal, addedSkills: ["НЕМАЄ"] },
    ]) {
      expect(await changeBackgroundOfPers(persId, change)).toMatchObject({ success: false });
    }
    expect(await readCharacter(persId)).toEqual(before);
    expect(await findBackgroundName(persId)).toBe("ACOLYTE");
  });

  it("чужого персонажа не міняє", async () => {
    const persId = await createFighter({ ruleset: "RULES_2014", level: 3 });
    const stranger = await prisma.user.create({ data: { email: "stranger-background@holota.family" } });
    vi.mocked(auth).mockResolvedValue({ user: { email: stranger.email } } as never);

    expect(await changeBackgroundOfPers(persId, await buildChange("CRIMINAL", "RULES_2014", {}))).toMatchObject({ success: false });
    expect(await findBackgroundName(persId)).toBe("ACOLYTE");
  });
});

function pickFeat(featId: number) {
  return { featId, choiceOptionIds: [], featSpellIds: [] };
}

function pickOnePerGroup(options: { choiceOptionId: number; groupName: string; optionNameEng: string }[]): number[] {
  const groups = [...new Set(options.map((option) => option.groupName))];
  return groups.map((groupName, index) => options.filter((option) => option.groupName === groupName)[index].choiceOptionId);
}

function emptyChange(backgroundId: number): BackgroundChangeInput {
  return { backgroundId, removedSkills: [], addedSkills: [], abilityChange: null, removedFeatIds: [], gainedFeat: null };
}

async function buildChange(name: string, ruleset: Ruleset, change: Partial<BackgroundChangeInput>) {
  return { ...emptyChange((await findBackground(name, ruleset)).backgroundId), ...change };
}

function findBackground(name: string, ruleset: Ruleset) {
  return prisma.background.findFirstOrThrow({ where: { name: name as BackgroundCategory, ruleset } });
}

async function findFeatId(name: Feats, ruleset: Ruleset) {
  return (await prisma.feat.findFirstOrThrow({ where: { name, ruleset }, select: { featId: true } })).featId;
}

async function findBackgroundName(persId: number) {
  return (await prisma.pers.findUniqueOrThrow({ where: { persId }, select: { background: { select: { name: true } } } })).background.name;
}

function addSkills(persId: number, names: string[]) {
  return prisma.persSkill.createMany({ data: names.map((name, index) => ({ persId, name: name as never, skillId: index + 1, proficiencyType: "PROFICIENT" as const })) });
}
