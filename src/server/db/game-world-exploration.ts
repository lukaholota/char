import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fitExplored, mergeExplored, parseExplored, type Explored, type ExplorationReply, type ExplorationSave, type ExplorationView } from "@/rules/world3d/sight/exploration";
import { packSeenFloor, readSeenFloor, type FloorPlace } from "@/rules/world3d/sight/floor";
import { loadPlayedWorld, showWorld, toJson, type WorldRow } from "@/server/db/game-world-documents";
import { findSceneWorld } from "@/server/db/game-worlds";

type Reader = { userId: number; isGm: boolean };
type StoredExploration = { publishedRevision: number; revision: number; seen: Prisma.JsonValue };
const STORED_SELECT = { publishedRevision: true, revision: true, seen: true } as const;
const SAVE_ATTEMPTS = 4;
/// Розвідане рахує браузер, побачене на картинці — сам сервер; лежать вони в одному рядку й одне одного не займають.
type StoredSeen = Partial<Explored> & { floor?: unknown };
export const pickFloor = (stored: StoredExploration | null): { floor?: unknown } => {
  const { floor } = (stored?.seen ?? {}) as StoredSeen;
  return floor ? { floor } : {};
};

/// Памʼять одна на людину, хоч скільки в неї героїв: її тримає головний рядок учасника.
export const findMainMember = (sessionId: number, userId: number) =>
  prisma.gameSessionMember.findUnique({ where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } }, select: { id: true, role: true, gameSession: { select: { archivedAt: true } } } });

/// Гравець читає лише своє; майстер — памʼять героя, у чиї очі ввійшов.
export async function findWorldExploration(sessionId: number, sceneId: number, reader: Reader, heroId: number | null): Promise<ExplorationView | null> {
  const ownerId = heroId === null ? reader.userId : await findHeroUserId(sessionId, reader, heroId);
  const [world, member] = await Promise.all([findSceneWorld(sessionId, sceneId), ownerId === null ? null : findMainMember(sessionId, ownerId)]);
  if (!world || !member) return null;
  const stored = await findStored(world.id, member.id);
  return { seen: stored && (await readFreshSeen(world, stored)) };
}

export async function findHeroUserId(sessionId: number, reader: Reader, heroId: number): Promise<number | null> {
  const hero = await prisma.gameSessionMember.findFirst({ where: { id: heroId, gameSessionId: sessionId }, select: { userId: true } });
  return hero && (reader.isGm || hero.userId === reader.userId) ? hero.userId : null;
}

/// Біти зливаються на сервері, тож дві вкладки одна одну не затирають, хоч би хто записав останнім.
export async function saveWorldExploration(sessionId: number, sceneId: number, userId: number, save: ExplorationSave): Promise<ExplorationReply> {
  const [world, member] = await Promise.all([findSceneWorld(sessionId, sceneId), findMainMember(sessionId, userId)]);
  if (!world || member?.role !== "PLAYER") return { ok: false, reason: "forbidden" };
  if (member.gameSession.archivedAt) return { ok: false, reason: "archived" };
  if (showWorld(world, await loadPlayedWorld(world), false).geometryKey !== save.geometry) return { ok: false, reason: "stale" };
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const stored = await findStored(world.id, member.id);
    const seen = mergeExplored(stored && (await readFreshSeen(world, stored)), save.seen);
    if (await tryWriteExploration(world, member.id, stored, { ...seen, ...pickFloor(stored) })) return { ok: true, seen: fitExplored(seen, save.seen)?.bits === save.seen.bits ? null : seen };
  }
  return { ok: false, reason: "stale" };
}

/// Нова публікація побаченої картинки не забуває: під тими самими клітинками лежить те саме зображення.
export async function saveSeenFloor(world: WorldRow, memberId: number, place: FloorPlace, spotted: Uint8Array): Promise<Uint8Array | null> {
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const stored = await findStored(world.id, memberId);
    const cells = readSeenFloor(pickFloor(stored).floor, place).map((isSeen, cell) => isSeen | spotted[cell]);
    if (!cells.includes(1)) return cells;
    if (await tryWriteExploration(world, memberId, stored, { ...(stored && (await readFreshSeen(world, stored))), floor: packSeenFloor(place, cells) })) return cells;
  }
  return null;
}

export const findStored = (worldId: number, memberId: number): Promise<StoredExploration | null> =>
  prisma.gameWorldExploration.findUnique({ where: { worldId_memberId: { worldId, memberId } }, select: STORED_SELECT });

/// false — хтось записав раніше: перечитати й злити знову.
async function tryWriteExploration({ id: worldId, publishedRevision }: WorldRow, memberId: number, stored: StoredExploration | null, seen: StoredSeen): Promise<boolean> {
  const data = { publishedRevision, seen: toJson(seen) };
  if (!stored) return (await prisma.gameWorldExploration.createMany({ data: { ...data, worldId, memberId }, skipDuplicates: true })).count > 0;
  const { revision } = stored;
  if (stored.publishedRevision === publishedRevision && isDeepStrictEqual(stored.seen, seen)) return true;
  return (await prisma.gameWorldExploration.updateMany({ where: { worldId, memberId, revision, publishedRevision: { lte: publishedRevision } }, data: { ...data, revision: revision + 1, updatedAt: new Date() } })).count > 0;
}

/// Нова публікація забуває розвідане — крім випадку, коли гравець змін не бачить: інакше сама втрата памʼяті видала б, що майстер змінив щось таємне.
async function readFreshSeen(world: WorldRow, { publishedRevision, seen }: StoredExploration): Promise<Explored | null> {
  return publishedRevision === world.publishedRevision || (await isSameForPlayer(world, publishedRevision)) ? parseExplored(seen) : null;
}

async function isSameForPlayer(world: WorldRow, publishedRevision: number): Promise<boolean> {
  const before = { ...world, publishedRevision };
  const [document, current] = await Promise.all([loadPlayedWorld(before).catch(() => null), loadPlayedWorld(world)]);
  return document !== null && showWorld(before, document, false).geometryKey === showWorld(world, current, false).geometryKey;
}

/// Рядки, які на цій версії ще діють: гравець міг нічого не записати після публікації, змін у якій він не бачить.
export async function listRememberedRevisions(world: WorldRow): Promise<number[]> {
  const rows = await prisma.gameWorldExploration.findMany({ where: { worldId: world.id }, distinct: ["publishedRevision"], select: { publishedRevision: true } });
  const checked = await Promise.all(rows.map(async ({ publishedRevision }) => ({ publishedRevision, isKept: publishedRevision === world.publishedRevision || (await isSameForPlayer(world, publishedRevision)) })));
  return checked.flatMap(({ publishedRevision, isKept }) => (isKept ? [publishedRevision] : []));
}

/// Барикада посеред гри — нова версія світу, але не новий світ: розвідане лишається.
export const carryExploration = (tx: Prisma.TransactionClient, worldId: number, from: readonly number[], to: number) =>
  tx.gameWorldExploration.updateMany({ where: { worldId, publishedRevision: { in: [...from] } }, data: { publishedRevision: to } });
