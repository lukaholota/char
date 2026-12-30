import { readCreatureResources } from "@/rules/game-creature-resources";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { buildMediaObjectKey } from "@/lib/media-url";
import { prisma } from "@/lib/prisma";
import { GAME_SCENE_LIMITS } from "@/rules/game-scenes";
import { findCreatureLookId } from "@/rules/token-images";
import { createGameSession, findActiveGmSession, GAME_SESSION_LIMITS, signalGameSession, type GameSessionFailure, type GameSessionResult } from "@/server/db/game-sessions";
import { insertWorldCopy, relinkWorlds, WORLD_CONTENT } from "@/server/db/game-world-copy";
import { copyMediaObject } from "@/server/media/media-store";
import { deleteStoredImage } from "@/server/media/image-upload";

type Transaction = Prisma.TransactionClient;
type CopiedImages = Map<string, string>;

const fail = (error: GameSessionFailure) => ({ ok: false as const, error });
const succeed = <T,>(value: T) => ({ ok: true as const, value });

const COPY_TRANSACTION = { maxWait: 10_000, timeout: 60_000 };
const COPY_SUFFIX = " (копія)";
const IMAGES_AT_ONCE = 8;
const ROOM_IMAGE_KEY = /^games\/\d+\/([a-z]+)\/[^/]+$/;

const BY_AGE = { orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }] };
/// Усе, що лежить на сцені, крім героїв гравців. Нова таблиця сцени має зʼявитися тут, інакше копія її загубить.
const SCENE_CONTENT = { areas: BY_AGE, drawings: BY_AGE, lights: BY_AGE, objects: BY_AGE, walls: BY_AGE, mapCreatures: BY_AGE, world: WORLD_CONTENT } satisfies Prisma.GameSceneInclude;
type SceneToCopy = Prisma.GameSceneGetPayload<{ include: typeof SCENE_CONTENT }>;

export type CampaignWithScenes = { id: number; name: string; scenes: { id: number; name: string }[] };

const ownedBy = (userId: number) => ({ members: { some: { userId, role: "GM" } } });

export async function listScenesOfOtherCampaigns(sessionId: number, userId: number): Promise<GameSessionResult<CampaignWithScenes[]>> {
  const campaigns = await prisma.gameSession.findMany({
    where: { id: { not: sessionId }, scenes: { some: {} }, ...ownedBy(userId) },
    orderBy: { updatedAt: "desc" },
    select: { id: true, name: true, scenes: { ...BY_AGE, select: { id: true, name: true } } },
  });
  return succeed(campaigns);
}

export async function copySceneToCampaign(sessionId: number, userId: number, sourceSceneId: number): Promise<GameSessionResult<{ id: number }>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const source = await prisma.gameScene.findFirst({ where: { id: sourceSceneId, session: ownedBy(userId) }, include: SCENE_CONTENT });
  if (!source) return fail("bad_scene");
  const copied = await withCopiedImages([source], sessionId, (images) =>
    prisma.$transaction(async (tx) => {
      const [session] = await tx.$queryRaw<{ active_scene_id: number | null }[]>`SELECT active_scene_id FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
      if ((await tx.gameScene.count({ where: { sessionId } })) >= GAME_SCENE_LIMITS.perRoom) return fail("scene_limit");
      const id = await insertSceneCopy(tx, source, sessionId, userId, images);
      if (source.sessionId !== sessionId) await relinkWorlds(tx, new Map([[source.id, id]]));
      const looks = new Set(source.mapCreatures.map(findCreatureLookId));
      await copyTokenImages(tx, source.sessionId, sessionId, (set) => looks.has(findCreatureLookId(set)));
      await openSceneForGm(tx, sessionId, userId, id);
      if (session?.active_scene_id === null) await tx.gameSession.update({ where: { id: sessionId }, data: { activeSceneId: id } });
      return succeed({ id });
    }, COPY_TRANSACTION),
  );
  if (copied.ok) await signalGameSession(sessionId, "session");
  return copied;
}

/// Нова кампанія отримує налаштування, правила й сцени; гравці, журнал і бій лишаються в старій.
export async function copyGameSession(sessionId: number, userId: number): Promise<GameSessionResult<{ id: number; name: string }>> {
  const source = await prisma.gameSession.findFirst({
    where: { id: sessionId, ...ownedBy(userId) },
    include: {
      customSkills: true,
      customFeatures: { orderBy: { id: "asc" } },
      scenes: { ...BY_AGE, include: SCENE_CONTENT },
      /// Моделі гравців у нову кампанію без них не йдуть; поставлені на сцену переносить копія світу.
      assets: { where: { asset: { ownerUserId: userId, deletedAt: null } }, select: { assetId: true } },
    },
  });
  if (!source) return fail("not_found");
  const name = `${source.name.slice(0, GAME_SESSION_LIMITS.name - COPY_SUFFIX.length)}${COPY_SUFFIX}`;
  const created = await createGameSession(userId, name);
  if (!created.ok) return created;
  const { id } = created.value;
  const filled = await withCopiedImages(source.scenes, id, (images) =>
    prisma.$transaction(async (tx) => {
      const sceneIds = new Map<number, number>();
      for (const scene of source.scenes) sceneIds.set(scene.id, await insertSceneCopy(tx, scene, id, userId, images));
      await relinkWorlds(tx, sceneIds);
      await copyTokenImages(tx, sessionId, id);
      const activeSceneId = source.activeSceneId === null ? null : (sceneIds.get(source.activeSceneId) ?? null);
      await tx.gameSession.update({
        where: { id },
        data: {
          creatureNameMode: source.creatureNameMode,
          darkvisionLook: source.darkvisionLook,
          soundTracks: source.soundTracks ?? Prisma.DbNull,
          houseRules: source.houseRules ?? {},
          activeSceneId,
          customSkills: { create: source.customSkills.map(({ id: _id, gameSessionId: _session, createdAt: _createdAt, ...skill }) => skill) },
          customFeatures: { create: source.customFeatures.map(({ id: _id, gameSessionId: _session, createdAt: _createdAt, ...feature }) => feature) },
          assets: { createMany: { data: source.assets.map(({ assetId }) => ({ assetId, grantedByUserId: userId })), skipDuplicates: true } },
        },
      });
      return succeed({ id, name });
    }, COPY_TRANSACTION),
  ).catch(async (error: unknown) => {
    await prisma.gameSession.delete({ where: { id } });
    throw error;
  });
  if (!filled.ok) await prisma.gameSession.delete({ where: { id } });
  return filled;
}

type TokenImagesRow = Prisma.GameCreatureTokenImagesGetPayload<object>;

/// Набори токенів живуть на рівні кампанії, а не сцени; наявний у цільовій кампанії набір не перезаписується.
async function copyTokenImages(tx: Transaction, fromSessionId: number, toSessionId: number, isWanted: (set: TokenImagesRow) => boolean = () => true) {
  const sets = await tx.gameCreatureTokenImages.findMany({ where: { gameSessionId: fromSessionId } });
  await tx.gameCreatureTokenImages.createMany({ data: sets.filter(isWanted).map((set) => ({ ...set, gameSessionId: toSessionId, images: set.images ?? {} })), skipDuplicates: true });
}

async function openSceneForGm(tx: Transaction, sessionId: number, userId: number, sceneId: number) {
  await tx.gameSessionMember.update({ where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } }, data: { openSceneId: sceneId } });
}

/// Рядки копіюємо цілком, без переліку полів: нове поле сцени потрапляє в копію саме.
async function insertSceneCopy(tx: Transaction, source: SceneToCopy, sessionId: number, userId: number, images: CopiedImages): Promise<number> {
  const { id: _id, createdAt: _createdAt, areas, drawings, lights, objects, walls, mapCreatures, world, ...look } = source;
  const scene = await tx.gameScene.create({
    data: {
      ...look,
      sessionId,
      mapImageKey: look.mapImageKey && (images.get(look.mapImageKey) ?? look.mapImageKey),
      fog: look.fog ?? Prisma.DbNull,
      ambience: look.ambience ?? Prisma.DbNull,
      floors: look.floors ?? Prisma.DbNull,
      terrain: look.terrain ?? Prisma.DbNull,
    },
    select: { id: true },
  });
  const sceneId = scene.id;
  await tx.gameSceneArea.createMany({ data: areas.map((area) => ({ ...dropIdentity(area), sceneId, userId })) });
  await tx.gameSceneDrawing.createMany({ data: drawings.map((drawing) => ({ ...dropIdentity(drawing), points: drawing.points ?? [], sceneId, userId })) });
  await tx.gameSceneLight.createMany({ data: lights.map((light) => ({ ...dropIdentity(light), sceneId })) });
  await tx.gameSceneObject.createMany({
    data: objects.map((object) => ({ ...dropIdentity(object), imageKey: images.get(object.imageKey) ?? object.imageKey, appearance: object.appearance ?? Prisma.DbNull, sceneId })),
  });
  await tx.gameSceneWall.createMany({ data: walls.map((wall) => ({ ...dropIdentity(wall), points: wall.points ?? [], sceneId })) });
  const creatures = await tx.gameMapCreature.createManyAndReturn({
    data: mapCreatures.map((creature) => ({ ...dropIdentity(creature), resources: readCreatureResources(creature.resources), gameSessionId: sessionId, gameSceneId: sceneId, controllerMemberId: null })),
    select: { id: true },
  });
  if (world) await insertWorldCopy(tx, world, sceneId, new Map(mapCreatures.map((creature, index) => [creature.id, creatures[index].id])));
  return sceneId;
}

function dropIdentity<T extends { id: number; createdAt: Date }>({ id: _id, createdAt: _createdAt, ...content }: T) {
  return content;
}

/// Мапи й плани поверхів копіюємо файлами: видалена сцена забирає свої картинки й не має зачепити копію.
async function withCopiedImages<T>(scenes: SceneToCopy[], sessionId: number, insert: (images: CopiedImages) => Promise<GameSessionResult<T>>): Promise<GameSessionResult<T>> {
  const images = planImageCopies(scenes, sessionId);
  const copies = [...images];
  const removeCopies = () => Promise.allSettled(copies.map(([, key]) => deleteStoredImage(key)));
  try {
    for (let start = 0; start < copies.length; start += IMAGES_AT_ONCE) {
      await Promise.all(copies.slice(start, start + IMAGES_AT_ONCE).map(([from, to]) => copyMediaObject(buildMediaObjectKey(from, "full"), buildMediaObjectKey(to, "full"))));
    }
  } catch (error) {
    console.warn("Картинки сцени не скопійовано", sessionId, error);
    await removeCopies();
    return fail("copy_failed");
  }
  try {
    const inserted = await insert(images);
    if (!inserted.ok) await removeCopies();
    return inserted;
  } catch (error) {
    await removeCopies();
    throw error;
  }
}

function planImageCopies(scenes: SceneToCopy[], sessionId: number): CopiedImages {
  const keys = scenes.flatMap((scene) => [scene.mapImageKey ?? "", ...scene.objects.map((object) => object.imageKey)]);
  return new Map(
    keys.flatMap((key) => {
      const folder = ROOM_IMAGE_KEY.exec(key)?.[1];
      return folder ? [[key, `games/${sessionId}/${folder}/${randomUUID()}`] as const] : [];
    }),
  );
}
