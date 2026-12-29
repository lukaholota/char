import { loadModelPack, loadNearLevels, type PackedModel } from "./assets/model-pack";
import type { WorldBase, WorldExtension } from "./session/world-extension";
import type { Quality } from "./world-stage";

const FOLDERS = ["/world3d/decor", "/world3d/structures"];
type PackFile = { file: string; sha256: string };
type Manifest = { packs: Record<string, PackFile & { near: PackFile; models: Record<string, unknown> }> };
type Pack = { url: string; nearUrl: string; isLate: boolean };
/// Дрібне начиння кімнат і двору, мішки й човен: перший керований кадр на телефоні його не чекає.
const LATE_PACKS = new Set(["cargo", "hall", "wall", "yard"]);
const [FIRST_RETRY_MS, LAST_RETRY_MS] = [2000, 60_000];

/// Моделі живуть між входами: друга сцена не вантажить і не розпаковує їх знову.
const models = new Map<string, PackedModel>();
const packs = new Map<string, Pack>();
/// Пакети, що приїхали без рівня 0: його просить лише докладна картинка.
const rough = new Set<string>();
const unreadFolders = new Set(FOLDERS);
const wanted = new Set<string>();
const viewers = new Map<() => void, Quality>();
let batch: Promise<void> | null = null;
let isRefining = false;
let arrivals = 0;
let canLoadLate = false;
let retry: ReturnType<typeof setTimeout> | undefined;
let retryMs = FIRST_RETRY_MS;

/// Кого немає під рукою, того й замовляє: сцена вантажить лише те, що справді малює.
export function findPackedModel(name: string): PackedModel | null {
  const model = models.get(name);
  if (!model && !wanted.has(name) && isMaybePacked(name)) void needModels([name]);
  return model ?? null;
}

/// Чекає, доки пакети цих моделей приїдуть або не зможуть; ніколи не падає. Усе замовлене за один раз їде однією пачкою.
export function needModels(names: readonly string[]): Promise<void> {
  names.forEach((name) => { if (!models.has(name)) wanted.add(name); });
  if (!wanted.size) return batch ?? Promise.resolve();
  clearTimeout(retry);
  batch ??= Promise.resolve().then(loadWanted).then((hasNews) => {
    batch = null;
    if (hasNews) repaintAll();
    void refineModels();
    planRetry(hasNews);
  });
  return batch;
}

/// Докладний рівень нікого не затримує: до нього на екрані стоїть середній.
async function refineModels() {
  if (isRefining || !needsNear()) return;
  isRefining = true;
  const arrived = await Promise.all([...rough].map((url) => tryLoad(url, async () => { await loadNearLevels(url, models); rough.delete(url); })));
  isRefining = false;
  const hasNews = arrived.includes(true);
  if (hasNews) repaintAll();
  if (hasNews) void refineModels();
  planRetry(hasNews);
}

const needsNear = () => rough.size > 0 && [...viewers.values()].includes("high");
const repaintAll = () => {
  arrivals += 1;
  viewers.forEach((_, repaint) => repaint());
};
/// Скільки разів приїздили моделі: сцена памʼятає, з яким числом її складено.
export const countArrivals = () => arrivals;

const isMaybePacked = (name: string) => packs.has(name) || unreadFolders.size > 0;

async function loadWanted(): Promise<boolean> {
  await Promise.all([...unreadFolders].map((folder) => tryLoad(folder, () => readManifest(folder))));
  const tried = new Set<Pack>();
  let hasNews = false;
  for (let next = listWantedPacks(tried); next.length; next = listWantedPacks(tried)) {
    const arrived = await Promise.all(next.map((pack) => { tried.add(pack); return tryLoad(pack.url, () => readPack(pack)); }));
    hasNews ||= arrived.includes(true);
  }
  wanted.forEach((name) => { if (models.has(name) || !isMaybePacked(name)) wanted.delete(name); });
  return hasNews;
}

/// Пізній пакет їде окремою пачкою: інакше решта моделей чекала б на нього, щоб стати на місця.
function listWantedPacks(tried: ReadonlySet<Pack>): Pack[] {
  const missing = [...new Set([...wanted].flatMap((name) => (models.has(name) ? [] : packs.get(name) ?? [])))].filter((pack) => !tried.has(pack));
  const urgent = missing.filter(({ isLate }) => !isLate);
  return urgent.length || !canLoadLate || tried.size ? urgent : missing;
}

async function tryLoad(source: string, load: () => Promise<void>): Promise<boolean> {
  try {
    await load();
    return true;
  } catch (error) {
    console.warn(`Моделі світу не завантажилися: ${source}`, error);
    return false;
  }
}

async function readManifest(folder: string) {
  const answer = await fetch(`${folder}/manifest.json`);
  if (!answer.ok) throw new Error(`${answer.status}`);
  const findUrl = ({ file, sha256 }: PackFile) => `${folder}/${file}?v=${sha256.slice(0, 8)}`;
  for (const [set, { near, models: listed, ...far }] of Object.entries(((await answer.json()) as Manifest).packs)) {
    const pack = { url: findUrl(far), nearUrl: findUrl(near), isLate: LATE_PACKS.has(set) };
    Object.keys(listed).forEach((name) => packs.set(name, pack));
  }
  unreadFolders.delete(folder);
}

async function readPack({ url, nearUrl }: Pack) {
  (await loadModelPack(url)).forEach((model, name) => models.set(name, model));
  rough.add(nearUrl);
}

/// Звʼязок за столом блимає: поки хтось дивиться на світ, те, що не приїхало, пробуємо знову дедалі рідше.
function planRetry(hasNews: boolean) {
  if (hasNews) retryMs = FIRST_RETRY_MS;
  clearTimeout(retry);
  if (!viewers.size || !(wanted.size || needsNear())) return;
  retry = setTimeout(() => { void needModels([]); void refineModels(); }, retryMs);
  retryMs = Math.min(LAST_RETRY_MS, retryMs * 2);
}

/// Світ відкривається із замінами, а моделі стають на свої місця, щойно приїдуть.
export function openPropModels({ stage, wake, hud }: Pick<WorldBase, "stage" | "wake" | "hud">): WorldExtension {
  let hasShownFrame = false;
  const repaint = () => {
    stage.refreshModels();
    wake();
  };
  viewers.set(repaint, stage.quality);
  // Світ складено ще до сесії: пакети могли приїхати, поки ніхто не дивився.
  if (stage.seenArrivals !== arrivals) repaint();
  void needModels([]);
  void refineModels();
  return {
    /// Виклик іде перед малюванням, тож кадр фази ready видно лише на наступному.
    update() {
      if (canLoadLate) return false;
      if (hasShownFrame) {
        canLoadLate = true;
        void needModels([]);
        return false;
      }
      hasShownFrame = hud.getState().phase === "ready";
      return hasShownFrame;
    },
    dispose() {
      viewers.delete(repaint);
      if (viewers.size) return;
      clearTimeout(retry);
      canLoadLate = false;
    },
  };
}
