import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { findMapTile } from "@/lib/refs/map-tiles";
import { readStoredTerrain } from "@/lib/zod/schemas/terrainSchema";
import { applyTerrainEdit, hideTileNotes, isTerrainTooBig, listTileKeys, type SceneTerrain, type TerrainEdit, type TerrainItem } from "@/rules/map-terrain";
import { lockScene } from "@/server/db/game-scene-tools";
import { findActiveGmSession, sceneVisibleTo, signalGameSession, type GameSessionResult } from "@/server/db/game-sessions";

const fail = (error: "bad_scene" | "bad_terrain" | "terrain_limit") => ({ ok: false as const, error });

export async function findSceneTerrain(sessionId: number, userId: number, isGm: boolean, sceneId: number): Promise<SceneTerrain | null> {
  const scene = await prisma.gameScene.findFirst({ where: { id: sceneId, sessionId, ...sceneVisibleTo(sessionId, userId) }, select: { terrain: true, terrainRevision: true } });
  if (!scene) return null;
  const items = readStoredTerrain(scene.terrain);
  return { revision: scene.terrainRevision, items: isGm ? items : hideTileNotes(items) };
}

export async function editSceneTerrain(sessionId: number, userId: number, sceneId: number, edit: TerrainEdit): Promise<GameSessionResult<{ revision: number }>> {
  const gm = await findActiveGmSession(sessionId, userId);
  if (!gm.ok) return gm;
  const edited = await prisma.$transaction(async (tx) => {
    if (!(await lockScene(tx, sessionId, sceneId))) return fail("bad_scene");
    const stored = await tx.gameScene.findUniqueOrThrow({ where: { id: sceneId }, select: { terrain: true } });
    const before = readStoredTerrain(stored.terrain);
    const items = applyTerrainEdit(before, edit);
    if (isTerrainTooBig(items) && items.length >= before.length) return fail("terrain_limit");
    if (!(await areNewTilesUsable(tx, userId, before, edit))) return fail("bad_terrain");
    const { terrainRevision } = await tx.gameScene.update({
      where: { id: sceneId },
      data: { terrain: items.length ? (items as unknown as Prisma.InputJsonValue) : Prisma.DbNull, terrainRevision: { increment: 1 } },
      select: { terrainRevision: true },
    });
    return { ok: true as const, value: { revision: terrainRevision } };
  });
  if (edited.ok) await signalGameSession(sessionId, "session");
  return edited;
}

/// Своя картинка, вже покладена на сцену, лишається дозволеною й після видалення з бібліотеки: інакше не зберегти сусідню правку.
async function areNewTilesUsable(tx: Prisma.TransactionClient, userId: number, before: TerrainItem[], edit: TerrainEdit): Promise<boolean> {
  const known = new Set(listTileKeys(before));
  const unknown = listTileKeys(edit.put).filter((key) => !known.has(key) && !findMapTile(key));
  return unknown.length === 0 || (await tx.userTokenImage.count({ where: { userId, imageKey: { in: unknown } } })) === unknown.length;
}
