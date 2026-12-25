import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { disconnectDatabase } from "../user-data";
import { addGoblin, buildMove, createMill, GALLERY, look, resetWorlds, send } from "./game-world-setup";
import { listQueries } from "./query-log";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const countWrites = (queries: readonly string[]) => queries.filter((query) => query.includes("FOR UPDATE OF w")).length;

it("десятеро рушають водночас: кожен доходить з першої спроби", async () => {
  const mill = await createMill();
  const goblins: Awaited<ReturnType<typeof addGoblin>>[] = [];
  for (let index = 0; index < 10; index += 1) goblins.push(await addGoblin(mill, [-24_000 + (index % 3) * 1600, 0, 3000 + Math.floor(index / 3) * 3000]));
  const { geometryKey, actors } = await look(mill, mill.gm.id);
  const moves = goblins.map((actor) => {
    const { at, revision } = actors.find(({ key }) => key === `creature:${actor.creatureId}`)!;
    return { kind: "move" as const, actor, expect: { actorRev: revision, geometryKey }, goal: [at[0], at[1], at[2] + 1200] as [number, number, number], mode: "walk" as const };
  });
  const replies: unknown[] = [];
  const queries = await listQueries(async () => { replies.push(...(await Promise.all(moves.map((move) => send(mill, mill.gm.id, move))))); });
  expect(replies).toEqual(moves.map(() => expect.objectContaining({ ok: true })));
  expect(countWrites(queries)).toBe(10);
});

it("повтор команди, доки перша ще в черзі, дістає її квитанцію й нічого не пише", async () => {
  const mill = await createMill();
  await send(mill, mill.player.id, { kind: "enter" });
  const [move, commandId] = [await buildMove(mill, mill.player.id, GALLERY), randomUUID()];
  const replies: unknown[] = [];
  const queries = await listQueries(async () => { replies.push(...(await Promise.all([1, 2, 3].map(() => send(mill, mill.player.id, move, commandId))))); });
  expect(replies[0]).toMatchObject({ ok: true, commandId });
  expect(replies).toEqual([replies[0], replies[0], replies[0]]);
  expect(countWrites(queries)).toBe(1);
});
