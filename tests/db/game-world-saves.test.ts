import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { SAVE_LIMITS } from "@/rules/world3d/edit/saves";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { activateGameScene, createGameScene, deleteGameScene } from "@/server/db/game-scenes";
import { setGameSessionArchived } from "@/server/db/game-sessions";
import { findWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { createWorldSave, findStoredWorld, listWorldSaves, removeWorldSave, restoreWorldSave } from "@/server/db/game-world-saves";
import { CHEST, createMill, createUser, edit, resetWorlds, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const place = ({ sessionId, gm, sceneId }: Mill, userId = gm.id) => ({ sessionId, userId, sceneId });
const readDraft = async (mill: Mill) => (await findWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId))!;
const keep = async (mill: Mill, label: string, revision?: number) => createWorldSave(place(mill), label, revision ?? (await readDraft(mill)).draftRevision);
const change = (mill: Mill, ...edits: ReturnType<typeof edit>[]) => saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, edits, null);
const listLabels = async (mill: Mill) => (await listWorldSaves(place(mill)))!.saves.map(({ label }) => label);

async function keepOne(mill: Mill, label: string) {
  const reply = await keep(mill, label);
  if (!reply.ok) throw new Error(reply.message);
  return reply.saves[0].id;
}

describe("збереження чернетки", () => {
  it("зберігає, порівнює й повертає вузли з налаштуваннями; опубліковане не змінюється", async () => {
    const mill = await createMill();
    const first = await readDraft(mill);
    const id = await keepOne(mill, "Перед перебудовою вежі");
    await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(CHEST.id, null, CHEST), edit("mill-gallery", 1, null)], { ...first.settings, hour: 3 }, first.settingsRevision);
    const stored = (await findStoredWorld(place(mill), { save: id }))!;
    expect([stored.settings, stored.nodes.length]).toEqual([first.settings, first.nodes.length]);
    expect((await findStoredWorld(place(mill), { version: 1 }))!.nodes.length).toBe(first.nodes.length);
    expect(await restoreWorldSave(place(mill), id, 2)).toMatchObject({ ok: true, draftRevision: 3 });
    const restored = await readDraft(mill);
    expect([restored.settings, restored.nodes.map(({ doc }) => doc), restored.publishedRevision]).toEqual([first.settings, first.nodes.map(({ doc }) => doc), 1]);
  });

  it("повтори після загубленої відповіді: ні другого збереження, ні конфлікту повернення", async () => {
    const mill = await createMill();
    const id = await keepOne(mill, "Одне");
    expect(await keep(mill, "Одне")).toMatchObject({ ok: true, saves: [{ id }] });
    expect(await listLabels(mill)).toEqual(["Одне"]);
    await change(mill, edit(CHEST.id, null, CHEST));
    const replies = [await restoreWorldSave(place(mill), id, 2), await restoreWorldSave(place(mill), id, 2)];
    expect(replies[0]).toMatchObject({ ok: true, draftRevision: 3 });
    expect(replies[1]).toEqual(replies[0]);
    expect(await keep(mill, "Інша назва")).toMatchObject({ ok: true });
    expect(await listLabels(mill)).toEqual(["Інша назва", "Одне"]);
  });

  it("чужа правка встигла першою: ні збереження, ні повернення не вдають, що її немає", async () => {
    const mill = await createMill();
    const id = await keepOne(mill, "Одне");
    await change(mill, edit(CHEST.id, null, CHEST));
    expect(await keep(mill, "Друге", 1)).toMatchObject({ ok: false, reason: "conflict" });
    expect(await restoreWorldSave(place(mill), id, 1)).toMatchObject({ ok: false, reason: "conflict" });
    expect((await readDraft(mill)).nodes.some(({ doc }) => doc.id === CHEST.id)).toBe(true);
  });

  it("дванадцять — межа й тоді, коли зберігають одночасно; після видалення місце є", async () => {
    const mill = await createMill();
    for (let index = 1; index < SAVE_LIMITS.perWorld; index += 1) await keepOne(mill, `№${index}`);
    const replies = await Promise.all(["а", "б", "в"].map((label) => keep(mill, label, 1)));
    expect(replies.filter(({ ok }) => ok)).toHaveLength(1);
    expect(replies.filter((reply) => !reply.ok && reply.reason === "invalid")).toHaveLength(2);
    const { saves } = (await listWorldSaves(place(mill)))!;
    expect(saves).toHaveLength(SAVE_LIMITS.perWorld);
    expect(await removeWorldSave(place(mill), saves[0].id)).toMatchObject({ ok: true });
    expect(await keep(mill, "г")).toMatchObject({ ok: true });
  });
});

describe("чужі", () => {
  it("гравець, чужий, архів і вимкнений редактор не бачать і не змінюють збережень", async () => {
    const mill = await createMill();
    const id = await keepOne(mill, "Таємниця");
    const stranger = await createUser("stranger");
    const expectClosed = async (userId?: number) => {
      const scene = place(mill, userId);
      expect(await Promise.all([listWorldSaves(scene), findStoredWorld(scene, { save: id }), findStoredWorld(scene, { version: 1 })])).toEqual([null, null, null]);
      for (const reply of await Promise.all([createWorldSave(scene, "Моє", 1), restoreWorldSave(scene, id, 1), removeWorldSave(scene, id)])) expect(reply).toMatchObject({ ok: false, reason: "forbidden" });
    };
    await expectClosed(mill.player.id);
    await expectClosed(stranger.id);
    vi.stubEnv("WORLD_3D_OFF", "edit");
    await expectClosed();
    vi.stubEnv("WORLD_3D_OFF", "");
    await setGameSessionArchived(mill.sessionId, mill.gm.id, true);
    await expectClosed();
    expect(await prisma.gameWorldSave.count()).toBe(1);
  });

  it("номер збереження з іншого світу не відкривається, не повертається й не видаляється", async () => {
    const [mine, other] = [await createMill(), await createMill()];
    const id = await keepOne(other, "Чуже");
    expect(await findStoredWorld(place(mine), { save: id })).toBeNull();
    expect(await restoreWorldSave(place(mine), id, 1)).toMatchObject({ ok: false, reason: "invalid" });
    expect(await removeWorldSave(place(mine), id)).toMatchObject({ ok: true, saves: [] });
    expect(await listLabels(other)).toEqual(["Чуже"]);
  });
});

describe("копія й видалення", () => {
  it("копія кампанії несе збереження, а виходи в них ведуть у її власні сцени", async () => {
    const mill = await createMill();
    const goal = await createGameScene(mill.sessionId, mill.gm.id, "Підземелля", { kind: "world", template: "mill" });
    if (!goal.ok) throw new Error(goal.error);
    const stairs = { id: "stairs-down", kind: "zone" as const, use: "descent" as const, at: CHEST.at, yaw: 0, size: [2000, 2600, 2000] as [number, number, number], target: { scene: goal.value.id } };
    expect(await change(mill, edit(stairs.id, null, stairs))).toMatchObject({ ok: true });
    await keepOne(mill, "Перше");
    await change(mill, edit(CHEST.id, null, CHEST));
    await keepOne(mill, "Друге");
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const scenes = await prisma.gameScene.findMany({ where: { sessionId: copied.value.id }, select: { id: true, name: true } });
    const findScene = (name: string) => scenes.find((scene) => scene.name === name)!.id;
    const copy: Mill = { ...mill, sessionId: copied.value.id, sceneId: findScene("Млин") };
    const { saves } = (await listWorldSaves(place(copy)))!;
    expect(saves.map(({ label }) => label)).toEqual(["Друге", "Перше"]);
    for (const { id } of saves) expect((await findStoredWorld(place(copy), { save: id }))!.nodes.find((node) => node.id === stairs.id)).toMatchObject({ target: { scene: findScene("Підземелля") } });
    expect((await findStoredWorld(place(mill), { save: (await listWorldSaves(place(mill)))!.saves[0].id }))!.nodes.find((node) => node.id === stairs.id)).toMatchObject({ target: { scene: goal.value.id } });
    await prisma.gameSession.delete({ where: { id: mill.sessionId } });
    expect(await listLabels(copy)).toEqual(["Друге", "Перше"]);
  });

  it("разом зі сценою зникають і її збереження", async () => {
    const mill = await createMill();
    await keepOne(mill, "Одне");
    const spare = await createGameScene(mill.sessionId, mill.gm.id, "Поле", { kind: "world", template: "mill" });
    if (!spare.ok) throw new Error(spare.error);
    expect(await activateGameScene(mill.sessionId, mill.gm.id, spare.value.id)).toMatchObject({ ok: true });
    expect(await deleteGameScene(mill.sessionId, mill.gm.id, mill.sceneId)).toMatchObject({ ok: true });
    expect(await prisma.gameWorldSave.count()).toBe(0);
  });
});

describe("поки таблиці на сервері немає", () => {
  it("список порожній, кнопки пояснюють, а чернетка й копія кампанії працюють", async () => {
    const mill = await createMill();
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await prisma.$executeRaw`ALTER TABLE game_world_save RENAME TO game_world_save_away`;
    try {
      expect(await listWorldSaves(place(mill))).toEqual({ saves: [], isUnavailable: true });
      expect(log).toHaveBeenCalled();
      for (const reply of [await keep(mill, "Одне"), await restoreWorldSave(place(mill), 1, 1), await removeWorldSave(place(mill), 1)]) expect(reply).toMatchObject({ ok: false, message: expect.stringContaining("Чернетка ціла") });
      expect(await change(mill, edit(CHEST.id, null, CHEST))).toMatchObject({ ok: true });
      expect(await copyGameSession(mill.sessionId, mill.gm.id)).toMatchObject({ ok: true });
    } finally {
      await prisma.$executeRaw`ALTER TABLE game_world_save_away RENAME TO game_world_save`;
      log.mockRestore();
    }
  });
});
