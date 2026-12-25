import { afterAll, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { isListening } from "@/server/db/game-session-signals";
import { bindMemberPers, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { signalGameWorld } from "@/server/db/game-worlds";
import { openGameSessionStream } from "@/server/game-sessions/game-session-stream";
import { disconnectDatabase } from "../user-data";
import { addGoblin, createMill, createPers, createUser, GALLERY, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const dropSignalConnection = () => prisma.$queryRaw`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND query LIKE 'LISTEN %'`;

function countEvents(stream: ReadableStream<Uint8Array>) {
  const counts = new Map<string, number>();
  const decoder = new TextDecoder();
  void stream.pipeTo(new WritableStream({
    write(chunk) {
      for (const [, name] of decoder.decode(chunk, { stream: true }).matchAll(/^event: (.+)$/gmu)) counts.set(name, (counts.get(name) ?? 0) + 1);
    },
  })).catch(() => undefined);
  return (name: string) => counts.get(name) ?? 0;
}

async function openStream(mill: Mill, userId: number, signal: AbortSignal) {
  const count = countEvents(openGameSessionStream({ sessionId: mill.sessionId, userId, afterSeq: null, abortSignal: signal }));
  await vi.waitFor(() => expect([isListening(), count("ready")]).toEqual([true, 1]), 10_000);
  return () => count("world");
}

it("хід невидимого героя чують його друга вкладка й майстер, а інший гравець — ні", async () => {
  const mill = await createMill();
  const friend = await createUser("friend");
  await joinGameSessionByToken((await findGameSessionView(mill.sessionId, mill.gm.id))!.inviteToken!, friend.id);
  await bindMemberPers(mill.sessionId, friend.id, await createPers(friend.id, "Дарен"));
  await send(mill, mill.gm.id, { kind: "enter" });
  const goblin = await addGoblin(mill, GALLERY);
  await prisma.gameSessionMember.update({ where: { id: mill.actor.memberId }, data: { conditions: ["invisible"] } });
  await prisma.gameMapCreature.update({ where: { id: goblin.creatureId }, data: { conditions: ["invisible"] } });
  const { at } = (await look(mill, mill.player.id)).actors.find((actor) => actor.key === `hero:${mill.actor.memberId}`)!;
  const abort = new AbortController();
  const [owner, gm, other] = await Promise.all([mill.player.id, mill.gm.id, friend.id].map((userId) => openStream(mill, userId, abort.signal)));

  const readCounts = () => [owner(), gm(), other()];
  const [ownerBefore, gmBefore, otherBefore] = readCounts();
  expect(await send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal: [at[0] + 300, at[1], at[2]] })).toMatchObject({ ok: true });
  await vi.waitFor(() => expect([owner(), gm()]).toEqual([ownerBefore + 1, gmBefore + 1]), 10_000);

  expect(await send(mill, mill.gm.id, { kind: "remove", actor: goblin })).toMatchObject({ ok: true });
  await vi.waitFor(() => expect(gm()).toBe(gmBefore + 2), 10_000);

  /// Наступний загальний сигнал приходить тим самим зʼєднанням після попередніх: хто дістав лише його, прихованих не чув.
  await signalGameWorld(mill.sessionId, mill.sceneId);
  await vi.waitFor(() => expect(readCounts()).toEqual([ownerBefore + 2, gmBefore + 3, otherBefore + 1]), 10_000);
  abort.abort();
});

it("після обриву звʼязку з базою світ перечитується, навіть якщо сам сигнал загубився", async () => {
  const mill = await createMill();
  const abort = new AbortController();
  const count = countEvents(openGameSessionStream({ sessionId: mill.sessionId, userId: mill.player.id, afterSeq: null, abortSignal: abort.signal }));
  await vi.waitFor(() => expect([isListening(), count("ready")]).toEqual([true, 1]), 10_000);
  await signalGameWorld(mill.sessionId, mill.sceneId);
  await vi.waitFor(() => expect(count("world")).toBeGreaterThan(0), 10_000);

  await dropSignalConnection();
  await vi.waitFor(() => expect(isListening()).toBe(false), 10_000);
  await signalGameWorld(mill.sessionId, mill.sceneId);
  const before = count("world");
  await vi.waitFor(() => expect(count("world")).toBe(before + 1), 15_000);
  expect(isListening()).toBe(true);
  abort.abort();
});
