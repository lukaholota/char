import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

const signedIn = vi.hoisted(() => ({ userId: null as number | null }));
vi.mock("@/server/db/current-user", () => ({ findCurrentUserId: async () => signedIn.userId }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as creatureLookRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/creatures/[creatureId]/look/route";
import type { CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import { findCreatureModel } from "@/rules/world3d/creatures/creature-registry";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { setGameSessionArchived } from "@/server/db/game-sessions";
import { addGoblin, createMill, createUser, hearRoom, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const WINGED_WOLF: CreatureRecipe = { body: "wolf", dyes: "frost", scale: 1.2, wings: "griffon" };
const OGRE = findCreatureModel("ogre", "LARGE");

async function putLook(mill: Mill, userId: number | null, creatureId: number, body: unknown) {
  signedIn.userId = userId;
  const params = { id: String(mill.sessionId), sceneId: String(mill.sceneId), creatureId: String(creatureId) };
  const response = await creatureLookRoute.PUT(new NextRequest("http://localhost/look", { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve(params) });
  return { status: response.status, body: (await response.json()) as { error?: string; reason?: string } };
}
const findShown = async (mill: Mill, userId: number, creatureId: number) => (await look(mill, userId)).actors.find(({ key }) => key === `creature:${creatureId}`);
const readStored = async (creatureId: number) => (await prisma.gameWorldActor.findFirstOrThrow({ where: { creatureId } })).creatureLook;

/// Огр має модель із бестіарію, тож видно, до чого вертається вигляд.
async function openYard() {
  const mill = await createMill();
  await send(mill, mill.player.id, { kind: "enter" });
  const [hero] = (await look(mill, mill.player.id)).actors;
  const { creatureId } = await addGoblin(mill, [hero.at[0] + 3000, hero.at[1], hero.at[2]]);
  await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { creatureKey: "ogre" } });
  expect((await findShown(mill, mill.player.id, creatureId))?.creature).toEqual(OGRE);
  return { mill, creatureId };
}

describe("вигляд істоти, складений майстром", () => {
  it("майстер ставить і скидає його: бачать усі, зайвих полів у базі немає, стіл чує кожну зміну", async () => {
    const { mill, creatureId } = await openYard();
    const room = await hearRoom(mill.sessionId);
    expect(await putLook(mill, mill.gm.id, creatureId, { recipe: { ...WINGED_WOLF, tail: "wolf", note: "зайве" } })).toMatchObject({ status: 200 });
    expect(await readStored(creatureId)).toEqual(WINGED_WOLF);
    for (const { id } of [mill.gm, mill.player]) expect((await findShown(mill, id, creatureId))?.creature).toEqual(WINGED_WOLF);
    expect(await putLook(mill, mill.gm.id, creatureId, { recipe: null })).toMatchObject({ status: 200 });
    expect(await prisma.$queryRaw`SELECT creature_look IS NULL AS "isEmpty" FROM game_world_actor WHERE game_map_creature_id = ${creatureId}`).toEqual([{ isEmpty: true }]);
    for (const { id } of [mill.gm, mill.player]) expect((await findShown(mill, id, creatureId))?.creature).toEqual(OGRE);
    const wake = { worldSceneId: mill.sceneId, isGmOnly: false, ownerUserIds: [] };
    await room.expectHeard([wake, wake]);
  });

  it("гравець, чужинець, чужа істота, невідома частина й архів — відмова без зміни", async () => {
    const { mill, creatureId } = await openYard();
    const stranger = await createUser("stranger");
    const recipe = WINGED_WOLF;
    expect(await putLook(mill, mill.player.id, creatureId, { recipe })).toEqual({ status: 403, body: { error: "forbidden" } });
    expect((await putLook(mill, stranger.id, creatureId, { recipe })).status).toBe(403);
    expect((await putLook(mill, null, creatureId, { recipe })).status).toBe(401);
    expect(await putLook(mill, mill.gm.id, 999_999, { recipe })).toEqual({ status: 404, body: { error: "bad_creature" } });
    for (const wrong of [{ ...recipe, wings: "dragonfly" }, { ...recipe, wings: "ogre" }, { ...recipe, body: "__proto__" }, { ...recipe, scale: 90 }, {}])
      expect(await putLook(mill, mill.gm.id, creatureId, { recipe: wrong })).toEqual({ status: 400, body: { error: "bad_look", reason: expect.stringMatching(/[а-яіїє]/) } });
    for (const body of [{}, { recipe: "wolf" }, { recipe, isGm: true }]) expect(await putLook(mill, mill.gm.id, creatureId, body)).toEqual({ status: 400, body: { error: "bad_request" } });
    expect(await setGameSessionArchived(mill.sessionId, mill.gm.id, true)).toMatchObject({ ok: true });
    expect((await putLook(mill, mill.gm.id, creatureId, { recipe })).status).toBe(409);
    expect(await readStored(creatureId)).toBeNull();
  });

  it("прихована істота й істота з картинкою майстра не видають рецепта", async () => {
    const { mill, creatureId } = await openYard();
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: ["invisible"] } });
    const room = await hearRoom(mill.sessionId);
    expect((await putLook(mill, mill.gm.id, creatureId, { recipe: WINGED_WOLF })).status).toBe(200);
    await room.expectHeard([{ worldSceneId: mill.sceneId, isGmOnly: true, ownerUserIds: [] }]);
    expect(JSON.stringify(await look(mill, mill.player.id))).not.toContain(WINGED_WOLF.dyes);
    expect((await findShown(mill, mill.gm.id, creatureId))?.creature).toEqual(WINGED_WOLF);

    const customImageKey = "tokens/disguise.webp";
    await prisma.userTokenImage.create({ data: { userId: mill.gm.id, imageKey: customImageKey } });
    await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: [], customImageKey } });
    for (const { id } of [mill.gm, mill.player]) expect(await findShown(mill, id, creatureId)).not.toHaveProperty("creature");
    expect(await putLook(mill, mill.gm.id, creatureId, { recipe: WINGED_WOLF })).toEqual({ status: 409, body: { error: "own_picture" } });
    expect((await putLook(mill, mill.gm.id, creatureId, { recipe: null })).status).toBe(200);
  });

  it("застарілий рецепт у базі не ламає світу: стоїть істота з бестіарію", async () => {
    const { mill, creatureId } = await openYard();
    for (const creatureLook of [{ ...WINGED_WOLF, wings: "phoenix" }, { body: "gone" }, "wolf", []]) {
      await prisma.gameWorldActor.updateMany({ where: { creatureId }, data: { creatureLook } });
      expect((await findShown(mill, mill.player.id, creatureId))?.creature).toEqual(OGRE);
    }
  });

  it("копія кампанії переносить вигляд і живе без оригіналу", async () => {
    const { mill, creatureId } = await openYard();
    const { creatureId: plainId } = await addGoblin(mill, (await findShown(mill, mill.gm.id, creatureId))!.at.map((mm, axis) => (axis === 2 ? mm + 2500 : mm)) as [number, number, number]);
    await putLook(mill, mill.gm.id, creatureId, { recipe: WINGED_WOLF });
    expect(await readStored(plainId)).toBeNull();
    const copy = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copy.ok) throw new Error("не скопійовано");
    await prisma.gameSession.delete({ where: { id: mill.sessionId } });
    const scene = await prisma.gameScene.findFirstOrThrow({ where: { sessionId: copy.value.id, world: { actors: { some: {} } } }, select: { id: true } });
    const { actors } = await look({ ...mill, sessionId: copy.value.id, sceneId: scene.id }, mill.gm.id);
    expect(actors.map(({ creature }) => creature)).toEqual(expect.arrayContaining([WINGED_WOLF, undefined]));
  });
});
