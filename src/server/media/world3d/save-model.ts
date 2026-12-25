import { createHash, randomUUID } from "node:crypto";
import type { AssetFile } from "@/rules/world3d/assets/asset-address";
import type { AssetDetails } from "@/rules/world3d/assets/asset-details";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import { AssetRefusal, MODEL_PROCESSING, type AssetPurpose } from "@/rules/world3d/assets/limits";
import { deleteAssetRow, findCurrentSource, findQuotaProblem, findSameUpload, findUnusedAssets, findVersionsOfSource, hasAssetRow, insertAssetVersion, reserveFiles, updateAssetRights, updateRestoredVersion, type StoredVersion, type UnusedAsset, type UploadedAsset } from "@/server/db/world-assets";
import { findAssetStore, type AssetStore, type StoredFile } from "./asset-store";
import { ModelQueueFull, ModelWorkerBroken, prepareModel, type ModelWatch } from "./prepare-model";

export type ModelSave = {
  userId: number; assetId: number | null; purpose: AssetPurpose; details: AssetDetails; fit: AssetFit; thumbnail: Uint8Array | null;
  /// null — перерахувати наявний оригінал з новими налаштуваннями.
  bytes: Uint8Array | null;
};
export type ModelSaveReply = { ok: true; asset: UploadedAsset } | { ok: false; status: 404 | 409 | 422 | 499 | 503; error: "bad_asset" | "cancelled" | "quota" | "refused" | "busy" | "broken" | "no_store"; message: string };

export const CANCELLED: Extract<ModelSaveReply, { ok: false }> = { ok: false, status: 499, error: "cancelled", message: "Завантаження скасовано. Попередня версія моделі лишилася." };
const NO_SOURCE: ModelSaveReply = { ok: false, status: 404, error: "bad_asset", message: "Вихідного файла цієї моделі вже немає. Виберіть «Замінити файл» і завантажте його ще раз." };
const MISSING: ModelSaveReply = { ok: false, status: 404, error: "bad_asset", message: "Цієї моделі вже немає у вашій бібліотеці" };

/// Модель зʼявляється лише після всіх файлів; якщо щось обірвалося, прибираємо файли, і стара версія лишається.
export async function saveModel(save: ModelSave, watch: ModelWatch = {}): Promise<ModelSaveReply> {
  const store = findAssetStore();
  if (!store) return { ok: false, status: 503, error: "no_store", message: "Сховище моделей ще не підключено" };
  const { userId, assetId, fit, details, thumbnail } = save;
  await removeUnusedModels(userId);
  /// Призначення моделі не змінюється з версією: від нього залежать рівні деталізації й скелет.
  const known = assetId === null ? null : await findCurrentSource(userId, assetId);
  const purpose = known?.purpose ?? save.purpose;
  const bytes = save.bytes ?? (known && (await store.get(known.storageKey, "source.glb")));
  if (assetId !== null && !known) return MISSING;
  if (!bytes) return NO_SOURCE;
  const sourceDigest = createHash("sha256").update(bytes).digest("hex");
  try {
    const [restored] = await restoreLostFiles(store, await findVersionsOfSource(userId, assetId, purpose, sourceDigest), bytes, { purpose, thumbnail }, watch);
    if (restored && assetId === null) return { ok: true, asset: { ...restored.asset, knownAs: restored.name, isRepeat: true, isRestored: true } };
    const same = await findSameUpload(userId, assetId, purpose, sourceDigest, fit);
    if (same?.isFresh) {
      watch.signal?.throwIfAborted();
      if (assetId === null) return { ok: true, asset: { ...same.asset, knownAs: same.name, isRepeat: true } };
      await updateAssetRights(assetId, details);
      return { ok: true, asset: { ...same.asset, isRepeat: true, ...(restored ? { isRestored: true } : {}) } };
    }
    const full = await findQuotaProblem(userId, bytes.byteLength, assetId === null && !same);
    if (full) return refuseQuota(full);
    const { files, report } = await prepareModel({ bytes, thumbnail, purpose, fit }, watch);
    watch.onStage?.("save");
    const storageKey = `models/${randomUUID()}`;
    const stored: [StoredFile, Uint8Array][] = [["source.glb", bytes], ...files];
    const sizes = Object.fromEntries([...files].map(([file, content]) => [file, content.byteLength])) as Partial<Record<AssetFile, number>>;
    const reservedId = await reserveFiles(userId, purpose, { storageKey, sourceDigest, files: sizes });
    /// Прихованого рядка вже немає — отже, модель таки збережено, хоч відповідь бази й не дійшла: її файли не чіпаємо.
    const dropFiles = async () => {
      if (await hasAssetRow(reservedId)) await removeStored(store, [{ assetId: reservedId, storageKey, files: [...files.keys()] }]);
    };
    try {
      const failed = (await Promise.allSettled(stored.map(([file, content]) => store.put(storageKey, file, content)))).find((put) => put.status === "rejected");
      if (failed) throw failed.reason;
      watch.signal?.throwIfAborted();
      const saved = await insertAssetVersion(userId, assetId, purpose, details, { sourceDigest, sourceBytes: bytes.byteLength, storageKey, files: sizes, report: { ...report, fit, processing: MODEL_PROCESSING } }, reservedId, watch.signal);
      if (!saved.ok || saved.asset.isRepeat) await dropFiles();
      if (saved.ok) return saved;
      return saved.reason === "quota" ? refuseQuota(saved.message) : MISSING;
    } catch (error) {
      await dropFiles().catch(reportLeftovers);
      throw error;
    }
  } catch (error) {
    if (watch.signal?.aborted) return CANCELLED;
    if (error instanceof AssetRefusal) return { ok: false, status: 422, error: "refused", message: error.message };
    if (error instanceof ModelQueueFull) return { ok: false, status: 503, error: "busy", message: "Зараз обробляємо інші моделі. Спробуйте за хвилину." };
    if (error instanceof ModelWorkerBroken) return { ok: false, status: 503, error: "broken", message: "Обробка моделей на сервері зараз не працює. Річ не у вашому файлі — спробуйте пізніше." };
    throw error;
  }
}

/// Той самий файл повертає у сховище втрачені файли кожної версії, зробленої з нього: з її власними налаштуваннями й без нового запису.
async function restoreLostFiles(store: AssetStore, versions: readonly StoredVersion[], bytes: Uint8Array, { purpose, thumbnail }: Pick<ModelSave, "purpose" | "thumbnail">, watch: ModelWatch): Promise<StoredVersion[]> {
  const restored: StoredVersion[] = [];
  for (const version of versions) {
    const { asset, storageKey, fit } = version;
    const expected: StoredFile[] = ["source.glb", ...(Object.keys(version.files) as AssetFile[])];
    const isThere = await Promise.all(expected.map((file) => store.has(storageKey, file)));
    if (isThere.every(Boolean)) continue;
    const { files, report } = await prepareModel({ bytes, thumbnail, purpose, fit }, watch);
    watch.onStage?.("save");
    await Promise.all([store.put(storageKey, "source.glb", bytes), ...[...files].map(([file, content]) => store.put(storageKey, file, content))]);
    const kept = Object.entries(version.files).filter(([file]) => isThere[expected.indexOf(file as AssetFile)]);
    const sizes = Object.fromEntries([...kept, ...[...files].map(([file, content]) => [file, content.byteLength])]) as Partial<Record<AssetFile, number>>;
    if (await updateRestoredVersion(asset, sizes, { ...report, fit, processing: MODEL_PROCESSING })) restored.push(version);
    else await store.remove(storageKey, ["source.glb", ...files.keys()]);
  }
  return restored;
}

const refuseQuota = (message: string): ModelSaveReply => ({ ok: false, status: 409, error: "quota", message });

/// Прибирання не зупиняє ні завантаження, ні видалення: що не вдалося зараз, повторить наступне.
export async function removeUnusedModels(userId: number): Promise<void> {
  const store = findAssetStore();
  if (store) await findUnusedAssets(userId).then((unused) => removeStored(store, unused)).catch(reportLeftovers);
}

/// Рядок зникає лише після своїх файлів: поки він є, файли можна знайти й прибрати знову.
async function removeStored(store: AssetStore, unused: readonly UnusedAsset[]): Promise<void> {
  const rows = Map.groupBy(unused, ({ assetId }) => assetId);
  await Promise.all([...rows].map(async ([assetId, versions]) => {
    try {
      for (const { storageKey, files } of versions) await store.remove(storageKey, ["source.glb", ...files]);
      await deleteAssetRow(assetId);
    } catch (error) {
      reportLeftovers(error);
    }
  }));
}

const reportLeftovers = (error: unknown) => console.error("Файли моделі лишилися у сховищі", error);
