import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { prisma } from "@/lib/prisma";
import { setMapCreatureController } from "@/server/db/game-map-creatures";
import { findWorldDraft, publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { disconnectDatabase } from "../user-data";
import { addGoblin, buildMove, CHEST, createMill, edit, GALLERY, hearRoom, look, resetWorlds, send, type Mill } from "./game-world-setup";
import { createTable } from "./game-world-table";

vi.setConfig({ testTimeout: 60_000 });

/// Клієнт транзакції бере $executeRaw у самого prisma, тож падає один сигнал, хоч би звідки його надсилали: з транзакції чи після неї.
const breakSignalOnce = () => vi.spyOn(prisma, "$executeRaw").mockRejectedValueOnce(new Error("notify failed"));
function loseReplyOnce() {
  const real = prisma.$transaction.bind(prisma) as (...args: unknown[]) => Promise<unknown>;
  vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (...args: unknown[]) => {
    await real(...args);
    throw Object.assign(new Error("Transaction already closed"), { code: "P2028" });
  }) as never);
}

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterEach(() => vi.restoreAllMocks());
afterAll(disconnectDatabase);

describe("стіл дізнається про кожну записану дію", () => {
  const openMill = async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    return { mill, move: await buildMove(mill, mill.player.id, GALLERY), room: await hearRoom(mill.sessionId) };
  };
  const buildWake = (mill: Mill, isGmOnly = false) => ({ worldSceneId: mill.sceneId, isGmOnly, ownerUserIds: [] });

  it("рух: сигнал упав — руху теж немає, а повтор тієї самої команди будить стіл", async () => {
    const { mill, move, room } = await openMill();
    const commandId = randomUUID();
    breakSignalOnce();
    await expect(send(mill, mill.player.id, move, commandId)).rejects.toThrow("notify failed");
    expect(await prisma.gameWorldReceipt.count({ where: { commandId } })).toBe(0);
    expect(await send(mill, mill.player.id, move, commandId)).toMatchObject({ ok: true, commandId });
    await room.expectHeard([buildWake(mill)]);
  });

  it("рух записано, а відповідь бази загубилася — стіл чує його один раз", async () => {
    const { mill, move, room } = await openMill();
    loseReplyOnce();
    expect(await send(mill, mill.player.id, move)).toMatchObject({ ok: true });
    await room.expectHeard([buildWake(mill)]);
  });

  it.each([["сигнал упав", breakSignalOnce, true], ["відповідь загубилася", loseReplyOnce, false]] as const)("чернетка й публікація: %s — повтор не лишає стіл у минулому", async (_name, disturb, isThrown) => {
    const { mill, room } = await openMill();
    const save = () => saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(CHEST.id, null, CHEST)], null);
    const publish = async () => publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, (await findWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId))!.draftRevision);
    for (const run of [save, publish]) {
      disturb();
      if (isThrown) await expect(run()).rejects.toThrow("notify failed");
      expect(await run()).toMatchObject({ ok: true });
    }
    await room.expectHeard(isThrown ? [buildWake(mill, true), buildWake(mill)] : [buildWake(mill, true), buildWake(mill, true), buildWake(mill)]);
  });
});

it("передача невидимої істоти: чують майстер, старий і новий власник; старий її більше не дістає, новий бачить одразу", async () => {
  const { mill, arwen, borin } = await createTable();
  const { creatureId } = await addGoblin(mill, [-16_500, 0, 5400]);
  await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: ["invisible"] } });
  const listSeers = async () => {
    const seen = await Promise.all([arwen, borin].map(async ({ userId }) => (await look(mill, userId)).actors.some(({ key }) => key === `creature:${creatureId}`)));
    return { arwen: seen[0], borin: seen[1] };
  };
  const give = async (memberId: number | null) => expect(await setMapCreatureController(mill.sessionId, mill.gm.id, creatureId, memberId)).toEqual({ ok: true, value: null });
  const buildWakes = (ownerUserIds: number[]) => [{ worldSceneId: mill.sceneId, isGmOnly: true, ownerUserIds }, "session"];

  expect(await listSeers()).toEqual({ arwen: false, borin: false });
  const room = await hearRoom(mill.sessionId);
  await give(arwen.memberId);
  expect(await listSeers()).toEqual({ arwen: true, borin: false });
  await give(borin.memberId);
  expect(await listSeers()).toEqual({ arwen: false, borin: true });
  await give(null);
  expect(await listSeers()).toEqual({ arwen: false, borin: false });
  await room.expectHeard([...buildWakes([arwen.userId]), ...buildWakes([arwen.userId, borin.userId]), ...buildWakes([borin.userId])]);
});

it("передача істоти: сигнал упав — істота лишається в того, хто її мав", async () => {
  const { mill, arwen } = await createTable();
  const { creatureId } = await addGoblin(mill, [-16_500, 0, 5400]);
  breakSignalOnce();
  await expect(setMapCreatureController(mill.sessionId, mill.gm.id, creatureId, arwen.memberId)).rejects.toThrow("notify failed");
  expect((await prisma.gameMapCreature.findUniqueOrThrow({ where: { id: creatureId } })).controllerMemberId).toBeNull();
});
