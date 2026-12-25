import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { AssetFile, AssetVersion } from "@/rules/world3d/assets/asset-address";
import type { AssetDetails } from "@/rules/world3d/assets/asset-details";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import { ASSET_QUOTA, MODEL_PROCESSING, writeNumber, type AssetPurpose } from "@/rules/world3d/assets/limits";
import { carryActs, CLIP_ACTS, type ClipActs } from "@/rules/world3d/assets/clip-acts";
import { toJson } from "@/server/db/game-world-documents";
import { signalModelWearers } from "@/server/db/world-wearers";
import { canImportModels } from "@/server/game-sessions/world-access";
import type { PreparedModel } from "@/server/media/world3d/prepare-model";

type Transaction = Prisma.TransactionClient;
export type AssetReport = PreparedModel["report"] & { fit: AssetFit; processing?: number };
export type NewVersion = { sourceDigest: string; sourceBytes: number; storageKey: string; files: Partial<Record<AssetFile, number>>; report: AssetReport };
export type LibraryAsset = AssetVersion & AssetDetails & {
  purpose: AssetPurpose; report: AssetReport; hasThumbnail: boolean; storedBytes: number; createdAt: string;
  /// Кампанії, де цю модель дозволено ставити.
  campaigns: { sessionId: number; name: string }[];
};
/// knownAs — нове завантаження потрапило в наявну модель: ось її чинна назва. isRepeat — нової версії не створено. isRestored — у сховище повернулися втрачені файли.
export type UploadedAsset = AssetVersion & { knownAs?: string; isRepeat?: true; isRestored?: true };
export type AssetLibrary = { assets: LibraryAsset[]; used: { assets: number; bytes: number }; quota: typeof ASSET_QUOTA; canImport: boolean };
export type UnusedAsset = { assetId: number; storageKey: string; files: AssetFile[] };
export type SavedAsset = { ok: true; asset: UploadedAsset } | { ok: false; reason: "quota"; message: string } | { ok: false; reason: "missing" };

const RESERVED_VERSION = 0;
const VERSION_SELECT = { version: true, sourceDigest: true, sourceBytes: true, storedBytes: true, storageKey: true, files: true, report: true } as const;
export const readFiles = (files: Prisma.JsonValue) => files as NewVersion["files"];
const readReport = (report: Prisma.JsonValue) => report as unknown as AssetReport;
const sumBytes = (files: NewVersion["files"]) => Object.values(files).reduce((sum, bytes) => sum + (bytes ?? 0), 0);

export async function findAssetLibrary(userId: number): Promise<AssetLibrary> {
  const [rows, used] = await Promise.all([
    prisma.worldAsset.findMany({
      where: { ownerUserId: userId, deletedAt: null }, orderBy: { id: "desc" },
      include: { versions: { orderBy: { version: "desc" }, take: 1, select: VERSION_SELECT }, grants: { orderBy: { sessionId: "asc" }, select: { sessionId: true, session: { select: { name: true } } } } },
    }),
    measureLibrary(prisma, userId),
  ]);
  const assets = rows.flatMap(({ versions: [latest], ...asset }): LibraryAsset[] => (latest ? [{
    assetId: asset.id, version: latest.version, name: asset.name, author: asset.author, sourceUrl: asset.sourceUrl, license: asset.license as AssetDetails["license"], purpose: asset.purpose as AssetPurpose,
    report: readReport(latest.report), hasThumbnail: readFiles(latest.files)["thumb.webp"] !== undefined, storedBytes: latest.storedBytes, createdAt: asset.createdAt.toISOString(),
    campaigns: asset.grants.map(({ sessionId, session }) => ({ sessionId, name: session.name })),
  }] : []));
  return { assets, used, quota: ASSET_QUOTA, canImport: canImportModels(userId) };
}

/// Видалені, але ще потрібні сценам моделі місця не звільняють.
async function measureLibrary(client: Transaction | typeof prisma, userId: number): Promise<AssetLibrary["used"]> {
  const [assets, versions] = await Promise.all([
    client.worldAsset.count({ where: { ownerUserId: userId, deletedAt: null } }),
    client.worldAssetVersion.aggregate({ where: { asset: { ownerUserId: userId } }, _sum: { storedBytes: true, sourceBytes: true } }),
  ]);
  return { assets, bytes: (versions._sum.storedBytes ?? 0) + (versions._sum.sourceBytes ?? 0) };
}

export async function findQuotaProblem(userId: number, addedBytes: number, isNewAsset: boolean, client: Transaction | typeof prisma = prisma): Promise<string | null> {
  const used = await measureLibrary(client, userId);
  if (isNewAsset && used.assets >= ASSET_QUOTA.assets) return `У бібліотеці вже ${used.assets} моделей — це межа. Видаліть ті, що не потрібні.`;
  if (used.bytes + addedBytes > ASSET_QUOTA.bytes) return `Не вистачає місця: зайнято ${writeMegabytes(used.bytes)}, модель додасть ${writeMegabytes(addedBytes)}, а можна до ${writeMegabytes(ASSET_QUOTA.bytes)}. Видаліть непотрібні моделі.`;
  return null;
}
const writeMegabytes = (bytes: number) => `${writeNumber(Math.ceil(bytes / 1024 / 1024))} МБ`;

/// Файли пишуться до моделі, тож спершу їх називає прихований рядок: обірване завантаження не лишить у сховищі нічого безіменного.
export async function reserveFiles(userId: number, purpose: AssetPurpose, { storageKey, sourceDigest, files }: Pick<NewVersion, "storageKey" | "sourceDigest" | "files">): Promise<number> {
  const now = new Date();
  const version = { version: RESERVED_VERSION, sourceDigest, sourceBytes: 0, storedBytes: 0, storageKey, files: toJson(files), report: {} };
  const { id } = await prisma.worldAsset.create({
    data: { ownerUserId: userId, purpose, name: "", author: "", license: "own", rightsConfirmedAt: now, deletedAt: now, currentVersion: RESERVED_VERSION, versions: { create: version } },
    select: { id: true },
  });
  return id;
}

/// Той самий файл із тими самими налаштуваннями: свіжий — повтор після обриву, двійника не створюємо; старої обробки — отримає наступну версію, доки їх не забагато.
export async function findSameUpload(userId: number, assetId: number | null, purpose: AssetPurpose, sourceDigest: string, fit: AssetFit, client: Transaction | typeof prisma = prisma): Promise<{ asset: AssetVersion; name: string; isFresh: boolean } | null> {
  const versions = await client.worldAssetVersion.findMany({
    where: { sourceDigest, asset: { ownerUserId: userId, deletedAt: null, purpose, ...(assetId === null ? {} : { id: assetId }) } },
    select: { assetId: true, version: true, report: true, asset: { select: { currentVersion: true, name: true } } },
  });
  const same = versions.filter((version) => version.version === version.asset.currentVersion && isSameFit(readReport(version.report).fit, fit));
  const fresh = same.find(({ report }) => readReport(report).processing === MODEL_PROCESSING);
  const found = fresh ?? same.find(({ version }) => version < ASSET_QUOTA.versions);
  return found ? { asset: { assetId: found.assetId, version: found.version }, name: found.asset.name, isFresh: found === fresh } : null;
}
const isSameFit = (one: AssetFit, other: AssetFit) => one.tilt === other.tilt && one.yaw === other.yaw && one.heightMm === other.heightMm && one.pivot === other.pivot && one.motion === other.motion;

/// assetId null — нова модель або наступна версія тієї, що вже зроблена з цього файла: її назву й права тоді не чіпаємо. Сцени лишаються на версії, з якою їх опубліковано. Файли переходять від прихованого рядка до справжнього разом.
export async function insertAssetVersion(userId: number, assetId: number | null, purpose: AssetPurpose, details: AssetDetails, added: NewVersion, reservedId: number, signal?: AbortSignal): Promise<SavedAsset> {
  const { files, sourceBytes, report } = added;
  const storedBytes = sumBytes(files);
  return prisma.$transaction(async (tx): Promise<SavedAsset> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('world_asset'), ${userId})`;
    const same = await findSameUpload(userId, assetId, purpose, added.sourceDigest, report.fit, tx);
    const knownAs = assetId === null && same ? { knownAs: same.name } : {};
    if (same?.isFresh) {
      signal?.throwIfAborted();
      if (assetId !== null) await updateAssetRights(assetId, details, tx);
      return { ok: true, asset: { ...same.asset, ...knownAs, isRepeat: true } };
    }
    const targetId = assetId ?? same?.asset.assetId ?? null;
    const known = targetId === null ? null : await tx.worldAsset.findFirst({ where: { id: targetId, ownerUserId: userId, deletedAt: null }, select: { currentVersion: true } });
    if (targetId !== null && !known) return { ok: false, reason: "missing" };
    if (known && known.currentVersion >= ASSET_QUOTA.versions) return { ok: false, reason: "quota", message: `У моделі вже ${ASSET_QUOTA.versions} версій — це межа. Завантажте її як нову.` };
    const message = await findQuotaProblem(userId, storedBytes + sourceBytes, !known, tx);
    if (message) return { ok: false, reason: "quota", message };
    const version = (known?.currentVersion ?? 0) + 1;
    const rights = { ...details, rightsConfirmedAt: new Date() };
    signal?.throwIfAborted();
    const { id } = targetId === null
      ? await tx.worldAsset.create({ data: { ...rights, currentVersion: version, ownerUserId: userId, purpose }, select: { id: true } })
      : await tx.worldAsset.update({ where: { id: targetId }, data: { ...(assetId === null ? {} : rights), currentVersion: version }, select: { id: true } });
    const earlier = known && (await tx.worldAssetVersion.findUnique({ where: { assetId_version: { assetId: id, version: known.currentVersion } }, select: { report: true } }));
    const acts = carryActs(report, earlier && readReport(earlier.report));
    await tx.worldAsset.delete({ where: { id: reservedId }, select: { id: true } });
    await tx.worldAssetVersion.create({ data: { ...added, assetId: id, version, storedBytes, files: toJson(files), report: toJson({ ...report, acts }) } });
    if (known) await signalModelWearers(tx, id);
    return { ok: true, asset: { assetId: id, version, ...knownAs } };
  });
}

export type StoredVersion = { asset: AssetVersion; name: string; storageKey: string; files: NewVersion["files"]; fit: AssetFit };
/// Усі версії, зроблені з цього файла, разом із давнішими: поставлені на сцену фігури тримаються своєї.
export async function findVersionsOfSource(userId: number, assetId: number | null, purpose: AssetPurpose, sourceDigest: string): Promise<StoredVersion[]> {
  const versions = await prisma.worldAssetVersion.findMany({
    where: { sourceDigest, asset: { ownerUserId: userId, deletedAt: null, purpose, ...(assetId === null ? {} : { id: assetId }) } },
    orderBy: [{ assetId: "desc" }, { version: "desc" }],
    select: { assetId: true, version: true, storageKey: true, files: true, report: true, asset: { select: { name: true } } },
  });
  return versions.map(({ assetId, version, storageKey, files, report, asset }) => ({ asset: { assetId, version }, name: asset.name, storageKey, files: readFiles(files), fit: readReport(report).fit }));
}

/// false — модель тим часом видалили.
export async function updateRestoredVersion({ assetId, version }: AssetVersion, files: NewVersion["files"], report: AssetReport): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const [earlier] = await tx.$queryRaw<{ report: AssetReport }[]>`SELECT report FROM world_asset_version WHERE world_asset_id = ${assetId} AND version = ${version} FOR UPDATE`;
    if (!earlier) return false;
    await tx.worldAssetVersion.update({ where: { assetId_version: { assetId, version } }, data: { files: toJson(files), storedBytes: sumBytes(files), report: toJson({ ...report, acts: carryActs(report, earlier.report) }) } });
    return true;
  });
}

export async function findCurrentSource(userId: number, assetId: number): Promise<{ purpose: AssetPurpose; storageKey: string } | null> {
  const latest = await prisma.worldAssetVersion.findFirst({ where: { asset: { id: assetId, ownerUserId: userId, deletedAt: null } }, orderBy: { version: "desc" }, select: { storageKey: true, asset: { select: { purpose: true } } } });
  return latest && { purpose: latest.asset.purpose as AssetPurpose, storageKey: latest.storageKey };
}

/// Призначення рухів не міняє самих файлів, тож версія лишається та сама.
export function updateAssetActs(userId: number, assetId: number, acts: ClipActs): Promise<"saved" | "missing" | "bad_clip"> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('world_asset'), ${userId})`;
    const latest = await tx.worldAssetVersion.findFirst({ where: { asset: { id: assetId, ownerUserId: userId, deletedAt: null } }, orderBy: { version: "desc" }, select: { version: true, report: true } });
    if (!latest) return "missing";
    const report = readReport(latest.report);
    if (report.rig !== "file" || !CLIP_ACTS.every((act) => acts[act] === null || report.clips.some(({ name }) => name === acts[act]))) return "bad_clip";
    await tx.worldAssetVersion.update({ where: { assetId_version: { assetId, version: latest.version } }, data: { report: toJson({ ...report, acts }) } });
    await signalModelWearers(tx, assetId);
    return "saved";
  });
}

export async function updateAssetDetails(userId: number, assetId: number, details: AssetDetails): Promise<boolean> {
  return (await prisma.worldAsset.updateMany({ where: { id: assetId, ownerUserId: userId, deletedAt: null }, data: details })).count === 1;
}

/// Той самий файл для вибраної моделі приносить нові підписи й нове підтвердження прав.
export async function updateAssetRights(assetId: number, details: AssetDetails, client: Transaction | typeof prisma = prisma): Promise<void> {
  await client.worldAsset.updateMany({ where: { id: assetId, deletedAt: null }, data: { ...details, rightsConfirmedAt: new Date() } });
}

/// Модель зникає з бібліотеки й усіх кампаній одразу, а з місць, де її вже поставлено, — ні.
export function hideAsset(userId: number, assetId: number): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.worldAsset.updateMany({ where: { id: assetId, ownerUserId: userId, deletedAt: null }, data: { deletedAt: new Date() } });
    if (count) await tx.gameSessionAsset.deleteMany({ where: { assetId } });
    return count === 1;
  });
}

// shortcut: вузли світів перечитуються повністю, бо видаляють моделі зрідка; окрема таблиця посилань — коли світів стануть тисячі.
/// Видалені моделі, які вже ніде не стоять, і чужі обірвані завантаження, старші за годину. Назад у вжиток вони не повертаються, тож спершу прибирають файли, а рядок — після них.
export function findUnusedAssets(userId: number): Promise<UnusedAsset[]> {
  /// Межу рахує застосунок, як і сам created_at: now() бази розходиться з ним, коли її пояс не UTC.
  const hourAgo = new Date(Date.now() - 3_600_000);
  return prisma.$transaction(async (tx) => {
    const hidden = await tx.$queryRaw<{ id: number }[]>`SELECT world_asset_id AS id FROM world_asset
      WHERE deleted_at IS NOT NULL AND CASE WHEN current_version = ${RESERVED_VERSION} THEN created_at < ${hourAgo} ELSE owner_user_id = ${userId} END
      ORDER BY world_asset_id FOR UPDATE`;
    const free: number[] = [];
    for (const { id } of hidden) if (!(await isAssetUsed(tx, id))) free.push(id);
    if (!free.length) return [];
    const versions = await tx.worldAssetVersion.findMany({ where: { assetId: { in: free } }, select: { assetId: true, storageKey: true, files: true } });
    return versions.map(({ assetId, storageKey, files }) => ({ assetId, storageKey, files: Object.keys(readFiles(files)) as AssetFile[] }));
  });
}

export const hasAssetRow = async (assetId: number) => (await prisma.worldAsset.count({ where: { id: assetId } })) === 1;
export const deleteAssetRow = (assetId: number) => prisma.worldAsset.deleteMany({ where: { id: assetId, deletedAt: { not: null } } });

/// Особисті заготовки не рахуємо: без дозволу кампанії чи живої моделі їх усе одно не поставити.
async function isAssetUsed(tx: Transaction, assetId: number): Promise<boolean> {
  const node = JSON.stringify({ kind: "asset", assetId });
  const [found] = await tx.$queryRaw<{ used: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM character_appearance WHERE world_asset_id = ${assetId})
        OR EXISTS (SELECT 1 FROM character_weapon_look WHERE world_asset_id = ${assetId})
        OR EXISTS (SELECT 1 FROM game_world_actor WHERE world_asset_id = ${assetId})
        OR EXISTS (SELECT 1 FROM game_world_node WHERE doc @> ${node}::jsonb)
        OR EXISTS (SELECT 1 FROM game_world_version WHERE nodes @> ${`[${node}]`}::jsonb) AS used`;
  return found.used;
}
