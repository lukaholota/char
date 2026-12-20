import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/prisma";
import type { GroupedIds } from "@/rules/map-group";
import { findActiveGmSession, signalGameSession, type GameSessionResult } from "@/server/db/game-sessions";

/// Сталу групу збирає й розбирає лише майстер; усі учасники мають бути на одній сцені цієї кімнати.
export async function setMapGroup(sessionId: number, userId: number, sceneId: number, ids: GroupedIds, isGrouped: boolean): Promise<GameSessionResult<null>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const inScene = { sceneId, scene: { sessionId } };
  const where = {
    objects: { id: { in: ids.objects }, ...inScene },
    drawings: { id: { in: ids.drawings }, ...inScene },
    creatures: { id: { in: ids.creatures }, gameSceneId: sceneId, gameSessionId: sessionId },
  };
  const found = await Promise.all([prisma.gameSceneObject.count({ where: where.objects }), prisma.gameSceneDrawing.count({ where: where.drawings }), prisma.gameMapCreature.count({ where: where.creatures })]);
  if (found.reduce((sum, count) => sum + count, 0) !== ids.objects.length + ids.drawings.length + ids.creatures.length) return { ok: false, error: "object_gone" };
  const data = { groupKey: isGrouped ? randomUUID() : null };
  await prisma.$transaction([prisma.gameSceneObject.updateMany({ where: where.objects, data }), prisma.gameSceneDrawing.updateMany({ where: where.drawings, data }), prisma.gameMapCreature.updateMany({ where: where.creatures, data })]);
  await signalGameSession(sessionId, "session");
  return { ok: true, value: null };
}
