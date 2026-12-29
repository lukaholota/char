import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { auth } from "@/lib/auth";
import { listAreaSpellsAction, listSummonSpellsAction } from "@/lib/actions/game-area-spells";
import { summonMapCreatureAction } from "@/lib/actions/game-sessions";
import { MAP_CREATURE_LIMITS } from "@/rules/game-map-creatures";
import { addMapCreatures, summonMapCreature } from "@/server/db/game-map-creatures";
import { toggleRoomHero } from "@/server/db/game-sessions";
import { addMasterHero, createMill, createPers, hearRoom, resetWorlds, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const OWL = { spellEngName: "Find Familiar", creatureKey: "owl", position: { x: 0.3, y: 0.7 } };
const listCreatures = (sceneId: number) => prisma.gameMapCreature.findMany({ where: { gameSceneId: sceneId }, orderBy: { id: "asc" } });

/// Стара пласка сцена кампанії: картинка замість світу.
async function openFlatScene() {
  const mill = await createMill();
  const { activeSceneId } = await prisma.gameSession.findUniqueOrThrow({ where: { id: mill.sessionId }, select: { activeSceneId: true } });
  const scene = activeSceneId === null || activeSceneId === mill.sceneId
    ? await prisma.gameScene.create({ data: { sessionId: mill.sessionId, name: "Поле", mapImageKey: "maps/field.webp" }, select: { id: true } })
    : await prisma.gameScene.update({ where: { id: activeSceneId }, data: { mapImageKey: "maps/field.webp" }, select: { id: true } });
  await openScene(mill, scene.id);
  return { ...mill, sceneId: scene.id };
}
/// Нову сцену майстер бачить осторонь від решти — тут за нею всі.
async function openScene({ sessionId }: Mill, sceneId: number) {
  await prisma.gameSession.update({ where: { id: sessionId }, data: { activeSceneId: sceneId } });
  await prisma.gameSessionMember.updateMany({ where: { gameSessionId: sessionId }, data: { openSceneId: null } });
}

describe("прикликання на пласкій мапі", () => {
  it("кожна істота має свій номер, повні хіти, господаря, місце й вигляд такої самої; кімната чує одну зміну", async () => {
    const field = await openFlatScene();
    expect(await summonMapCreature(field.sessionId, field.player.id, OWL)).toEqual({ ok: true, value: { name: "Сова" } });
    await prisma.userTokenImage.create({ data: { userId: field.gm.id, imageKey: "tokens/owl.webp" } });
    await prisma.gameMapCreature.updateMany({ where: { gameSceneId: field.sceneId }, data: { isCutout: true, customImageKey: "tokens/owl.webp" } });
    const { expectHeard } = await hearRoom(field.sessionId);
    expect(await summonMapCreature(field.sessionId, field.player.id, OWL)).toEqual({ ok: true, value: { name: "Сова" } });
    await expectHeard(["session"]);

    const [first, second] = await listCreatures(field.sceneId);
    expect([first.number, second.number]).toEqual([1, 2]);
    expect(second).toMatchObject({ creatureKey: "owl", ruleset: "RULES_2014", customName: null, controllerMemberId: field.actor.memberId, isCutout: true, customImageKey: "tokens/owl.webp", tokenX: expect.closeTo(0.3), tokenY: expect.closeTo(0.7) });
    expect(second.hpMax).toBeGreaterThan(0);
    expect(second.hpCurrent).toBe(second.hpMax);
  });

  it("звільнений номер займає наступна, а додане майстром пачкою стоїть без місця й господаря", async () => {
    const field = await openFlatScene();
    const wolves = { creatureKey: "wolf", ruleset: "RULES_2014" as const, customName: null };
    expect(await addMapCreatures(field.sessionId, field.gm.id, { ...wolves, count: 3 })).toMatchObject({ ok: true });
    const pack = await listCreatures(field.sceneId);
    expect(pack.map(({ number, tokenX, controllerMemberId }) => [number, tokenX, controllerMemberId])).toEqual([[1, null, null], [2, null, null], [3, null, null]]);
    await prisma.gameMapCreature.delete({ where: { id: pack[1].id } });
    expect(await addMapCreatures(field.sessionId, field.gm.id, { ...wolves, count: 1 })).toMatchObject({ ok: true });
    expect((await listCreatures(field.sceneId)).map(({ number }) => number)).toEqual([1, 3, 2]);
  });

  it("повна сцена не приймає ще однієї", async () => {
    const field = await openFlatScene();
    await fillScene(field);
    expect(await summonMapCreature(field.sessionId, field.player.id, OWL)).toEqual({ ok: false, error: "creature_limit" });
    expect(await listCreatures(field.sceneId)).toHaveLength(MAP_CREATURE_LIMITS.perScene);
  });

  it("у світі істота без місця: точку опори дає лише команда світу", async () => {
    const mill = await createMill();
    await openScene(mill, mill.sceneId);
    expect(await summonMapCreature(mill.sessionId, mill.player.id, OWL)).toEqual({ ok: true, value: { name: "Сова" } });
    expect(await listCreatures(mill.sceneId)).toMatchObject([{ tokenX: null, tokenY: null, controllerMemberId: mill.actor.memberId }]);
  });
});

describe("який герой чаклує на пласкій мапі", () => {
  const STEED = { spellEngName: "Find Steed", creatureKey: "warhorse", position: { x: 0.5, y: 0.5 } };
  const STEED_2024 = { ...STEED, creatureKey: "otherworldly-steed" };
  const REFUSED = { ok: false, error: expect.any(String) };

  async function openTable() {
    const field = await openFlatScene();
    const signIn = (user: { email: string }) => vi.mocked(auth).mockResolvedValue({ user: { email: user.email } } as never);
    signIn(field.player);
    const addHero2024 = async (engName: string) => {
      const persId = await createPers(field.player.id, "Ельдара");
      const spell = await prisma.spell.findUniqueOrThrow({ where: { engName_ruleset: { engName, ruleset: "RULES_2024" } }, select: { spellId: true } });
      await prisma.pers.update({ where: { persId }, data: { ruleset: "RULES_2024", persSpells: { create: { spellId: spell.spellId, learnedAtLevel: 1 } } } });
      await toggleRoomHero(field.sessionId, field.player.id, persId);
      return persId;
    };
    const { persId: firstPersId } = await prisma.gameSessionMember.findUniqueOrThrow({ where: { id: field.actor.memberId }, select: { persId: true } });
    return { ...field, firstPersId: firstPersId!, signIn, addHero2024 };
  }
  const listForms = async (sessionId: number, persId?: number) => {
    const result = await listSummonSpellsAction(sessionId, persId);
    if (!result.ok) return result;
    return { steed: result.value.find(({ engName }) => engName === "Find Steed")?.creatures.map(({ key }) => key), known: result.value.filter(({ isKnown }) => isKnown).map(({ engName }) => engName) };
  };
  const listZones = async (sessionId: number, persId?: number) => {
    const result = await listAreaSpellsAction(sessionId, persId);
    return result.ok ? { ruleset: result.value.ruleset, known: result.value.spells.filter(({ isKnown }) => isKnown).map(({ engName }) => engName) } : result;
  };

  it("один герой без persId: списки й істота за його редакцією", async () => {
    const { sessionId, sceneId, actor } = await openTable();
    expect(await listZones(sessionId)).toEqual({ ruleset: "RULES_2014", known: [] });
    expect(await listForms(sessionId)).toEqual({ steed: expect.arrayContaining(["warhorse", "pony"]), known: [] });
    expect(await summonMapCreatureAction(sessionId, STEED)).toMatchObject({ ok: true });
    expect(await summonMapCreatureAction(sessionId, STEED_2024)).toEqual(REFUSED);
    expect(await listCreatures(sceneId)).toMatchObject([{ creatureKey: "warhorse", ruleset: "RULES_2014", controllerMemberId: actor.memberId }]);
  });

  it("герої 2014 і 2024 в одного гравця: кожен бачить свою книгу й кличе свою істоту", async () => {
    const { sessionId, sceneId, firstPersId, addHero2024 } = await openTable();
    const persId = await addHero2024("Fireball");
    const second = await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: sessionId, persId }, select: { id: true } });
    expect(await listZones(sessionId, persId)).toEqual({ ruleset: "RULES_2024", known: ["Fireball"] });
    expect(await listZones(sessionId, firstPersId)).toEqual({ ruleset: "RULES_2014", known: [] });
    expect(await listForms(sessionId, persId)).toMatchObject({ steed: ["otherworldly-steed"] });
    expect(await listForms(sessionId, firstPersId)).toMatchObject({ steed: expect.arrayContaining(["warhorse"]) });
    expect(await summonMapCreatureAction(sessionId, STEED, persId)).toEqual(REFUSED);
    expect(await summonMapCreatureAction(sessionId, STEED_2024, persId)).toMatchObject({ ok: true });
    expect(await listCreatures(sceneId)).toMatchObject([{ creatureKey: "otherworldly-steed", ruleset: "RULES_2024", controllerMemberId: second.id }]);
  });

  it("стара вкладка без persId працює як раніше: перший герой, а відомі закляття — усіх", async () => {
    const { sessionId, sceneId, actor, addHero2024 } = await openTable();
    await addHero2024("Fireball");
    expect(await listZones(sessionId)).toEqual({ ruleset: "RULES_2014", known: ["Fireball"] });
    expect(await summonMapCreatureAction(sessionId, STEED)).toMatchObject({ ok: true });
    expect(await listCreatures(sceneId)).toMatchObject([{ creatureKey: "warhorse", controllerMemberId: actor.memberId }]);
  });

  it("чужого героя сервер не бере: ні книги, ні істоти, навіть для майстра", async () => {
    const field = await openTable();
    const masterPersId = await addMasterHero(field, "Брунн");
    for (const [user, foreign] of [[field.player, masterPersId], [field.gm, field.firstPersId]] as const) {
      field.signIn(user);
      expect(await listZones(field.sessionId, foreign)).toEqual(REFUSED);
      expect(await listForms(field.sessionId, foreign)).toEqual(REFUSED);
      expect(await summonMapCreatureAction(field.sessionId, STEED, foreign)).toEqual(REFUSED);
      expect(await summonMapCreatureAction(field.sessionId, STEED, "1" as never)).toEqual(REFUSED);
    }
    expect(await listCreatures(field.sceneId)).toEqual([]);
  });
});

const fillScene = ({ sessionId, sceneId }: Mill) =>
  prisma.gameMapCreature.createMany({ data: Array.from({ length: MAP_CREATURE_LIMITS.perScene }, (_, index) => ({ gameSessionId: sessionId, gameSceneId: sceneId, creatureKey: "goblin", ruleset: "RULES_2014" as const, number: index + 1 })) });
