import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { AREA_LIMITS, type AreaPlacement } from "@/rules/game-areas";
import { DRAWING_LIMITS, type DrawingStroke } from "@/rules/game-drawings";
import { FOG_LIMITS } from "@/rules/game-fog";
import { disconnectDatabase, resetUserData } from "../user-data";

vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({
  isMediaStoreConfigured: () => true,
  putMediaObject: async () => undefined,
  deleteMediaObject: async () => undefined,
}));
vi.mock("@/lib/refs/map-library-catalog", () => ({
  MAP_LIBRARY: [
    { slug: "crypt", name: "Склеп", originalName: "Crypt", pack: "dndavid", key: "library/maps/crypt", width: 1600, height: 1200, grid: { columns: 32, rows: 24 } },
    { slug: "forest", name: "Ліс", originalName: "Forest", pack: "dndavid", key: "library/maps/forest", width: 1600, height: 1200, grid: null },
  ],
}));

import { activateGameScene, createGameScene, openGameScene, replaceGameSceneMap } from "@/server/db/game-scenes";
import { changeSceneFog, changeSceneDrawings, changeSceneGrid, removeSceneAreas, removeSceneDrawings, saveSceneArea, saveSceneDrawings } from "@/server/db/game-scene-tools";
import { createGameSession, findGameSessionView, joinGameSessionByToken, setGameSessionArchived } from "@/server/db/game-sessions";

vi.setConfig({ testTimeout: 60_000 });

beforeEach(resetUserData);
afterAll(disconnectDatabase);

const grid = { columns: 20, offsetX: 0.25, offsetY: 0, isVisible: true, opacity: 0.35 };
const fireball: AreaPlacement = { shape: "circle", sizeFeet: 20, origin: { x: 0.4, y: 0.6 }, angle: 0, label: "Вогняна куля" };
const rectangle = (isRevealed: boolean) => ({ kind: "area" as const, area: { isRevealed, x: 0.1, y: 0.2, width: 0.3, height: 0.4 } });

async function createUser(label: string) {
  return prisma.user.create({ data: { email: `${label}-${randomUUID()}@tools.test`, name: `${label} Тестовий` } });
}

async function createMapImage() {
  const bytes = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#335522" } }).png().toBuffer();
  return { kind: "upload" as const, file: new Blob([new Uint8Array(bytes)], { type: "image/png" }) };
}

async function createTable() {
  const gm = await createUser("gm");
  const player = await createUser("player");
  const other = await createUser("other");
  const created = await createGameSession(gm.id, "Печера");
  if (!created.ok) throw new Error(created.error);
  const sessionId = created.value.id;
  const inviteToken = (await findGameSessionView(sessionId, gm.id))!.inviteToken!;
  await joinGameSessionByToken(inviteToken, player.id);
  await joinGameSessionByToken(inviteToken, other.id);
  return { gm, player, other, sessionId };
}

async function createScene(sessionId: number, gmId: number, source?: Parameters<typeof createGameScene>[3]) {
  const created = await createGameScene(sessionId, gmId, "Сцена", source ?? (await createMapImage()));
  if (!created.ok) throw new Error(created.error);
  return created.value.id;
}

const readFogColumn = async (sceneId: number) => (await prisma.$queryRaw<{ fog: unknown; is_null: boolean }[]>`SELECT fog, fog IS NULL AS is_null FROM game_scene WHERE game_scene_id = ${sceneId}`)[0];
const seeRoom = async (sessionId: number, userId: number) => (await findGameSessionView(sessionId, userId))!;

describe("сітка сцени", () => {
  it("майстер задає й знімає сітку, гравець не може", async () => {
    const { gm, player, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);

    expect(await changeSceneGrid(sessionId, player.id, sceneId, grid)).toEqual({ ok: false, error: "forbidden" });
    expect((await seeRoom(sessionId, gm.id)).grid).toBeNull();

    expect(await changeSceneGrid(sessionId, gm.id, sceneId, grid)).toEqual({ ok: true, value: null });
    expect((await seeRoom(sessionId, player.id)).grid).toEqual(grid);

    await changeSceneGrid(sessionId, gm.id, sceneId, { ...grid, isVisible: false, opacity: 0.35 });
    expect((await seeRoom(sessionId, gm.id)).grid?.isVisible).toBe(false);

    await changeSceneGrid(sessionId, gm.id, sceneId, null);
    const cleared = await prisma.gameScene.findUniqueOrThrow({ where: { id: sceneId }, select: { gridColumns: true, gridOffsetX: true, gridOffsetY: true, isGridVisible: true } });
    expect(cleared).toEqual({ gridColumns: null, gridOffsetX: 0, gridOffsetY: 0, isGridVisible: true });
    expect((await seeRoom(sessionId, player.id)).grid).toBeNull();
  });

  it("масштаб клітинки зберігається зі сценою; без нього клітинка лишається звичайною", async () => {
    const { gm, player, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const scale = { distance: 3.5, unit: "km" as const };
    expect(await changeSceneGrid(sessionId, gm.id, sceneId, { ...grid, scale })).toEqual({ ok: true, value: null });
    await activateGameScene(sessionId, gm.id, sceneId);
    expect((await findGameSessionView(sessionId, player.id))!.grid).toEqual({ ...grid, scale });
    await changeSceneGrid(sessionId, gm.id, sceneId, grid);
    expect((await findGameSessionView(sessionId, player.id))!.grid).toEqual(grid);
  });

  it("чужа сцена, архівна кімната й нестача прав дають помилку", async () => {
    const { gm, sessionId } = await createTable();
    const foreign = await createTable();
    const foreignScene = await createScene(foreign.sessionId, foreign.gm.id);

    expect(await changeSceneGrid(sessionId, gm.id, foreignScene, grid)).toEqual({ ok: false, error: "bad_scene" });
    expect(await changeSceneFog(sessionId, gm.id, foreignScene, { kind: "cover" })).toEqual({ ok: false, error: "bad_scene" });
    await setGameSessionArchived(sessionId, gm.id, true);
    expect(await changeSceneGrid(sessionId, gm.id, foreignScene, grid)).toEqual({ ok: false, error: "archived" });
  });
});

describe("туман сцени", () => {
  it("сховати все, відкрити ділянку, скасувати, прибрати; гравець не може", async () => {
    const { gm, player, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);

    expect(await changeSceneFog(sessionId, player.id, sceneId, { kind: "cover" })).toEqual({ ok: false, error: "forbidden" });
    expect((await seeRoom(sessionId, gm.id)).fog).toBeNull();

    await changeSceneFog(sessionId, gm.id, sceneId, { kind: "cover" });
    expect((await seeRoom(sessionId, player.id)).fog).toEqual({ areas: [] });

    await changeSceneFog(sessionId, gm.id, sceneId, rectangle(true));
    expect((await seeRoom(sessionId, player.id)).fog).toEqual({ areas: [{ isRevealed: true, x: 0.1, y: 0.2, width: 0.3, height: 0.4 }] });

    await changeSceneFog(sessionId, gm.id, sceneId, { kind: "set", fog: { areas: [] } });
    expect((await seeRoom(sessionId, gm.id)).fog).toEqual({ areas: [] });

    await changeSceneFog(sessionId, gm.id, sceneId, { kind: "clear" });
    expect((await seeRoom(sessionId, player.id)).fog).toBeNull();
  });

  it("«прибрати туман» пише SQL NULL, а не JSON null", async () => {
    const { gm, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    await changeSceneFog(sessionId, gm.id, sceneId, { kind: "cover" });
    expect((await readFogColumn(sceneId)).is_null).toBe(false);

    await changeSceneFog(sessionId, gm.id, sceneId, { kind: "clear" });
    expect(await readFogColumn(sceneId)).toEqual({ fog: null, is_null: true });

    await changeSceneFog(sessionId, gm.id, sceneId, { kind: "set", fog: null });
    expect((await readFogColumn(sceneId)).is_null).toBe(true);
  });

  it("зайві ділянки туману не пишуться: fog_limit, а наявні лишаються", async () => {
    const { gm, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    await prisma.gameScene.update({
      where: { id: sceneId },
      data: { fog: { areas: Array.from({ length: FOG_LIMITS.areas }, () => ({ r: true, x: 0, y: 0, w: 0.1, h: 0.1 })) } },
    });

    expect(await changeSceneFog(sessionId, gm.id, sceneId, rectangle(false))).toEqual({ ok: false, error: "fog_limit" });
    expect((await seeRoom(sessionId, gm.id)).fog?.areas).toHaveLength(FOG_LIMITS.areas);
    expect(await changeSceneFog(sessionId, gm.id, sceneId, { kind: "cover" })).toEqual({ ok: true, value: null });
  });
});

describe("області на мапі", () => {
  it("гравець показує область на активній сцені; бачать усі, мапа без оновлення чужих", async () => {
    const { gm, player, other, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);

    const saved = await saveSceneArea(sessionId, player.id, sceneId, null, fireball);
    if (!saved.ok) throw new Error(saved.error);
    const expected = { ...fireball, id: saved.value.id, userId: player.id };
    expect((await seeRoom(sessionId, gm.id)).areas).toEqual([expected]);
    expect((await seeRoom(sessionId, other.id)).areas).toEqual([expected]);

    expect(await saveSceneArea(sessionId, player.id, sceneId, saved.value.id, { ...fireball, sizeFeet: 40, angle: 90 })).toEqual({ ok: true, value: { id: saved.value.id } });
    expect((await seeRoom(sessionId, player.id)).areas).toEqual([{ ...expected, sizeFeet: 40, angle: 90 }]);
  });

  it("гравець не малює на неактивній сцені (scene_changed), а майстер може на будь-якій", async () => {
    const { gm, player, sessionId } = await createTable();
    const active = await createScene(sessionId, gm.id);
    const hidden = await createScene(sessionId, gm.id);

    expect(await saveSceneArea(sessionId, player.id, hidden, null, fireball)).toEqual({ ok: false, error: "scene_changed" });
    expect(await removeSceneAreas(sessionId, player.id, hidden, null)).toEqual({ ok: false, error: "scene_changed" });
    expect(await prisma.gameSceneArea.count()).toBe(0);

    expect((await saveSceneArea(sessionId, gm.id, hidden, null, fireball)).ok).toBe(true);
    await openGameScene(sessionId, gm.id, hidden);
    expect((await seeRoom(sessionId, gm.id)).areas).toHaveLength(1);
    expect((await seeRoom(sessionId, player.id)).areas).toEqual([]);
    expect(active).not.toBe(hidden);
  });

  it("чужу область гравець не змінює й не прибирає, майстер — може; прибрана область дає area_gone", async () => {
    const { gm, player, other, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const mine = await saveSceneArea(sessionId, player.id, sceneId, null, fireball);
    if (!mine.ok) throw new Error(mine.error);
    const areaId = mine.value.id;

    expect(await saveSceneArea(sessionId, other.id, sceneId, areaId, { ...fireball, sizeFeet: 60 })).toEqual({ ok: false, error: "forbidden" });
    expect(await removeSceneAreas(sessionId, other.id, sceneId, areaId)).toEqual({ ok: false, error: "forbidden" });
    expect(await removeSceneAreas(sessionId, player.id, sceneId, null)).toEqual({ ok: false, error: "forbidden" });
    expect((await prisma.gameSceneArea.findUniqueOrThrow({ where: { id: areaId } })).sizeFeet).toBe(20);

    expect(await saveSceneArea(sessionId, gm.id, sceneId, areaId, { ...fireball, sizeFeet: 60 })).toEqual({ ok: true, value: { id: areaId } });
    expect(await removeSceneAreas(sessionId, gm.id, sceneId, areaId)).toEqual({ ok: true, value: null });
    expect(await removeSceneAreas(sessionId, gm.id, sceneId, areaId)).toEqual({ ok: false, error: "area_gone" });
    expect(await saveSceneArea(sessionId, player.id, sceneId, areaId, fireball)).toEqual({ ok: false, error: "area_gone" });
  });

  it("гравець прибирає свою область, майстер — усі області сцени", async () => {
    const { gm, player, other, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const mine = await saveSceneArea(sessionId, player.id, sceneId, null, fireball);
    await saveSceneArea(sessionId, other.id, sceneId, null, fireball);
    if (!mine.ok) throw new Error(mine.error);

    await removeSceneAreas(sessionId, player.id, sceneId, mine.value.id);
    expect((await seeRoom(sessionId, gm.id)).areas.map((area) => area.userId)).toEqual([other.id]);
    await saveSceneArea(sessionId, gm.id, sceneId, null, fireball);
    await removeSceneAreas(sessionId, gm.id, sceneId, null);
    expect(await prisma.gameSceneArea.count()).toBe(0);
  });

  it("область з іншої сцени чи кімнати не редагується через чужий sceneId", async () => {
    const { gm, sessionId } = await createTable();
    const foreign = await createTable();
    const first = await createScene(sessionId, gm.id);
    const second = await createScene(sessionId, gm.id);
    const foreignScene = await createScene(foreign.sessionId, foreign.gm.id);
    const onFirst = await saveSceneArea(sessionId, gm.id, first, null, fireball);
    if (!onFirst.ok) throw new Error(onFirst.error);

    expect(await saveSceneArea(sessionId, gm.id, second, onFirst.value.id, fireball)).toEqual({ ok: false, error: "area_gone" });
    expect(await removeSceneAreas(sessionId, gm.id, second, onFirst.value.id)).toEqual({ ok: false, error: "area_gone" });
    expect(await saveSceneArea(sessionId, gm.id, foreignScene, null, fireball)).toEqual({ ok: false, error: "bad_scene" });
    expect(await removeSceneAreas(sessionId, gm.id, foreignScene, null)).toEqual({ ok: true, value: null });
    expect(await prisma.gameSceneArea.count()).toBe(1);
  });

  it("на сцені не більше 30 областей, а в заархівованій кімнаті області не міняються", async () => {
    const { gm, player, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    await prisma.gameSceneArea.createMany({ data: Array.from({ length: AREA_LIMITS.perScene }, () => ({ sceneId, userId: gm.id, shape: "circle", sizeFeet: 5, originX: 0.5, originY: 0.5 })) });

    expect(await saveSceneArea(sessionId, player.id, sceneId, null, fireball)).toEqual({ ok: false, error: "area_limit" });
    const first = await prisma.gameSceneArea.findFirstOrThrow({ orderBy: { id: "asc" } });
    expect((await saveSceneArea(sessionId, gm.id, sceneId, first.id, fireball)).ok).toBe(true);

    await setGameSessionArchived(sessionId, gm.id, true);
    expect(await saveSceneArea(sessionId, player.id, sceneId, null, fireball)).toEqual({ ok: false, error: "archived" });
    expect(await removeSceneAreas(sessionId, gm.id, sceneId, null)).toEqual({ ok: false, error: "archived" });
  });
});

describe("інструменти сцени в стані кімнати", () => {
  it("гравець бачить сітку, туман і області лише активної сцени, майстер — відкритої", async () => {
    const { gm, player, sessionId } = await createTable();
    const active = await createScene(sessionId, gm.id);
    const opened = await createScene(sessionId, gm.id);
    await changeSceneGrid(sessionId, gm.id, active, grid);
    await changeSceneFog(sessionId, gm.id, opened, { kind: "cover" });
    await saveSceneArea(sessionId, gm.id, opened, null, fireball);

    const gmView = await seeRoom(sessionId, gm.id);
    expect(gmView.viewedSceneId).toBe(opened);
    expect([gmView.grid, gmView.fog, gmView.areas.length]).toEqual([null, { areas: [] }, 1]);
    const playerView = await seeRoom(sessionId, player.id);
    expect([playerView.grid, playerView.fog, playerView.areas]).toEqual([grid, null, []]);

    await activateGameScene(sessionId, gm.id, opened);
    const switched = await seeRoom(sessionId, player.id);
    expect([switched.grid, switched.fog, switched.areas.length]).toEqual([null, { areas: [] }, 1]);
  });

  it("кімната без сцен віддає порожні інструменти", async () => {
    const { gm, sessionId } = await createTable();
    const view = await seeRoom(sessionId, gm.id);
    expect([view.grid, view.fog, view.areas]).toEqual([null, null, []]);
  });
});

describe("нова мапа скидає геометрію", () => {
  it("бібліотечна мапа з сіткою ставить її одразу, без сітки — лишає порожньою", async () => {
    const { gm, sessionId } = await createTable();
    const crypt = await createScene(sessionId, gm.id, { kind: "library", slug: "crypt" });
    expect((await seeRoom(sessionId, gm.id)).grid).toEqual({ columns: 32, offsetX: 0, offsetY: 0, isVisible: true, opacity: 0.35 });
    const forest = await createScene(sessionId, gm.id, { kind: "library", slug: "forest" });
    await openGameScene(sessionId, gm.id, forest);
    expect((await seeRoom(sessionId, gm.id)).grid).toBeNull();
    expect(crypt).not.toBe(forest);
  });

  it("завантажена мапа не має сітки", async () => {
    const { gm, sessionId } = await createTable();
    await createScene(sessionId, gm.id);
    expect((await seeRoom(sessionId, gm.id)).grid).toBeNull();
  });

  it("заміна мапи прибирає сітку, туман і області та ставить сітку нової бібліотечної мапи", async () => {
    const { gm, player, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    await changeSceneGrid(sessionId, gm.id, sceneId, grid);
    await changeSceneFog(sessionId, gm.id, sceneId, { kind: "cover" });
    await saveSceneArea(sessionId, player.id, sceneId, null, fireball);

    expect(await replaceGameSceneMap(sessionId, gm.id, sceneId, await createMapImage())).toEqual({ ok: true, value: null });
    const reset = await seeRoom(sessionId, gm.id);
    expect([reset.grid, reset.fog, reset.areas]).toEqual([null, null, []]);
    expect((await readFogColumn(sceneId)).is_null).toBe(true);

    await changeSceneFog(sessionId, gm.id, sceneId, { kind: "cover" });
    await saveSceneArea(sessionId, gm.id, sceneId, null, fireball);
    await replaceGameSceneMap(sessionId, gm.id, sceneId, { kind: "library", slug: "crypt" });
    const library = await seeRoom(sessionId, gm.id);
    expect([library.grid, library.fog, library.areas]).toEqual([{ columns: 32, offsetX: 0, offsetY: 0, isVisible: true, opacity: 0.35 }, null, []]);
  });
});

describe("малюнки на мапі", () => {
  const line: DrawingStroke = { shape: "line", isFilled: false, fillOpacity: 1, color: "sky", width: "thin", points: [{ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }], label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1 };
  const readOwners = async (sessionId: number, userId: number) => (await seeRoom(sessionId, userId)).drawings.map((drawing) => drawing.userId);

  it("гравець і майстер малюють, лінії видно всім разом з автором і точками", async () => {
    const { gm, player, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const saved = await saveSceneDrawings(sessionId, player.id, sceneId, [line, { ...line, color: "red", width: "bold" }]);
    if (!saved.ok) throw new Error(saved.error);
    expect(saved.value.ids).toHaveLength(2);
    await saveSceneDrawings(sessionId, gm.id, sceneId, [line]);

    const seen = (await seeRoom(sessionId, gm.id)).drawings;
    expect(seen[0]).toEqual({ id: saved.value.ids[0], userId: player.id, ...line });
    expect(seen.map((drawing) => [drawing.userId, drawing.color, drawing.width])).toEqual([[player.id, "sky", "thin"], [player.id, "red", "bold"], [gm.id, "sky", "thin"]]);
    expect(await readOwners(sessionId, player.id)).toEqual([player.id, player.id, gm.id]);
  });

  it("залитий прямокутник і коло зберігаються з фігурою й заливкою", async () => {
    const { gm, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const shapes: DrawingStroke[] = [{ ...line, shape: "rect", isFilled: true }, { ...line, shape: "circle", color: "teal" }];
    expect((await saveSceneDrawings(sessionId, gm.id, sceneId, shapes)).ok).toBe(true);
    expect((await seeRoom(sessionId, gm.id)).drawings.map(({ shape, isFilled, color }) => ({ shape, isFilled, color }))).toEqual([{ shape: "rect", isFilled: true, color: "sky" }, { shape: "circle", isFilled: false, color: "teal" }]);
  });

  it("колір зі спектру, непрозора заливка й текст зберігаються і читаються назад", async () => {
    const { gm, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const solid: DrawingStroke = { ...line, shape: "rect", isFilled: true, color: "#a1b2c3" };
    const sign: DrawingStroke = { ...line, shape: "text", color: "#ffffff", points: [{ x: 0.1, y: 0.2 }, { x: 0.1, y: 0.24 }], label: { text: "Тут\nдракон", font: "ornate", effect: "glow" } };
    expect((await saveSceneDrawings(sessionId, gm.id, sceneId, [solid, sign])).ok).toBe(true);
    expect((await seeRoom(sessionId, gm.id)).drawings.map(({ id: _id, userId: _userId, ...stroke }) => stroke)).toEqual([solid, sign]);
  });

  it("гравець змінює лише свій малюнок, а майстер — будь-який; стертого вже не змінити", async () => {
    const { gm, player, other, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const mine = await saveSceneDrawings(sessionId, player.id, sceneId, [line]);
    const theirs = await saveSceneDrawings(sessionId, other.id, sceneId, [line]);
    if (!mine.ok || !theirs.ok) throw new Error("not saved");
    const [mineId, theirsId] = [mine.value.ids[0], theirs.value.ids[0]];
    const turned: DrawingStroke = { ...line, points: [{ x: 0.5, y: 0.5 }, { x: 0.7, y: 0.7 }], color: "#a1b2c3", rotation: 45, sortOrder: 3 };

    expect(await changeSceneDrawings(sessionId, player.id, sceneId, [{ id: mineId, stroke: turned }])).toEqual({ ok: true, value: null });
    expect(await changeSceneDrawings(sessionId, player.id, sceneId, [{ id: theirsId, stroke: turned }])).toEqual({ ok: false, error: "forbidden" });
    expect(await changeSceneDrawings(sessionId, gm.id, sceneId, [{ id: theirsId, stroke: turned }])).toEqual({ ok: true, value: null });
    expect((await seeRoom(sessionId, gm.id)).drawings.map(({ id: _id, userId: _userId, ...stroke }) => stroke)).toEqual([turned, turned]);

    expect(await changeSceneDrawings(sessionId, player.id, sceneId, [{ id: mineId, stroke: line }, { id: theirsId, stroke: line }])).toEqual({ ok: false, error: "forbidden" });
    await removeSceneDrawings(sessionId, gm.id, sceneId, [mineId]);
    expect(await changeSceneDrawings(sessionId, gm.id, sceneId, [{ id: mineId, stroke: turned }])).toEqual({ ok: false, error: "drawing_gone" });
  });

  it("нотатку від гравців ховає лише майстер; гравцеве «сховати» сервер скидає", async () => {
    const { gm, player, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const note: DrawingStroke = { ...line, shape: "text", points: [{ x: 0.1, y: 0.2 }, { x: 0.1, y: 0.24 }], label: { text: "Пастка", font: "plain", effect: "none" }, isHidden: true, widthScale: 1.5 };
    const gmSaved = await saveSceneDrawings(sessionId, gm.id, sceneId, [note, line]);
    const playerSaved = await saveSceneDrawings(sessionId, player.id, sceneId, [note]);
    if (!gmSaved.ok || !playerSaved.ok) throw new Error("not saved");
    const readHidden = async (userId: number) => (await seeRoom(sessionId, userId)).drawings.map(({ id, isHidden, widthScale }) => [id, isHidden, widthScale]);

    expect(await readHidden(gm.id)).toEqual([[gmSaved.value.ids[0], true, 1.5], [gmSaved.value.ids[1], false, 1], [playerSaved.value.ids[0], false, 1.5]]);
    expect((await readHidden(player.id)).map(([id]) => id)).toEqual([gmSaved.value.ids[1], playerSaved.value.ids[0]]);
    expect(await changeSceneDrawings(sessionId, player.id, sceneId, [{ id: playerSaved.value.ids[0], stroke: note }])).toEqual({ ok: true, value: null });
    expect((await readHidden(gm.id))[2]).toEqual([playerSaved.value.ids[0], false, 1.5]);
  });

  it("ефект лишає й змінює лише майстер; прихований і цілком під туманом гравцеві не надсилається", async () => {
    const { gm, player, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const fire: DrawingStroke = { ...line, effect: { kind: "fire", power: 4, speed: 2, heading: 45 } };
    const arc: DrawingStroke = { ...line, points: [{ x: 0.8, y: 0.8 }, { x: 0.9, y: 0.9 }], effect: { kind: "lightning", power: 1, speed: 5, heading: null } };
    const saved = await saveSceneDrawings(sessionId, gm.id, sceneId, [fire, arc, { ...fire, isHidden: true }]);
    const tried = await saveSceneDrawings(sessionId, player.id, sceneId, [fire]);
    if (!saved.ok || !tried.ok) throw new Error("not saved");
    const readEffects = async (userId: number) => (await seeRoom(sessionId, userId)).drawings.map(({ id, effect }) => [id, effect ?? null]);
    const [fireId, arcId, hiddenId] = saved.value.ids;
    const playerId = tried.value.ids[0];

    expect(await readEffects(gm.id)).toEqual([[fireId, fire.effect], [arcId, arc.effect], [hiddenId, fire.effect], [playerId, null]]);
    expect(await readEffects(player.id)).toEqual([[fireId, fire.effect], [arcId, arc.effect], [playerId, null]]);

    await changeSceneDrawings(sessionId, player.id, sceneId, [{ id: playerId, stroke: arc }]);
    const calm = { ...fire.effect!, power: 1, heading: null };
    await changeSceneDrawings(sessionId, gm.id, sceneId, [{ id: fireId, stroke: { ...fire, effect: calm } }]);
    expect(await readEffects(gm.id)).toEqual([[fireId, calm], [arcId, arc.effect], [hiddenId, fire.effect], [playerId, null]]);

    await changeSceneFog(sessionId, gm.id, sceneId, { kind: "cover" });
    await changeSceneFog(sessionId, gm.id, sceneId, rectangle(true));
    expect((await readEffects(player.id)).map(([id]) => id)).toEqual([fireId, playerId]);
    expect(await readEffects(gm.id)).toHaveLength(4);
  });

  it("малюнок у чорному полі поза мапою бачить лише майстер", async () => {
    const { gm, player, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const aside: DrawingStroke = { ...line, points: [{ x: 1.2, y: 0.2 }, { x: 1.4, y: 0.4 }] };
    const saved = await saveSceneDrawings(sessionId, gm.id, sceneId, [aside, line]);
    if (!saved.ok) throw new Error(saved.error);

    expect((await seeRoom(sessionId, gm.id)).drawings.map((drawing) => drawing.points)).toEqual([aside.points, line.points]);
    expect((await seeRoom(sessionId, player.id)).drawings.map((drawing) => drawing.id)).toEqual([saved.value.ids[1]]);
  });

  it("гравець стирає лише свої лінії, навіть передавши чужі id; майстер стирає все", async () => {
    const { gm, player, other, sessionId } = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const mine = await saveSceneDrawings(sessionId, player.id, sceneId, [line]);
    const theirs = await saveSceneDrawings(sessionId, other.id, sceneId, [line]);
    if (!mine.ok || !theirs.ok) throw new Error("not saved");

    expect(await removeSceneDrawings(sessionId, player.id, sceneId, [...mine.value.ids, ...theirs.value.ids])).toEqual({ ok: true, value: null });
    expect(await readOwners(sessionId, gm.id)).toEqual([other.id]);
    await saveSceneDrawings(sessionId, player.id, sceneId, [line]);
    await removeSceneDrawings(sessionId, player.id, sceneId, "all");
    expect(await readOwners(sessionId, gm.id)).toEqual([other.id]);

    await removeSceneDrawings(sessionId, gm.id, sceneId, "all");
    expect(await prisma.gameSceneDrawing.count()).toBe(0);
  });

  it("гравець не малює на неактивній сцені, чужа кімната не стирається, ліміт і архів зупиняють", async () => {
    const { gm, player, sessionId } = await createTable();
    const foreign = await createTable();
    const sceneId = await createScene(sessionId, gm.id);
    const hidden = await createScene(sessionId, gm.id);
    const foreignScene = await createScene(foreign.sessionId, foreign.gm.id);
    await saveSceneDrawings(foreign.sessionId, foreign.gm.id, foreignScene, [line]);

    expect(await saveSceneDrawings(sessionId, player.id, hidden, [line])).toEqual({ ok: false, error: "scene_changed" });
    expect(await saveSceneDrawings(sessionId, gm.id, foreignScene, [line])).toEqual({ ok: false, error: "bad_scene" });
    await removeSceneDrawings(sessionId, gm.id, foreignScene, "all");
    expect(await prisma.gameSceneDrawing.count()).toBe(1);

    await prisma.gameSceneDrawing.createMany({ data: Array.from({ length: DRAWING_LIMITS.perScene - 1 }, () => ({ sceneId, userId: gm.id, color: "red", width: "thin", points: [[0.1, 0.1], [0.2, 0.2]] })) });
    expect(await saveSceneDrawings(sessionId, player.id, sceneId, [line, line])).toEqual({ ok: false, error: "drawing_limit" });
    expect((await saveSceneDrawings(sessionId, player.id, sceneId, [line])).ok).toBe(true);

    await setGameSessionArchived(sessionId, gm.id, true);
    expect(await saveSceneDrawings(sessionId, player.id, sceneId, [line])).toEqual({ ok: false, error: "archived" });
    expect(await removeSceneDrawings(sessionId, gm.id, sceneId, "all")).toEqual({ ok: false, error: "archived" });
  });
});
