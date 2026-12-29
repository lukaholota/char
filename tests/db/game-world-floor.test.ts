import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { disconnectDatabase } from "../user-data";

const picture = vi.hoisted(() => ({ bytes: null as Uint8Array | null }));
vi.mock("@/server/db/current-user", () => import("./signed-in"));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), unstable_cache: <T>(fn: T) => fn }));
vi.mock("@/server/media/media-store", () => ({ isMediaStoreConfigured: () => true, readMediaObject: async () => picture.bytes, putMediaObject: vi.fn(), deleteMediaObject: vi.fn(), copyMediaObject: vi.fn() }));

import * as tileRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/underlay/[tile]/route";
import * as listRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/underlay/route";
import * as explorationRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/exploration/route";
import * as worldRoute from "@/app/api/game-sessions/[id]/scenes/[sceneId]/world/route";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldNode, type WorldUnderlay } from "@/rules/world3d/nodes";
import { listExploredCells, packExplored } from "@/rules/world3d/sight/exploration";
import { readSeenFloor, type FloorView } from "@/rules/world3d/sight/floor";
import type { Vec3Mm } from "@/rules/world3d/units";
import { copyGameSession } from "@/server/db/game-campaign-copy";
import { createGameScene } from "@/server/db/game-scenes";
import { findGameSessionView, setGameSessionArchived } from "@/server/db/game-sessions";
import { saveSeenFloor, saveWorldExploration } from "@/server/db/game-world-exploration";
import { findSceneWorld } from "@/server/db/game-worlds";
import { addMasterHero, createMill, createUser, look, resetWorlds, send, type Mill } from "./game-world-setup";
import { call, open } from "./world-http-setup";

vi.setConfig({ testTimeout: 120_000 });

const MAP_KEY = "games/floor-test/taiemna-mapa";
const UNDERLAY: WorldUnderlay = { size: [20_000, 20_000], center: [0, 0], y: 0, shownTo: "seen" };
const wall = (id: string, x: number, z: number, yaw: number, length: number, openings: object[] = []) =>
  ({ id, kind: "wall", at: [x, 0, z], yaw, size: [length, 3000, 300], material: "fieldstone", openings }) as WorldNode;
/// Підлога й кімната 5×5 м, двері в неї таємні й зачинені.
const NODES: WorldNode[] = [
  { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [20_000, 300, 20_000], material: "planks", holes: [] },
  wall("north", 5500, 3000, 0, 5300, [{ id: "door", kind: "door", at: 0, width: 1400, height: 2200, sill: 0, isSecret: true }]),
  wall("south", 5500, 8000, 0, 5300),
  wall("west", 3000, 5500, 90, 5300),
  wall("east", 8000, 5500, 90, 5300),
];
const HERO_AT: Vec3Mm = [-5000, 0, -5000];

beforeAll(async () => {
  /// Уся картинка червона, а нутро таємної кімнати — зелене.
  const room = await sharp({ create: { width: 210, height: 210, channels: 3, background: "#00ff00" } }).png().toBuffer();
  picture.bytes = await sharp({ create: { width: 1000, height: 1000, channels: 3, background: "#ff0000" } }).composite([{ input: room, left: 670, top: 670 }]).png().toBuffer();
});
beforeEach(async () => {
  vi.stubEnv("WORLD_3D_ACCESS", "all");
  await resetWorlds();
});
afterAll(disconnectDatabase);

/// Нова публікація кімнати: свої вузли замість млина.
async function setUnderlay(mill: Mill, underlay: Partial<WorldUnderlay> = {}) {
  const settings = { ...DEFAULT_WORLD_SETTINGS, hour: 12, sight: "heroes" as const, underlay: { ...UNDERLAY, ...underlay } };
  const { id: worldId, publishedRevision } = await prisma.gameWorld.update({ where: { sceneId: mill.sceneId }, data: { publishedRevision: { increment: 1 } }, select: { id: true, publishedRevision: true } });
  await prisma.gameWorldVersion.create({ data: { worldId, publishedRevision, settings: settings as object, nodes: NODES as object } });
}

async function createRoom(underlay: Partial<WorldUnderlay> = {}) {
  const mill = await createMill();
  await prisma.gameScene.update({ where: { id: mill.sceneId }, data: { mapImageKey: MAP_KEY } });
  await setUnderlay(mill, underlay);
  expect(await send(mill, mill.gm.id, { kind: "place", actor: mill.actor, goal: [...HERO_AT] })).toMatchObject({ ok: true });
  return mill;
}

async function readList(mill: Mill, userId: number, query = "?side=1024") {
  const reply = await call(listRoute.GET, mill, userId, { query });
  return { ...reply, view: reply.status === 200 ? (JSON.parse(reply.text) as FloorView) : null };
}
const openTile = (mill: Mill, userId: number, tile: string, query = "?side=1024") => open(tileRoute.GET, mill, userId, { query, params: { tile } });
async function readPixels(mill: Mill, userId: number, tile: string, query = "?side=1024") {
  const response = await openTile(mill, userId, tile, query);
  expect(response.status).toBe(200);
  return sharp(Buffer.from(await response.arrayBuffer())).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

/// Скільки зелених пікселів дісталося людині й скільки взагалі непрозорих.
async function countPixels(mill: Mill, userId: number, query = "?side=1024") {
  let [green, shown] = [0, 0];
  for (const { id } of (await readList(mill, userId, query)).view!.tiles) {
    const { data } = await readPixels(mill, userId, id, query);
    for (let at = 0; at < data.length; at += 4) {
      if (data[at + 1] > 128 && data[at] < 128) green += 1;
      if (data[at + 3] > 0) shown += 1;
    }
  }
  return { green, shown };
}

/// Непрозорість картинки над точкою світу, як її бачить людина.
async function readAlpha(mill: Mill, userId: number, [x, z]: [number, number]) {
  const [column, row] = [x, z].map((at) => Math.floor(((at + 10_000) / 20_000) * 1024));
  const id = `${column >> 8}-${row >> 8}`;
  if (!(await readList(mill, userId)).view!.tiles.some((tile) => tile.id === id)) return 0;
  const { data, info } = await readPixels(mill, userId, id);
  return data[((row % 256) * info.width + (column % 256)) * 4 + 3];
}

const countStored = () => prisma.gameWorldExploration.count();
const openDoor = (mill: Mill) => prisma.gameWorld.update({ where: { sceneId: mill.sceneId }, data: { runtime: { ...EMPTY_RUNTIME, openings: { "north:door": "open" } } as object, runtimeRevision: { increment: 1 } } });

describe("картинка мапи гравцеві", () => {
  it("повної адреси немає в жодній відповіді, а майстрові згори вона є", async () => {
    const mill = await createRoom();
    const shown = await Promise.all([
      call(worldRoute.GET, mill, mill.player.id),
      call(explorationRoute.GET, mill, mill.player.id),
      readList(mill, mill.player.id),
    ]);
    for (const { status, text } of shown) {
      expect(status).toBe(200);
      expect(text).not.toContain("taiemna-mapa");
    }
    expect(JSON.stringify(await findGameSessionView(mill.sessionId, mill.player.id))).not.toContain("taiemna-mapa");
    const { id } = shown[2].view!.tiles[0];
    const tile = await openTile(mill, mill.player.id, id);
    expect(JSON.stringify([...tile.headers])).not.toContain("taiemna-mapa");
    expect((await look(mill, mill.gm.id)).underlayUrl).toContain("taiemna-mapa");
  });

  it("кімната за таємними дверима стерта в пікселях, а з відчиненими її видно", async () => {
    const mill = await createRoom();
    for (const side of ["?side=1024", "?side=2048"]) {
      const closed = await countPixels(mill, mill.player.id, side);
      expect(closed.shown).toBeGreaterThan(100_000);
      expect(closed.green).toBe(0);
    }
    expect([await readAlpha(mill, mill.player.id, [-5000, -5000]), await readAlpha(mill, mill.player.id, [5500, 5500])]).toEqual([255, 0]);
    await openDoor(mill);
    expect((await countPixels(mill, mill.player.id)).green).toBeGreaterThan(100);
  });

  it("бачене лишається, коли двері зачинили знов; картинку зсунули — спочатку", async () => {
    const mill = await createRoom();
    await openDoor(mill);
    const { green } = await countPixels(mill, mill.player.id);
    await prisma.gameWorld.update({ where: { sceneId: mill.sceneId }, data: { runtime: EMPTY_RUNTIME as object, runtimeRevision: { increment: 1 } } });
    expect((await countPixels(mill, mill.player.id)).green).toBe(green);
    await setUnderlay(mill, { center: [500, 0] });
    expect((await countPixels(mill, mill.player.id)).green).toBeLessThan(green / 2);
  });

  it("підроблене exploration нічого не відкриває, а справжній запис розвідки не губить побачене", async () => {
    const mill = await createRoom();
    const before = (await readList(mill, mill.player.id)).view;
    const all = { size: [40, 1, 40] as [number, number, number], bits: packExplored([40, 1, 40], new Uint8Array(1600).fill(1)).bits };
    const { geometryKey } = await look(mill, mill.player.id);
    const body = { geometry: geometryKey, seen: packExplored([10, 4, 10], new Uint8Array(400).fill(1)), floor: { ...UNDERLAY, grid: [40, 40], bits: all.bits } };
    expect((await call(explorationRoute.POST, mill, mill.player.id, { method: "POST", body })).status).toBe(200);
    expect((await readList(mill, mill.player.id)).view).toEqual(before);
    expect((await countPixels(mill, mill.player.id)).green).toBe(0);
    const { seen } = await prisma.gameWorldExploration.findFirstOrThrow();
    expect(listExploredCells({ size: [40, 1, 40], bits: (seen as { floor: { bits: string } }).floor.bits }).length).toBeLessThan(1600);
  });

  it("щойно пройдене теж видно", async () => {
    const mill = await createRoom();
    const BEHIND: [number, number] = [9000, 9000];
    expect(await readAlpha(mill, mill.player.id, BEHIND)).toBe(0);
    const lastMove = { points: [[9500, 0, -5000], HERO_AT], at: Date.now(), isHidden: false, mode: "walk", durationMs: 1000 };
    await prisma.gameWorldActor.updateMany({ data: { lastMove } });
    await prisma.gameWorld.update({ where: { sceneId: mill.sceneId }, data: { runtimeRevision: { increment: 1 } } });
    expect(await readAlpha(mill, mill.player.id, BEHIND)).toBe(255);
  });

  it("чужа сцена, чужий герой, сторонній і неактивна сцена — відмова", async () => {
    const mill = await createRoom();
    const other = await createRoom();
    const [first] = (await readList(mill, mill.player.id)).view!.tiles;
    const stranger = await createUser("stranger");
    const foreign: Mill = { ...mill, sceneId: other.sceneId };
    for (const [target, userId, query] of [
      [foreign, mill.player.id, "?side=1024"],
      [foreign, mill.gm.id, `?side=1024&hero=${mill.actor.memberId}`],
      [mill, mill.gm.id, `?side=1024&hero=${other.actor.memberId}`],
      [mill, other.player.id, "?side=1024"],
      [mill, stranger.id, "?side=1024"],
    ] as const) {
      /// Та сама відмова, що й у самого світу: не учаснику 403, решті 404.
      const refusal = userId === stranger.id || userId === other.player.id ? (await call(worldRoute.GET, target, userId)).status : 404;
      expect([403, 404]).toContain(refusal);
      expect((await readList(target, userId, query)).status).toBe(refusal);
      expect((await openTile(target, userId, first.id, query)).status).toBe(refusal);
    }
    const scene = await createGameScene(mill.sessionId, mill.gm.id, "Інша", { kind: "world", template: "mill" });
    if (!scene.ok) throw new Error(scene.error);
    await prisma.gameSession.update({ where: { id: mill.sessionId }, data: { activeSceneId: scene.value.id } });
    expect((await readList(mill, mill.player.id)).status).toBe(404);
    expect((await openTile(mill, mill.player.id, first.id)).status).toBe(404);
  });

  it("?hero= чужого героя гравцеві не дається, а зіпсований запит — 400 чи 404", async () => {
    const mill = await createRoom();
    const master = await addMasterHero(mill, "Страж");
    expect((await readList(mill, mill.player.id, `?side=1024&hero=${master.memberId}`)).status).toBe(404);
    for (const query of ["", "?side=512", "?side=1024&hero=x"]) expect((await readList(mill, mill.player.id, query)).status).toBe(400);
    for (const tile of ["9-9", "4-0", "x"]) expect((await openTile(mill, mill.player.id, tile)).status).toBe(404);
  });

  it("шматок кешує лише своя вкладка й лише за чинним хешем", async () => {
    const mill = await createRoom();
    const [{ id, hash }] = (await readList(mill, mill.player.id)).view!.tiles;
    const cacheOf = async (query: string) => (await openTile(mill, mill.player.id, id, query)).headers.get("Cache-Control");
    expect(await cacheOf(`?side=1024&v=${hash}`)).toBe("private, max-age=604800, immutable");
    expect(await cacheOf("?side=1024&v=old")).toBe("no-store, private");
    expect((await call(listRoute.GET, mill, mill.player.id, { query: "?side=1024" })).headers).toContainEqual(["cache-control", "no-store, private"]);
  });

  it("майстер в очах героя бачить його памʼять і нічого не записує; без героя — порожньо", async () => {
    const mill = await createRoom();
    expect((await readList(mill, mill.gm.id)).view).toEqual({ frame: [0, 0], tiles: [] });
    const eyes = `?side=1024&hero=${mill.actor.memberId}`;
    expect((await countPixels(mill, mill.gm.id, eyes)).shown).toBeGreaterThan(100_000);
    expect(await countStored()).toBe(0);
  });

  it("архів віддає лише записане", async () => {
    const mill = await createRoom();
    await readList(mill, mill.player.id);
    const { seen } = await prisma.gameWorldExploration.findFirstOrThrow();
    await openDoor(mill);
    await setGameSessionArchived(mill.sessionId, mill.gm.id, true);
    expect((await countPixels(mill, mill.player.id)).green).toBe(0);
    expect((await prisma.gameWorldExploration.findFirstOrThrow()).seen).toEqual(seen);
  });

  it("одночасні записи зливаються, розвідка поруч лишається", async () => {
    const mill = await createRoom();
    const world = (await findSceneWorld(mill.sessionId, mill.sceneId))!;
    const { geometryKey } = await look(mill, mill.player.id);
    const only = (cell: number) => Uint8Array.from({ length: 1600 }, (_, at) => Number(at === cell));
    await Promise.all([
      saveSeenFloor(world, mill.actor.memberId, UNDERLAY, only(1)),
      saveSeenFloor(world, mill.actor.memberId, UNDERLAY, only(2)),
      saveWorldExploration(mill.sessionId, mill.sceneId, mill.player.id, { geometry: geometryKey, seen: packExplored([10, 4, 10], new Uint8Array(400).fill(1)) }),
    ]);
    const { seen } = await prisma.gameWorldExploration.findFirstOrThrow();
    const { floor, bits } = seen as { floor: unknown; bits?: string };
    expect([...readSeenFloor(floor, UNDERLAY).keys()].filter((cell) => readSeenFloor(floor, UNDERLAY)[cell])).toEqual([1, 2]);
    expect(bits).toBeTruthy();
  });

  it("копія кампанії побаченого не переносить", async () => {
    const mill = await createRoom();
    await readList(mill, mill.player.id);
    const copied = await copyGameSession(mill.sessionId, mill.gm.id);
    if (!copied.ok) throw new Error(copied.error);
    expect(await prisma.gameWorldExploration.count({ where: { world: { scene: { sessionId: copied.value.id } } } })).toBe(0);
    expect(await countStored()).toBe(1);
  });

  it.each([["all", true], ["gm", false], ["none", false]] as const)("старе «%s» само не міняється й шматків не дає", async (shownTo, hasUrl) => {
    const mill = await createRoom({ shownTo });
    expect(Boolean((await look(mill, mill.player.id)).underlayUrl)).toBe(hasUrl);
    expect((await readList(mill, mill.player.id)).view).toEqual({ frame: [0, 0], tiles: [] });
    expect((await openTile(mill, mill.player.id, "0-0")).status).toBe(404);
    expect(await countStored()).toBe(0);
  });
});
