import type { Prisma } from "@prisma/client";
import { readWorldNode, readWorldNodes, toJson } from "@/server/db/game-world-documents";
import { copyAssetGrants, isAssetNode } from "@/server/db/world-asset-access";

/// Розкладену майстром і ще не взяту здобич несе й копія: вона частина сцени. Речі, які поклали герої, — ні.
/// Герої гравців, розвідане ними, зони заклять (бойовий стан) й історія давніших версій лишаються в оригіналі, як і токени героїв на 2D-сцені.
export const WORLD_CONTENT = {
  include: { nodes: true, versions: { orderBy: { publishedRevision: "desc" }, take: 1 }, actors: { where: { creatureId: { not: null } } }, loot: { where: { isPlaced: true } } },
} satisfies Prisma.GameScene$worldArgs;
type WorldToCopy = Prisma.GameWorldGetPayload<typeof WORLD_CONTENT>;

export async function insertWorldCopy(tx: Prisma.TransactionClient, source: WorldToCopy, sceneId: number, creatureIds: ReadonlyMap<number, number>): Promise<void> {
  const { id: _id, createdAt: _createdAt, nodes, versions, actors, loot, settings, runtime, ...look } = source;
  const world = await tx.gameWorld.create({ data: { ...look, sceneId, settings: toJson(settings), runtime: toJson(runtime) }, select: { id: true } });
  await tx.gameWorldNode.createMany({ data: nodes.map((node) => ({ ...node, doc: toJson(node.doc), worldId: world.id })) });
  await tx.gameWorldVersion.createMany({ data: versions.map((version) => ({ ...version, settings: toJson(version.settings), nodes: toJson(version.nodes), worldId: world.id })) });
  await tx.gameWorldActor.createMany({
    data: actors.flatMap(({ creatureId, xMm, yMm, zMm, supportId, facing, moveMode, assetId, assetVersion, creatureLook }) => {
      const copiedId = creatureIds.get(creatureId ?? 0);
      return copiedId ? [{ worldId: world.id, creatureId: copiedId, xMm, yMm, zMm, supportId, facing, moveMode, assetId, assetVersion, ...(creatureLook ? { creatureLook: toJson(creatureLook) } : {}) }] : [];
    }),
  });
  await tx.gameWorldLoot.createMany({
    data: loot.map(({ id: _lootId, createdAt: _placedAt, state, ...item }) => ({ ...item, worldId: world.id, allowedMemberIds: [], needsApproval: item.needsApproval || item.allowedMemberIds.length > 0, ...(state ? { state: toJson(state) } : {}) })),
  });
  const documents = [...nodes.map(({ doc }) => readWorldNode(doc)), ...versions.flatMap((version) => readWorldNodes(version.nodes))];
  const placed = [...documents.filter(isAssetNode).map((node) => node.assetId), ...actors.flatMap(({ assetId }) => assetId ?? [])];
  await copyAssetGrants(tx, source.sceneId, sceneId, placed);
}
