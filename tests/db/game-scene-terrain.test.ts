import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { buildTileLook, TERRAIN_LIMITS, type TerrainItem, type TerrainRoom } from "@/rules/map-terrain";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({
  isMediaStoreConfigured: () => true,
  putMediaObject: async () => undefined,
  deleteMediaObject: async () => undefined,
}));

import { buildBlankMapLayout } from "@/components/games/blank-map";
import { editSceneTerrain, findSceneTerrain } from "@/server/db/game-scene-terrain";
import { createGameScene, openGameScene, replaceGameSceneMap } from "@/server/db/game-scenes";
import { createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(resetUserData);
afterAll(disconnectDatabase);

const floor = buildTileLook("map-tiles/grass", { note: "Тут пастка" });
const room: TerrainRoom = { id: "room01", z: 0, kind: "room", points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }, { x: 0.5, y: 0.5 }], corners: [], floor, wall: null, isMerged: true, blocksSight: true };

async function drawMap() {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#4a4640" } }).png().toBuffer();
  return { kind: "upload" as const, file: new Blob([new Uint8Array(bytes)], { type: "image/png" }) };
}

async function createTable() {
  const [gm, player] = await Promise.all(["gm", "player"].map((label) => prisma.user.create({ data: { email: `${label}-${randomUUID()}@terrain.test`, name: label } })));
  const created = await createGameSession(gm.id, "Печера");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  await joinGameSessionByToken((await findGameSessionView(sessionId, gm.id))!.inviteToken!, player.id);
  const scene = await createGameScene(sessionId, gm.id, "Порожня", await drawMap(), buildBlankMapLayout({ columns: 40, rows: 30 }));
  if (!scene.ok) throw new Error(scene.error);
  const sceneId = scene.value.id;
  const put = (...items: TerrainItem[]) => editSceneTerrain(sessionId, gm.id, sceneId, { removedIds: [], put: items });
  return { gm, player, sessionId, sceneId, put };
}

const buildStrokes = (count: number, pointCount = 1): TerrainItem[] =>
  Array.from({ length: count }, (_, index) => ({ id: `stroke${index}`, z: index, kind: "stroke", points: Array.from({ length: pointCount }, () => ({ x: 0.5, y: 0.5 })), look: floor, size: 0.1, opacity: 1, tip: "soft", roomId: null }));

describe("місцевість сцени", () => {
  it("порожня мапа створюється з сіткою, майстер малює, гравець бачить без нотаток", async () => {
    const { gm, player, sessionId, sceneId, put } = await createTable();
    expect((await findGameSessionView(sessionId, gm.id))!.grid).toMatchObject({ columns: 40 });
    expect(await put(room)).toEqual({ ok: true, value: { revision: 1 } });
    expect(await findSceneTerrain(sessionId, gm.id, true, sceneId)).toEqual({ revision: 1, items: [room] });
    expect(await findSceneTerrain(sessionId, player.id, false, sceneId)).toEqual({ revision: 1, items: [{ ...room, floor: { ...floor, note: "" } }] });
    expect((await findGameSessionView(sessionId, player.id))!.terrainRevision).toBe(1);

    expect(await editSceneTerrain(sessionId, gm.id, sceneId, { removedIds: [room.id], put: [] })).toEqual({ ok: true, value: { revision: 2 } });
    expect(await findSceneTerrain(sessionId, gm.id, true, sceneId)).toEqual({ revision: 2, items: [] });
  });

  it("гравець не малює й не читає сцени, яку майстер ще не показав", async () => {
    const { gm, player, sessionId, sceneId } = await createTable();
    expect(await editSceneTerrain(sessionId, player.id, sceneId, { removedIds: [], put: [room] })).toEqual({ ok: false, error: "forbidden" });
    const hidden = await createGameScene(sessionId, gm.id, "Засідка", await drawMap());
    if (!hidden.ok) throw new Error(hidden.error);
    await openGameScene(sessionId, gm.id, hidden.value.id);
    expect((await editSceneTerrain(sessionId, gm.id, hidden.value.id, { removedIds: [], put: [room] })).ok).toBe(true);
    expect(await findSceneTerrain(sessionId, player.id, false, hidden.value.id)).toBeNull();
    expect(await findSceneTerrain(sessionId, gm.id, true, hidden.value.id)).toMatchObject({ items: [room] });
  });

  it("сцена іншої кампанії недоступна", async () => {
    const [own, foreign] = [await createTable(), await createTable()];
    expect(await editSceneTerrain(own.sessionId, own.gm.id, foreign.sceneId, { removedIds: [], put: [room] })).toEqual({ ok: false, error: "bad_scene" });
    expect(await findSceneTerrain(own.sessionId, own.gm.id, true, foreign.sceneId)).toBeNull();
  });

  it("своя плитка — лише з власної бібліотеки, а вже покладена лишається й після видалення", async () => {
    const { gm, player, put } = await createTable();
    const [ownKey, foreignKey] = [`token-images/${gm.id}/a`, `token-images/${player.id}/b`];
    const image = await prisma.userTokenImage.create({ data: { userId: gm.id, imageKey: ownKey } });
    await prisma.userTokenImage.create({ data: { userId: player.id, imageKey: foreignKey } });
    expect(await put({ ...room, floor: buildTileLook(foreignKey) })).toEqual({ ok: false, error: "bad_terrain" });
    expect(await put({ ...room, floor: buildTileLook("map-tiles/no-such-tile") })).toEqual({ ok: false, error: "bad_terrain" });
    expect((await put({ ...room, floor: buildTileLook(ownKey) })).ok).toBe(true);
    await prisma.userTokenImage.delete({ where: { id: image.id } });
    expect((await put({ ...room, floor: buildTileLook(ownKey, { scale: 50 }) })).ok).toBe(true);
  });

  it("переповнена сцена не приймає нового, але дає прибирати", async () => {
    const { gm, sessionId, sceneId, put } = await createTable();
    expect((await put(...buildStrokes(TERRAIN_LIMITS.items))).ok).toBe(true);
    expect(await put(room)).toEqual({ ok: false, error: "terrain_limit" });
    expect((await editSceneTerrain(sessionId, gm.id, sceneId, { removedIds: ["stroke0"], put: [] })).ok).toBe(true);
    expect((await put(room)).ok).toBe(true);
  });

  it("дві правки водночас не гублять одна одну", async () => {
    const { gm, sessionId, sceneId, put } = await createTable();
    await Promise.all([put(room), put({ ...room, id: "room02", z: 1 })]);
    expect(await findSceneTerrain(sessionId, gm.id, true, sceneId)).toMatchObject({ revision: 2, items: [{ id: "room01" }, { id: "room02" }] });
  });

  it("нова картинка мапи прибирає намальоване на старій", async () => {
    const { gm, sessionId, sceneId, put } = await createTable();
    await put(room);
    expect((await replaceGameSceneMap(sessionId, gm.id, sceneId, await drawMap())).ok).toBe(true);
    expect(await findSceneTerrain(sessionId, gm.id, true, sceneId)).toEqual({ revision: 2, items: [] });
  });
});
