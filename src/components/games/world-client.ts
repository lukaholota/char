import type { BagItem, LootOffer } from "@/rules/world3d/loot";
import type { WorldCommand, WorldReply, WorldSnapshot } from "@/rules/world3d/protocol";
import type { ExplorationReply, ExplorationSave, ExplorationView } from "@/rules/world3d/sight/exploration";

/// Легкий клієнт світу: лише запити й особисті налаштування, без жодного коду рушія.
export type WorldRef = { sessionId: number; sceneId: number };
/// У браузерах гравців уже збережено high і light: значення лишаються, змінилися лише підписи.
export type WorldProfile = "high" | "light" | "economy";
export type WorldQuality = "auto" | WorldProfile;

const RETRY_PAUSES_MS = [600, 1500];
/// Разом довше за вікно сервера (10 с), тож місце звільниться напевно.
const CROWD_PAUSES_MS = [2000, 4000, 6000];
const REQUEST_LIMIT_MS = 20_000;
const buildWorldUrl = ({ sessionId, sceneId }: WorldRef) => `/api/game-sessions/${sessionId}/scenes/${sceneId}/world`;
const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
});

export const WORLDS_CLOSED = "3D-світи зараз недоступні. Сцену збережено, а аркуші, черга й журнал працюють далі.";

export class WorldRequestError extends Error {
  constructor(readonly status: number, readonly reason?: string) {
    super(`world request failed: ${status}`);
  }
  get areWorldsClosed() {
    return this.reason === "worlds_closed";
  }
}

const readReason = async (response: Response) => ((await response.json().catch(() => null)) as { error?: string } | null)?.error;

/// Забагато читань за 10 секунд — не обрив: чекаємо мовчки, і в грі, і при вході.
export async function readWorldSnapshot(ref: WorldRef, knownGeometry: string | null, signal: AbortSignal): Promise<WorldSnapshot> {
  const query = knownGeometry ? `?geometry=${encodeURIComponent(knownGeometry)}` : "";
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(buildWorldUrl(ref) + query, { cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_LIMIT_MS)]) });
    if (response.ok) return (await response.json()) as WorldSnapshot;
    if (response.status !== 429 || attempt >= CROWD_PAUSES_MS.length) throw new WorldRequestError(response.status, await readReason(response));
    await wait(CROWD_PAUSES_MS[attempt], signal);
  }
}

/// Повторює той самий commandId: якщо відповідь загубилася, сервер віддасть уже виконану дію, а не виконає її вдруге.
export async function sendWorldCommand(ref: WorldRef, command: WorldCommand): Promise<WorldReply> {
  const body = JSON.stringify(command);
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(buildWorldUrl(ref), { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(REQUEST_LIMIT_MS) }).catch(() => null);
    if (response?.ok) return (await response.json()) as WorldReply;
    const canRetry = !response || response.status === 429 || response.status >= 500;
    if (!canRetry || attempt >= RETRY_PAUSES_MS.length) throw new WorldRequestError(response?.status ?? 0);
    await wait(RETRY_PAUSES_MS[attempt]);
  }
}

/// Памʼять розвіданого: своя, а майстрові — героя, у чиї очі він увійшов.
export async function readExploration(ref: WorldRef, heroId: number | null, signal: AbortSignal): Promise<ExplorationView> {
  const response = await fetch(`${buildWorldUrl(ref)}/exploration${heroId === null ? "" : `?hero=${heroId}`}`, { cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_LIMIT_MS)]) });
  if (!response.ok) throw new WorldRequestError(response.status);
  return (await response.json()) as ExplorationView;
}

/// Повтор безпечний: сервер лише додає побачене. Без keepalive: браузер не пускає так тіла понад 64 КіБ.
export async function saveExploration(ref: WorldRef, save: ExplorationSave): Promise<ExplorationReply> {
  const response = await fetch(`${buildWorldUrl(ref)}/exploration`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(save), signal: AbortSignal.timeout(REQUEST_LIMIT_MS) });
  if (!response.ok) throw new WorldRequestError(response.status);
  return (await response.json()) as ExplorationReply;
}

/// Спорядження свого героя: що з нього можна покласти чи передати.
export const readHeroBag = (ref: WorldRef, memberId: number, signal: AbortSignal) => readLoot<BagItem[]>(ref, `memberId=${memberId}`, signal);
/// Каталог для майстра: чарівні речі, зброя й обладунки редакцій, якими грає кімната.
export const searchLoot = (ref: WorldRef, query: string, signal: AbortSignal) => readLoot<LootOffer[]>(ref, `q=${encodeURIComponent(query)}`, signal);

async function readLoot<Found>(ref: WorldRef, query: string, signal: AbortSignal): Promise<Found> {
  const response = await fetch(`${buildWorldUrl(ref)}/loot?${query}`, { cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_LIMIT_MS)]) });
  if (!response.ok) throw new WorldRequestError(response.status);
  return (await response.json()) as Found;
}

const QUALITY_KEY = "world3d:quality";
const GPU_LOST_KEY = "world3d:gpu-lost";
const QUICK_MOVE_KEY = "world3d:quick-move";
const AUTO_ENTRY_KEY = "world3d:auto-entry";

export function readWorldQuality(): WorldQuality {
  const stored = readStored(QUALITY_KEY);
  return stored === "high" || stored === "light" || stored === "economy" ? stored : "auto";
}
export function saveWorldQuality(quality: WorldQuality) {
  writeStored(QUALITY_KEY, quality);
  writeStored(GPU_LOST_KEY, "");
}

/// «Авто» стартує з того, що пристрій напевно потягне. Safari не каже про памʼять нічого, тож там єдина чесна ознака браку — світ, який відеокарта вже закривала.
export function pickWorldProfile(quality: WorldQuality): WorldProfile {
  if (quality !== "auto") return quality;
  const isPhone = window.matchMedia("(pointer: coarse)").matches;
  const isShort = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4 || readStored(GPU_LOST_KEY) === "yes";
  if (isPhone) return isShort ? "economy" : "light";
  return isShort ? "light" : "high";
}

/// Скільки файлів і деталей узяти: «Економний» бере ті самі, що й «Збалансований».
export const pickStageQuality = (quality: WorldQuality): "high" | "light" => (pickWorldProfile(quality) === "high" ? "high" : "light");

/// У згорнутій вкладці телефон закриває відеокарту будь-кому: це не ознака слабкості.
export function rememberGpuLoss() {
  if (!document.hidden) writeStored(GPU_LOST_KEY, "yes");
}

/// Один дотик замість двох: лише поза боєм, де помилка нічого не коштує.
export const readQuickMove = () => readStored(QUICK_MOVE_KEY) === "on";
export const saveQuickMove = (isOn: boolean) => writeStored(QUICK_MOVE_KEY, isOn ? "on" : "off");

/// Сам світ відкривається лише там, де людина сама це ввімкнула, і ніколи — в режимі економії трафіку.
export const isAutoEntryChosen = () => readStored(AUTO_ENTRY_KEY) === "on";
export const canEnterAtOnce = () => isAutoEntryChosen() && !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
export const saveAutoEntry = (isOn: boolean) => writeStored(AUTO_ENTRY_KEY, isOn ? "on" : "off");

function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /// Приватний режим: вибір діє до кінця відвідування.
  }
}

export const WORLD_SHEETS = ["ground", "height", "plants"] as const;
/// Атласи замовляє вже кнопка входу, поки рушій ще їде.
export const listSheetUrls = (quality: "high" | "light") => WORLD_SHEETS.map((name) => `/world3d/environment/${quality}/${name}.webp`);
