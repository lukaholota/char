import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AssetFile, AssetVersion } from "@/rules/world3d/assets/asset-address";
import { ASSET_LICENSES } from "@/rules/world3d/assets/asset-details";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import type { AssetNode, WorldNode } from "@/rules/world3d/nodes";
import { listWorldActors } from "@/server/db/game-world-actors";
import { loadPublishedWorld, readWorldNode, readWorldNodes, showWorld } from "@/server/db/game-world-documents";
import { findActorModels } from "@/server/db/game-world-actor-models";
import { findSceneWorld, showScene, type WorldViewer } from "@/server/db/game-worlds";
import { findMembership } from "@/server/db/game-sessions";
import { readFiles, type AssetReport } from "@/server/db/world-assets";

type Transaction = Prisma.TransactionClient;
type PlacedWorld = { id: number; publishedRevision: number };
export type StoredAssetFile = { storageKey: string; bytes: number };
export type CampaignAsset = AssetVersion & { purpose: AssetPurpose; name: string; author: string; sourceUrl: string | null; license: string; report: AssetReport; hasThumbnail: boolean; isMine: boolean };
export type GrantReply = { ok: true } | { ok: false; status: 404 | 409; error: "bad_asset" | "archived" };

/// Чим може стати герой чи істота: у таких моделей три рівні деталей для живих фігур.
export const CREATURE_PURPOSES: AssetPurpose[] = ["character", "creature"];
export const isAssetNode = (node: WorldNode): node is AssetNode => node.kind === "asset";
const isSameVersion = (one: AssetVersion, other: AssetVersion) => one.assetId === other.assetId && one.version === other.version;

export async function findOwnAssetFile(userId: number, asset: AssetVersion, file: AssetFile): Promise<StoredAssetFile | null> {
  return findStoredFile({ ...asset, asset: { ownerUserId: userId, deletedAt: null } }, file);
}

/// Гравцеві — лише те, що він зараз бачить у сцені; чернетка, приховане й неіснуюче відповідають однаково.
export async function findRoomAssetFile(sessionId: number, sceneId: number, viewer: WorldViewer, asset: AssetVersion, file: AssetFile): Promise<StoredAssetFile | null> {
  const isAllowed = (await isAssetShown(sessionId, sceneId, viewer, asset)) || (viewer.isGm && (await isAssetGranted(sessionId, sceneId, asset)));
  if (isAllowed) return findStoredFile(asset, file);
  /// Щойно обрану власну модель майстер ставить раніше, ніж чернетка збережеться й дасть дозвіл.
  return viewer.isGm ? findOwnAssetFile(viewer.userId, asset, file) : null;
}

async function findStoredFile(where: Prisma.WorldAssetVersionWhereInput, file: AssetFile): Promise<StoredAssetFile | null> {
  const row = await prisma.worldAssetVersion.findFirst({ where, select: { storageKey: true, files: true } });
  const bytes = row ? readFiles(row.files)[file] : undefined;
  return row && bytes !== undefined ? { storageKey: row.storageKey, bytes } : null;
}

async function isAssetShown(sessionId: number, sceneId: number, viewer: WorldViewer, asset: AssetVersion): Promise<boolean> {
  const world = await findSceneWorld(sessionId, sceneId);
  if (!world) return false;
  const published = await loadPublishedWorld(world);
  if (showWorld(world, published, viewer.isGm).document.nodes.some((node) => isAssetNode(node) && isSameVersion(node, asset))) return true;
  const everyone = await listWorldActors(world.id);
  const models = await findActorModels(everyone);
  const wearers = [...models].filter(([, model]) => isSameVersion(model, asset)).map(([actorId]) => actorId);
  if (!wearers.length) return false;
  const { actors } = await showScene(viewer, world, published, everyone);
  return actors.some(({ id }) => wearers.includes(id));
}

/// Майстер бачить модель ще до публікації: у дозволених кампанії та у власній чернетці.
async function isAssetGranted(sessionId: number, sceneId: number, { assetId, version }: AssetVersion): Promise<boolean> {
  const [grant, node] = await Promise.all([
    prisma.gameSessionAsset.findUnique({ where: { sessionId_assetId: { sessionId, assetId } }, select: { assetId: true } }),
    prisma.gameWorldNode.findFirst({ where: { world: { sceneId, scene: { sessionId } }, AND: [{ doc: { path: ["assetId"], equals: assetId } }, { doc: { path: ["version"], equals: version } }] }, select: { nodeId: true } }),
  ]);
  return grant !== null || node !== null;
}

/// Нову модель у світ ставлять із дозволених кампанії або зі своїх — тоді дозвіл зʼявляється сам. Уже поставлену можна рухати й після відкликання.
export async function findAssetProblem(...target: Parameters<typeof findRefusedAssets>): Promise<string | null> {
  return (await findRefusedAssets(...target)).length ? "Цю модель не дозволено в кампанії або її вже видалено. Оберіть іншу в бібліотеці." : null;
}

/// Назви тут можна сказати: ці моделі вже стояли в опублікованій версії саме цього світу.
export async function findRestoreProblem(tx: Transaction, sessionId: number, userId: number, world: PlacedWorld, docs: readonly WorldNode[]): Promise<string | null> {
  const refused = await findRefusedAssets(tx, sessionId, userId, world, docs);
  if (!refused.length) return null;
  const names = await tx.worldAsset.findMany({ where: { id: { in: refused } }, orderBy: { id: "asc" }, select: { name: true } });
  return `Версію не повернуто: у ній є моделі, яких у кампанії вже не дозволено або які видалено (${names.map(({ name }) => `«${name}»`).join(", ") || "без назви"}). Попросіть власника дозволити їх знову.`;
}

async function findRefusedAssets(tx: Transaction, sessionId: number, userId: number, world: PlacedWorld, docs: readonly (WorldNode | null)[]): Promise<number[]> {
  const wanted = docs.filter((node): node is AssetNode => node !== null && isAssetNode(node));
  if (!wanted.length) return [];
  const placed = await listPlacedAssets(tx, world);
  const added = wanted.filter((node) => !placed.some((known) => isSameVersion(known, node)));
  if (!added.length) return [];
  const assetIds = [...new Set(added.map(({ assetId }) => assetId))];
  await tx.$queryRaw`SELECT 1 FROM world_asset WHERE world_asset_id = ANY(${assetIds}) FOR SHARE`;
  const allowed = await tx.worldAsset.findMany({
    where: { id: { in: assetIds }, deletedAt: null, OR: [{ grants: { some: { sessionId } } }, { ownerUserId: userId }] },
    select: { id: true, versions: { select: { version: true } } },
  });
  const isAllowed = ({ assetId, version }: AssetVersion) => allowed.some(({ id, versions }) => id === assetId && versions.some((known) => known.version === version));
  const refused = added.filter((node) => !isAllowed(node)).map(({ assetId }) => assetId);
  if (refused.length) return [...new Set(refused)];
  await tx.gameSessionAsset.createMany({ data: assetIds.map((assetId) => ({ sessionId, assetId, grantedByUserId: userId })), skipDuplicates: true });
  return [];
}

/// Чинна версія дозволеної кампанії або власної моделі: власній дозвіл додається сам.
export async function allowUsedAsset(tx: Transaction, sessionId: number, userId: number, assetId: number, purposes: AssetPurpose[]): Promise<number | null> {
  await tx.$queryRaw`SELECT 1 FROM world_asset WHERE world_asset_id = ${assetId} FOR SHARE`;
  const allowed = await tx.worldAsset.findFirst({ where: { id: assetId, deletedAt: null, purpose: { in: purposes }, OR: [{ grants: { some: { sessionId } } }, { ownerUserId: userId }] }, select: { currentVersion: true } });
  if (allowed) await tx.gameSessionAsset.createMany({ data: [{ sessionId, assetId, grantedByUserId: userId }], skipDuplicates: true });
  return allowed && allowed.currentVersion;
}

async function listPlacedAssets(tx: Transaction, { id: worldId, publishedRevision }: PlacedWorld): Promise<AssetNode[]> {
  const [drafts, version] = await Promise.all([
    tx.gameWorldNode.findMany({ where: { worldId, doc: { path: ["kind"], equals: "asset" } }, select: { doc: true } }),
    tx.gameWorldVersion.findUnique({ where: { worldId_publishedRevision: { worldId, publishedRevision } }, select: { nodes: true } }),
  ]);
  return [...drafts.map(({ doc }) => readWorldNode(doc)), ...(version ? readWorldNodes(version.nodes) : [])].filter(isAssetNode);
}

export async function listCampaignAssets(sessionId: number, userId: number, isGm: boolean): Promise<CampaignAsset[]> {
  const grants = await prisma.gameSessionAsset.findMany({
    where: { sessionId, ...(isGm ? {} : { asset: { ownerUserId: userId } }) }, orderBy: { assetId: "desc" },
    select: { asset: { include: { versions: { orderBy: { version: "desc" }, take: 1 } } } },
  });
  return grants.flatMap(({ asset: { versions: [latest], ...asset } }) => (latest ? [{
    assetId: asset.id, version: latest.version, purpose: asset.purpose as AssetPurpose, name: asset.name, author: asset.author, sourceUrl: asset.sourceUrl,
    license: Object.hasOwn(ASSET_LICENSES, asset.license) ? ASSET_LICENSES[asset.license as keyof typeof ASSET_LICENSES] : asset.license,
    report: latest.report as unknown as AssetReport, hasThumbnail: readFiles(latest.files)["thumb.webp"] !== undefined, isMine: asset.ownerUserId === userId,
  }] : []));
}

/// Ділиться моделлю лише її власник і лише з кампанією, у якій він є.
export async function grantAsset(sessionId: number, userId: number, assetId: number): Promise<GrantReply> {
  return changeGrant(sessionId, userId, assetId, true);
}

/// Забирає дозвіл власник моделі або майстер. Те, що вже стоїть у сценах, лишається: нових таких моделей поставити не можна.
export async function revokeAsset(sessionId: number, userId: number, assetId: number): Promise<GrantReply> {
  return changeGrant(sessionId, userId, assetId, false);
}

function changeGrant(sessionId: number, userId: number, assetId: number, isGranting: boolean): Promise<GrantReply> {
  return prisma.$transaction(async (tx): Promise<GrantReply> => {
    const active = await tx.$queryRaw<unknown[]>`SELECT 1 FROM game_session WHERE game_session_id = ${sessionId} AND archived_at IS NULL FOR SHARE`;
    if (!active.length) return { ok: false, status: 409, error: "archived" };
    const [asset] = await tx.$queryRaw<{ isMine: boolean }[]>`SELECT COALESCE(owner_user_id = ${userId}, false) AS "isMine" FROM world_asset WHERE world_asset_id = ${assetId} AND (${!isGranting} OR deleted_at IS NULL) FOR SHARE`;
    const member = await findMembership(sessionId, userId, tx);
    if (!member || !asset || !(asset.isMine || (!isGranting && member.role === "GM"))) return { ok: false, status: 404, error: "bad_asset" };
    if (isGranting) await tx.gameSessionAsset.createMany({ data: [{ sessionId, assetId, grantedByUserId: userId }], skipDuplicates: true });
    else await tx.gameSessionAsset.deleteMany({ where: { sessionId, assetId } });
    return { ok: true };
  });
}

/// Копія кампанії чи сцени має власні дозволи: відкликання в оригіналі її не зачепить. Видалену модель копія лише показує там, де вона вже стоїть.
export async function copyAssetGrants(tx: Transaction, fromSceneId: number, sceneId: number, placed: readonly number[]): Promise<void> {
  const assetIds = [...new Set(placed)];
  if (!assetIds.length) return;
  const [copy, grants] = await Promise.all([
    tx.gameScene.findUniqueOrThrow({ where: { id: sceneId }, select: { sessionId: true } }),
    tx.gameSessionAsset.findMany({ where: { assetId: { in: assetIds }, asset: { deletedAt: null }, session: { scenes: { some: { id: fromSceneId } } } }, select: { assetId: true, grantedByUserId: true } }),
  ]);
  await tx.gameSessionAsset.createMany({ data: grants.map((grant) => ({ ...grant, sessionId: copy.sessionId })), skipDuplicates: true });
}
