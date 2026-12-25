import { useEffect, useRef, useState } from "react";
import { parseAssetDetails, type AssetDetails } from "@/rules/world3d/assets/asset-details";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import type { ModelProgress } from "@/rules/world3d/assets/model-stages";
import type { LibraryAsset, UploadedAsset } from "@/server/db/world-assets";
import { LibraryRefusal, readLibrary, uploadModel, uploadModelVersion } from "../../assets/library-client";
import type { UploadWatch } from "../../assets/send-model";

export type Draft = Omit<AssetDetails, "sourceUrl"> & { sourceUrl: string };
export const draftDetails = ({ name, author, sourceUrl, license }: LibraryAsset): Draft => ({ name, author, sourceUrl: sourceUrl ?? "", license });

/// known — модель, яка дістане нову версію; bytes null — сервер бере її вихідний файл сам.
type Sending = { purpose: AssetPurpose; fit: AssetFit; details: Draft; drawThumbnail: () => Promise<Blob | null> };
export type ModelJob = Sending & ({ known: null; bytes: Uint8Array } | { known: LibraryAsset; bytes: Uint8Array | null });
export type Progress = ModelProgress & { isStopping?: boolean };
type Listeners = { onDone: (model: LibraryAsset, note: string | null) => void; /** Майстер уже закрито, а модель таки збереглася. */ onLate: (model: LibraryAsset) => void };

/// Обірваний запит сервер помічає одразу, але збереження, яке вже почалося, доводить до кінця.
/// shortcut: чекаємо сталий час, а не відповідь сервера; якщо збереження триватиме довше, модель зʼявиться в бібліотеці аж після наступного її читання. Тоді серверу потрібен номер завантаження, про який можна спитати.
const LATE_SAVE_MS = 1200;

/// Скасування й закриття майстра зупиняють і передавання, і обробку на сервері, а потім кажуть, що з цього вийшло.
export function useUpload({ onDone, onLate }: Listeners) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const sending = useRef<AbortController | null>(null);
  const isClosed = useRef(false);
  useEffect(() => {
    isClosed.current = false;
    return () => {
      isClosed.current = true;
      sending.current?.abort();
    };
  }, []);

  const settle = async ({ known }: ModelJob, before: Shelf | null) => {
    const late = before && (await findLateSave(known, before));
    if (isClosed.current) return void (late && late !== "none" && onLate(late));
    if (!late) setFailure("Завантаження скасовано, але сервер не відповів, чи встигла модель зберегтися. Перевірте список у бібліотеці.");
    else if (late === "none") setNote("Завантаження скасовано: у бібліотеці нічого не змінилося.");
    else onDone(late, explainLate(late, known, before?.get(late.assetId)));
  };

  const send = async (job: ModelJob) => {
    const parsed = parseAssetDetails(job.details);
    if (!parsed.ok) return setFailure(parsed.reason);
    const work = (sending.current = new AbortController());
    const isStopped = () => work.signal.aborted;
    setFailure(null);
    setNote(null);
    setProgress({ share: 0, label: "Готуємо мініатюру" });
    let before: Shelf | null = null;
    try {
      const [thumbnail, shelf] = await Promise.all([job.drawThumbnail(), readShelf().catch(() => null)]);
      before = shelf;
      work.signal.throwIfAborted();
      const saved = await post(job, parsed.details, thumbnail, { signal: work.signal, onProgress: (next) => isStopped() || setProgress(next) });
      const model = (await readLibrary()).assets.find((asset) => asset.assetId === saved.assetId);
      if (isStopped()) await settle(job, before);
      else if (model) onDone(model, explainRepeat(saved));
      else setFailure("Модель збережено, але бібліотека ще не відповіла. Закрийте вікно й відкрийте її зі списку.");
    } catch (error) {
      if (isStopped()) await settle(job, before);
      else setFailure(explainFailure(error));
    } finally {
      if (sending.current === work) setProgress(null);
    }
  };
  const cancel = () => {
    sending.current?.abort();
    setProgress({ share: 0, label: "Скасовуємо", isStopping: true });
  };
  return { progress, failure, note, send, cancel };
}

const post = ({ known, bytes, purpose, fit }: ModelJob, details: AssetDetails, thumbnail: Blob | null, watch: UploadWatch) =>
  known ? uploadModelVersion(known.assetId, bytes, { purpose, fit, details, thumbnail }, watch) : uploadModel(bytes, { purpose, fit, details, thumbnail }, watch);

type Shelf = ReadonlyMap<number, LibraryAsset>;
const readShelf = async (): Promise<Shelf> => new Map((await readLibrary()).assets.map((asset) => [asset.assetId, asset]));

/// Підписи завантаження міняє лише тій моделі, для якої людина обрала новий файл.
async function findLateSave(known: LibraryAsset | null, before: Shelf): Promise<LibraryAsset | "none" | null> {
  await new Promise((resolve) => setTimeout(resolve, LATE_SAVE_MS));
  const library = await readLibrary().catch(() => null);
  const isChanged = (now: LibraryAsset) => (known ? now.assetId === known.assetId && !isSameSave(now, before.get(now.assetId)) : now.version !== before.get(now.assetId)?.version);
  return library && (library.assets.find(isChanged) ?? "none");
}

const DETAIL_NAMES = { name: "назву", author: "автора", sourceUrl: "джерело", license: "умови використання" } as const;
const listChangedDetails = (now: LibraryAsset, before: LibraryAsset) => (Object.keys(DETAIL_NAMES) as (keyof typeof DETAIL_NAMES)[]).filter((field) => now[field] !== before[field]).map((field) => DETAIL_NAMES[field]);
const isSameSave = (now: LibraryAsset, before: LibraryAsset | undefined) => before !== undefined && now.version === before.version && !listChangedDetails(now, before).length;

const KEPT_DETAILS = "Назва й права лишилися, як були; змінити їх можна в меню моделі.";
const RESTORED = "Файли цієї моделі були втрачені; тепер вони знову на місці, і нової копії немає. Якщо вона вже стоїть на сцені, оновіть сторінку кімнати.";
const explainNextVersion = ({ name, version }: { name: string; version: number }) => `Цей файл уже був у вашій бібліотеці як «${name}», тож збережено його версію ${version}. ${KEPT_DETAILS}`;

function explainLate(late: LibraryAsset, known: LibraryAsset | null, before: LibraryAsset | undefined): string {
  if (!before) return "Скасувати не встигли: модель уже збережено. Якщо вона не потрібна, видаліть її в бібліотеці.";
  const changed = listChangedDetails(late, before).join(", ");
  if (before.version === late.version) return `Скасувати не встигли. У моделі вже змінено: ${changed}.`;
  if (!known) return `Скасувати не встигли. ${explainNextVersion(late)}`;
  return `Скасувати не встигли: версію ${late.version} уже збережено.${changed && ` Разом із нею змінено: ${changed}.`}`;
}

/// Двійника з того самого файла сервер не створює, тож людина має знати, чому моделі з її назвою немає.
function explainRepeat({ knownAs, version, isRepeat, isRestored }: UploadedAsset): string | null {
  if (isRestored) return `${RESTORED} ${knownAs === undefined ? "Назву й права збережено." : `У бібліотеці вона називається «${knownAs}». ${KEPT_DETAILS}`}`;
  if (knownAs === undefined) return isRepeat ? "Файл і налаштування ті самі, тож нової версії немає. Назву й права збережено." : null;
  return isRepeat ? `Цей файл уже є у вашій бібліотеці як «${knownAs}», тож другої копії немає. ${KEPT_DETAILS}` : explainNextVersion({ name: knownAs, version });
}

const explainFailure = (error: unknown): string =>
  error instanceof LibraryRefusal ? error.message : "Не вдалося завантажити модель. Спробуйте ще раз: файл і назва на місці.";
