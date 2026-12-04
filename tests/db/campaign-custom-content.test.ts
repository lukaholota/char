import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { auth } from "@/lib/auth";
import { saveCampaignFeatureAction, saveCampaignSkillAction } from "@/lib/actions/campaign-custom-content-actions";
import { deleteCampaignFeature, deleteCampaignSkill, saveCampaignFeature, saveCampaignSkill } from "@/server/db/campaign-custom-content";
import { deleteCustomFeature, deleteCustomSkill, saveCustomFeature, saveCustomSkill } from "@/server/db/pers-custom-content";
import { createGameSession, findGameSessionView, joinGameSessionByToken, leaveGameSession, setGameSessionArchived, toggleRoomHero } from "@/server/db/game-sessions";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(resetUserData);
afterAll(disconnectDatabase);

const skill = { name: "Екстрасенсорика", ability: "WIS" as const, proficiencyType: "PROFICIENT" as const, bonus: 1 };
const resource = { name: "Порох", description: "Набої для мушкета", rollFormula: null, usesMax: 3, restoredOn: "LONG_REST" as const };

async function createUser(label: string) {
  return prisma.user.create({ data: { email: `${label}-${randomUUID()}@campaign.test`, name: label } });
}

async function createPers(userId: number, name: string) {
  const cls = await prisma.class.findFirstOrThrow({ where: { name: "FIGHTER_2014" } });
  const race = await prisma.race.findFirstOrThrow({ where: { name: "HUMAN_2014" } });
  const background = await prisma.background.findFirstOrThrow({ where: { ruleset: "RULES_2014" } });
  const pers = await prisma.pers.create({
    data: { userId, name, ruleset: "RULES_2014", classId: cls.classId, raceId: race.raceId, backgroundId: background.backgroundId, currentHp: 10, maxHp: 10, str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
  });
  return pers.persId;
}

async function createCampaign() {
  const gm = await createUser("gm");
  const player = await createUser("player");
  const created = await createGameSession(gm.id, "Пустка");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  await joinGameSessionByToken((await findGameSessionView(sessionId, gm.id))!.inviteToken!, player.id);
  const persId = await createPers(player.id, "Ведмідь");
  await toggleRoomHero(sessionId, player.id, persId);
  return { gm, player, sessionId, persId };
}

const listCopies = (persId: number) =>
  Promise.all([
    prisma.persCustomSkill.findMany({ where: { persId, campaignSkillId: { not: null } } }),
    prisma.persCustomFeature.findMany({ where: { persId, campaignFeatureId: { not: null } } }),
  ]);

describe("навички й здібності кампанії", () => {
  it("кожен герой отримує копію, правка майстра доходить до копій, лічильник героя не скидається", async () => {
    const { sessionId, persId } = await createCampaign();
    expect(await saveCampaignSkill(sessionId, null, skill)).toBeNull();
    expect(await saveCampaignFeature(sessionId, null, resource)).toBeNull();
    const [[skillCopy], [featureCopy]] = await listCopies(persId);
    expect(skillCopy).toMatchObject({ name: "Екстрасенсорика", ability: "WIS", bonus: 1 });
    expect(featureCopy).toMatchObject({ name: "Порох", usesMax: 3, usesRemaining: 3, restoredOn: "LONG_REST" });

    await prisma.persCustomFeature.update({ where: { id: featureCopy.id }, data: { usesRemaining: 1 } });
    await saveCampaignSkill(sessionId, skillCopy.campaignSkillId, { ...skill, name: "Чуття", bonus: 2 });
    await saveCampaignFeature(sessionId, featureCopy.campaignFeatureId, { ...resource, usesMax: 5 });
    const [[editedSkill], [editedFeature]] = await listCopies(persId);
    expect(editedSkill).toMatchObject({ id: skillCopy.id, name: "Чуття", bonus: 2 });
    expect(editedFeature).toMatchObject({ id: featureCopy.id, usesMax: 5, usesRemaining: 3 });
  });

  it("гравець править копію кампанії для свого героя, а правка майстра змінює лише поля, яких він не чіпав", async () => {
    const { sessionId, persId } = await createCampaign();
    await saveCustomSkill(persId, null, skill);
    await saveCampaignSkill(sessionId, null, skill);
    await saveCampaignSkill(sessionId, null, { ...skill, name: "Чуття" });
    await saveCampaignFeature(sessionId, null, resource);
    const [[skillCopy], [featureCopy]] = await listCopies(persId);
    expect(skillCopy).toMatchObject({ name: "Чуття" });

    expect(await saveCustomSkill(persId, skillCopy.id, { ...skill, name: "Чуття", proficiencyType: "EXPERTISE" })).toBeNull();
    expect(await saveCustomFeature(persId, featureCopy.id, { ...resource, usesMax: 6 })).toBeNull();
    await saveCampaignSkill(sessionId, skillCopy.campaignSkillId, { ...skill, name: "Шосте чуття", bonus: 2 });
    await saveCampaignFeature(sessionId, featureCopy.campaignFeatureId, { ...resource, name: "Порох і кулі", usesMax: 4 });

    const [[editedSkill], [editedFeature]] = await listCopies(persId);
    expect(editedSkill).toMatchObject({ id: skillCopy.id, name: "Шосте чуття", proficiencyType: "EXPERTISE", bonus: 2 });
    expect(editedFeature).toMatchObject({ id: featureCopy.id, name: "Порох і кулі", usesMax: 6, usesRemaining: 6 });
    expect(await prisma.persCustomSkill.findFirst({ where: { persId, campaignSkillId: null } })).toMatchObject({ name: "Екстрасенсорика", proficiencyType: "PROFICIENT" });
  });

  it("видалена в героя копія не повертається після правок майстра, нових героїв і повернення в кампанію", async () => {
    const { gm, player, sessionId, persId } = await createCampaign();
    await saveCampaignSkill(sessionId, null, skill);
    await saveCampaignFeature(sessionId, null, resource);
    const [[skillCopy], [featureCopy]] = await listCopies(persId);

    await deleteCustomSkill(persId, skillCopy.id);
    await deleteCustomFeature(persId, featureCopy.id);
    await saveCampaignSkill(sessionId, skillCopy.campaignSkillId, { ...skill, bonus: 3 });
    await saveCampaignFeature(sessionId, featureCopy.campaignFeatureId, { ...resource, usesMax: 4 });
    const secondPersId = await createPers(player.id, "Лис");
    await toggleRoomHero(sessionId, player.id, secondPersId);
    await setGameSessionArchived(sessionId, gm.id, true);
    await setGameSessionArchived(sessionId, gm.id, false);
    await saveCampaignSkill(sessionId, null, { ...skill, name: "Чуття" });

    const [skillCopies, featureCopies] = await listCopies(persId);
    expect(skillCopies.map((copy) => copy.name)).toEqual(["Чуття"]);
    expect(featureCopies).toHaveLength(0);
    expect((await listCopies(secondPersId)).flat()).toHaveLength(3);

    await deleteCampaignFeature(sessionId, featureCopy.campaignFeatureId!);
    expect(await prisma.persFeatureDescription.count({ where: { persId } })).toBe(1);
    await toggleRoomHero(sessionId, player.id, persId);
    await toggleRoomHero(sessionId, player.id, persId);
    expect((await listCopies(persId))[0].map((copy) => copy.name)).toEqual(["Чуття"]);
  });

  it("вихід героя й архів лишають навички та ресурси в листі разом з витраченим, повернення їх не подвоює", async () => {
    const { gm, player, sessionId, persId } = await createCampaign();
    await saveCampaignSkill(sessionId, null, skill);
    await saveCampaignFeature(sessionId, null, resource);
    const [[skillCopy], [featureCopy]] = await listCopies(persId);
    await prisma.persCustomFeature.update({ where: { id: featureCopy.id }, data: { usesRemaining: 1 } });
    const expectKept = async () => {
      const [skills, features] = await Promise.all([prisma.persCustomSkill.findMany({ where: { persId } }), prisma.persCustomFeature.findMany({ where: { persId } })]);
      expect(skills.map((kept) => kept.id)).toEqual([skillCopy.id]);
      expect(features).toMatchObject([{ id: featureCopy.id, usesRemaining: 1 }]);
    };

    await toggleRoomHero(sessionId, player.id, persId);
    await expectKept();
    await toggleRoomHero(sessionId, player.id, persId);
    await expectKept();
    await setGameSessionArchived(sessionId, gm.id, true);
    await expectKept();
    await setGameSessionArchived(sessionId, gm.id, false);
    await leaveGameSession(sessionId, player.id);
    await expectKept();
  });

  it("після виходу майстер уже не править і не видаляє навичок героя, а друга кампанія з тим самим ресурсом його не подвоює", async () => {
    const { gm, player, sessionId, persId } = await createCampaign();
    await saveCampaignSkill(sessionId, null, skill);
    await saveCampaignFeature(sessionId, null, resource);
    const [[skillCopy], [featureCopy]] = await listCopies(persId);
    const secondPersId = await createPers(player.id, "Лис");
    await toggleRoomHero(sessionId, player.id, secondPersId);
    await toggleRoomHero(sessionId, player.id, persId);

    await saveCampaignSkill(sessionId, skillCopy.campaignSkillId, { ...skill, bonus: 4 });
    await deleteCampaignSkill(sessionId, skillCopy.campaignSkillId!);
    await deleteCampaignFeature(sessionId, featureCopy.campaignFeatureId!);
    expect((await listCopies(secondPersId)).flat()).toHaveLength(0);
    expect(await prisma.persCustomSkill.findMany({ where: { persId } })).toMatchObject([{ id: skillCopy.id, bonus: 1, campaignSkillId: null }]);

    const second = await createGameSession(gm.id, "Пустка 2");
    if (!second.ok) throw new Error(second.error);
    await saveCampaignFeature(second.value.id, null, resource);
    await joinGameSessionByToken((await findGameSessionView(second.value.id, gm.id))!.inviteToken!, player.id);
    await toggleRoomHero(second.value.id, player.id, persId);
    expect(await prisma.persCustomFeature.count({ where: { persId } })).toBe(1);
  });

  it("лише майстер змінює навички кампанії; помилки полів повертаються до форми", async () => {
    const { gm, player, sessionId } = await createCampaign();
    vi.mocked(auth).mockResolvedValue({ user: { id: String(player.id), email: player.email } } as never);
    expect(await saveCampaignSkillAction(sessionId, null, { name: "Чуття", ability: "WIS", proficiencyType: "NONE", bonus: "" })).toMatchObject({ success: false, error: expect.any(String) });
    expect(await prisma.gameSessionCustomSkill.count()).toBe(0);

    vi.mocked(auth).mockResolvedValue({ user: { id: String(gm.id), email: gm.email } } as never);
    expect(await saveCampaignFeatureAction(sessionId, null, { name: "", description: "", rollFormula: "", usesMax: "", restoredOn: "" })).toMatchObject({ success: false, errors: { name: expect.any(String) } });
    expect(await saveCampaignSkillAction(sessionId, null, { name: "Чуття", ability: "WIS", proficiencyType: "NONE", bonus: "" })).toEqual({ success: true });
    expect((await findGameSessionView(sessionId, gm.id))!.campaignSkills).toMatchObject([{ name: "Чуття" }]);
    expect((await findGameSessionView(sessionId, player.id))!.campaignSkills).toEqual([]);
  });
});
