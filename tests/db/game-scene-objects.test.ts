import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { OBJECT_LIMITS, type ObjectPlacement } from "@/rules/game-objects";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({
  isMediaStoreConfigured: () => true,
  putMediaObject: async () => undefined,
  deleteMediaObject: async () => undefined,
}));
vi.mock("@/lib/refs/object-library-catalog", () => ({ OBJECT_LIBRARY: [{ slug: "chest", category: "storage", widthCells: 1 }] }));

import { auth } from "@/lib/auth";
import { changeSceneObjectsAction, moveSceneObjectsAction, setMapGroupAction } from "@/lib/actions/game-scene-tools";
import { setMapGroup } from "@/server/db/game-map-groups";
import { saveSceneDrawings } from "@/server/db/game-scene-tools";
import { addSceneObject, changeSceneObject, changeSceneObjects, moveSceneObjects, removeSceneObjects } from "@/server/db/game-scene-objects";
import { createGameScene, replaceGameSceneMap } from "@/server/db/game-scenes";
import { createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { addImageToLibrary, createImageFolder, deleteTokenImage, listImageLibrary, moveLibraryImage } from "@/server/db/token-images";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(resetUserData);
afterAll(disconnectDatabase);

const chest: ObjectPlacement = { at: { x: 0.4, y: 0.6 }, widthCells: 2, heightScale: 1, rotation: 90, name: "Скриня", isHidden: false, sortOrder: 0, floor: null, aspect: 1 };

async function createMapImage() {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#335522" } }).png().toBuffer();
  return { kind: "upload" as const, file: new Blob([new Uint8Array(bytes)], { type: "image/png" }) };
}

async function createTable() {
  const [gm, player] = await Promise.all(["gm", "player"].map((label) => prisma.user.create({ data: { email: `${label}-${randomUUID()}@objects.test`, name: label } })));
  const created = await createGameSession(gm.id, "Печера");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  await joinGameSessionByToken((await findGameSessionView(sessionId, gm.id))!.inviteToken!, player.id);
  const scene = await createGameScene(sessionId, gm.id, "Сцена", await createMapImage());
  if (!scene.ok) throw new Error(scene.error);
  const imageKey = `token-images/${gm.id}/${randomUUID()}`;
  await prisma.userTokenImage.create({ data: { userId: gm.id, imageKey } });
  return { gm, player, sessionId, sceneId: scene.value.id, imageKey };
}

const seeObjects = async (sessionId: number, userId: number) => (await findGameSessionView(sessionId, userId))!.objects;

async function addChest(table: Awaited<ReturnType<typeof createTable>>, placement = chest) {
  const added = await addSceneObject(table.sessionId, table.gm.id, table.sceneId, table.imageKey, placement);
  if (!added.ok) throw new Error(added.error);
  return added.value.id;
}

describe("обʼєкти сцени", () => {
  it("зберігає вигляд окремо для кожного розміщення й передає його гравцю", async () => {
    const table = await createTable();
    const [first, second] = [await addChest(table), await addChest(table, { ...chest, sortOrder: 1 })];
    const appearance = { brightness: 75, contrast: 120, hue: -30, opacity: 60 };
    const { sessionId, sceneId, gm, player } = table;
    expect(await changeSceneObject(sessionId, gm.id, sceneId, first, { ...chest, appearance })).toMatchObject({ ok: true });
    expect((await seeObjects(sessionId, player.id)).map((object) => [object.id, object.appearance])).toEqual([[first, appearance], [second, undefined]]);
    expect(await changeSceneObject(sessionId, gm.id, sceneId, first, { ...chest, appearance, isHidden: true })).toMatchObject({ ok: true });
    expect((await seeObjects(sessionId, player.id)).map((object) => object.id)).toEqual([second]);
  });

  it("папки належать власнику й можуть містити вже завантажені та нові зображення", async () => {
    const { gm, player, imageKey } = await createTable();
    const folder = await createImageFolder(gm.id, "Дерева");
    expect(await createImageFolder(gm.id, "Дерева")).toEqual(folder);
    expect(await listImageLibrary(player.id)).toEqual({ folders: [], images: [] });
    expect(await moveLibraryImage(player.id, imageKey, folder.id)).toMatchObject({ ok: false });
    expect(await moveLibraryImage(gm.id, imageKey, folder.id)).toMatchObject({ ok: true });
    const { file } = await createMapImage();
    expect(await addImageToLibrary(player.id, file, folder.id, false)).toEqual({ error: "Папку не знайдено" });
    const uploaded = await addImageToLibrary(gm.id, file, folder.id, false);
    if ("error" in uploaded) throw new Error(uploaded.error);
    expect(await listImageLibrary(gm.id)).toEqual({ folders: [folder], images: [{ imageKey: uploaded.key, folderId: folder.id }, { imageKey, folderId: folder.id }] });
  });

  it("майстер ставить, змінює й прибирає обʼєкт; гравець не може", async () => {
    const table = await createTable();
    expect(await addSceneObject(table.sessionId, table.player.id, table.sceneId, table.imageKey, chest)).toEqual({ ok: false, error: "forbidden" });

    const id = await addChest(table);
    expect(await seeObjects(table.sessionId, table.player.id)).toMatchObject([{ id, at: chest.at, widthCells: 2, rotation: 90, name: "Скриня" }]);

    expect(await changeSceneObject(table.sessionId, table.player.id, table.sceneId, id, { ...chest, rotation: 0 })).toEqual({ ok: false, error: "forbidden" });
    expect(await changeSceneObject(table.sessionId, table.gm.id, table.sceneId, id, { ...chest, rotation: 45 })).toEqual({ ok: true, value: null });
    expect(await prisma.gameSceneObject.findUniqueOrThrow({ where: { id } })).toMatchObject({ heightFeet: null });
    expect(await changeSceneObject(table.sessionId, table.gm.id, table.sceneId, id, { ...chest, rotation: 45, heightFeet: 0 })).toEqual({ ok: true, value: null });
    expect(await prisma.gameSceneObject.findUniqueOrThrow({ where: { id } })).toMatchObject({ heightFeet: 0 });
    expect((await seeObjects(table.sessionId, table.gm.id))[0].rotation).toBe(45);

    expect(await removeSceneObjects(table.sessionId, table.player.id, table.sceneId, [id])).toEqual({ ok: false, error: "forbidden" });
    await removeSceneObjects(table.sessionId, table.gm.id, table.sceneId, [id]);
    expect(await seeObjects(table.sessionId, table.gm.id)).toEqual([]);
    expect(await changeSceneObject(table.sessionId, table.gm.id, table.sceneId, id, chest)).toEqual({ ok: false, error: "object_gone" });
  });

  it("групу обʼєктів майстер переносить разом; зниклий обʼєкт скасовує весь перенос", async () => {
    const table = await createTable();
    const [first, second] = [await addChest(table), await addChest(table, { ...chest, at: { x: 0.1, y: 0.1 } })];
    const moves = [{ id: first, at: { x: 0.5, y: 0.7 } }, { id: second, at: { x: 0.2, y: 0.2 } }];

    expect(await moveSceneObjects(table.sessionId, table.player.id, table.sceneId, moves)).toEqual({ ok: false, error: "forbidden" });
    expect(await moveSceneObjects(table.sessionId, table.gm.id, table.sceneId, [...moves, { id: second + 999, at: { x: 0, y: 0 } }])).toEqual({ ok: false, error: "object_gone" });
    expect((await seeObjects(table.sessionId, table.gm.id)).map((object) => object.at)).toEqual([chest.at, { x: 0.1, y: 0.1 }]);

    expect(await moveSceneObjects(table.sessionId, table.gm.id, table.sceneId, moves)).toEqual({ ok: true, value: null });
    expect((await seeObjects(table.sessionId, table.gm.id)).map((object) => [object.id, object.at])).toEqual([[first, { x: 0.5, y: 0.7 }], [second, { x: 0.2, y: 0.2 }]]);
  });

  it("віз із кіньми майстер крутить і розтягує разом; зниклий обʼєкт скасовує всю зміну", async () => {
    const table = await createTable();
    const [wagon, horse] = [await addChest(table), await addChest(table, { ...chest, at: { x: 0.5, y: 0.6 }, sortOrder: 1 })];
    const changes = [
      { id: wagon, placement: { ...chest, at: { x: 0.45, y: 0.55 }, rotation: 180, widthCells: 3, heightScale: 2.5 } },
      { id: horse, placement: { ...chest, at: { x: 1.2, y: 0.6 }, rotation: 180, sortOrder: 1 } },
    ];
    const readShapes = async () => (await seeObjects(table.sessionId, table.gm.id)).map(({ id, at, rotation, widthCells, heightScale }) => ({ id, at, rotation, widthCells, heightScale }));

    expect(await changeSceneObjects(table.sessionId, table.player.id, table.sceneId, changes)).toEqual({ ok: false, error: "forbidden" });
    expect(await changeSceneObjects(table.sessionId, table.gm.id, table.sceneId, [...changes, { id: horse + 999, placement: chest }])).toEqual({ ok: false, error: "object_gone" });
    expect((await readShapes()).map((object) => object.rotation)).toEqual([90, 90]);

    expect(await changeSceneObjects(table.sessionId, table.gm.id, table.sceneId, changes)).toEqual({ ok: true, value: null });
    expect(await readShapes()).toEqual([
      { id: wagon, at: { x: 0.45, y: 0.55 }, rotation: 180, widthCells: 3, heightScale: 2.5 },
      { id: horse, at: { x: 1.2, y: 0.6 }, rotation: 180, widthCells: 2, heightScale: 1 },
    ]);
    expect((await seeObjects(table.sessionId, table.player.id)).map((object) => object.id)).toEqual([wagon]);
  });

  it("дія переносу кладе обʼєкт майстра в чорне поле, а дія групи відкидає зіпсований розтяг", async () => {
    const table = await createTable();
    const id = await addChest(table);
    vi.mocked(auth).mockResolvedValue({ user: { email: table.gm.email } } as never);

    expect(await moveSceneObjectsAction(table.sessionId, table.sceneId, [{ id, at: { x: 1.2, y: -0.3 } }])).toMatchObject({ ok: true });
    expect((await seeObjects(table.sessionId, table.gm.id))[0].at).toEqual({ x: 1.2, y: -0.3 });
    expect(await changeSceneObjectsAction(table.sessionId, table.sceneId, [{ id, placement: { ...chest, heightScale: 0 } }])).toMatchObject({ ok: false });
    expect((await seeObjects(table.sessionId, table.gm.id))[0].heightScale).toBe(1);
  });

  it("сталу групу з обʼєктів і намальованого збирає й розбирає лише майстер; гравець груп не бачить", async () => {
    const table = await createTable();
    const [wagon, horse, rock] = [await addChest(table), await addChest(table, { ...chest, sortOrder: 1 }), await addChest(table, { ...chest, sortOrder: 2 })];
    const line = { shape: "line", isFilled: false, fillOpacity: 1, color: "sky", width: "thin", points: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }], label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1 } as const;
    const drawn = await saveSceneDrawings(table.sessionId, table.gm.id, table.sceneId, [line]);
    if (!drawn.ok) throw new Error(drawn.error);
    const [note] = drawn.value.ids;
    const ids = { objects: [wagon, horse], drawings: [note], creatures: [] };
    const seeGroups = async (userId: number) => (await findGameSessionView(table.sessionId, userId))!.mapGroups;

    expect(await setMapGroup(table.sessionId, table.player.id, table.sceneId, ids, true)).toEqual({ ok: false, error: "forbidden" });
    expect(await setMapGroup(table.sessionId, table.gm.id, table.sceneId, { ...ids, objects: [wagon, rock + 999] }, true)).toEqual({ ok: false, error: "object_gone" });
    expect(await seeGroups(table.gm.id)).toEqual([]);

    expect(await setMapGroup(table.sessionId, table.gm.id, table.sceneId, ids, true)).toEqual({ ok: true, value: null });
    expect(await seeGroups(table.gm.id)).toEqual([[`object-${wagon}`, `object-${horse}`, `drawing-${note}`]]);
    expect(await seeGroups(table.player.id)).toEqual([]);

    await setMapGroup(table.sessionId, table.gm.id, table.sceneId, { objects: [wagon, horse, rock], drawings: [note], creatures: [] }, true);
    expect(await seeGroups(table.gm.id)).toEqual([[`object-${wagon}`, `object-${horse}`, `object-${rock}`, `drawing-${note}`]]);
    await setMapGroup(table.sessionId, table.gm.id, table.sceneId, { objects: [rock], drawings: [], creatures: [] }, false);
    expect(await seeGroups(table.gm.id)).toEqual([[`object-${wagon}`, `object-${horse}`, `drawing-${note}`]]);
    await setMapGroup(table.sessionId, table.gm.id, table.sceneId, { objects: [wagon], drawings: [note], creatures: [] }, false);
    expect(await seeGroups(table.gm.id)).toEqual([]);
  });

  it("дія групи не приймає героїв, одного учасника й чужу сцену", async () => {
    const table = await createTable();
    const [wagon, horse] = [await addChest(table), await addChest(table, { ...chest, sortOrder: 1 })];
    vi.mocked(auth).mockResolvedValue({ user: { email: table.gm.email } } as never);

    expect(await setMapGroupAction(table.sessionId, table.sceneId, [`object-${wagon}`, "hero-1"], true)).toMatchObject({ ok: false });
    expect(await setMapGroupAction(table.sessionId, table.sceneId, [`object-${wagon}`], true)).toMatchObject({ ok: false });
    expect(await setMapGroupAction(table.sessionId, table.sceneId + 999, [`object-${wagon}`, `object-${horse}`], true)).toMatchObject({ ok: false });
    expect(await setMapGroupAction(table.sessionId, table.sceneId, [`object-${wagon}`, `object-${horse}`], true)).toMatchObject({ ok: true });
    expect((await findGameSessionView(table.sessionId, table.gm.id))!.mapGroups).toHaveLength(1);
  });

  it("схований обʼєкт гравець не отримує зовсім", async () => {
    const table = await createTable();
    const visible = await addChest(table);
    const hidden = await addChest(table, { ...chest, isHidden: true, sortOrder: 1 });

    expect((await seeObjects(table.sessionId, table.player.id)).map((object) => object.id)).toEqual([visible]);
    expect((await seeObjects(table.sessionId, table.gm.id)).map((object) => object.id)).toEqual([visible, hidden]);
  });

  it("чуже зображення й переповнена сцена не приймаються", async () => {
    const table = await createTable();
    expect(await addSceneObject(table.sessionId, table.gm.id, table.sceneId, "token-images/0/foreign", chest)).toEqual({ ok: false, error: "token_image_gone" });

    await prisma.gameSceneObject.createMany({ data: Array.from({ length: OBJECT_LIMITS.perScene }, () => ({ sceneId: table.sceneId, imageKey: table.imageKey, x: 0.5, y: 0.5 })) });
    expect(await addSceneObject(table.sessionId, table.gm.id, table.sceneId, table.imageKey, chest)).toEqual({ ok: false, error: "object_limit" });
  });

  it("обʼєкт з базового набору ставиться без власної бібліотеки, вигаданий ключ набору — ні", async () => {
    const table = await createTable();
    expect(await addSceneObject(table.sessionId, table.gm.id, table.sceneId, "library/objects/chest", chest)).toMatchObject({ ok: true });
    expect(await addSceneObject(table.sessionId, table.gm.id, table.sceneId, "library/objects/made-up", chest)).toEqual({ ok: false, error: "token_image_gone" });
    expect(await addSceneObject(table.sessionId, table.player.id, table.sceneId, "library/objects/chest", chest)).toEqual({ ok: false, error: "forbidden" });
    expect(await seeObjects(table.sessionId, table.player.id)).toMatchObject([{ imageKey: "library/objects/chest" }]);
  });

  it("нова мапа прибирає обʼєкти, стіни, світло й вимикає освітлення", async () => {
    const table = await createTable();
    await addChest(table);
    await prisma.gameSceneWall.create({ data: { sceneId: table.sceneId, kind: "wall", points: [0, 0, 1, 1] } });
    await prisma.gameSceneLight.create({ data: { sceneId: table.sceneId, x: 0.5, y: 0.5, brightFeet: 20, dimFeet: 20 } });
    await prisma.gameScene.update({ where: { id: table.sceneId }, data: { lighting: "dark" } });

    const replaced = await replaceGameSceneMap(table.sessionId, table.gm.id, table.sceneId, await createMapImage());
    expect(replaced.ok).toBe(true);

    const counts = await Promise.all([prisma.gameSceneObject.count({ where: { sceneId: table.sceneId } }), prisma.gameSceneWall.count({ where: { sceneId: table.sceneId } }), prisma.gameSceneLight.count({ where: { sceneId: table.sceneId } })]);
    expect(counts).toEqual([0, 0, 0]);
    expect((await prisma.gameScene.findUniqueOrThrow({ where: { id: table.sceneId } })).lighting).toBe("off");
  });

  it("видалене з бібліотеки зображення забирає свої обʼєкти з мап", async () => {
    const table = await createTable();
    await addChest(table);
    expect(await deleteTokenImage(table.gm.id, table.imageKey)).toEqual({ ok: true, value: null });
    expect(await seeObjects(table.sessionId, table.gm.id)).toEqual([]);
  });
});
