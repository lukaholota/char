import { afterAll, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as emoteRoute from "@/app/api/game-sessions/[id]/emote/route";
import { prisma } from "@/lib/prisma";
import type { Vec3Mm } from "@/rules/world3d/units";
import { publishWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { disconnectDatabase } from "../user-data";
import { addGoblin, look, resetWorlds, type Mill } from "./game-world-setup";
import { createTable, FAR } from "./game-world-table";
import { call, openTab } from "./world-http-setup";

vi.setConfig({ testTimeout: 60_000 });

const CELLAR: Vec3Mm = [-4000, -3000, -8000];

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const show = async (mill: Mill, userId: number, key: unknown, emote: unknown = "bow") => {
  const { status, text } = await call(emoteRoute.POST, mill, userId, { method: "POST", body: { key, emote } });
  return [status, text ? (JSON.parse(text) as { error: string }).error : null];
};

/// Черга кожної вкладки одна: коли дійшов останній уклін майстра, усе раніше або вже тут, або не прийде.
async function hearEmotes(mill: Mill, lastKey: string, tabs: Awaited<ReturnType<typeof openTab>>[]) {
  expect(await show(mill, mill.gm.id, lastKey, "like")).toEqual([204, null]);
  const read = (tab: (typeof tabs)[number]) => tab.heard.filter(({ event }) => event === "emote").map(({ data }) => JSON.parse(data) as { key: string; emote: string });
  for (const tab of tabs) await vi.waitFor(() => expect(read(tab).at(-1)).toEqual({ key: lastKey, emote: "like" }), 10_000);
  tabs.forEach((tab) => tab.close());
  return tabs.map((tab) => read(tab).slice(0, -1));
}

it("емоцію свого героя бачать усі за столом; чужого героя рухає лише майстер", async () => {
  const { mill, arwen, borin } = await createTable();
  const [own, other] = [`hero:${arwen.memberId}`, `hero:${borin.memberId}`];
  const tabs = await Promise.all([mill.gm.id, arwen.userId, borin.userId].map((userId) => openTab(mill, userId)));
  const events = await prisma.gameRollEvent.count();
  expect(await show(mill, arwen.userId, own)).toEqual([204, null]);
  expect(await show(mill, arwen.userId, other)).toEqual([403, "forbidden"]);
  expect(await show(mill, mill.gm.id, other, "dance")).toEqual([204, null]);
  const heard = [{ key: own, emote: "bow" }, { key: other, emote: "dance" }];
  expect(await hearEmotes(mill, own, tabs)).toEqual([heard, heard, heard]);
  expect(await prisma.gameRollEvent.count()).toBe(events);
});

it("емоцію невидимої істоти чує лише майстер, а гравець не дізнається, що вона є", async () => {
  const { mill, arwen } = await createTable();
  const { creatureId } = await addGoblin(mill, FAR);
  await prisma.gameMapCreature.update({ where: { id: creatureId }, data: { conditions: ["invisible"] } });
  const key = `creature:${creatureId}`;
  const tabs = await Promise.all([mill.gm.id, arwen.userId].map((userId) => openTab(mill, userId)));
  expect(await show(mill, arwen.userId, key)).toEqual([404, "gone"]);
  expect(await show(mill, mill.gm.id, key, "threat")).toEqual([204, null]);
  expect(await hearEmotes(mill, `hero:${arwen.memberId}`, tabs)).toEqual([[{ key, emote: "threat" }], []]);
});

it("коли світ видно очима героїв, емоція з-за стіни до гравця не доходить", async () => {
  const { mill, arwen } = await createTable();
  const { creatureId } = await addGoblin(mill, CELLAR);
  const { document } = await look(mill, mill.gm.id);
  const saved = await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], { ...document!.settings, sight: "heroes" });
  if (!saved.ok) throw new Error(saved.reason);
  expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, saved.draftRevision)).toMatchObject({ ok: true });
  const key = `creature:${creatureId}`;
  const tabs = await Promise.all([mill.gm.id, arwen.userId].map((userId) => openTab(mill, userId)));
  expect(await show(mill, mill.gm.id, key, "rage")).toEqual([204, null]);
  expect(await hearEmotes(mill, `hero:${arwen.memberId}`, tabs)).toEqual([[{ key, emote: "rage" }], []]);
});

it("хто не може діяти, емоції не показує; майстра це не стримує", async () => {
  const { mill, arwen } = await createTable();
  await prisma.gameSessionMember.update({ where: { id: arwen.memberId }, data: { conditions: ["paralyzed"] } });
  const key = `hero:${arwen.memberId}`;
  expect(await show(mill, arwen.userId, key)).toEqual([409, "helpless"]);
  expect(await show(mill, mill.gm.id, key)).toEqual([204, null]);
});

it("чуже тіло запиту, забагато емоцій і закрита кімната — зрозуміла відмова", async () => {
  const { mill, arwen } = await createTable();
  const key = `hero:${arwen.memberId}`;
  expect(await show(mill, arwen.userId, key, "wink")).toEqual([422, "bad_emote"]);
  expect(await show(mill, arwen.userId, 7)).toEqual([422, "bad_emote"]);
  for (let index = 0; index < 30; index += 1) await show(mill, arwen.userId, "hero:0");
  expect(await show(mill, arwen.userId, key)).toEqual([429, "too_many_emotes"]);
  await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { archivedAt: new Date() } });
  expect(await show(mill, mill.gm.id, key)).toEqual([409, "archived"]);
});
