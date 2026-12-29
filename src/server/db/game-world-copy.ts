import type { Prisma } from "@prisma/client";
import type { FlatTaken } from "@/rules/world3d/flat-scene/scene";
import type { WorldNode, WorldRuntime, WorldSettings } from "@/rules/world3d/nodes";
import { readWorldNode, readWorldNodes, readWorldRuntime, readWorldSettings, toJson } from "@/server/db/game-world-documents";
import { copyAssetGrants, isAssetNode } from "@/server/db/world-asset-access";

/// Розкладену майстром і ще не взяту здобич несе й копія: вона частина сцени. Речі, які поклали герої, — ні.
/// Герої гравців, розвідане ними, зони заклять (бойовий стан) й історія давніших публікацій лишаються в оригіналі, як і токени героїв на 2D-сцені.
export const WORLD_CONTENT = {
  include: { nodes: true, versions: { orderBy: { publishedRevision: "desc" }, take: 1 }, actors: { where: { creatureId: { not: null } } }, loot: { where: { isPlaced: true } } },
} satisfies Prisma.GameScene$worldArgs;
type WorldToCopy = Prisma.GameWorldGetPayload<typeof WORLD_CONTENT>;

export async function insertWorldCopy(tx: Prisma.TransactionClient, source: WorldToCopy, sceneId: number, creatureIds: ReadonlyMap<number, number>): Promise<void> {
  const { id: _id, createdAt: _createdAt, nodes, versions, actors, loot, settings, runtime, ...look } = source;
  const world = await tx.gameWorld.create({ data: { ...look, sceneId, settings: toJson(settings), runtime: toJson(dropTableState(readWorldRuntime(runtime))) }, select: { id: true } });
  await tx.gameWorldNode.createMany({ data: nodes.map((node) => ({ ...node, doc: toJson(node.doc), worldId: world.id })) });
  await tx.gameWorldVersion.createMany({ data: versions.map((version) => ({ ...version, settings: toJson(version.settings), nodes: toJson(version.nodes), worldId: world.id })) });
  const savedAssets = await copySaves(tx, source.id, world.id);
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
  const placed = [...documents.filter(isAssetNode).map((node) => node.assetId), ...actors.flatMap(({ assetId }) => assetId ?? []), ...savedAssets];
  await copyAssetGrants(tx, source.sceneId, sceneId, placed);
}

/// Збереження майстра — його праця, тож копія несе всі. Переписує їх сама база: дванадцять чернеток великого світу не мають проходити крізь памʼять сервера.
async function copySaves(tx: Prisma.TransactionClient, sourceId: number, worldId: number): Promise<number[]> {
  if (!(await hasSaveTable(tx))) return [];
  await tx.$executeRaw`
    INSERT INTO game_world_save (world_id, label, settings, nodes, created_by_user_id, created_at)
    SELECT ${worldId}, label, settings, nodes, created_by_user_id, created_at FROM game_world_save WHERE world_id = ${sourceId} ORDER BY save_id`;
  const assets = await tx.$queryRaw<{ id: number }[]>`
    SELECT DISTINCT (node->>'assetId')::int AS id FROM game_world_save, jsonb_array_elements(nodes) AS node WHERE world_id = ${worldId} AND node->>'kind' = 'asset'`;
  return assets.map(({ id }) => id);
}

// shortcut: база без game_world_save копіює світ без збережень; прибрати, коли SQL від 27.12 буде на проді.
async function hasSaveTable(tx: Prisma.TransactionClient): Promise<boolean> {
  const [{ exists }] = await tx.$queryRaw<{ exists: boolean }[]>`SELECT to_regclass('game_world_save') IS NOT NULL AS exists`;
  return exists;
}

/// Прохання й нерозсуджені пастки належать гравцям, яких у копії немає.
function dropTableState({ requests: _requests, traps, ...runtime }: WorldRuntime): WorldRuntime {
  return { ...runtime, ...(traps ? { traps: Object.fromEntries(Object.entries(traps).filter(([, { state }]) => state !== "waiting")) } : {}) };
}

export async function relinkWorlds(tx: Prisma.TransactionClient, sceneIds: ReadonlyMap<number, number>): Promise<void> {
  await relinkExits(tx, sceneIds);
  await relinkFlatSources(tx, sceneIds);
}

/// sceneIds — сцена оригіналу → її копія. Вихід у сцену, якої в новій кампанії немає, лишається без цілі (Р104).
async function relinkExits(tx: Prisma.TransactionClient, sceneIds: ReadonlyMap<number, number>): Promise<void> {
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
  if (!(await hasSaveTable(tx))) return;
  const saves = await tx.gameWorldSave.findMany({ where: { world, nodes: { array_contains: [{ kind: "zone", target: {} }] } }, select: { id: true } });
  for (const { id } of saves) {
    const save = await tx.gameWorldSave.findUniqueOrThrow({ where: { id }, select: { nodes: true } });
    await tx.gameWorldSave.update({ where: { id }, data: { nodes: toJson(readWorldNodes(save.nodes).map((node) => relinkExit(node, sceneIds))) }, select: { id: true } });
  }
}

const isSceneExit = (node: WorldNode) => node.kind === "zone" && node.target !== undefined && "scene" in node.target;

function relinkExit(node: WorldNode, sceneIds: ReadonlyMap<number, number>): WorldNode {
  if (node.kind !== "zone" || !node.target || !("scene" in node.target)) return node;
  const { target, ...zone } = node;
  const scene = sceneIds.get(target.scene);
  return scene === undefined ? zone : { ...zone, target: { scene } };
}

/// Звʼязок 3D із 2D переходить на копію тієї самої 2D-сцени; якщо її не копіювали, звʼязку в копії немає.
async function relinkFlatSources(tx: Prisma.TransactionClient, sceneIds: ReadonlyMap<number, number>): Promise<void> {
  const worlds = await tx.gameWorld.findMany({ where: { sceneId: { in: [...sceneIds.values()] } }, select: { id: true, settings: true } });
  for (const { id: worldId, settings } of worlds) {
    const { source } = readWorldSettings(settings);
    if (!source) continue;
    const relink = await planSourceRelink(tx, source.scene, sceneIds.get(source.scene));
    await tx.gameWorld.update({ where: { id: worldId }, data: { settings: toJson(relink(readWorldSettings(settings))) }, select: { id: true } });
    for (const version of await tx.gameWorldVersion.findMany({ where: { worldId }, select: { publishedRevision: true, settings: true } })) {
      await tx.gameWorldVersion.update({ where: { worldId_publishedRevision: { worldId, publishedRevision: version.publishedRevision } }, data: { settings: toJson(relink(readWorldSettings(version.settings))) }, select: { worldId: true } });
    }
    if (!(await hasSaveTable(tx))) continue;
    for (const { id } of await tx.gameWorldSave.findMany({ where: { worldId }, select: { id: true } })) {
      const save = await tx.gameWorldSave.findUniqueOrThrow({ where: { id }, select: { settings: true } });
      await tx.gameWorldSave.update({ where: { id }, data: { settings: toJson(relink(readWorldSettings(save.settings))) }, select: { id: true } });
    }
  }
}

/// Предмети й світло копія створює в порядку віку оригіналів, тож пара — те саме місце в списку.
async function planSourceRelink(tx: Prisma.TransactionClient, from: number, to: number | undefined): Promise<(settings: WorldSettings) => WorldSettings> {
  if (to === undefined) return ({ source: _lost, ...settings }) => settings;
  const byAge = { orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }], select: { id: true } };
  const read = (id: number) => tx.gameScene.findUniqueOrThrow({ where: { id }, select: { mapImageKey: true, objects: byAge, lights: byAge } });
  const [old, copy] = [await read(from), await read(to)];
  const pair = (prefix: string, before: readonly { id: number }[], after: readonly { id: number }[]) => before.map(({ id }, index) => [`${prefix}${id}`, `${prefix}${after[index]?.id}`] as const);
  const keys = new Map<string, string>([...pair("o", old.objects, copy.objects), ...pair("l", old.lights, copy.lights)]);
  return (settings) => {
    const { source } = settings;
    if (!source) return settings;
    const picture = source.picture === old.mapImageKey ? (copy.mapImageKey ?? "") : source.picture;
    return { ...settings, source: { ...source, scene: to, picture, taken: source.taken.map(([node, key, print, rowPrint]): FlatTaken => [node, keys.get(key) ?? key, print, rowPrint]) } };
  };
}
