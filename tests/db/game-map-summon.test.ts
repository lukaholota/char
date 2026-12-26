import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { MAP_CREATURE_LIMITS } from "@/rules/game-map-creatures";
import { addMapCreatures, summonMapCreature } from "@/server/db/game-map-creatures";
import { createMill, hearRoom, resetWorlds, type Mill } from "./game-world-setup";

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

const fillScene = ({ sessionId, sceneId }: Mill) =>
  prisma.gameMapCreature.createMany({ data: Array.from({ length: MAP_CREATURE_LIMITS.perScene }, (_, index) => ({ gameSessionId: sessionId, gameSceneId: sceneId, creatureKey: "goblin", ruleset: "RULES_2014" as const, number: index + 1 })) });
