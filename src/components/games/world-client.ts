import type { BagItem, LootOffer } from "@/rules/world3d/loot";
import type { WorldCommand, WorldNewcomer, WorldReply, WorldSnapshot } from "@/rules/world3d/protocol";
import type { ExplorationReply, ExplorationSave, ExplorationView } from "@/rules/world3d/sight/exploration";
import type { FloorSide, FloorView } from "@/rules/world3d/sight/floor";
import { findAllowedProfile, GPU_LOST_KEY, pickWorldProfile, QUALITY_KEY, readStored, readStoredTuning, readWorldQuality, TUNING_KEY, WORLD_PROFILES, writeStored, type WorldProfile, type WorldQuality } from "./world-profile";

export { canEnterAtOnce, canUseUltra, isAutoEntryChosen, listSheetUrls, pickSheetSet, pickWorldProfile, readWorldQuality, saveAutoEntry, SHEET_SETS, WORLD_PROFILES, WORLD_SHEETS, WORLDS_CLOSED, type SheetSet, type WorldProfile, type WorldQuality } from "./world-profile";

/// Клієнт світу без коду рушія: запити й особисті налаштування. Кнопка входу бере його лише після натискання.
export type WorldRef = { sessionId: number; sceneId: number };
/// Профіль задає всі частини разом; людина може змінити будь-яку окремо.
export const TUNED_PARTS = ["textures", "shadows", "plants", "effects", "sharpness"] as const;
export type TunedPart = (typeof TUNED_PARTS)[number];
export const FPS_LIMITS = [30, 60] as const;
export type WorldTuning = Partial<Record<TunedPart, WorldProfile>> & { fps?: (typeof FPS_LIMITS)[number] };

const RETRY_PAUSES_MS = [600, 1500];
/// Разом довше за вікно сервера (10 с), тож місце звільниться напевно.
const CROWD_PAUSES_MS = [2000, 4000, 6000];
const REQUEST_LIMIT_MS = 20_000;
const buildWorldUrl = ({ sessionId, sceneId }: WorldRef) => `/api/game-sessions/${sessionId}/scenes/${sceneId}/world`;
const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
});

export class WorldRequestError extends Error {
  constructor(readonly status: number, readonly reason?: string) {
    super(`world request failed: ${status}`);
  }
  get areWorldsClosed() {
    return this.reason === "worlds_closed";
  }
}

const readReason = async (response: Response) => ((await response.json().catch(() => null)) as { error?: string } | null)?.error;

/// Забагато читань за 10 секунд чи зайнятий стіл — не обрив: чекаємо мовчки, і в грі, і при вході.
const findReadPauses = (status: number): readonly number[] => (status === 429 ? CROWD_PAUSES_MS : status === 503 ? RETRY_PAUSES_MS : []);

export async function readWorldSnapshot(ref: WorldRef, knownGeometry: string | null, signal: AbortSignal): Promise<WorldSnapshot> {
  const query = knownGeometry ? `?geometry=${encodeURIComponent(knownGeometry)}` : "";
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(buildWorldUrl(ref) + query, { cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_LIMIT_MS)]) });
    if (response.ok) return (await response.json()) as WorldSnapshot;
    const pause = findReadPauses(response.status)[attempt];
    if (pause === undefined) throw new WorldRequestError(response.status, await readReason(response));
    await wait(pause, signal);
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

/// key — hero:12 чи creature:5: саме так сервер його й питає.
export async function readNewcomer(ref: WorldRef, key: string, signal: AbortSignal): Promise<WorldNewcomer> {
  const response = await fetch(`${buildWorldUrl(ref)}/newcomer?${key.replace(":", "=")}`, { cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_LIMIT_MS)]) });
  if (!response.ok) throw new WorldRequestError(response.status);
  return (await response.json()) as WorldNewcomer;
}

/// Повтор безпечний: сервер лише додає побачене. Без keepalive: браузер не пускає так тіла понад 64 КіБ.
export async function saveExploration(ref: WorldRef, save: ExplorationSave): Promise<ExplorationReply> {
  const response = await fetch(`${buildWorldUrl(ref)}/exploration`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(save), signal: AbortSignal.timeout(REQUEST_LIMIT_MS) });
  if (!response.ok) throw new WorldRequestError(response.status);
  return (await response.json()) as ExplorationReply;
}

/// Картинка мапи шматками: frame — розмір цілої в пікселях, at — номер шматка вздовж x і z. Де шматка немає, лежить звичайна земля.
export type FloorPicture = { frame: [number, number]; tiles: { at: [number, number]; url: string }[] };

/// Побачене своїми героями, а майстрові — героєм, у чиї очі він увійшов.
export async function readFloor(ref: WorldRef, side: FloorSide, heroId: number | null, signal: AbortSignal): Promise<FloorPicture> {
  const address = `${buildWorldUrl(ref)}/underlay`;
  const query = `?side=${side}${heroId === null ? "" : `&hero=${heroId}`}`;
  const response = await fetch(address + query, { cache: "no-store", signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_LIMIT_MS)]) });
  if (!response.ok) throw new WorldRequestError(response.status);
  const { frame, tiles } = (await response.json()) as FloorView;
  return { frame, tiles: tiles.map(({ id, hash }) => ({ at: id.split("-").map(Number) as [number, number], url: `${address}/${id}${query}&v=${hash}` })) };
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

const QUICK_MOVE_KEY = "world3d:quick-move";
const CAMERA_SHAKE_KEY = "world3d:camera-shake";
const WHOLE_BUILDINGS_KEY = "world3d:whole-buildings";

export function saveWorldQuality(quality: WorldQuality) {
  writeStored(QUALITY_KEY, quality);
  writeStored(GPU_LOST_KEY, "");
}

export function readWorldTuning(): WorldTuning {
  const stored = readStoredTuning();
  const levels = TUNED_PARTS.flatMap((part) => {
    const level = findAllowedProfile(stored[part]);
    return level ? [[part, level]] : [];
  });
  const fps = FPS_LIMITS.find((limit) => limit === stored.fps);
  return { ...Object.fromEntries(levels), ...(fps && { fps }) };
}
export const saveWorldTuning = (tuning: WorldTuning) => writeStored(TUNING_KEY, JSON.stringify(tuning));

/// Скільки файлів і деталей беруть фігури, істоти й ефекти: наборів два на чотири профілі.
export const findStageQuality = (profile: WorldProfile): "high" | "light" => (profile === "high" || profile === "ultra" ? "high" : "light");
export const pickStageQuality = (quality: WorldQuality) => findStageQuality(pickWorldProfile(quality));

/// У згорнутій вкладці телефон закриває відеокарту будь-кому: це не ознака слабкості.
export function rememberGpuLoss() {
  if (!document.hidden) writeStored(GPU_LOST_KEY, "yes");
}

/// Хто сам обрав важку графіку, інакше не дістався б до налаштувань: світ падає ще до них.
export function canLightenGraphics() {
  const tuning = readWorldTuning();
  const chosen = [pickWorldProfile(readWorldQuality()), ...TUNED_PARTS.flatMap((part) => tuning[part] ?? [])];
  const lightest = WORLD_PROFILES.indexOf(pickWorldProfile("auto"));
  return readStored(GPU_LOST_KEY) === "yes" && chosen.some((profile) => WORLD_PROFILES.indexOf(profile) > lightest);
}
/// Мітка втрати лишається, тож «Авто» стартує легшим.
export function lightenGraphics() {
  writeStored(QUALITY_KEY, "auto");
  saveWorldTuning({ fps: readWorldTuning().fps });
}

/// Один дотик замість двох: лише поза боєм, де помилка нічого не коштує. Хто вимкнув сам, у того так і лишається.
export const readQuickMove = () => readStored(QUICK_MOVE_KEY) !== "off";
export const saveQuickMove = (isOn: boolean) => writeStored(QUICK_MOVE_KEY, isOn ? "on" : "off");

/// Кому від поштовхів камери недобре, той вимикає їх, не чіпаючи решти руху.
export const readCameraShake = () => readStored(CAMERA_SHAKE_KEY) !== "off";
export const saveCameraShake = (isOn: boolean) => writeStored(CAMERA_SHAKE_KEY, isOn ? "on" : "off");

export const readWholeBuildings = () => readStored(WHOLE_BUILDINGS_KEY) === "on";
export const saveWholeBuildings = (isOn: boolean) => writeStored(WHOLE_BUILDINGS_KEY, isOn ? "on" : "off");
