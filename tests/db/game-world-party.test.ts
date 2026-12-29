import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { startCombat } from "@/server/db/game-combat";
import { createGameScene, openGameScene } from "@/server/db/game-scenes";
import { bindMemberPers, findGameSessionView } from "@/server/db/game-sessions";
import { findWorldViewer } from "@/server/db/game-worlds";
import { addMasterHero, createMill, createPers, createUser, GALLERY, hearRoom, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

async function createDividedTable() {
  const mill = await createMill();
  const friend = await createUser("friend");
  await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: friend.id, role: "PLAYER" } });
  await bindMemberPers(mill.sessionId, friend.id, await createPers(friend.id, "Борін"));
  const second = await createGameScene(mill.sessionId, mill.gm.id, "Печера", { kind: "world", template: "mill" });
  if (!second.ok) throw new Error(second.error);
  await openGameScene(mill.sessionId, mill.gm.id, second.value.id);
  await send(mill, mill.gm.id, { kind: "enter" });
  const cave: Mill = { ...mill, sceneId: second.value.id };
  const friendHero = (await prisma.gameSessionMember.findFirstOrThrow({ where: { gameSessionId: mill.sessionId, userId: friend.id } })).id;
  return { mill, cave, friend, keys: { arwen: `hero:${mill.actor.memberId}`, borin: `hero:${friendHero}` } };
}

const listKeys = async (room: Mill) => (await look(room, room.gm.id)).actors.map(({ key }) => key).sort();
const canSee = async ({ sessionId, sceneId }: Mill, userId: number) => (await findWorldViewer(sessionId, userId, sceneId)) !== null;

describe("T07: партія на двох сценах-світах (Р85)", () => {
  it("майстер заходить готувати другу сцену — герої лишаються там, де грають", async () => {
    const { mill, cave, keys } = await createDividedTable();
    expect(await send(cave, cave.gm.id, { kind: "enter" })).toMatchObject({ ok: true, message: expect.stringContaining("Поставити") });
    expect(await listKeys(cave)).toEqual([]);
    expect(await listKeys(mill)).toEqual([keys.arwen, keys.borin].sort());
  });

  it("власний герой майстра заходить туди, де всі, і гравці його бачать", async () => {
    const { mill, cave, keys } = await createDividedTable();
    const own = await addMasterHero(mill, "Мірель");
    expect(await send(mill, mill.gm.id, { kind: "enter" })).toMatchObject({ ok: true });
    expect(await listKeys(mill)).toEqual([keys.arwen, keys.borin, own.key].sort());
    expect((await look(mill, mill.player.id)).actors.map(({ key }) => key)).toContain(own.key);
    expect(await send(cave, cave.gm.id, { kind: "enter" })).toMatchObject({ ok: true });
    expect(await listKeys(cave)).toEqual([]);
  });

  it("героя майстра, який ніде не стоїть, можна ввести й на сцену підготовки, а «Поставити» й «Прибрати» не чіпають гравців", async () => {
    const { mill, cave, keys } = await createDividedTable();
    const own = await addMasterHero(mill, "Мірель");
    expect(await send(cave, cave.gm.id, { kind: "enter" })).toMatchObject({ ok: true });
    expect(await listKeys(cave)).toEqual([own.key]);
    const actor = { kind: "hero" as const, memberId: own.memberId };
    expect(await send(cave, cave.gm.id, { kind: "remove", actor })).toMatchObject({ ok: true });
    expect(await listKeys(cave)).toEqual([]);
    expect(await send(mill, mill.player.id, { kind: "place", actor, goal: GALLERY })).toMatchObject({ ok: false });
    expect(await send(mill, mill.gm.id, { kind: "place", actor, goal: GALLERY })).toMatchObject({ ok: true });
    expect(await listKeys(mill)).toEqual([keys.arwen, keys.borin, own.key].sort());
    expect([await canSee(mill, mill.player.id), await canSee(cave, mill.player.id)]).toEqual([true, false]);
  });

  it("«Поставити» переводить одного героя з його гравцем, решта грає далі, а бій збирає лише своїх", async () => {
    const { mill, cave, friend, keys } = await createDividedTable();
    const place = { kind: "place" as const, actor: mill.actor, goal: GALLERY };
    expect(await send(cave, mill.player.id, place)).toMatchObject({ ok: false, reason: "forbidden" });
    const { expectHeard } = await hearRoom(mill.sessionId);
    expect(await send(cave, cave.gm.id, place)).toMatchObject({ ok: true, message: expect.stringContaining("Гравець перейшов") });
    await expectHeard([{ worldSceneId: mill.sceneId, isGmOnly: false, ownerUserIds: [] }, { worldSceneId: cave.sceneId, isGmOnly: false, ownerUserIds: [] }, "session"]);

    expect([await listKeys(cave), await listKeys(mill)]).toEqual([[keys.arwen], [keys.borin]]);
    expect([await canSee(cave, mill.player.id), await canSee(mill, mill.player.id)]).toEqual([true, false]);
    expect([await canSee(cave, friend.id), await canSee(mill, friend.id)]).toEqual([false, true]);
    expect(await prisma.gameSceneHeroToken.findMany({ where: { memberId: mill.actor.memberId }, select: { sceneId: true } })).toEqual([{ sceneId: cave.sceneId }]);

    expect(await startCombat(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
    expect(await prisma.gameCombatant.findMany({ where: { gameSessionId: mill.sessionId }, select: { pers: { select: { name: true } } } })).toEqual([{ pers: { name: "Арвен" } }]);
    expect((await findGameSessionView(mill.sessionId, friend.id))!.combat).toBeNull();
    expect((await look(mill, friend.id)).turn).toBeNull();
  });
});
