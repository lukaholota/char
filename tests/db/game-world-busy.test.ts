import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { WorldBusyError } from "@/server/db/game-world-busy";
import { findWorldDraft, publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { disconnectDatabase } from "../user-data";
import { buildMove, CHEST, createMill, edit, GALLERY, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const findWorld = (mill: Mill) => prisma.gameWorld.findFirstOrThrow({ where: { sceneId: mill.sceneId }, select: { id: true, runtimeRevision: true, publishedRevision: true } });

async function waitUntilSomeoneIsBlocked() {
  await vi.waitFor(async () => {
    const [{ blocked }] = await prisma.$queryRaw<{ blocked: bigint }[]>`SELECT count(*) AS blocked FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`;
    expect(Number(blocked)).toBe(1);
  }, { timeout: 5000, interval: 20 });
}

/// Справжній дедлок: сусід тримає рядок, потрібний запиту, і просить світ, який уже тримає запит. Сусідові дано довше терпіння, тож база обриває саме запит.
async function runIntoDeadlock<Result>(mill: Mill, holdRow: (tx: Prisma.TransactionClient, worldId: number) => Promise<unknown>, run: () => Promise<Result>): Promise<Result> {
  const { id } = await findWorld(mill);
  let result: Promise<Result> | undefined;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL deadlock_timeout = '30s'`;
    await holdRow(tx, id);
    result = run();
    result.catch(() => undefined);
    await waitUntilSomeoneIsBlocked();
    await tx.$queryRaw`SELECT 1 FROM game_world WHERE world_id = ${id} FOR UPDATE`;
  }, { timeout: 30_000 });
  return result!;
}

const countDeadlocks = async () => Number((await prisma.$queryRaw<{ deadlocks: bigint }[]>`SELECT deadlocks FROM pg_stat_database WHERE datname = current_database()`)[0].deadlocks);

describe("дедлок у базі", () => {
  it("рух повторюється сам з тим самим commandId і записується один раз", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const before = await findWorld(mill);
    const deadlocks = await countDeadlocks();
    const move = await buildMove(mill, mill.player.id, GALLERY);
    const commandId = randomUUID();
    const reply = await runIntoDeadlock(mill, (tx, worldId) => tx.$queryRaw`SELECT 1 FROM game_world_actor WHERE world_id = ${worldId} FOR UPDATE`, () => send(mill, mill.player.id, move, commandId));

    expect(reply).toMatchObject({ ok: true, commandId });
    await vi.waitFor(async () => expect(await countDeadlocks()).toBe(deadlocks + 1), 5000);
    expect((await findWorld(mill)).runtimeRevision).toBe(before.runtimeRevision + 1);
    expect(await prisma.gameWorldReceipt.count({ where: { commandId } })).toBe(1);
    expect(await send(mill, mill.player.id, move, commandId)).toEqual(reply);
    expect((await findWorld(mill)).runtimeRevision).toBe(before.runtimeRevision + 1);
  });

  it("чернетка й публікація повторюються, а не гублять правку", async () => {
    const mill = await createMill();
    const holdNodes = (tx: Prisma.TransactionClient, worldId: number) => tx.$queryRaw`SELECT 1 FROM game_world_node WHERE world_id = ${worldId} FOR UPDATE`;
    const { revision, doc } = (await findWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId))!.nodes.find((node) => node.doc.kind === "prop")!;
    const saved = await runIntoDeadlock(mill, holdNodes, () => saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(doc.id, revision, { ...doc, yaw: doc.yaw + 1 }), edit(CHEST.id, null, CHEST)], null));
    if (!saved.ok) throw new Error(saved.reason);
    const { nodes } = (await findWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId))!;
    expect(nodes.filter((node) => [doc.id, CHEST.id].includes(node.doc.id)).map((node) => node.revision)).toEqual([saved.draftRevision, saved.draftRevision]);

    await send(mill, mill.player.id, { kind: "enter" });
    const { publishedRevision } = await findWorld(mill);
    await prisma.gameWorldActor.updateMany({ data: { yMm: { increment: 3 } } });
    const published = await runIntoDeadlock(mill, (tx, worldId) => tx.$queryRaw`SELECT 1 FROM game_world_actor WHERE world_id = ${worldId} FOR UPDATE`, () => publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision));
    expect(published).toMatchObject({ ok: true, publishedRevision: publishedRevision + 1 });
    expect(await prisma.gameWorldVersion.count()).toBe(publishedRevision + 1);
  });

  it("зайнятий двічі поспіль — зрозуміла відмова, у базі ні сліду, а та сама команда згодом проходить", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const before = await findWorld(mill);
    const move = await buildMove(mill, mill.player.id, GALLERY);
    const commandId = randomUUID();
    const spy = vi.spyOn(prisma, "$transaction").mockRejectedValue(Object.assign(new Error("Transaction already closed"), { code: "P2028" }));
    await expect(send(mill, mill.player.id, move, commandId)).rejects.toBeInstanceOf(WorldBusyError);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
    expect((await findWorld(mill)).runtimeRevision).toBe(before.runtimeRevision);
    expect(await send(mill, mill.player.id, move, commandId)).toMatchObject({ ok: true, commandId });
  });
});
