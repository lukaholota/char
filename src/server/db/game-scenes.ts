import { Prisma } from "@prisma/client";
import { MAP_LIBRARY } from "@/lib/refs/map-library-catalog";
import { prisma } from "@/lib/prisma";
import { buildLibraryGrid, GRID_OPACITY_RANGE, type SceneGrid } from "@/rules/game-grid";
import type { TokenLight } from "@/rules/game-lighting";
import { clampTokenPosition, type TokenPosition } from "@/rules/game-map";
import type { MapTokenMoves } from "@/rules/map-group";
import type { TokenTransform } from "@/rules/token-transform";
import type { SceneLayout } from "@/rules/uvtt-import";
import { toWallColumns } from "@/server/db/game-scene-walls";
import { startCombat } from "@/server/db/game-combat";
import { insertDemoCast, planSceneDemoCast } from "@/server/db/game-world-demo";
import { createSceneWorld } from "@/server/db/game-worlds";
import { canBuildWorlds } from "@/server/game-sessions/world-access";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { GAME_SCENE_LIMITS, findLibraryMap, findViewedSceneId, isRoomUploadedMapKey, parseSceneFolder, parseSceneName, type SceneMapSource } from "@/rules/game-scenes";
import { findActiveGmSession, findMembership, findRoomHero, IN_ACTIVE_PARTY, signalGameSession, type GameSessionFailure, type GameSessionResult } from "@/server/db/game-sessions";
import { MAX_MAP_UPLOAD_BYTES } from "@/lib/media-upload-limits";
import { buildDetailedMapWebp } from "@/server/media/image-processing";
import { deleteStoredImage, storeScreenshotImage } from "@/server/media/image-upload";

type Transaction = Prisma.TransactionClient;

/// Картинка 3D-сцени лежить на землі світу, токенів на ній немає.
export const HAS_FLAT_MAP = { mapImageKey: { not: null }, world: null } satisfies Prisma.GameSceneWhereInput;

const fail = (error: GameSessionFailure) => ({ ok: false as const, error });
const succeed = <T,>(value: T) => ({ ok: true as const, value });

/// layout — стіни, двері, світло й сітка з файлу Universal VTT; без картинки їх нема до чого прикласти.
export async function createGameScene(sessionId: number, userId: number, rawName: unknown, source: SceneMapSource, layout: SceneLayout | null = null, rawFolder: unknown = ""): Promise<GameSessionResult<{ id: number }>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const name = parseSceneName(rawName);
  if (!name) return fail("bad_scene_name");
  if (layout && source.kind !== "upload") return fail("bad_image");
  if (source.kind === "world" && !canBuildWorlds(userId)) return fail("no_worlds");
  const resolvedMap = await resolveSceneMap(sessionId, source);
  if (!resolvedMap.ok) return resolvedMap;
  const world = source.kind === "world" ? buildWorldFromTemplate(source.template) : null;
  const cast = source.kind === "world" && source.isPopulated && world ? planSceneDemoCast(source.template, world) : [];
  let fighterIds: number[] = [];
  const created = await prisma.$transaction(async (tx) => {
    await lockSessionScenes(tx, sessionId);
    const sceneCount = await tx.gameScene.count({ where: { sessionId } });
    if (sceneCount >= GAME_SCENE_LIMITS.perRoom) return fail("scene_limit");
    const mapData = buildSceneMapData({ ...resolvedMap.value, grid: layout?.grid ?? resolvedMap.value.grid });
    const scene = await tx.gameScene.create({ data: { sessionId, name, folder: parseSceneFolder(rawFolder), ...mapData, lighting: layout?.lighting }, select: { id: true } });
    if (layout) await createSceneLayout(tx, scene.id, layout);
    if (world) {
      const worldId = await createSceneWorld(tx, scene.id, world);
      fighterIds = await insertDemoCast(tx, { sessionId, sceneId: scene.id, worldId }, cast);
    }
    await tx.gameSessionMember.update({ where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } }, data: { openSceneId: scene.id } });
    if (sceneCount === 0) await tx.gameSession.update({ where: { id: sessionId }, data: { activeSceneId: scene.id } });
    return succeed({ id: scene.id });
  });
  if (!created.ok) await removeSceneMapImage(sessionId, resolvedMap.value.key);
  else await signalGameSession(sessionId, "session");
  /// Бій, що вже йде в кімнаті, лишається як є: тоді нова сцена просто без бою.
  if (created.ok && source.kind === "world" && source.isFighting && fighterIds.length) await startCombat(sessionId, userId, { persIds: [], creatureIds: fighterIds });
  return created;
}

export async function renameGameScene(sessionId: number, userId: number, sceneId: number, rawName: unknown, rawFolder: unknown): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const name = parseSceneName(rawName);
  if (!name) return fail("bad_scene_name");
  const renamed = await prisma.gameScene.updateMany({ where: { id: sceneId, sessionId }, data: { name, folder: parseSceneFolder(rawFolder) } });
  if (!renamed.count) return fail("bad_scene");
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

/// Нова мапа міняє геометрію: істоти лишаються в сцені, але сходять з мапи, токени героїв цієї сцени скидаються.
export async function replaceGameSceneMap(sessionId: number, userId: number, sceneId: number, source: SceneMapSource): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  if (source.kind === "none" || source.kind === "world") return fail("bad_image");
  const resolvedMap = await resolveSceneMap(sessionId, source);
  if (!resolvedMap.ok) return resolvedMap;
  const replaced = await prisma.$transaction(async (tx) => {
    const locked = await lockSessionScenes(tx, sessionId);
    const scene = await tx.gameScene.findFirst({ where: { id: sceneId, sessionId }, select: { mapImageKey: true, world: { select: { id: true } } } });
    if (!scene) return fail("bad_scene");
    if (scene.world) return fail("bad_image");
    if (locked.combatSceneId === sceneId) return fail("scene_in_combat");
    await tx.gameScene.update({ where: { id: sceneId }, data: { ...buildSceneMapData(resolvedMap.value), lighting: "off", terrain: Prisma.DbNull, terrainRevision: { increment: 1 } } });
    await tx.gameSceneArea.deleteMany({ where: { sceneId } });
    await tx.gameSceneObject.deleteMany({ where: { sceneId } });
    await tx.gameSceneWall.deleteMany({ where: { sceneId } });
    await tx.gameSceneLight.deleteMany({ where: { sceneId } });
    await tx.gameMapCreature.updateMany({ where: { gameSceneId: sceneId }, data: { tokenX: null, tokenY: null } });
    await tx.gameSceneHeroToken.deleteMany({ where: { sceneId } });
    return succeed({ previousKey: scene.mapImageKey });
  });
  if (!replaced.ok) {
    await removeSceneMapImage(sessionId, resolvedMap.value.key);
    return replaced;
  }
  if (replaced.value.previousKey !== resolvedMap.value.key) await removeSceneMapImage(sessionId, replaced.value.previousKey);
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

export async function openGameScene(sessionId: number, userId: number, sceneId: number): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  if (!(await isSceneInRoom(sessionId, sceneId))) return fail("bad_scene");
  await prisma.gameSessionMember.update({ where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } }, data: { openSceneId: sceneId } });
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

/// «Показати гравцям» збирає на сцену всіх, навіть тих, чиїх героїв раніше поставили на іншу. Бій лишається там, де почався.
export async function activateGameScene(sessionId: number, userId: number, sceneId: number): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const activated = await prisma.$transaction(async (tx) => {
    const locked = await lockSessionScenes(tx, sessionId);
    if (!(await isSceneInRoom(sessionId, sceneId, tx))) return fail("bad_scene");
    await gatherPlayersOnScene(tx, sessionId, sceneId, locked);
    await tx.gameSessionMember.update({ where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } }, data: { openSceneId: sceneId } });
    return succeed(null);
  });
  if (activated.ok) await signalGameSession(sessionId, "session");
  return activated;
}

export async function deleteGameScene(sessionId: number, userId: number, sceneId: number): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const deleted = await prisma.$transaction(async (tx) => {
    const locked = await lockSessionScenes(tx, sessionId);
    const scene = await tx.gameScene.findFirst({ where: { id: sceneId, sessionId }, select: { mapImageKey: true } });
    if (!scene) return fail("bad_scene");
    if (locked.activeSceneId === sceneId) return fail("scene_active");
    if (locked.combatSceneId === sceneId) return fail("scene_in_combat");
    await tx.gameScene.delete({ where: { id: sceneId } });
    return succeed({ mapImageKey: scene.mapImageKey });
  });
  if (!deleted.ok) return deleted;
  await removeSceneMapImage(sessionId, deleted.value.mapImageKey);
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

/// Смолоскип у руці: світло героя ставить його гравець або майстер.
export async function setHeroTokenLight(sessionId: number, userId: number, sceneId: number, heroId: number, light: TokenLight): Promise<GameSessionResult<null>> {
  const access = await checkHeroTokenAccess(sessionId, userId, sceneId, heroId);
  if (!access.ok) return access;
  const changed = await prisma.gameSceneHeroToken.updateMany({ where: { sceneId, memberId: heroId }, data: { lightBrightFeet: light.brightFeet, lightDimFeet: light.dimFeet } });
  if (!changed.count) return fail("no_map");
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

export async function setHeroTokenElevation(sessionId: number, userId: number, sceneId: number, heroId: number, elevationFeet: number): Promise<GameSessionResult<null>> {
  const access = await checkHeroTokenAccess(sessionId, userId, sceneId, heroId);
  if (!access.ok) return access;
  const changed = await prisma.gameSceneHeroToken.updateMany({ where: { sceneId, memberId: heroId }, data: { elevationFeet } });
  if (!changed.count) return fail("no_map");
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

/// null повертає темний зір з листа героя; перебити його може лише майстер.
export async function setHeroDarkvision(sessionId: number, userId: number, sceneId: number, heroId: number, darkvisionFeet: number | null): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const changed = await prisma.gameSceneHeroToken.updateMany({ where: { sceneId, memberId: heroId, scene: { sessionId } }, data: { darkvisionFeet } });
  if (!changed.count) return fail("no_map");
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

/// Своїх героїв рухає гравець, будь-якого — майстер; position null повертає токен у ряд під мапою.
/// sceneId — сцена, на якій тягнули: рух, що запізнився після перемикання сцени, не ляже на нову.
/// floor undefined — токен лишається на своєму поверсі.
export async function moveGameToken(sessionId: number, userId: number, sceneId: number | null, heroId: number, position: TokenPosition | null, floor?: number | null): Promise<GameSessionResult<null>> {
  const access = await checkHeroTokenAccess(sessionId, userId, sceneId, heroId);
  if (!access.ok) return access;
  const placedSceneId = access.value.sceneId;
  if (position === null) {
    await prisma.gameSceneHeroToken.deleteMany({ where: { sceneId: placedSceneId, memberId: heroId } });
  } else {
    const at = access.value.isGm ? position : clampTokenPosition(position);
    const data = { tokenX: at.x, tokenY: at.y, floor };
    await prisma.gameSceneHeroToken.upsert({ where: { sceneId_memberId: { sceneId: placedSceneId, memberId: heroId } }, create: { sceneId: placedSceneId, memberId: heroId, ...data }, update: data });
  }
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

/// Поворот і масштаб живуть у рядку токена: героя, якого ще не поставили на мапу, крутити нічого.
export async function transformHeroToken(sessionId: number, userId: number, sceneId: number, heroId: number, transform: TokenTransform): Promise<GameSessionResult<null>> {
  const access = await checkHeroTokenAccess(sessionId, userId, sceneId, heroId);
  if (!access.ok) return access;
  const changed = await prisma.gameSceneHeroToken.updateMany({ where: { sceneId, memberId: heroId }, data: { tokenRotation: transform.rotation, tokenScalePercent: transform.scale } });
  if (!changed.count) return fail("no_map");
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

/// Групу, виділену рамкою, майстер рухає одним записом і одним сигналом кімнаті.
export async function moveMapTokens(sessionId: number, userId: number, sceneId: number, moves: MapTokenMoves): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  if (findViewedSceneId({ activeSceneId: gm.value.gameSession.activeSceneId, openSceneId: gm.value.openSceneId }) !== sceneId) return fail("scene_changed");
  const heroIds = moves.heroes.map((move) => move.id);
  const creatureIds = moves.creatures.map((move) => move.id);
  const [scene, heroCount, creatureCount] = await Promise.all([
    prisma.gameScene.count({ where: { id: sceneId, sessionId, ...HAS_FLAT_MAP } }),
    prisma.gameSessionMember.count({ where: { id: { in: heroIds }, gameSessionId: sessionId, persId: { not: null } } }),
    prisma.gameMapCreature.count({ where: { id: { in: creatureIds }, gameSessionId: sessionId, gameSceneId: sceneId } }),
  ]);
  if (!scene || heroCount !== heroIds.length) return fail("no_map");
  if (creatureCount !== creatureIds.length) return fail("creature_gone");
  await prisma.$transaction([
    ...moves.heroes.map(({ id, at }) =>
      at === null
        ? prisma.gameSceneHeroToken.deleteMany({ where: { sceneId, memberId: id } })
        : prisma.gameSceneHeroToken.upsert({ where: { sceneId_memberId: { sceneId, memberId: id } }, create: { sceneId, memberId: id, tokenX: at.x, tokenY: at.y }, update: { tokenX: at.x, tokenY: at.y } }),
    ),
    ...moves.creatures.map(({ id, at }) => prisma.gameMapCreature.updateMany({ where: { id, gameSessionId: sessionId }, data: { tokenX: at.x, tokenY: at.y } })),
  ]);
  await signalGameSession(sessionId, "session");
  return succeed(null);
}

type PlacedHero = { id: number; at: TokenPosition };

/// «Розмістити»: герої стають на сцену, яку майстер зараз бачить, і їхні гравці переходять туди разом з ними.
/// Підготовлені майстром сцени свої токени зберігають — знімаємо лише з тих, які бачить хтось із гравців.
export async function placeHeroesOnScene(sessionId: number, userId: number, sceneId: number, placed: PlacedHero[], floor: number | null): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  if (findViewedSceneId({ activeSceneId: gm.value.gameSession.activeSceneId, openSceneId: gm.value.openSceneId }) !== sceneId) return fail("scene_changed");
  const heroIds = placed.map((hero) => hero.id);
  const result = await prisma.$transaction(async (tx) => {
    const locked = await lockSessionScenes(tx, sessionId);
    const [scene, heroes, owners] = await Promise.all([
      tx.gameScene.count({ where: { id: sceneId, sessionId, ...HAS_FLAT_MAP } }),
      tx.gameSessionMember.findMany({ where: { id: { in: heroIds }, gameSessionId: sessionId, persId: { not: null } }, select: { id: true, userId: true } }),
      tx.gameSessionMember.findMany({ where: { gameSessionId: sessionId, heroSlot: 0, role: { not: "GM" }, persId: { not: null }, ...IN_ACTIVE_PARTY }, select: { userId: true, openSceneId: true } }),
    ]);
    if (!scene || heroes.length !== heroIds.length) return fail("no_map");
    const seenSceneIds = [locked.activeSceneId, ...owners.map((owner) => owner.openSceneId)].flatMap((id) => (id === null || id === sceneId ? [] : [id]));
    await moveHeroTokensToScene(tx, sceneId, placed, floor, seenSceneIds);
    const movedUserIds = heroes.map((hero) => hero.userId);
    const isEveryoneHere = owners.every((owner) => movedUserIds.includes(owner.userId) || findViewedSceneId({ activeSceneId: locked.activeSceneId, openSceneId: owner.openSceneId }) === sceneId);
    if (isEveryoneHere) await gatherPlayersOnScene(tx, sessionId, sceneId, locked);
    else await tx.gameSessionMember.updateMany({ where: { gameSessionId: sessionId, heroSlot: 0, role: { not: "GM" }, userId: { in: movedUserIds } }, data: { openSceneId: sceneId === locked.activeSceneId ? null : sceneId } });
    return succeed(null);
  });
  if (result.ok) await signalGameSession(sessionId, "session");
  return result;
}

/// Розмір, поворот, смолоскип і поправка зору переходять разом із токеном.
async function moveHeroTokensToScene(tx: Transaction, sceneId: number, placed: PlacedHero[], floor: number | null, leftSceneIds: number[]): Promise<void> {
  const leftTokens = { memberId: { in: placed.map((hero) => hero.id) }, sceneId: { in: leftSceneIds } };
  const previous = await tx.gameSceneHeroToken.findMany({ where: leftTokens });
  for (const { id, at } of placed) {
    const position = { tokenX: at.x, tokenY: at.y, floor };
    const left = previous.find((token) => token.memberId === id);
    await tx.gameSceneHeroToken.upsert({ where: { sceneId_memberId: { sceneId, memberId: id } }, create: { ...left, sceneId, memberId: id, ...position }, update: position });
  }
  await tx.gameSceneHeroToken.deleteMany({ where: leftTokens });
}

async function gatherPlayersOnScene(tx: Transaction, sessionId: number, sceneId: number, locked: LockedScenes): Promise<void> {
  await tx.gameSession.update({ where: { id: sessionId }, data: { activeSceneId: sceneId, combatSceneId: locked.combatSceneId } });
  await tx.gameSessionMember.updateMany({ where: { gameSessionId: sessionId, role: { not: "GM" } }, data: { openSceneId: null } });
}

/// Своїх героїв рухає гравець, будь-якого — майстер; лише на сцені, яку він зараз бачить і де є мапа.
async function checkHeroTokenAccess(sessionId: number, userId: number, sceneId: number | null, heroId: number): Promise<GameSessionResult<{ sceneId: number; isGm: boolean }>> {
  const [membership, hero] = await Promise.all([findMembership(sessionId, userId), findRoomHero(sessionId, heroId)]);
  if (!membership) return fail("not_found");
  if (membership.gameSession.archivedAt) return fail("archived");
  if (hero && hero.userId !== userId && membership.role !== "GM") return fail("forbidden");
  const viewedSceneId = findViewedSceneId({ activeSceneId: membership.gameSession.activeSceneId, openSceneId: membership.openSceneId });
  if (viewedSceneId === null) return fail("no_map");
  if (sceneId !== viewedSceneId) return fail("scene_changed");
  const scene = await prisma.gameScene.findFirst({ where: { id: sceneId, sessionId, ...HAS_FLAT_MAP }, select: { id: true } });
  if (!scene || !hero || hero.persId === null) return fail("no_map");
  return succeed({ sceneId: scene.id, isGm: membership.role === "GM" });
}

type LockedScenes = { activeSceneId: number | null; combatSceneId: number | null };

export async function lockSessionScenes(tx: Transaction, sessionId: number): Promise<LockedScenes> {
  const [row] = await tx.$queryRaw<{ active_scene_id: number | null; combat_scene_id: number | null }[]>`
    SELECT active_scene_id, CASE WHEN combat_round IS NOT NULL THEN COALESCE(combat_scene_id, active_scene_id) END AS combat_scene_id FROM game_session WHERE game_session_id = ${sessionId} FOR UPDATE`;
  return { activeSceneId: row?.active_scene_id ?? null, combatSceneId: row?.combat_scene_id ?? null };
}

async function isSceneInRoom(sessionId: number, sceneId: number, client: Transaction | typeof prisma = prisma): Promise<boolean> {
  return (await client.gameScene.count({ where: { id: sceneId, sessionId } })) > 0;
}

type ResolvedSceneMap = { key: string | null; grid: SceneGrid | null };

/// Нова картинка робить стару сітку, туман і області недійсними; бібліотечна мапа приносить свою сітку.
async function createSceneLayout(tx: Transaction, sceneId: number, layout: SceneLayout) {
  await tx.gameSceneWall.createMany({ data: layout.walls.map((line) => ({ sceneId, ...toWallColumns(line) })) });
  await tx.gameSceneLight.createMany({ data: layout.lights.map((light) => ({ sceneId, x: light.at.x, y: light.at.y, brightFeet: light.brightFeet, dimFeet: light.dimFeet })) });
}

function buildSceneMapData(map: ResolvedSceneMap) {
  return {
    mapImageKey: map.key,
    gridColumns: map.grid?.columns ?? null,
    gridOffsetX: map.grid?.offsetX ?? 0,
    gridOffsetY: map.grid?.offsetY ?? 0,
    isGridVisible: map.grid?.isVisible ?? true,
    gridOpacity: map.grid?.opacity ?? GRID_OPACITY_RANGE.initial,
    cellDistance: map.grid?.scale?.distance ?? null,
    distanceUnit: map.grid?.scale?.unit ?? null,
    fog: Prisma.DbNull,
  };
}

async function resolveSceneMap(sessionId: number, source: SceneMapSource): Promise<GameSessionResult<ResolvedSceneMap>> {
  if (source.kind === "none" || source.kind === "world") return succeed({ key: null, grid: null });
  if (source.kind === "library") {
    const entry = findLibraryMap(source.slug, MAP_LIBRARY);
    return entry ? succeed({ key: entry.key, grid: buildLibraryGrid(entry.grid) }) : fail("bad_image");
  }
  try {
    const stored = source.isDetailed
      ? await storeScreenshotImage(source.file, `games/${sessionId}/map`, buildDetailedMapWebp, MAX_MAP_UPLOAD_BYTES)
      : await storeScreenshotImage(source.file, `games/${sessionId}/map`);
    if ("error" in stored) {
      console.warn("Мапу сцени не збережено", sessionId, stored.error);
      return fail("bad_image");
    }
    return succeed({ key: stored.key, grid: null });
  } catch (error) {
    console.warn("Мапу сцени не збережено", sessionId, error);
    return fail("bad_image");
  }
}

export async function removeSceneMapImage(sessionId: number, key: string | null): Promise<void> {
  if (key && isRoomUploadedMapKey(sessionId, key)) await deleteStoredImage(key);
}
