import type { Prisma } from "@prisma/client";
import type { WorldNode, WorldRuntime } from "@/rules/world3d/nodes";
import { readWorldNode, readWorldNodes, readWorldRuntime, toJson } from "@/server/db/game-world-documents";
import { copyAssetGrants, isAssetNode } from "@/server/db/world-asset-access";

/// Розкладену майстром і ще не взяту здобич несе й копія: вона частина сцени. Речі, які поклали герої, — ні.
/// Герої гравців, розвідане ними, зони заклять (бойовий стан) й історія давніших версій лишаються в оригіналі, як і токени героїв на 2D-сцені.
export const WORLD_CONTENT = {
  include: { nodes: true, versions: { orderBy: { publishedRevision: "desc" }, take: 1 }, actors: { where: { creatureId: { not: null } } }, loot: { where: { isPlaced: true } } },
} satisfies Prisma.GameScene$worldArgs;
type WorldToCopy = Prisma.GameWorldGetPayload<typeof WORLD_CONTENT>;

export async function insertWorldCopy(tx: Prisma.TransactionClient, source: WorldToCopy, sceneId: number, creatureIds: ReadonlyMap<number, number>): Promise<void> {
  const { id: _id, createdAt: _createdAt, nodes, versions, actors, loot, settings, runtime, ...look } = source;
  const world = await tx.gameWorld.create({ data: { ...look, sceneId, settings: toJson(settings), runtime: toJson(dropTableState(readWorldRuntime(runtime))) }, select: { id: true } });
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

/// Прохання й нерозсуджені пастки належать гравцям, яких у копії немає.
function dropTableState({ requests: _requests, traps, ...runtime }: WorldRuntime): WorldRuntime {
  return { ...runtime, ...(traps ? { traps: Object.fromEntries(Object.entries(traps).filter(([, { state }]) => state !== "waiting")) } : {}) };
}

/// sceneIds — сцена оригіналу → її копія. Вихід у сцену, якої в новій кампанії немає, лишається без цілі (Р104).
export async function relinkExits(tx: Prisma.TransactionClient, sceneIds: ReadonlyMap<number, number>): Promise<void> {
  const world = { sceneId: { in: [...sceneIds.values()] } };
  const nodes = await tx.gameWorldNode.findMany({ where: { world, doc: { path: ["kind"], equals: "zone" } }, select: { worldId: true, nodeId: true, doc: true } });
  for (const { worldId, nodeId, doc } of nodes) {
    const node = readWorldNode(doc);
    if (isSceneExit(node)) await tx.gameWorldNode.update({ where: { worldId_nodeId: { worldId, nodeId } }, data: { doc: toJson(relinkExit(node, sceneIds)) }, select: { worldId: true } });
  }
  const versions = await tx.gameWorldVersion.findMany({ where: { world }, select: { worldId: true, publishedRevision: true, nodes: true } });
  for (const { worldId, publishedRevision, nodes: docs } of versions) {
    const published = readWorldNodes(docs);
    if (published.some(isSceneExit)) await tx.gameWorldVersion.update({ where: { worldId_publishedRevision: { worldId, publishedRevision } }, data: { nodes: toJson(published.map((node) => relinkExit(node, sceneIds))) }, select: { worldId: true } });
  }
}

const isSceneExit = (node: WorldNode) => node.kind === "zone" && node.target !== undefined && "scene" in node.target;

function relinkExit(node: WorldNode, sceneIds: ReadonlyMap<number, number>): WorldNode {
  if (node.kind !== "zone" || !node.target || !("scene" in node.target)) return node;
  const { target, ...zone } = node;
  const scene = sceneIds.get(target.scene);
  return scene === undefined ? zone : { ...zone, target: { scene } };
}
