import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { disconnectDatabase } from "../user-data";

/// Кожне читання світу проходить через моделі учасників, коли зони, актори й здобич уже йдуть із бази: тут його можна спинити чи зламати.
const reads = vi.hoisted(() => ({ count: 0, holds: [] as Array<() => Promise<void>> }));
vi.mock("@/server/db/game-world-actor-models", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/db/game-world-actor-models")>();
  return { ...original, findActorModels: async (...args: Parameters<typeof original.findActorModels>) => {
    reads.count += 1;
    const models = await original.findActorModels(...args);
    await reads.holds.shift()?.();
    return models;
  } };
});
vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as worldRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/route";
import { prisma } from "@/lib/prisma";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import { createGameScene } from "@/server/db/game-scenes";
import { removeGameSessionMember } from "@/server/db/game-sessions";
import { readSharedScene } from "@/server/db/game-world-shared-read";
import { buildSnapshot } from "@/server/db/game-world-snapshot";
import { addGoblin, look, resetWorlds, type Mill } from "./game-world-setup";
import { createTable, findWeapon, placeLoot, prepareSecretCast } from "./game-world-table";
import { call, open } from "./world-http-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
  Object.assign(reads, { count: 0, holds: [] });
});
afterAll(disconnectDatabase);

/// Наступне читання світу стане, щойно прочитає зони й учасників, і чекатиме на release.
async function holdNextRead(mill: Mill, userId: number) {
  let release = () => {};
  const { promise: started, resolve: start } = Promise.withResolvers<void>();
  reads.holds = [async () => { start(); await new Promise<void>((resolve) => (release = resolve)); }];
  const first = ask(mill, userId);
  await started;
  await new Promise((resolve) => setTimeout(resolve, 200));
  return { first, release: () => release() };
}
const ask = (mill: Mill, userId: number) => call(worldRoute.GET, mill, userId);
/// Запитувач пройшов доступ і вже чекає на спільне читання.
const letAskersWait = () => new Promise((resolve) => setTimeout(resolve, 300));
const readSnapshot = ({ status, text }: { status: number; text: string }) => {
  expect(status, text).toBe(200);
  return JSON.parse(text) as WorldSnapshot;
};

it("гравець бачить власний таємний запис, хоча чуже читання почалося раніше", async () => {
  const { mill, arwen, borin } = await createTable();
  const cast = await prepareSecretCast(mill, arwen);
  const { first, release } = await holdNextRead(mill, mill.gm.id);
  expect(await cast()).toMatchObject({ ok: true });
  const [own, other] = [ask(mill, arwen.userId), ask(mill, borin.userId)];
  await letAskersWait();
  release();
  /// Перше читання й справді застаріле: інакше тест нічого не доводить.
  expect(readSnapshot(await first).zones).toEqual([]);
  expect(readSnapshot(await own).zones).toMatchObject([{ isHidden: true }]);
  expect(readSnapshot(await other).zones).toEqual([]);
});

it("семеро, що спитали разом, коштують двох читань, а після них нічого не лишається", async () => {
  const { mill, arwen, borin } = await createTable();
  reads.count = 0;
  const askers = [mill.gm.id, arwen.userId, borin.userId, mill.gm.id, arwen.userId, borin.userId, mill.gm.id];
  const { first, release } = await holdNextRead(mill, askers[0]);
  const rest = askers.slice(1).map((userId) => ask(mill, userId));
  await letAskersWait();
  release();
  for (const reply of await Promise.all([first, ...rest])) readSnapshot(reply);
  expect(reads.count).toBe(2);
  readSnapshot(await ask(mill, arwen.userId));
  expect(reads.count).toBe(3);
});

it("збій і обрив того, хто спитав перший, іншим не заважають, а збій не залипає", async () => {
  const { mill, arwen, borin } = await createTable();
  const { promise: failing, resolve: fail } = Promise.withResolvers<void>();
  reads.holds = [async () => { await failing; throw new Error("обрив бази"); }];
  const abort = new AbortController();
  const broken = open(worldRoute.GET, mill, mill.gm.id, { signal: abort.signal }).then(() => "відповідь", () => "збій");
  await letAskersWait();
  const others = [ask(mill, arwen.userId), ask(mill, borin.userId)];
  await letAskersWait();
  abort.abort();
  fail();
  expect(await broken).toBe("збій");
  for (const reply of await Promise.all(others)) readSnapshot(reply);
});

it("завислу базу стіл не чекає вічно: перший дістає 503, наступний читає наново", async () => {
  const { mill, arwen } = await createTable();
  reads.holds = [() => new Promise(() => {})];
  const startedAt = Date.now();
  const hung = ask(mill, mill.gm.id);
  await letAskersWait();
  const next = ask(mill, arwen.userId);
  expect(await hung).toMatchObject({ status: 503, text: expect.stringContaining("busy") });
  expect(Date.now() - startedAt).toBeGreaterThanOrEqual(4900);
  readSnapshot(await next);
  expect(Date.now() - startedAt).toBeLessThan(9000);
});

it("кого вилучили чи перевели, доки він чекав, той відповіді не дістає", async () => {
  const { mill, arwen, borin } = await createTable();
  const cave = await createGameScene(mill.sessionId, mill.gm.id, "Печера", { kind: "world", template: "mill" });
  if (!cave.ok) throw new Error(cave.error);
  await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { activeSceneId: mill.sceneId } });
  const { first, release } = await holdNextRead(mill, arwen.userId);
  const [second, gm] = [ask(mill, borin.userId), ask(mill, mill.gm.id)];
  await letAskersWait();
  expect(await removeGameSessionMember(mill.sessionId, mill.gm.id, arwen.userId)).toMatchObject({ ok: true });
  await prisma.gameSessionMember.update({ where: { id: borin.memberId }, data: { openSceneId: cave.value.id } });
  release();
  expect([await first, await second].map(({ status, text }) => [status, JSON.parse(text)])).toEqual([[404, { error: "bad_scene" }], [404, { error: "bad_scene" }]]);
  readSnapshot(await gm);
});

function freeze(value: unknown, known = new Set<unknown>()): void {
  if (typeof value !== "object" || value === null || known.has(value)) return;
  known.add(value);
  if (value instanceof Map || value instanceof Set) {
    for (const change of ["set", "add", "delete", "clear"]) Object.defineProperty(value, change, { value: () => { throw new Error("спільне змінювати не можна"); } });
    for (const item of value.values()) freeze(item, known);
  }
  for (const item of Object.values(value)) freeze(item, known);
  Object.freeze(value);
}

/// Знімки зроблено в різні миті, тож вік зони й залишок часу різняться.
const withoutZoneTime = (snapshot: WorldSnapshot) => ({ ...snapshot, zones: snapshot.zones.map((zone) => ({ ...zone, ageMs: 0, remains: null })) });

it("глядачі не міняють спільних рядків: заморожене читання дає майстрові й обом гравцям їхні знімки", async () => {
  const { mill, arwen, borin } = await createTable();
  await addGoblin(mill, [-15_000, 0, 6800]);
  await placeLoot(mill, await findWeapon("LONGSWORD"));
  await placeLoot(mill, await findWeapon("LONGSWORD"), { isHidden: true });
  const cast = await prepareSecretCast(mill, arwen);
  expect(await cast()).toMatchObject({ ok: true });
  const facts = (await readSharedScene(mill.sessionId, mill.sceneId))!;
  freeze(facts);
  const viewers = [{ userId: mill.gm.id, isGm: true }, { userId: arwen.userId, isGm: false }, { userId: borin.userId, isGm: false }];
  const snapshots = await Promise.all(viewers.map((viewer) => buildSnapshot(facts, { ...viewer, isArchived: false }, null)));
  expect(snapshots.map(({ zones, loot }) => [zones.length, loot.items.length])).toEqual([[1, 2], [1, 1], [0, 1]]);
  for (const [index, { userId }] of viewers.entries()) expect(withoutZoneTime(snapshots[index])).toEqual(withoutZoneTime(await look(mill, userId)));
});
