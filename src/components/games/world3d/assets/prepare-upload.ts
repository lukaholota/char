import { isChunkLoadError } from "@/lib/offline/chunk-load-error";
import { PAGE_PART_LOST } from "@/lib/offline/offer-reopening";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import { inspectModel, type ModelReport } from "@/rules/world3d/assets/inspect-model";
import { AssetRefusal, type AssetPurpose } from "@/rules/world3d/assets/limits";
import { estimatePhoneLoad, type PhoneLoad } from "@/rules/world3d/assets/phone-load";
import type { MeshLook } from "./convert-mesh";
import { openModelFiles } from "./open-model-files";

export type CheckedModel = { ok: true; report: ModelReport; phone: PhoneLoad } | { ok: false; reason: string };
/// retry є, коли винен не файл: "reopen" — обірвався код, і повтор допоможе лише на сторінці, відкритій наново.
export type OpenedModel = { ok: true; bytes: Uint8Array } | { ok: false; reason: string; retry?: "again" | "reopen" };

export async function openUpload(files: readonly File[], look: MeshLook): Promise<OpenedModel> {
  try {
    return { ok: true, bytes: await openModelFiles(files, look) };
  } catch (error) {
    if (error instanceof AssetRefusal) return { ok: false, reason: error.message };
    if (isChunkLoadError(error)) return { ok: false, reason: `${PAGE_PART_LOST} Відкрийте сторінку наново й виберіть файл ще раз.`, retry: "reopen" };
    return { ok: false, reason: "Не вдалося підготувати модель. Перевірте зʼєднання й спробуйте ще раз.", retry: "again" };
  }
}

/// Ту саму перевірку повторить сервер. Після зміни розміру чи повороту викликають знову: файл уже прочитано.
export function checkUpload(bytes: Uint8Array, purpose: AssetPurpose, fit: AssetFit): CheckedModel {
  const inspected = inspectModel(bytes, purpose, fit);
  return inspected.ok ? { ok: true, report: inspected.report, phone: estimatePhoneLoad(inspected.report, purpose) } : inspected;
}
