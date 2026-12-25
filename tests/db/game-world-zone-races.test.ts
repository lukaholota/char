import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { disconnectDatabase } from "../user-data";

/// Бій читається в кожному знімку й у кожній команді: тут читання стає до нього чи після й чекає, доки стіл щось змінить.
type Hold = { place: "до" | "після"; wait: () => Promise<void> };
const holds = vi.hoisted(() => ({ next: null as Hold | null }));
vi.mock("@/server/db/game-worlds", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/server/db/game-worlds")>();
  return { ...original, findWorldCombat: async (...args: Parameters<typeof original.findWorldCombat>) => {
    const hold = holds.next;
    holds.next = null;
    if (hold?.place === "до") await hold.wait();
    const combat = await original.findWorldCombat(...args);
    if (hold?.place === "після") await hold.wait();
    return combat;
  } };
});
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));

import { prisma } from "@/lib/prisma";
import { endCombat, startCombat } from "@/server/db/game-combat";
import { WorldBusyError } from "@/server/db/game-world-busy";
import { look, resetWorlds, send, type Mill } from "./game-world-setup";
import { BESIDE, createTable, prepareSecretCast, type Hero } from "./game-world-table";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
  holds.next = null;
});
afterAll(disconnectDatabase);

const MINUTE = 60;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const setRound = (mill: Mill, combatRound: number) => prisma.gameSession.update({ where: { id: mill.sessionId }, data: { combatRound } });
const ageZone = (startedRound: number | null, secondsAgo: number) => prisma.gameWorldZone.updateMany({ data: { startedRound, startedAt: new Date(Date.now() - secondsAgo * 1000), durationSeconds: MINUTE } });

async function putZone() {
  const table = await createTable();
  expect(await (await prepareSecretCast(table.mill, table.arwen))()).toMatchObject({ ok: true });
  return table;
}
async function castAgain() {
  const { id: _, volume, ...zone } = await prisma.gameWorldZone.findFirstOrThrow();
  await prisma.gameWorldZone.deleteMany();
  await prisma.gameWorldZone.create({ data: { ...zone, volume: volume as object, startedRound: 1, startedAt: new Date() } });
}

/// prepare — стан до читання; change — що стіл зробив, доки воно стояло. Зона щоразу жива.
const CASES = {
  "кінець бою": {
    prepare: async (mill: Mill) => { await startCombat(mill.sessionId, mill.gm.id); await setRound(mill, 12); await ageZone(11, 10 * MINUTE); },
    change: async (mill: Mill) => { await endCombat(mill.sessionId, mill.gm.id); },
  },
  "початок бою": {
    prepare: async () => { await ageZone(null, MINUTE - 3); },
    change: async (mill: Mill) => { await startCombat(mill.sessionId, mill.gm.id); await wait(3500); },
  },
  "новий бій з першого раунду": {
    prepare: async (mill: Mill) => { await startCombat(mill.sessionId, mill.gm.id); await setRound(mill, 12); await ageZone(11, 10 * MINUTE); },
    change: async (mill: Mill) => { await endCombat(mill.sessionId, mill.gm.id); await startCombat(mill.sessionId, mill.gm.id); await castAgain(); },
  },
  "наступний раунд": {
    prepare: async (mill: Mill) => { await startCombat(mill.sessionId, mill.gm.id); await setRound(mill, 11); await ageZone(3, 10 * MINUTE); },
    change: async (mill: Mill) => { await setRound(mill, 12); },
  },
};
const READERS = {
  знімок: async (mill: Mill) => expect((await look(mill, mill.gm.id)).zones, "знімок із перетином").toHaveLength(1),
  команда: async (mill: Mill, { actor }: Hero) => expect(await send(mill, mill.gm.id, { kind: "place", actor, goal: [...BESIDE] })).toMatchObject({ ok: true }),
};

/// Читання дійшло до бою й стоїть; release його відпускає.
async function holdReading<T>(place: Hold["place"], read: () => Promise<T>) {
  const [started, released] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  holds.next = { place, wait: () => { started.resolve(); return released.promise; } };
  const reading = read();
  reading.catch(() => undefined);
  await started.promise;
  /// Решта паралельних запитів устигає дійти до бази.
  await wait(200);
  return { reading, release: released.resolve };
}
async function expectZoneAlive(mill: Mill) {
  expect(await prisma.gameWorldZone.count(), "рядків у базі").toBe(1);
  expect((await look(mill, mill.gm.id)).zones, "наступний знімок").toHaveLength(1);
}

for (const [reader, read] of Object.entries(READERS)) for (const place of ["до", "після"] as const) for (const [name, { prepare, change }] of Object.entries(CASES))
  it(`${reader}: ${name} ${place} читання бою не стирає живої зони`, async () => {
    const { mill, borin } = await putZone();
    await prepare(mill);
    const { reading, release } = await holdReading(place, () => read(mill, borin));
    await change(mill);
    release();
    await reading;
    await expectZoneAlive(mill);
  });

it("читання, покинуте після 503, не стирає зони, поставленої вже після бою", async () => {
  const { mill } = await putZone();
  await startCombat(mill.sessionId, mill.gm.id);
  await setRound(mill, 12);
  const { reading, release } = await holdReading("після", () => look(mill, mill.gm.id));
  await expect(reading).rejects.toBeInstanceOf(WorldBusyError);
  await endCombat(mill.sessionId, mill.gm.id);
  await castAgain();
  await ageZone(null, 0);
  release();
  await wait(1000);
  await expectZoneAlive(mill);
});
