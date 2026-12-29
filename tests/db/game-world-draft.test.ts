import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import type { WorldNode, ZoneNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import { disconnectDatabase } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import { copyGameSession } from "@/server/db/game-campaign-copy";
import { activateGameScene, createGameScene, deleteGameScene } from "@/server/db/game-scenes";
import { findGameSessionView, setGameSessionArchived } from "@/server/db/game-sessions";
import { findWorldDraft, publishWorldDraft, restoreWorldVersion, saveWorldDraft } from "@/server/db/game-world-draft";
import { buildMove, CHEST, createMill, createUser, edit, GALLERY, look, resetWorlds, send, type Mill } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

const chestAt = (id: string, yaw = 0) => ({ ...CHEST, id, yaw });
const readDraft = async (mill: Mill) => (await findWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId))!;
const save = ({ sessionId, sceneId, gm }: Mill, edits: ReturnType<typeof edit>[], userId = gm.id) => saveWorldDraft(sessionId, userId, sceneId, edits, null);

async function addSecondGm({ sessionId }: Mill) {
  const second = await createUser("second-gm");
  await prisma.gameSessionMember.create({ data: { gameSessionId: sessionId, userId: second.id, role: "GM" } });
  return second.id;
}

describe("два майстри одночасно", () => {
  it("правки різних вузлів зберігаються обидві", async () => {
    const mill = await createMill();
    const secondId = await addSecondGm(mill);
    const replies = await Promise.all([...Array(8).keys()].map((index) => save(mill, [edit(`chest-${index}`, null, chestAt(`chest-${index}`))], index % 2 ? mill.gm.id : secondId)));
    expect(replies.every((reply) => reply.ok)).toBe(true);
    const draft = await readDraft(mill);
    expect(draft.draftRevision).toBe(9);
    expect(draft.nodes.filter((node) => node.doc.id.startsWith("chest-")).length).toBe(8);
  });

  it("той самий вузол: одна правка лягає, інша дізнається, що там тепер", async () => {
    const mill = await createMill();
    const secondId = await addSecondGm(mill);
    await save(mill, [edit(CHEST.id, null, CHEST)]);
    const replies = await Promise.all([save(mill, [edit(CHEST.id, 2, { ...CHEST, yaw: 90 })]), save(mill, [edit(CHEST.id, 2, { ...CHEST, yaw: 45 })], secondId)]);
    const now = (await readDraft(mill)).nodes.find((node) => node.doc.id === CHEST.id)!;
    expect(replies.filter((reply) => reply.ok)).toHaveLength(1);
    expect(replies.find((reply) => !reply.ok)).toEqual({ ok: false, reason: "conflict", conflicts: [{ nodeId: CHEST.id, revision: now.revision, doc: now.doc }] });
  });

  it("видалення проти правки: вузол не воскресає і не зникає мовчки", async () => {
    const mill = await createMill();
    const secondId = await addSecondGm(mill);
    await save(mill, [edit(CHEST.id, null, CHEST)]);
    const [removed, changed] = await Promise.all([save(mill, [edit(CHEST.id, 2, null)]), save(mill, [edit(CHEST.id, 2, { ...CHEST, yaw: 45 })], secondId)]);
    expect([removed.ok, changed.ok].sort()).toEqual([false, true]);
    const isThere = (await readDraft(mill)).nodes.some((node) => node.doc.id === CHEST.id);
    expect(isThere).toBe(changed.ok);
    if (removed.ok) expect(changed).toMatchObject({ conflicts: [{ nodeId: CHEST.id, revision: null, doc: null }] });
  });

  it("налаштування з однієї ревізії: друга вкладка дістає конфлікт, а не затирає першу", async () => {
    const mill = await createMill();
    const secondId = await addSecondGm(mill);
    const { settings, settingsRevision } = await readDraft(mill);
    const saveHour = (hour: number, userId: number, revision = settingsRevision) => saveWorldDraft(mill.sessionId, userId, mill.sceneId, [], { ...settings, hour }, revision);
    const replies = await Promise.all([saveHour(6, mill.gm.id), saveHour(22, secondId)]);
    const now = await readDraft(mill);
    expect(now.settingsRevision).toBe(2);
    expect(replies.filter((reply) => reply.ok)).toEqual([{ ok: true, draftRevision: 2, settingsRevision: 2 }]);
    expect(replies.find((reply) => !reply.ok)).toEqual({ ok: false, reason: "conflict", conflicts: [], settings: { revision: 2, value: now.settings } });
    expect(await saveHour(now.settings.hour, secondId)).toMatchObject({ ok: true });
    expect(await save(mill, [edit(CHEST.id, null, CHEST)], secondId)).toMatchObject({ ok: true });
  });

  it("конфлікт налаштувань не пропускає й вузлів того самого збереження", async () => {
    const mill = await createMill();
    const { settings } = await readDraft(mill);
    await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [], { ...settings, hour: 3 }, 1);
    expect(await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(CHEST.id, null, CHEST)], { ...settings, hour: 5 }, 1)).toMatchObject({ ok: false, reason: "conflict" });
    expect((await readDraft(mill)).nodes.some((node) => node.doc.id === CHEST.id)).toBe(false);
  });

  it("повтор збереження після загубленої відповіді — не конфлікт", async () => {
    const mill = await createMill();
    const edits = [edit(CHEST.id, null, CHEST), edit("mill-gallery", 1, null)];
    expect(await save(mill, edits)).toMatchObject({ ok: true });
    expect(await save(mill, edits)).toMatchObject({ ok: true });
  });
});

describe("публікація посеред гри", () => {
  it("публікація й чужа правка разом: опубліковано рівно ту чернетку, яку перевірено", async () => {
    const mill = await createMill();
    const secondId = await addSecondGm(mill);
    await save(mill, [edit(CHEST.id, null, CHEST)]);
    const [published, saved] = await Promise.all([publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, 2), save(mill, [edit("late", null, chestAt("late"))], secondId)]);
    expect(saved.ok).toBe(true);
    const { nodes } = (await look(mill, mill.player.id)).document!;
    expect(nodes.some((node) => node.id === "late")).toBe(false);
    expect(nodes.some((node) => node.id === CHEST.id)).toBe(published.ok);
    if (!published.ok) expect(published.reason).toBe("stale");
  });

  it("дві публікації разом дають одну версію", async () => {
    const mill = await createMill();
    await save(mill, [edit(CHEST.id, null, CHEST)]);
    const replies = await Promise.all([1, 2, 3].map(() => publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, 2)));
    expect(replies.every((reply) => reply.ok && reply.publishedRevision === 2)).toBe(true);
    expect(await prisma.gameWorldVersion.count()).toBe(2);
  });

  it("гравець стає на галерею саме тоді, коли її прибирають: або рух пізній, або публікація відмовлена", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    const move = await buildMove(mill, mill.player.id, GALLERY);
    await save(mill, [edit("mill-gallery", 1, null)]);
    const [published, moved] = await Promise.all([publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, 2), send(mill, mill.player.id, move)]);
    expect(published.ok && moved.ok).toBe(false);
    const actor = (await look(mill, mill.gm.id)).actors[0];
    expect(actor.supportId === "mill-gallery").toBe(moved.ok);
  });

  it("підняту підлогу публікація передає тому, хто на ній стоїть", async () => {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    await send(mill, mill.player.id, await buildMove(mill, mill.player.id, GALLERY));
    const gallery = (await readDraft(mill)).nodes.find((node) => node.doc.id === "mill-gallery")!.doc;
    const before = (await look(mill, mill.gm.id)).actors[0];
    await save(mill, [edit(gallery.id, 1, { ...gallery, at: [gallery.at[0], gallery.at[1] + 100, gallery.at[2]] })]);
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, 2)).toMatchObject({ ok: true });
    const after = (await look(mill, mill.gm.id)).actors[0];
    expect(after.at[1]).toBe(before.at[1] + 100);
    expect(after.revision).toBe(before.revision + 1);
  });

  it("зберігає десять останніх версій, а старішу не повертає", async () => {
    const mill = await createMill();
    for (let revision = 2; revision <= 12; revision += 1) {
      await save(mill, [edit(CHEST.id, revision === 2 ? null : revision - 1, { ...CHEST, yaw: revision })]);
      expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, revision)).toMatchObject({ ok: true, publishedRevision: revision });
    }
    expect((await readDraft(mill)).versions.map((version) => version.revision)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
    expect(await restoreWorldVersion(mill.sessionId, mill.gm.id, mill.sceneId, 2, 12)).toMatchObject({ ok: false, reason: "invalid" });
  });

  it("десять лічить за рядками: пропуск у номерах не викидає версій завчасно", async () => {
    const mill = await createMill();
    const { id } = await prisma.gameWorld.update({ where: { sceneId: mill.sceneId }, data: { publishedRevision: 40 }, select: { id: true } });
    await prisma.gameWorldVersion.updateMany({ where: { worldId: id }, data: { publishedRevision: 40 } });
    await prisma.$executeRaw`INSERT INTO game_world_version (world_id, published_revision, created_by_user_id, settings, nodes) SELECT world_id, number, created_by_user_id, settings, nodes FROM game_world_version, generate_series(1, 8) AS number WHERE world_id = ${id} AND published_revision = 40`;
    await save(mill, [edit(CHEST.id, null, CHEST)]);
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, 2)).toMatchObject({ ok: true, publishedRevision: 41 });
    expect((await readDraft(mill)).versions.map((version) => version.revision)).toEqual([41, 40, 8, 7, 6, 5, 4, 3, 2, 1]);
    await save(mill, [edit(CHEST.id, 2, null)]);
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, 3)).toMatchObject({ ok: true, publishedRevision: 42 });
    expect((await readDraft(mill)).versions.map((version) => version.revision)).toEqual([42, 41, 40, 8, 7, 6, 5, 4, 3, 2]);
  });

  it("відновлення повертає й обʼєкти, й налаштування з поверхами, а гравцям нічого не міняє", async () => {
    const mill = await createMill();
    const first = await readDraft(mill);
    const levels = [...first.settings.levels, { id: "level-attic", name: "Горище", fromMm: 90_000, toMm: 93_000 }];
    expect(await saveWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, [edit(CHEST.id, null, CHEST)], { ...first.settings, hour: 3, levels }, first.settingsRevision)).toMatchObject({ ok: true });
    expect((await readDraft(mill)).settings).toMatchObject({ hour: 3, levels });
    expect(await restoreWorldVersion(mill.sessionId, mill.gm.id, mill.sceneId, 1, 2)).toMatchObject({ ok: true, draftRevision: 3, settingsRevision: 3 });
    const restored = await readDraft(mill);
    expect(restored.settings).toEqual(first.settings);
    expect(restored.nodes.map(({ doc }) => doc)).toEqual(first.nodes.map(({ doc }) => doc));
    expect(restored.publishedRevision).toBe(first.publishedRevision);
  });

  it("відновлення проти чужої правки: щось одне, правка не зникає мовчки", async () => {
    const mill = await createMill();
    const secondId = await addSecondGm(mill);
    const [restored, saved] = await Promise.all([restoreWorldVersion(mill.sessionId, mill.gm.id, mill.sceneId, 1, 1), save(mill, [edit("mill-gallery", 1, null)], secondId)]);
    expect([restored.ok, saved.ok].filter(Boolean)).toHaveLength(1);
  });
});

describe("хто править і коли", () => {
  it("архів, забрана можливість і чужі не змінюють світу", async () => {
    const mill = await createMill();
    const stranger = await createUser("stranger");
    const forbidden = { ok: false, reason: "forbidden" };
    for (const userId of [mill.player.id, stranger.id]) {
      expect(await save(mill, [edit(CHEST.id, null, CHEST)], userId)).toMatchObject(forbidden);
      expect(await restoreWorldVersion(mill.sessionId, userId, mill.sceneId, 1, 1)).toMatchObject(forbidden);
    }
    vi.stubEnv("WORLD_3D_ACCESS", "0");
    expect(await save(mill, [edit(CHEST.id, null, CHEST)])).toMatchObject(forbidden);
    vi.stubEnv("WORLD_3D_ACCESS", "all");
    vi.stubEnv("WORLD_3D_OFF", "effects, edit");
    expect(await save(mill, [edit(CHEST.id, null, CHEST)])).toMatchObject(forbidden);
    expect(await findGameSessionView(mill.sessionId, mill.gm.id)).toMatchObject({ canBuildWorlds: false, world: { isOpen: true, hasFullEffects: false } });
    vi.stubEnv("WORLD_3D_OFF", "");
    expect(await setGameSessionArchived(mill.sessionId, mill.gm.id, true)).toMatchObject({ ok: true });
    expect(await save(mill, [edit(CHEST.id, null, CHEST)])).toMatchObject(forbidden);
    expect(await publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, 1)).toMatchObject(forbidden);
    expect(await findWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId)).toBeNull();
    expect((await look(mill, mill.player.id)).document!.nodes.length).toBeGreaterThan(100);
  });

  it("чужа сцена з іншої кампанії недосяжна через власну", async () => {
    const [mine, other] = [await createMill(), await createMill()];
    expect(await saveWorldDraft(mine.sessionId, mine.gm.id, other.sceneId, [edit(CHEST.id, null, CHEST)], null)).toMatchObject({ ok: false, reason: "forbidden" });
    expect(await findWorldDraft(mine.sessionId, mine.gm.id, other.sceneId)).toBeNull();
  });
});

describe("публікація зі схованою групою", () => {
  const GROUP = "Засідка";
  const AWAY: Vec3Mm = [-17_000, 0, 5400];
  const buildWall = (at: Vec3Mm, group = GROUP): WorldNode => ({ id: "ambush-wall", kind: "block", at, yaw: 0, size: [1500, 2500, 1500], material: "ashlar", shape: "box", group });
  const buildTrap = (at: Vec3Mm): ZoneNode => ({ id: "ambush-trap", kind: "zone", use: "trap", at, yaw: 0, size: [2000, 2500, 2000], group: GROUP, trap: { save: "DEX", dc: 13, damage: { count: 1, sides: 6, type: "POISON" } } });
  const publish = async (mill: Mill, node: WorldNode, baseRevision: number | null) => {
    await save(mill, [edit(node.id, baseRevision, node)]);
    return publishWorldDraft(mill.sessionId, mill.gm.id, mill.sceneId, (await readDraft(mill)).draftRevision);
  };
  const readRuntime = async (mill: Mill) => (await prisma.gameWorld.findUniqueOrThrow({ where: { sceneId: mill.sceneId } })).runtime as { traps?: object; hidden?: { groups: string[] } };
  const hide = async (mill: Mill) => prisma.gameWorld.update({ where: { sceneId: mill.sceneId }, data: { runtime: { ...(await readRuntime(mill)), hidden: { groups: [GROUP], nodes: [] } } } });

  async function createMillWithHero() {
    const mill = await createMill();
    await send(mill, mill.player.id, { kind: "enter" });
    await send(mill, mill.player.id, await buildMove(mill, mill.player.id, GALLERY));
    return { mill, at: (await look(mill, mill.gm.id)).actors[0].at };
  }

  it("перейменована група лишається схованою", async () => {
    const mill = await createMill();
    expect(await publish(mill, buildWall(AWAY), null)).toMatchObject({ ok: true });
    await hide(mill);
    expect(await publish(mill, buildWall(AWAY, "Мур"), 2)).toMatchObject({ ok: true });
    expect((await readRuntime(mill)).hidden?.groups).toContain("Мур");
    expect((await readDraft(mill)).nodes.find(({ doc }) => doc.id === "ambush-wall")?.doc.group).toBe("Мур");
    const version = await prisma.gameWorldVersion.findFirstOrThrow({ where: { world: { sceneId: mill.sceneId } }, orderBy: { publishedRevision: "desc" } });
    expect(JSON.stringify(version.nodes)).toContain("ambush-wall");
  });

  it.each([[true, true], [false, false]])("брила на місці героя, схована — %s: публікація проходить — %s", async (isHidden, isPublished) => {
    const { mill, at } = await createMillWithHero();
    expect(await publish(mill, buildWall(AWAY), null)).toMatchObject({ ok: true });
    if (isHidden) await hide(mill);
    expect(await publish(mill, buildWall(at), 2)).toMatchObject({ ok: isPublished });
    expect((await look(mill, mill.gm.id)).actors[0].at).toEqual(at);
  });

  it.each([[true, false], [false, true]])("пастка під героєм, схована — %s: спрацьовує — %s", async (isHidden, isSprung) => {
    const { mill, at } = await createMillWithHero();
    expect(await publish(mill, buildTrap(AWAY), null)).toMatchObject({ ok: true });
    if (isHidden) await hide(mill);
    expect(await publish(mill, buildTrap(at), 2)).toMatchObject({ ok: true });
    expect("ambush-trap" in ((await readRuntime(mill)).traps ?? {})).toBe(isSprung);
  });

  it("портал до схованого місця публікувати не заважає", async () => {
    const mill = await createMill();
    const goal: ZoneNode = { id: "ambush-goal", kind: "zone", use: "note", at: AWAY, yaw: 0, size: [2000, 2500, 2000], group: GROUP };
    expect(await publish(mill, goal, null)).toMatchObject({ ok: true });
    await hide(mill);
    expect(await publish(mill, { id: "gate", kind: "zone", use: "portal", at: [-15_000, 0, 8200], yaw: 0, size: [1200, 2500, 1200], target: { zone: goal.id } }, null)).toMatchObject({ ok: true });
  });
});

describe("копія й видалення", () => {
  it("копія живе сама: чернетка, опублікований світ і двері не звʼязані з оригіналом", async () => {
    const mill = await createMill();
    await save(mill, [edit(CHEST.id, null, CHEST)]);
    await send(mill, mill.gm.id, { kind: "opening", key: "mill-upper-south:bridge", state: "barred" });
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const scene = await prisma.gameScene.findFirstOrThrow({ where: { sessionId: copied.value.id } });
    const copy: Mill = { ...mill, sessionId: copied.value.id, sceneId: scene.id };
    expect((await readDraft(copy)).nodes.some((node) => node.doc.id === CHEST.id)).toBe(true);
    const before = await look(copy, mill.gm.id);
    expect(before.document!.nodes.some((node) => node.id === CHEST.id)).toBe(false);
    expect(before.runtime.openings).toEqual({ "mill-upper-south:bridge": "barred" });
    expect(await publishWorldDraft(copy.sessionId, mill.gm.id, copy.sceneId, 2)).toMatchObject({ ok: true });
    expect((await look(mill, mill.gm.id)).document!.nodes.some((node) => node.id === CHEST.id)).toBe(false);
    await prisma.gameSession.delete({ where: { id: mill.sessionId } });
    expect((await look(copy, mill.gm.id)).document!.nodes.some((node) => node.id === CHEST.id)).toBe(true);
  });

  it("разом зі сценою зникають усі рядки її світу, чужі лишаються", async () => {
    const [mill, other] = [await createMill(), await createMill()];
    await send(mill, mill.player.id, { kind: "enter" });
    const spare = await createGameScene(mill.sessionId, mill.gm.id, "Поле", { kind: "world", template: "mill" });
    if (!spare.ok) throw new Error(spare.error);
    expect(await activateGameScene(mill.sessionId, mill.gm.id, spare.value.id)).toMatchObject({ ok: true });
    const world = await prisma.gameWorld.findFirstOrThrow({ where: { sceneId: mill.sceneId } });
    expect(await deleteGameScene(mill.sessionId, mill.gm.id, mill.sceneId)).toMatchObject({ ok: true });
    const where = { where: { worldId: world.id } };
    expect(await Promise.all([prisma.gameWorldNode.count(where), prisma.gameWorldVersion.count(where), prisma.gameWorldActor.count(where), prisma.gameWorldReceipt.count(where)])).toEqual([0, 0, 0, 0]);
    expect((await look(other, other.gm.id)).document!.nodes.length).toBeGreaterThan(100);
  });
});
