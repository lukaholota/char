import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { buildMediaObjectKey } from "@/lib/media-url";
import { PLACE_LOOKS } from "@/rules/world3d/flat-scene/places";
import { findFlatChanges, hasFlatChanges } from "@/rules/world3d/flat-scene/pull-changes";
import type { FlatRequest } from "@/rules/world3d/flat-scene/parse-choice";
import type { WorldSettings } from "@/rules/world3d/nodes";
import { disconnectDatabase } from "../user-data";

const store = vi.hoisted(() => ({ objects: new Map<string, string>(), isBroken: false, whileCopying: null as null | (() => Promise<unknown>) }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({
  isMediaStoreConfigured: () => true,
  putMediaObject: async (key: string) => void store.objects.set(key, key),
  deleteMediaObject: async (key: string) => void store.objects.delete(key),
  hasMediaObject: async (key: string) => store.objects.has(key),
  copyMediaObject: async (from: string, to: string) => {
    if (store.isBroken) throw new Error("сховище мовчить");
    const bytes = store.objects.get(from);
    if (bytes) store.objects.set(to, bytes);
    await store.whileCopying?.();
  },
}));

import { copyGameSession, copySceneToCampaign } from "@/server/db/game-campaign-copy";
import { deleteGameScene, replaceGameSceneMap } from "@/server/db/game-scenes";
import { createGameSession, findGameSessionView, joinGameSessionByToken } from "@/server/db/game-sessions";
import { createWorldFromFlatScene, describeFlatScene, pullFlatScene } from "@/server/db/game-world-from-scene";
import { findWorldSnapshot } from "@/server/db/game-world-snapshot";
import { findWorldViewer } from "@/server/db/game-worlds";
import { bindMemberPers } from "@/server/db/game-sessions";
import { createPers, createUser, resetWorlds } from "./game-world-setup";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  store.objects.clear();
  store.isBroken = false;
  store.whileCopying = null;
  await resetWorlds();
});
afterEach(() => vi.unstubAllEnvs());
afterAll(disconnectDatabase);

const full = (key: string) => buildMediaObjectKey(key, "full");
const LIMIT = 100;

/// Вигаданий зал на 20×10 клітинок із дверима в південній стіні й одним світильником.
async function createHall() {
  const [gm, player] = await Promise.all([createUser("gm"), createUser("player")]);
  const created = await createGameSession(gm.id, "Хутір");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  await joinGameSessionByToken((await findGameSessionView(sessionId, gm.id))!.inviteToken!, player.id);
  await bindMemberPers(sessionId, player.id, await createPers(player.id, "Арвен"));
  const mapImageKey = `games/${sessionId}/map/${randomUUID()}`;
  store.objects.set(full(mapImageKey), "зал");
  const scene = await prisma.gameScene.create({ data: { sessionId, name: "Зал", folder: "Хутір", mapImageKey, gridColumns: 20 }, select: { id: true } });
  await prisma.gameSceneWall.create({ data: { sceneId: scene.id, kind: "wall", points: [[0.45, 0.8], [0.2, 0.8], [0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.5, 0.8]] } });
  await prisma.gameSceneWall.create({ data: { sceneId: scene.id, kind: "door", points: [[0.45, 0.8], [0.5, 0.8]] } });
  await prisma.gameSceneLight.create({ data: { sceneId: scene.id, x: 0.5, y: 0.5, brightFeet: 20, dimFeet: 40 } });
  await prisma.gameSession.update({ where: { id: sessionId }, data: { activeSceneId: scene.id } });
  return { gm, player, sessionId, sceneId: scene.id, mapImageKey };
}
type Hall = Awaited<ReturnType<typeof createHall>>;

function buildRequest(patch: Partial<FlatRequest["choice"]> = {}): FlatRequest {
  const { height, thickness, material, ground } = PLACE_LOOKS.building;
  return { requestId: randomUUID(), choice: { place: "building", height, thickness, material, ground, widthFeet: null, aspect: 2, shownTo: "all", hasCeiling: true, hasTorches: true, ...patch } };
}
const convert = ({ sessionId, gm, sceneId }: Hall, request = buildRequest()) => createWorldFromFlatScene(sessionId, gm.id, sceneId, request);
async function convertOrThrow(hall: Hall, request = buildRequest()) {
  const result = await convert(hall, request);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}
const readScene = (id: number) => prisma.gameScene.findUniqueOrThrow({ where: { id }, include: { walls: true, lights: true, world: { include: { nodes: true } } } });
const countScenes = (sessionId: number) => prisma.gameScene.count({ where: { sessionId } });
async function look({ sessionId }: Hall, userId: number, sceneId: number) {
  const viewer = await findWorldViewer(sessionId, userId, sceneId);
  return findWorldSnapshot(sessionId, sceneId, viewer!, null);
}

describe("3D із плоскої сцени", () => {
  it("створює нову сцену зі стінами, дверима й світлом; стара не змінилась і лишилась активною", async () => {
    const hall = await createHall();
    const before = await readScene(hall.sceneId);
    expect(await describeFlatScene(hall.sessionId, hall.gm.id, hall.sceneId)).toMatchObject({ ok: true, value: { place: "building", gridWidthFeet: 100, isHidden: false } });
    const { id, leftovers } = await convertOrThrow(hall);
    const created = await readScene(id);
    expect(created).toMatchObject({ name: "Зал 3D", folder: "Хутір" });
    const kinds = created.world!.nodes.map(({ doc }) => (doc as { kind: string }).kind);
    for (const kind of ["wall", "light", "terrain", "zone"]) expect(kinds).toContain(kind);
    expect(leftovers).toEqual([]);
    expect(await readScene(hall.sceneId)).toEqual(before);
    expect(await prisma.gameSession.findUniqueOrThrow({ where: { id: hall.sessionId } })).toMatchObject({ activeSceneId: hall.sceneId });
    expect((await findGameSessionView(hall.sessionId, hall.gm.id))!.viewedSceneId).toBe(hall.sceneId);
  });

  it("предмети мапи переїжджають: бібліотечні з міркою, власні пласкі; захованого гравець не бачить", async () => {
    const hall = await createHall();
    const place = { sceneId: hall.sceneId, widthCells: 2 };
    await prisma.gameSceneObject.createMany({ data: [
      { ...place, imageKey: "library/objects/pan-metal-gray-food-a1", x: 0.3, y: 0.5, widthCells: 0.5, sortOrder: 2 },
      { ...place, imageKey: "library/objects/metal-bed-mattress-cloth-dirty-a1", x: 0.4, y: 0.7, appearance: { brightness: 100, contrast: 100, hue: 180, opacity: 100 } },
      { ...place, imageKey: "library/objects/table-round-wood-ashen-a1", x: 0.3, y: 0.5, sortOrder: 1 },
      { ...place, imageKey: "library/objects/safe-large-metal-black-a1", x: 0.7, y: 0.4, isHidden: true, name: "Таємний сейф" },
      { ...place, imageKey: "token-images/7/5b0c1d2e-aa", x: 0.6, y: 0.4, aspect: 2 },
      { ...place, imageKey: `games/${hall.sessionId}/floors/a`, x: 0.5, y: 0.5 },
    ] });
    const { id, things, leftovers } = await convertOrThrow(hall);
    expect(things).toEqual({ models: 3, volumes: 1, flats: 1 });
    expect(leftovers).toEqual(["Плани поверхів (1)"]);
    const nodes = (await look(hall, hall.gm.id, id))!.document!.nodes;
    const pan = nodes.find((node) => node.kind === "block" && node.picture === "library/objects/pan-metal-gray-food-a1");
    expect(pan).toMatchObject({ pictureFrame: [expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number)] });
    expect(pan!.at[1]).toBeGreaterThan(700);
    const bed = nodes.find((node) => node.kind === "prop" && node.model === "bed");
    expect(bed).toMatchObject({ tint: expect.any(Number) });
    if (bed?.kind === "prop") expect(bed.tint! & 255).toBeGreaterThan(bed.tint! >> 16);
    await prisma.gameSession.update({ where: { id: hall.sessionId }, data: { activeSceneId: id } });
    const shown = JSON.stringify(await look(hall, hall.player.id, id));
    expect(shown).toContain("token-images/7/5b0c1d2e-aa");
    expect(shown).not.toMatch(/safe|Таємний/);
  });

  it("гравцеві, стороннім і майстрові без доступу до 3D — ні, і нічого не лишається", async () => {
    const hall = await createHall();
    const stranger = await createUser("stranger");
    for (const userId of [hall.player.id, stranger.id]) {
      expect((await createWorldFromFlatScene(hall.sessionId, userId, hall.sceneId, buildRequest())).ok).toBe(false);
      expect((await describeFlatScene(hall.sessionId, userId, hall.sceneId)).ok).toBe(false);
    }
    vi.stubEnv("WORLD_3D_ACCESS", "0");
    expect(await convert(hall)).toEqual({ ok: false, error: "no_worlds" });
    expect(await countScenes(hall.sessionId)).toBe(1);
    expect(store.objects.size).toBe(1);
  });

  it("чужа сцена, сцена без мапи й уже готовий світ не годяться", async () => {
    const [hall, other] = [await createHall(), await createHall()];
    expect(await createWorldFromFlatScene(hall.sessionId, hall.gm.id, other.sceneId, buildRequest())).toEqual({ ok: false, error: "bad_scene" });
    const world = await convertOrThrow(hall);
    expect(await createWorldFromFlatScene(hall.sessionId, hall.gm.id, world.id, buildRequest())).toEqual({ ok: false, error: "bad_scene" });
    const blank = await prisma.gameScene.create({ data: { sessionId: hall.sessionId, name: "Без мапи" }, select: { id: true } });
    expect(await createWorldFromFlatScene(hall.sessionId, hall.gm.id, blank.id, buildRequest())).toEqual({ ok: false, error: "no_map" });
  });

  it("повтор того самого запиту — навіть одночасний — дає одну сцену", async () => {
    const hall = await createHall();
    const request = buildRequest();
    const [one, two] = await Promise.all([convertOrThrow(hall, request), convertOrThrow(hall, request)]);
    const three = await convertOrThrow(hall, request);
    expect(new Set([one.id, two.id, three.id]).size).toBe(1);
    expect(three.leftovers).toEqual(one.leftovers);
    expect(store.objects.size).toBe(2);
    expect(await countScenes(hall.sessionId)).toBe(2);
    expect((await convertOrThrow(hall)).id).not.toBe(one.id);
  });

  it("на межі сцен і за збою сховища не лишає ні сцени, ні картинки", async () => {
    const hall = await createHall();
    store.isBroken = true;
    expect(await convert(hall)).toEqual({ ok: false, error: "copy_failed" });
    store.isBroken = false;
    await prisma.gameScene.createMany({ data: Array.from({ length: LIMIT }, (_, index) => ({ sessionId: hall.sessionId, name: `Сцена ${index}` })) });
    const before = await countScenes(hall.sessionId);
    expect(await convert(hall)).toEqual({ ok: false, error: "scene_limit" });
    expect(await countScenes(hall.sessionId)).toBe(before);
    expect([...store.objects.keys()]).toEqual([full(hall.mapImageKey)]);
  });

  it("кімната заповнилась, доки копіювалась картинка: сцени немає, копію прибрано", async () => {
    const hall = await createHall();
    store.whileCopying = () => prisma.gameScene.createMany({ data: Array.from({ length: LIMIT }, (_, index) => ({ sessionId: hall.sessionId, name: `Сцена ${index}` })) });
    expect(await convert(hall)).toEqual({ ok: false, error: "scene_limit" });
    expect(await countScenes(hall.sessionId)).toBe(LIMIT + 1);
    expect([...store.objects.keys()]).toEqual([full(hall.mapImageKey)]);
  });

  it("повтор у вже заповненій кімнаті повертає готову сцену й нічого не копіює", async () => {
    const hall = await createHall();
    const request = buildRequest();
    const { id } = await convertOrThrow(hall, request);
    await prisma.gameScene.createMany({ data: Array.from({ length: LIMIT }, (_, index) => ({ sessionId: hall.sessionId, name: `Сцена ${index}` })) });
    store.isBroken = true;
    expect(await convert(hall, request)).toEqual({ ok: true, value: { id, ceilings: [expect.anything()], things: { models: 0, volumes: 0, flats: 0 }, todos: [], leftovers: [] } });
  });

  it.each([{ lighting: "dark" }, { fog: { areas: [] } }])("%j: діалог дізнається, що мапу гравцям показувати не варто", async (hidden) => {
    const hall = await createHall();
    await prisma.gameScene.update({ where: { id: hall.sceneId }, data: hidden });
    expect(await describeFlatScene(hall.sessionId, hall.gm.id, hall.sceneId)).toMatchObject({ value: { isHidden: true } });
  });

  it("мапа без сітки питає ширину", async () => {
    const hall = await createHall();
    await prisma.gameScene.update({ where: { id: hall.sceneId }, data: { gridColumns: null } });
    expect(await describeFlatScene(hall.sessionId, hall.gm.id, hall.sceneId)).toMatchObject({ value: { gridWidthFeet: null } });
    expect(await convert(hall)).toEqual({ ok: false, error: "bad_world_size" });
    expect(await convert(hall, buildRequest({ widthFeet: 60 }))).toMatchObject({ ok: true });
  });
});

describe("картинка мапи під новим світом", () => {
  it("підроблений ключ запиту не переписує картинки іншої сцени", async () => {
    const hall = await createHall();
    const foreignId = randomUUID();
    const mapImageKey = `games/${hall.sessionId}/map/${foreignId}`;
    store.objects.set(full(mapImageKey), "ліс");
    const other = await prisma.gameScene.create({ data: { sessionId: hall.sessionId, name: "Ліс", mapImageKey }, select: { id: true } });
    const { id } = await convertOrThrow(hall, { ...buildRequest(), requestId: foreignId });
    expect(id).not.toBe(other.id);
    expect((await readScene(id)).mapImageKey).not.toBe(mapImageKey);
    expect(store.objects.get(full(mapImageKey))).toBe("ліс");
  });

  it("зниклу зі сховища картинку названо, а сцена є — без підкладки", async () => {
    const hall = await createHall();
    store.objects.clear();
    const request = buildRequest();
    const { id, leftovers } = await convertOrThrow(hall, request);
    expect(leftovers).toEqual(["Картинку мапи не знайдено, підлога без неї"]);
    expect((await convertOrThrow(hall, request)).leftovers).toEqual(leftovers);
    const seen = (await look(hall, hall.gm.id, id))!;
    expect(seen.underlayUrl ?? null).toBeNull();
    expect(seen.document!.settings.underlay).toBeUndefined();
    expect(seen.document!.nodes.some(({ kind }) => kind === "wall")).toBe(true);
  });

  it("своя: видалення однієї сцени не зачіпає другої", async () => {
    const hall = await createHall();
    const [first, second] = [await convertOrThrow(hall), await convertOrThrow(hall)];
    const [firstKey, secondKey] = [(await readScene(first.id)).mapImageKey!, (await readScene(second.id)).mapImageKey!];
    expect(new Set([hall.mapImageKey, firstKey, secondKey]).size).toBe(3);
    expect(await deleteGameScene(hall.sessionId, hall.gm.id, first.id)).toMatchObject({ ok: true });
    expect([...store.objects.keys()].sort()).toEqual([full(hall.mapImageKey), full(secondKey)].sort());
  });

  it.each([["all", true], ["gm", false], ["none", false]] as const)("%s: гравець має поле й адресу — %s, майстер завжди", async (shownTo, isShown) => {
    const hall = await createHall();
    const { id } = await convertOrThrow(hall, buildRequest({ shownTo }));
    await prisma.gameSession.update({ where: { id: hall.sessionId }, data: { activeSceneId: id } });
    const key = (await readScene(id)).mapImageKey!;
    const gmSees = (await look(hall, hall.gm.id, id))!;
    expect(gmSees.underlayUrl).toContain(key);
    expect(gmSees.document!.settings.underlay).toMatchObject({ shownTo });
    const playerSees = JSON.stringify([await look(hall, hall.player.id, id), await findGameSessionView(hall.sessionId, hall.player.id)]);
    expect(playerSees.includes(key)).toBe(isShown);
    expect(playerSees.includes('"underlay":')).toBe(isShown);
  });

  it("новий світ у кімнаті — не плоска мапа", async () => {
    const hall = await createHall();
    const { id } = await convertOrThrow(hall);
    await prisma.gameSession.update({ where: { id: hall.sessionId }, data: { activeSceneId: id } });
    const view = (await findGameSessionView(hall.sessionId, hall.player.id))!;
    expect(view.mapImageUrl).toBeNull();
    expect(view.world).not.toBeNull();
  });

  it("замінити мапу 3D-сцени не можна: світ і його картинка лишаються, завантажена прибирається", async () => {
    const hall = await createHall();
    const { id } = await convertOrThrow(hall);
    const [before, stored] = [await readScene(id), [...store.objects.keys()].sort()];
    const file = new Blob([new Uint8Array(await sharp({ create: { width: 640, height: 320, channels: 3, background: "#445566" } }).png().toBuffer())], { type: "image/png" });
    for (const source of [{ kind: "upload" as const, file }, { kind: "library" as const, slug: "forest" }]) {
      expect(await replaceGameSceneMap(hall.sessionId, hall.gm.id, id, source)).toEqual({ ok: false, error: "bad_image" });
    }
    expect(await readScene(id)).toEqual(before);
    expect([...store.objects.keys()].sort()).toEqual(stored);
  });

  it("копія кампанії має свої картинки: видалені в оригіналі сцени її не псують", async () => {
    const hall = await createHall();
    const { id } = await convertOrThrow(hall, buildRequest({ shownTo: "gm" }));
    const copied = await copyGameSession(hall.sessionId, hall.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const copy = await prisma.gameScene.findFirstOrThrow({ where: { sessionId: copied.value.id, world: { isNot: null } }, include: { world: true } });
    expect(await deleteGameScene(hall.sessionId, hall.gm.id, id)).toMatchObject({ ok: true });
    expect(copy.mapImageKey).toMatch(new RegExp(`^games/${copied.value.id}/map/`));
    expect(store.objects.get(full(copy.mapImageKey!))).toBe("зал");
    expect((copy.world!.settings as unknown as WorldSettings).underlay).toMatchObject({ shownTo: "gm" });
    expect(await deleteGameScene(copied.value.id, hall.gm.id, copy.id)).toMatchObject({ ok: true });
    expect([...store.objects.keys()].filter((key) => key.startsWith(`games/${copied.value.id}/`))).toHaveLength(1);
    expect(store.objects.get(full(hall.mapImageKey))).toBe("зал");
  });

  it("копія сцени в іншу кампанію бере свою картинку й ті самі налаштування", async () => {
    const hall = await createHall();
    const { id } = await convertOrThrow(hall, buildRequest({ shownTo: "gm" }));
    const other = await createGameSession(hall.gm.id, "Друга");
    if (!other.ok) throw new Error(other.error);
    const copied = await copySceneToCampaign(other.value.id, hall.gm.id, id);
    if (!copied.ok) throw new Error(copied.error);
    const [source, copy] = await Promise.all([readScene(id), prisma.gameScene.findFirstOrThrow({ where: { sessionId: other.value.id }, include: { world: true } })]);
    expect(copy.mapImageKey).not.toBe(source.mapImageKey);
    expect(store.objects.get(full(copy.mapImageKey!))).toBe("зал");
    expect((copy.world!.settings as unknown as WorldSettings).underlay).toEqual((source.world!.settings as unknown as WorldSettings).underlay);
  });
});

async function pullChanges(sessionId: number, gmId: number, worldSceneId: number) {
  const pulled = await pullFlatScene(sessionId, gmId, worldSceneId);
  if (!pulled.ok) throw new Error(pulled.error);
  const { world } = await readScene(worldSceneId);
  const { source } = world!.settings as unknown as WorldSettings;
  const nodes = (await findWorldSnapshot(sessionId, worldSceneId, (await findWorldViewer(sessionId, gmId, worldSceneId))!, null))!.document!.nodes;
  return { pulled: pulled.value, source: source!, changes: findFlatChanges(nodes, source!, pulled.value) };
}
const addPan = (sceneId: number) => prisma.gameSceneObject.create({ data: { sceneId, imageKey: "library/objects/pan-metal-gray-food-a1", x: 0.3, y: 0.5, widthCells: 0.5 } });

describe("зміни з 2D", () => {
  it("прочитаний із бази світ без змін у 2D нічого не пропонує, а нова річ приходить", async () => {
    const hall = await createHall();
    await addPan(hall.sceneId);
    const { id } = await convertOrThrow(hall);
    const same = await pullChanges(hall.sessionId, hall.gm.id, id);
    expect(hasFlatChanges(same.changes)).toBe(false);
    expect(same.pulled.changedPictureUrl).toBeNull();
    await addPan(hall.sceneId);
    const mapImageKey = `games/${hall.sessionId}/map/${randomUUID()}`;
    await prisma.gameScene.update({ where: { id: hall.sceneId }, data: { mapImageKey } });
    const next = await pullChanges(hall.sessionId, hall.gm.id, id);
    expect(next.changes).toMatchObject({ added: 1, updated: 0, disputes: [] });
    expect(next.pulled.changedPictureUrl).toContain(mapImageKey);
  });

  it("гравцеві й майстрові без 3D — ні; без звʼязку чи без 2D-сцени каже чому", async () => {
    const hall = await createHall();
    const { id } = await convertOrThrow(hall);
    expect((await pullFlatScene(hall.sessionId, hall.player.id, id)).ok).toBe(false);
    expect(await pullFlatScene(hall.sessionId, hall.gm.id, hall.sceneId)).toEqual({ ok: false, error: "bad_scene" });
    vi.stubEnv("WORLD_3D_ACCESS", "0");
    expect(await pullFlatScene(hall.sessionId, hall.gm.id, id)).toEqual({ ok: false, error: "no_worlds" });
    vi.stubEnv("WORLD_3D_ACCESS", "all");
    await prisma.gameScene.delete({ where: { id: hall.sceneId } });
    expect(await pullFlatScene(hall.sessionId, hall.gm.id, id)).toEqual({ ok: false, error: "no_flat_source" });
  });

  it("копія кампанії тягне зі своєї 2D-сцени й нічого зайвого не бачить", async () => {
    const hall = await createHall();
    await addPan(hall.sceneId);
    await convertOrThrow(hall);
    const copied = await copyGameSession(hall.sessionId, hall.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    const sessionId = copied.value.id;
    const world = await prisma.gameScene.findFirstOrThrow({ where: { sessionId, world: { isNot: null } }, select: { id: true } });
    const flat = await prisma.gameScene.findFirstOrThrow({ where: { sessionId, world: null }, select: { id: true } });
    const { source, pulled, changes } = await pullChanges(sessionId, hall.gm.id, world.id);
    expect(source.scene).toBe(flat.id);
    expect(pulled.changedPictureUrl).toBeNull();
    expect(hasFlatChanges(changes)).toBe(false);
    await addPan(flat.id);
    expect((await pullChanges(sessionId, hall.gm.id, world.id)).changes).toMatchObject({ added: 1, disputes: [] });
  });

  it("сцена, скопійована в іншу кампанію без своєї 2D, губить звʼязок", async () => {
    const hall = await createHall();
    const { id } = await convertOrThrow(hall);
    const other = await createGameSession(hall.gm.id, "Друга");
    if (!other.ok) throw new Error(other.error);
    const copied = await copySceneToCampaign(other.value.id, hall.gm.id, id);
    if (!copied.ok) throw new Error(copied.error);
    const world = await prisma.gameScene.findFirstOrThrow({ where: { sessionId: other.value.id }, select: { id: true } });
    expect(await pullFlatScene(other.value.id, hall.gm.id, world.id)).toEqual({ ok: false, error: "no_flat_source" });
  });
});
