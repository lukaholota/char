import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const signedIn = vi.hoisted(() => ({ userId: null as number | null }));
vi.mock("@/server/db/current-user", () => ({ findCurrentUserId: async () => signedIn.userId }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as explorationRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/exploration/route";
import { prisma } from "@/lib/prisma";
import type { WorldNode } from "@/rules/world3d/nodes";
import { listExploredCells, packExplored, type Explored } from "@/rules/world3d/sight/exploration";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { setGameSessionArchived } from "@/server/db/game-sessions";
import { findWorldExploration, saveWorldExploration } from "@/server/db/game-world-exploration";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { disconnectDatabase } from "../user-data";
import { CHEST, createMill, createUser, edit, look, resetWorlds, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
const SIZE: Explored["size"] = [10, 4, 10];

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const explore = (...cells: number[]) => packExplored(SIZE, Uint8Array.from({ length: 400 }, (_, at) => (cells.includes(at) ? 1 : 0)));
const save = async (mill: Mill, userId: number, ...cells: number[]) =>
  saveWorldExploration(mill.sessionId, mill.sceneId, userId, { geometry: (await look(mill, userId)).geometryKey, seen: explore(...cells) });

async function readCells(mill: Mill, userId: number, heroId: number | null = null) {
  const view = await findWorldExploration(mill.sessionId, mill.sceneId, { userId, isGm: userId === mill.gm.id }, heroId);
  return view && view.seen && listExploredCells(view.seen);
}

async function publish(mill: Mill, node: WorldNode) {
  const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(node.id, null, node)], null);
  if (!saved.ok) throw new Error(saved.reason);
  expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
}

async function seatFriend(mill: Mill) {
  const friend = await createUser("friend");
  const seat = await prisma.gameSessionMember.create({ data: { gameSessionId: mill.sessionId, userId: friend.id, role: "PLAYER" } });
  return { userId: friend.id, heroId: seat.id };
}

async function call(mill: Mill, userId: number | null, { body, search = "" }: { body?: string; search?: string } = {}) {
  signedIn.userId = userId;
  const request = new NextRequest(`http://localhost/world/exploration${search}`, body === undefined ? {} : { method: "POST", body });
  const response = await (body === undefined ? explorationRoute.GET : explorationRoute.POST)(request, { params: Promise.resolve({ id: String(mill.sessionId), sceneId: String(mill.sceneId) }) });
  return { status: response.status, cache: response.headers.get("Cache-Control"), reply: await response.json() };
}

describe("розвідане гравцем", () => {
  it("кожен читає й пише лише своє, а майстер дивиться в памʼять героя, та сам її не міняє", async () => {
    const mill = await createMill();
    const friend = await seatFriend(mill);
    expect(await readCells(mill, mill.player.id)).toBeNull();
    expect(await save(mill, mill.player.id, 3, 5)).toEqual({ ok: true, seen: null });
    expect(await save(mill, friend.userId, 9)).toEqual({ ok: true, seen: null });
    expect(await readCells(mill, mill.player.id)).toEqual([3, 5]);
    expect(await readCells(mill, friend.userId)).toEqual([9]);
    expect(await findWorldExploration(mill.sessionId, mill.sceneId, { userId: friend.userId, isGm: false }, mill.actor.memberId)).toBeNull();
    expect(await readCells(mill, mill.gm.id, mill.actor.memberId)).toEqual([3, 5]);
    expect(await save(mill, mill.gm.id, 1)).toEqual({ ok: false, reason: "forbidden" });
    const stranger = await createUser("stranger");
    expect(await saveWorldExploration(mill.sessionId, mill.sceneId, stranger.id, { geometry: "x", seen: explore(1) })).toEqual({ ok: false, reason: "forbidden" });
    expect(await prisma.gameWorldExploration.count()).toBe(2);
  });

  it("герой чужої кімнати майстрові недоступний", async () => {
    const [mill, other] = [await createMill(), await createMill()];
    await save(other, other.player.id, 3);
    expect(await findWorldExploration(mill.sessionId, mill.sceneId, { userId: mill.gm.id, isGm: true }, other.actor.memberId)).toBeNull();
  });

  it("одночасні записи з двох вкладок зливаються, нічого не губиться", async () => {
    const mill = await createMill();
    for (const cells of [[1, 2, 3], [11, 12, 13]]) {
      expect(await Promise.all(cells.map((cell) => save(mill, mill.player.id, cell)))).toEqual(cells.map(() => expect.objectContaining({ ok: true })));
    }
    expect(await readCells(mill, mill.player.id)).toEqual([1, 2, 3, 11, 12, 13]);
    const reply = await save(mill, mill.player.id, 2);
    expect(reply.ok && reply.seen && listExploredCells(reply.seen)).toEqual([1, 2, 3, 11, 12, 13]);
  });

  it("нова публікація забуває розвідане, а таємна — ні: сама втрата памʼяті її б видала", async () => {
    const mill = await createMill();
    const { geometryKey } = await look(mill, mill.player.id);
    await save(mill, mill.player.id, 3, 5);
    await publish(mill, { ...CHEST, id: "secret-chest", isSecret: true });
    expect((await look(mill, mill.player.id)).geometryKey).toBe(geometryKey);
    expect(await readCells(mill, mill.player.id)).toEqual([3, 5]);
    await save(mill, mill.player.id, 7);
    expect(await readCells(mill, mill.player.id)).toEqual([3, 5, 7]);

    await publish(mill, CHEST);
    expect(await readCells(mill, mill.player.id)).toBeNull();
    expect(await saveWorldExploration(mill.sessionId, mill.sceneId, mill.player.id, { geometry: geometryKey, seen: explore(8) })).toEqual({ ok: false, reason: "stale" });
    expect(await save(mill, mill.player.id, 9)).toEqual({ ok: true, seen: null });
    expect(await readCells(mill, mill.player.id)).toEqual([9]);
  });

  it("архів лише читається, а копія кампанії починає розвідку з нуля", async () => {
    const mill = await createMill();
    await save(mill, mill.player.id, 3);
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    expect(await prisma.gameWorld.count({ where: { scene: { sessionId: copied.value.id } } })).toBe(1);
    expect(await prisma.gameWorldExploration.count({ where: { world: { scene: { sessionId: copied.value.id } } } })).toBe(0);
    expect(await prisma.gameWorldExploration.count()).toBe(1);

    await setGameSessionArchived(mill.sessionId, mill.gm.id, true);
    expect(await save(mill, mill.player.id, 4)).toEqual({ ok: false, reason: "archived" });
    expect(await readCells(mill, mill.player.id)).toEqual([3]);
  });

  it("маршрут: чуже — 404, зіпсоване — 400, завелике — 413, без сліду в базі", async () => {
    const mill = await createMill();
    const friend = await seatFriend(mill);
    const { geometryKey: geometry } = await look(mill, mill.player.id);
    expect((await call(mill, null)).status).toBe(401);
    expect(await call(mill, mill.player.id)).toEqual({ status: 200, cache: "no-store, private", reply: { seen: null } });
    for (const body of ["{", "{}", JSON.stringify({ geometry, seen: { size: SIZE, bits: "AAAA" } }), JSON.stringify({ geometry, seen: { size: [9999, 9999, 9999], bits: "AAAA" } })]) {
      expect((await call(mill, mill.player.id, { body })).status).toBe(400);
    }
    expect((await call(mill, mill.player.id, { body: "x".repeat(140_001) })).status).toBe(413);
    expect(await prisma.gameWorldExploration.count()).toBe(0);

    const seen = explore(3);
    expect(await call(mill, mill.player.id, { body: JSON.stringify({ geometry, seen }) })).toMatchObject({ status: 200, reply: { ok: true, seen: null } });
    const search = `?hero=${mill.actor.memberId}`;
    expect((await call(mill, mill.gm.id, { search })).reply).toEqual({ seen });
    expect((await call(mill, friend.userId, { search })).status).toBe(404);
  });
});
