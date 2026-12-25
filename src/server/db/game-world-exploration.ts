import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { mergeExplored, parseExplored, type Explored, type ExplorationReply, type ExplorationSave, type ExplorationView } from "@/rules/world3d/sight/exploration";
import { loadPublishedWorld, showWorld, toJson, type WorldRow } from "@/server/db/game-world-documents";
import { findSceneWorld } from "@/server/db/game-worlds";

type Reader = { userId: number; isGm: boolean };
type StoredExploration = { publishedRevision: number; revision: number; seen: Prisma.JsonValue };
const STORED_SELECT = { publishedRevision: true, revision: true, seen: true } as const;
const SAVE_ATTEMPTS = 4;

/// Памʼять одна на людину, хоч скільки в неї героїв: її тримає головний рядок учасника.
const findMainMember = (sessionId: number, userId: number) =>
  prisma.gameSessionMember.findUnique({ where: { gameSessionId_userId_heroSlot: { gameSessionId: sessionId, userId, heroSlot: 0 } }, select: { id: true, role: true, gameSession: { select: { archivedAt: true } } } });

/// Гравець читає лише своє; майстер — памʼять героя, у чиї очі ввійшов.
export async function findWorldExploration(sessionId: number, sceneId: number, reader: Reader, heroId: number | null): Promise<ExplorationView | null> {
  const ownerId = heroId === null ? reader.userId : await findHeroUserId(sessionId, reader, heroId);
  const [world, member] = await Promise.all([findSceneWorld(sessionId, sceneId), ownerId === null ? null : findMainMember(sessionId, ownerId)]);
  if (!world || !member) return null;
  const stored = await findStored(world.id, member.id);
  return { seen: stored && (await readFreshSeen(world, stored)) };
}

async function findHeroUserId(sessionId: number, reader: Reader, heroId: number): Promise<number | null> {
  const hero = await prisma.gameSessionMember.findFirst({ where: { id: heroId, gameSessionId: sessionId }, select: { userId: true } });
  return hero && (reader.isGm || hero.userId === reader.userId) ? hero.userId : null;
}

/// Біти зливаються на сервері, тож дві вкладки одна одну не затирають, хоч би хто записав останнім.
export async function saveWorldExploration(sessionId: number, sceneId: number, userId: number, save: ExplorationSave): Promise<ExplorationReply> {
  const [world, member] = await Promise.all([findSceneWorld(sessionId, sceneId), findMainMember(sessionId, userId)]);
  if (!world || member?.role !== "PLAYER") return { ok: false, reason: "forbidden" };
  if (member.gameSession.archivedAt) return { ok: false, reason: "archived" };
  if (showWorld(world, await loadPublishedWorld(world), false).geometryKey !== save.geometry) return { ok: false, reason: "stale" };
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const stored = await findStored(world.id, member.id);
    const seen = mergeExplored(stored && (await readFreshSeen(world, stored)), save.seen);
    if (await tryWriteExploration(world, member.id, stored, seen)) return { ok: true, seen: seen.bits === save.seen.bits ? null : seen };
  }
  return { ok: false, reason: "stale" };
}

const findStored = (worldId: number, memberId: number): Promise<StoredExploration | null> =>
  prisma.gameWorldExploration.findUnique({ where: { worldId_memberId: { worldId, memberId } }, select: STORED_SELECT });

/// false — хтось записав раніше: перечитати й злити знову.
async function tryWriteExploration({ id: worldId, publishedRevision }: WorldRow, memberId: number, stored: StoredExploration | null, seen: Explored): Promise<boolean> {
  const data = { publishedRevision, seen: toJson(seen) };
  if (!stored) return (await prisma.gameWorldExploration.createMany({ data: { ...data, worldId, memberId }, skipDuplicates: true })).count > 0;
  const { revision } = stored;
  if (stored.publishedRevision === publishedRevision && isDeepStrictEqual(stored.seen, seen)) return true;
  return (await prisma.gameWorldExploration.updateMany({ where: { worldId, memberId, revision }, data: { ...data, revision: revision + 1, updatedAt: new Date() } })).count > 0;
}

/// Нова публікація забуває розвідане — крім випадку, коли гравець змін не бачить: інакше сама втрата памʼяті видала б, що майстер змінив щось таємне.
async function readFreshSeen(world: WorldRow, { publishedRevision, seen }: StoredExploration): Promise<Explored | null> {
  return publishedRevision === world.publishedRevision || (await isSameForPlayer(world, publishedRevision)) ? parseExplored(seen) : null;
}

async function isSameForPlayer(world: WorldRow, publishedRevision: number): Promise<boolean> {
  const before = { ...world, publishedRevision };
  const [document, current] = await Promise.all([loadPublishedWorld(before).catch(() => null), loadPublishedWorld(world)]);
  return document !== null && showWorld(before, document, false).geometryKey === showWorld(world, current, false).geometryKey;
}
