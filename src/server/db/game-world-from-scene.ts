import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { buildMediaImageUrl, buildMediaObjectKey } from "@/lib/media-url";
import { prisma } from "@/lib/prisma";
import { readStoredTerrain } from "@/lib/zod/schemas/terrainSchema";
import { parseSceneFog } from "@/rules/game-fog";
import { readSceneFloors } from "@/rules/game-floors";
import { parseSceneGrid } from "@/rules/game-grid";
import { buildSceneLightViews, parseSceneLighting } from "@/rules/game-lighting";
import { parseObjectAppearance } from "@/rules/game-objects";
import { GAME_SCENE_LIMITS } from "@/rules/game-scenes";
import { buildSceneWallViews } from "@/rules/game-walls";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import { findGridWidth } from "@/rules/world3d/flat-scene/map-size";
import type { FlatRequest } from "@/rules/world3d/flat-scene/parse-choice";
import { guessPlace, isDaylit, isMapHidden } from "@/rules/world3d/flat-scene/places";
import type { FlatFresh } from "@/rules/world3d/flat-scene/pull-changes";
import type { FlatObject, FlatPlace, FlatResult, FlatScene } from "@/rules/world3d/flat-scene/scene";
import { WORLD_LIMITS, type WorldSettings } from "@/rules/world3d/nodes";
import { MM_PER_FOOT } from "@/rules/world3d/units";
import { lockSessionScenes, removeSceneMapImage } from "@/server/db/game-scenes";
import { findActiveGmSession, signalGameSession, type GameSessionFailure, type GameSessionResult } from "@/server/db/game-sessions";
import { readWorldSettings } from "@/server/db/game-world-documents";
import { createSceneWorld } from "@/server/db/game-worlds";
import { findLibraryArt } from "@/server/game-sessions/library-art";
import { canBuildWorlds } from "@/server/game-sessions/world-access";
import { copyMediaObject, hasMediaObject } from "@/server/media/media-store";

/// isHidden — частину мапи ховає туман чи темрява. gridWidthFeet null — сітки немає або вона географічна: ширину мапи вводить майстер.
export type FlatSceneFacts = { imageUrl: string; place: FlatPlace; gridWidthFeet: number | null; isHidden: boolean; isDaylit: boolean; hasLamps: boolean };
export type FlatSceneWorld = { id: number } & Omit<FlatResult, "world" | "size" | "taken">;
/// changedPictureUrl — картинку мапи в 2D замінили після перенесення.
export type FlatPull = FlatFresh & { changedPictureUrl: string | null };

const NAME_SUFFIX = " 3D";
const NO_PICTURE = "Картинку мапи не знайдено, підлога без неї";
const FLAT_SCENE = {
  name: true, folder: true, mapImageKey: true, gridColumns: true, gridOffsetX: true, gridOffsetY: true, isGridVisible: true, gridOpacity: true, cellDistance: true, distanceUnit: true,
  fog: true, lighting: true, weather: true, floors: true, terrain: true,
  walls: { orderBy: { id: "asc" }, select: { id: true, kind: true, isOpen: true, doorLock: true, isCurtained: true, points: true } },
  lights: { orderBy: { id: "asc" }, select: { id: true, x: true, y: true, brightFeet: true, dimFeet: true, isOn: true, color: true, coneDegrees: true, directionDegrees: true, effect: true, flickerSpeed: true, sun: true } },
  heroTokenPositions: { orderBy: { memberId: "asc" }, select: { tokenX: true, tokenY: true } },
  objects: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { id: true, imageKey: true, name: true, x: true, y: true, widthCells: true, heightScale: true, rotation: true, isHidden: true, floor: true, aspect: true, heightFeet: true, appearance: true } },
  mapCreatures: { orderBy: { id: "asc" }, select: { tokenX: true, tokenY: true } },
  _count: { select: { drawings: true } },
} satisfies Prisma.GameSceneSelect;
type FlatSceneRow = Prisma.GameSceneGetPayload<{ select: typeof FLAT_SCENE }> & { mapImageKey: string };

const fail = (error: GameSessionFailure) => ({ ok: false as const, error });
const succeed = <T,>(value: T) => ({ ok: true as const, value });

export async function describeFlatScene(sessionId: number, userId: number, sceneId: number): Promise<GameSessionResult<FlatSceneFacts>> {
  const source = await findFlatScene(sessionId, userId, sceneId);
  if (!source.ok) return source;
  const scene = readFlatScene(source.value);
  const gridWidth = findGridWidth(scene.grid);
  return succeed({ imageUrl: buildMediaImageUrl(source.value.mapImageKey, "full"), place: guessPlace(scene), gridWidthFeet: gridWidth && gridWidth / MM_PER_FOOT, isHidden: isMapHidden(scene), isDaylit: isDaylit(scene), hasLamps: scene.lights.some(({ sun }) => !sun) });
}

/// 2D-сцена лишається як була; нова не стає активною й не відкривається сама.
export async function createWorldFromFlatScene(sessionId: number, userId: number, sceneId: number, { requestId, choice }: FlatRequest): Promise<GameSessionResult<FlatSceneWorld>> {
  const source = await findFlatScene(sessionId, userId, sceneId);
  if (!source.ok) return source;
  const imageKey = buildImageKey(sessionId, [userId, sceneId, requestId]);
  const known = await findSceneByImage(sessionId, imageKey);
  if (!known && (await isRoomFull(sessionId))) return fail("scene_limit");
  const converted = convertFlatScene(readFlatScene(source.value), choice);
  if (known) return succeed({ id: known.id, ceilings: converted?.ceilings ?? [], things: converted?.things ?? { models: 0, volumes: 0, flats: 0 }, todos: converted?.todos ?? [], leftovers: listLeftovers(converted?.leftovers ?? [], hasUnderlay(known)) });
  if (!converted) return fail("bad_world_size");
  if (converted.world.nodes.length > WORLD_LIMITS.nodes) return fail("world_too_big");
  const picture = await copyImage(source.value.mapImageKey, imageKey);
  if (picture === "failed") return fail("copy_failed");
  const { nodes, settings } = converted.world;
  const link = { scene: sceneId, choice, picture: source.value.mapImageKey, size: converted.size, taken: converted.taken };
  const world = { nodes, settings: { ...settings, source: link, ...(picture !== "copied" && { underlay: undefined }) } };
  const created = await saveScene(sessionId, { name: buildWorldName(source.value.name), folder: source.value.folder, mapImageKey: imageKey }, world);
  return created.ok ? succeed({ id: created.value.id, ceilings: converted.ceilings, things: converted.things, todos: converted.todos, leftovers: listLeftovers(converted.leftovers, picture === "copied") }) : created;
}

/// Лише читає: зміни накладає редактор однією правкою, тож їх знімає одне «Скасувати».
export async function pullFlatScene(sessionId: number, userId: number, worldSceneId: number): Promise<GameSessionResult<FlatPull>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  if (!canBuildWorlds(userId)) return fail("no_worlds");
  const stored = await prisma.gameScene.findFirst({ where: { id: worldSceneId, sessionId }, select: { world: { select: { settings: true } } } });
  if (!stored?.world) return fail("bad_scene");
  const { source: link } = readWorldSettings(stored.world.settings);
  if (!link) return fail("no_flat_source");
  const source = await findFlatScene(sessionId, userId, link.scene);
  if (!source.ok) return source.error === "bad_scene" ? fail("no_flat_source") : source;
  const converted = convertFlatScene(readFlatScene(source.value), link.choice);
  if (!converted) return fail("bad_world_size");
  if (converted.world.nodes.length > WORLD_LIMITS.nodes) return fail("world_too_big");
  const { size, taken, world: { nodes } } = converted;
  const changedPictureUrl = source.value.mapImageKey === link.picture ? null : buildMediaImageUrl(source.value.mapImageKey, "full");
  return succeed({ nodes, size, taken, changedPictureUrl });
}

/// Ключ складає сервер із самого запиту: повтор знаходить свою сцену без окремого поля в базі, а підроблений запит не влучить у чужу картинку.
const buildImageKey = (sessionId: number, request: readonly (number | string)[]) => `games/${sessionId}/map/${createHash("sha256").update(request.join(":")).digest("hex").slice(0, 32)}`;

const listLeftovers = (leftovers: string[], hasPicture: boolean) => (hasPicture ? leftovers : [NO_PICTURE, ...leftovers]);
const isRoomFull = async (sessionId: number, db: Prisma.TransactionClient = prisma) => (await db.gameScene.count({ where: { sessionId } })) >= GAME_SCENE_LIMITS.perRoom;

async function saveScene(sessionId: number, scene: { name: string; folder: string; mapImageKey: string }, world: Parameters<typeof createSceneWorld>[2]): Promise<GameSessionResult<{ id: number }>> {
  try {
    const saved = await prisma.$transaction(async (tx) => {
      await lockSessionScenes(tx, sessionId);
      const repeated = await findSceneByImage(sessionId, scene.mapImageKey, tx);
      if (repeated) return succeed(repeated);
      if (await isRoomFull(sessionId, tx)) return fail("scene_limit");
      const created = await tx.gameScene.create({ data: { sessionId, ...scene }, select: { id: true } });
      await createSceneWorld(tx, created.id, world);
      return succeed(created);
    });
    if (!saved.ok) await dropUnusedImage(sessionId, scene.mapImageKey);
    else await signalGameSession(sessionId, "session");
    return saved;
  } catch (error) {
    await dropUnusedImage(sessionId, scene.mapImageKey);
    throw error;
  }
}

async function findFlatScene(sessionId: number, userId: number, sceneId: number): Promise<GameSessionResult<FlatSceneRow>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  if (!canBuildWorlds(userId)) return fail("no_worlds");
  const scene = await prisma.gameScene.findFirst({ where: { id: sceneId, sessionId, world: null }, select: FLAT_SCENE });
  if (!scene) return fail("bad_scene");
  return scene.mapImageKey === null ? fail("no_map") : succeed({ ...scene, mapImageKey: scene.mapImageKey });
}

function readFlatScene(row: FlatSceneRow): FlatScene {
  return {
    walls: buildSceneWallViews(row.walls, true),
    terrain: readStoredTerrain(row.terrain),
    lights: buildSceneLightViews(row.lights, true),
    grid: parseSceneGrid({ columns: row.gridColumns, offsetX: row.gridOffsetX, offsetY: row.gridOffsetY, isVisible: row.isGridVisible, opacity: row.gridOpacity, scale: { distance: row.cellDistance, unit: row.distanceUnit } }),
    lighting: parseSceneLighting(row.lighting) ?? "off",
    hasFog: parseSceneFog(row.fog) !== null,
    weather: row.weather,
    heroes: row.heroTokenPositions.map(({ tokenX, tokenY }) => ({ x: tokenX, y: tokenY })),
    objects: row.objects.map(readFlatObject),
    creatures: row.mapCreatures.flatMap(({ tokenX, tokenY }) => (tokenX === null || tokenY === null ? [] : [{ x: tokenX, y: tokenY }])),
    drawings: row._count.drawings,
    floors: readSceneFloors(row.floors).length,
  };
}

/// У бібліотечної картинки пропорція своя: та, що збережена зі сценою, буває приблизною.
function readFlatObject({ x, y, appearance, ...object }: FlatSceneRow["objects"][number]): FlatObject {
  const art = findLibraryArt(object.imageKey);
  return { ...object, at: { x, y }, aspect: art?.aspect ?? object.aspect, appearance: parseObjectAppearance(appearance) ?? undefined, art };
}

const buildWorldName = (name: string) => `${name.slice(0, GAME_SCENE_LIMITS.name - NAME_SUFFIX.length).trimEnd()}${NAME_SUFFIX}`;

const findSceneByImage = (sessionId: number, mapImageKey: string, db: Prisma.TransactionClient = prisma) =>
  db.gameScene.findFirst({ where: { sessionId, mapImageKey }, select: { id: true, world: { select: { settings: true } } } });

const hasUnderlay = ({ world }: { world: { settings: Prisma.JsonValue } | null }) => (world?.settings as Partial<WorldSettings> | undefined)?.underlay !== undefined;

async function copyImage(from: string, to: string): Promise<"copied" | "missing" | "failed"> {
  try {
    await copyMediaObject(buildMediaObjectKey(from, "full"), buildMediaObjectKey(to, "full"));
    return (await hasMediaObject(buildMediaObjectKey(to, "full"))) ? "copied" : "missing";
  } catch (error) {
    console.warn("Мапу для 3D-сцени не скопійовано", to, error);
    return "failed";
  }
}

/// Паралельний повтор того самого запиту міг уже створити сцену з цією картинкою.
async function dropUnusedImage(sessionId: number, key: string): Promise<void> {
  if (!(await findSceneByImage(sessionId, key))) await removeSceneMapImage(sessionId, key);
}
