import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { startCombat } from "@/server/db/game-combat";
import { activateGameParty, assignHeroToParty, createGameParty, deleteGameParty, renameGameParty } from "@/server/db/game-parties";
import { bindMemberPers, createGameSession, findGameSessionView, joinGameSessionByToken, toggleRoomHero } from "@/server/db/game-sessions";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(resetUserData);
afterAll(disconnectDatabase);

async function createUser(label: string) {
  return prisma.user.create({ data: { email: `${label}-${randomUUID()}@party.test`, name: `${label} Тестовий` } });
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

async function addPlayer(sessionId: number, gmId: number, heroName: string) {
  const player = await createUser(heroName);
  await joinGameSessionByToken((await findGameSessionView(sessionId, gmId))!.inviteToken!, player.id);
  const persId = await createPers(player.id, heroName);
  expect(await toggleRoomHero(sessionId, player.id, persId)).toMatchObject({ ok: true });
  return { id: player.id, persId };
}

/// Арвен грала до появи партій, Боромир приєднався вже в нову.
async function createTwoParties() {
  const gm = await createUser("gm");
  const created = await createGameSession(gm.id, "Печера");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  const arwen = await addPlayer(sessionId, gm.id, "Арвен");
  expect(await createGameParty(sessionId, gm.id, "Друга")).toEqual({ ok: true, value: null });
  const boromir = await addPlayer(sessionId, gm.id, "Боромир");
  const [first, second] = (await findGameSessionView(sessionId, gm.id))!.parties;
  return { gm, sessionId, arwen, boromir, first, second };
}

const listHeroNames = async (sessionId: number, viewerId: number) => (await findGameSessionView(sessionId, viewerId))!.members.flatMap((member) => (member.persName ? [member.persName] : []));

describe("партії кампанії", () => {
  it("перша нова партія відділяє теперішніх гравців, а нові потрапляють у неї", async () => {
    const { gm, sessionId, first, second } = await createTwoParties();
    expect([first, second]).toMatchObject([{ name: "Партія 1", isActive: false }, { name: "Друга", isActive: true }]);
    expect(await listHeroNames(sessionId, gm.id)).toEqual(["Боромир"]);
    expect(await activateGameParty(sessionId, gm.id, first.id)).toMatchObject({ ok: true });
    expect(await listHeroNames(sessionId, gm.id)).toEqual(["Арвен"]);
  });

  it("без гравців «Партія 1» не зʼявляється", async () => {
    const gm = await createUser("gm");
    const created = await createGameSession(gm.id, "Порожня");
    if (!created.ok) throw new Error(created.error);
    await createGameParty(created.value.id, gm.id, "Пʼятничні");
    expect((await findGameSessionView(created.value.id, gm.id))!.parties).toMatchObject([{ name: "Пʼятничні", isActive: true }]);
  });

  it("гравець не бачить розподілу й не керує партіями", async () => {
    const { sessionId, boromir, first } = await createTwoParties();
    expect(await findGameSessionView(sessionId, boromir.id)).toMatchObject({ parties: [], partyHeroes: [] });
    const refused = { ok: false, error: "forbidden" };
    expect(await createGameParty(sessionId, boromir.id, "Моя")).toEqual(refused);
    expect(await renameGameParty(sessionId, boromir.id, first.id, "Моя")).toEqual(refused);
    expect(await activateGameParty(sessionId, boromir.id, first.id)).toEqual(refused);
    expect(await deleteGameParty(sessionId, boromir.id, first.id)).toEqual(refused);
  });

  it("партію й героя чужої кампанії не чіпає", async () => {
    const { gm, sessionId, first } = await createTwoParties();
    const other = await createTwoParties();
    const otherHeroId = (await findGameSessionView(other.sessionId, other.gm.id))!.partyHeroes[0].heroId;
    expect(await activateGameParty(sessionId, gm.id, other.first.id)).toEqual({ ok: false, error: "bad_party" });
    expect(await deleteGameParty(sessionId, gm.id, other.first.id)).toEqual({ ok: false, error: "bad_party" });
    expect(await renameGameParty(sessionId, gm.id, other.first.id, "Моя")).toEqual({ ok: false, error: "bad_party" });
    expect(await assignHeroToParty(sessionId, gm.id, otherHeroId, first.id)).toEqual({ ok: false, error: "bad_pers" });
  });

  it("у бій стають лише герої активної партії, і посеред бою її не змінити", async () => {
    const { gm, sessionId, boromir, first } = await createTwoParties();
    expect(await startCombat(sessionId, gm.id)).toEqual({ ok: true, value: { combatantCount: 1 } });
    expect(await prisma.gameCombatant.findMany({ where: { gameSessionId: sessionId }, select: { persId: true } })).toEqual([{ persId: boromir.persId }]);
    expect(await activateGameParty(sessionId, gm.id, first.id)).toEqual({ ok: false, error: "scene_in_combat" });
  });

  it("герой, обраний під час гри іншої партії, грає в обох", async () => {
    const { gm, sessionId, arwen, first } = await createTwoParties();
    await toggleRoomHero(sessionId, arwen.id, arwen.persId);
    expect(await listHeroNames(sessionId, gm.id)).toEqual(["Арвен", "Боромир"]);
    await activateGameParty(sessionId, gm.id, first.id);
    expect(await listHeroNames(sessionId, gm.id)).toEqual(["Арвен"]);
  });

  it("«Грати без персонажа» не знімає героя іншої партії", async () => {
    const { gm, sessionId, arwen, first } = await createTwoParties();
    const secondPersId = await createPers(arwen.id, "Еовін");
    await toggleRoomHero(sessionId, arwen.id, secondPersId);
    await bindMemberPers(sessionId, arwen.id, null);
    expect(await listHeroNames(sessionId, gm.id)).toEqual(["Боромир"]);
    await activateGameParty(sessionId, gm.id, first.id);
    expect(await listHeroNames(sessionId, gm.id)).toEqual(["Арвен"]);
  });

  it("майстер переводить героя в іншу партію або в усі", async () => {
    const { gm, sessionId, first, second } = await createTwoParties();
    const arwenHero = (await findGameSessionView(sessionId, gm.id))!.partyHeroes.find((hero) => hero.name === "Арвен")!;
    expect(arwenHero.partyId).toBe(first.id);
    await assignHeroToParty(sessionId, gm.id, arwenHero.heroId, second.id);
    expect(await listHeroNames(sessionId, gm.id)).toEqual(["Арвен", "Боромир"]);
    await assignHeroToParty(sessionId, gm.id, arwenHero.heroId, null);
    await activateGameParty(sessionId, gm.id, first.id);
    expect(await listHeroNames(sessionId, gm.id)).toEqual(["Арвен"]);
  });

  it("партії ділять персонажів: гравець без героя не має імені в списку, а з двома героями стоїть двічі", async () => {
    const { gm, sessionId, arwen, second } = await createTwoParties();
    await toggleRoomHero(sessionId, arwen.id, await createPers(arwen.id, "Еовін"));
    const guest = await createUser("guest");
    await joinGameSessionByToken((await findGameSessionView(sessionId, gm.id))!.inviteToken!, guest.id);
    const heroes = (await findGameSessionView(sessionId, gm.id))!.partyHeroes;
    expect(heroes.filter((hero) => hero.name !== null).map((hero) => hero.name)).toEqual(expect.arrayContaining(["Арвен", "Боромир", "Еовін"]));
    expect(heroes.filter((hero) => hero.name === null)).toHaveLength(1);
    expect(heroes.find((hero) => hero.name === "Еовін")?.partyId).toBe(second.id);
  });

  it("видалення партії нікого не губить, а без партій видно всіх", async () => {
    const { gm, sessionId, first, second } = await createTwoParties();
    await deleteGameParty(sessionId, gm.id, second.id);
    expect((await findGameSessionView(sessionId, gm.id))!.parties).toMatchObject([{ id: first.id, isActive: true }]);
    expect(await listHeroNames(sessionId, gm.id)).toEqual(["Арвен", "Боромир"]);
    await deleteGameParty(sessionId, gm.id, first.id);
    expect(await findGameSessionView(sessionId, gm.id)).toMatchObject({ parties: [], partyHeroes: [] });
    expect(await listHeroNames(sessionId, gm.id)).toEqual(["Арвен", "Боромир"]);
  });
});
