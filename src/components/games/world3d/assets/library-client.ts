import type { AssetDetails } from "@/rules/world3d/assets/asset-details";
import type { ClipActs } from "@/rules/world3d/assets/clip-acts";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import type { AssetPurpose } from "@/rules/world3d/assets/limits";
import type { CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import type { WorldNode } from "@/rules/world3d/nodes";
import type { LookRaces } from "@/rules/world3d/workshop/pick-race";
import type { CharacterLook, LookChange } from "@/server/db/character-appearance";
import type { Prefab, PrefabSummary } from "@/server/db/game-world-prefabs";
import type { CampaignAsset } from "@/server/db/world-asset-access";
import type { AssetLibrary, UploadedAsset } from "@/server/db/world-assets";
import { sendModel, type UploadWatch } from "./send-model";
import type { WorldRef } from "../../world-client";

const REQUEST_LIMIT_MS = 30_000;
const OFFLINE = "Немає звʼязку із сервером. Перевірте інтернет і спробуйте ще раз.";
const REASONS: Record<string, string> = {
  unauthorized: "Вхід завершився. Увійдіть знову.", not_member: "Ви вже не учасник цієї кімнати.", archived: "Кампанію в архіві: змінювати її не можна.", worlds_closed: "3D-світ для вас ще не відкрито.",
  conflict: "Це щойно змінено в іншій вкладці. Оновіть сторінку й повторіть.", bad_asset: "Цієї моделі вже немає або вона не підходить.", bad_weapon: "Цієї зброї в персонажа вже немає.",
  no_draft: "Немає незбережених змін вигляду.", bad_creature: "Цієї істоти вже немає у світі сцени.", own_picture: "Істота має вашу картинку: її показують замість моделі. Приберіть картинку й повторіть.", bad_clip: "Такого руху в моделі немає. Оновіть сторінку й оберіть зі списку.", forbidden: "Це може змінити лише майстер.",
  bad_character: "Персонажа не знайдено.", too_large: "Забагато даних в одному збереженні.",
};

/// message показують людині як є; error — код для коду.
export class LibraryRefusal extends Error {
  constructor(readonly status: number, readonly error: string, message: string) {
    super(message);
  }
}

async function request<Reply>(path: string, init: RequestInit = {}): Promise<Reply> {
  const limit = AbortSignal.timeout(REQUEST_LIMIT_MS);
  const response = await fetch(path, { cache: "no-store", ...init, signal: init.signal ? AbortSignal.any([init.signal, limit]) : limit }).catch((error: unknown) => {
    if (init.signal?.aborted) throw error;
    throw new LibraryRefusal(0, "offline", OFFLINE);
  });
  const reply: unknown = await response.json().catch(() => null);
  if (response.ok && reply !== null) return reply as Reply;
  throw explainRefusal(response.status, reply);
}
function explainRefusal(status: number, reply: unknown): LibraryRefusal {
  const { error = "failed", message, reason } = (reply ?? {}) as { error?: string; message?: string; reason?: string };
  return new LibraryRefusal(status, error, message ?? reason ?? REASONS[error] ?? "Не вдалося виконати дію. Спробуйте ще раз.");
}
const send = <Reply>(method: "POST" | "PUT" | "PATCH", path: string, body: object) => request<Reply>(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const remove = (path: string) => request<{ ok: true }>(path, { method: "DELETE" });

export type ModelUpload = { purpose: AssetPurpose; fit: AssetFit; details: AssetDetails; thumbnail: Blob | null };

function buildModelForm(bytes: Uint8Array | null, { purpose, fit, details, thumbnail }: ModelUpload): FormData {
  const form = new FormData();
  const fields = { purpose, fit: JSON.stringify(fit), name: details.name, author: details.author, sourceUrl: details.sourceUrl ?? "", license: details.license, rightsConfirmed: "yes" };
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  if (bytes) form.set("file", new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "model/gltf-binary" }), "model.glb");
  if (thumbnail) form.set("thumbnail", thumbnail, "thumb");
  return form;
}

async function upload(path: string, bytes: Uint8Array | null, model: ModelUpload, watch: UploadWatch = {}): Promise<UploadedAsset> {
  const { status, body } = await sendModel(path, buildModelForm(bytes, model), watch);
  if (status === 200) return body as UploadedAsset;
  throw status === 0 ? new LibraryRefusal(0, "offline", OFFLINE) : explainRefusal(status, body);
}

export const readLibrary = () => request<AssetLibrary>("/api/world-assets");
/// Викликати лише після того, як людина підтвердила права на модель. Повтор після обриву не створює двійника; після скасування перечитайте бібліотеку.
export const uploadModel = (bytes: Uint8Array, model: ModelUpload, watch?: UploadWatch) => upload("/api/world-assets", bytes, model, watch);
/// bytes null — той самий файл з новими розміром і поворотом.
export const uploadModelVersion = (assetId: number, bytes: Uint8Array | null, model: ModelUpload, watch?: UploadWatch) => upload(`/api/world-assets/${assetId}`, bytes, model, watch);
/// Вихідний файл дістає лише власник, коли вирівнює модель наново.
export async function readModelSource(assetId: number, signal: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(`/api/world-assets/${assetId}/source`, { cache: "no-store", signal }).catch(() => null);
  if (response?.ok) return new Uint8Array(await response.arrayBuffer());
  throw response?.status === 404 ? new LibraryRefusal(404, "no_source", "Вихідного файла цієї моделі вже немає. Замініть його новим.") : new LibraryRefusal(0, "offline", OFFLINE);
}
export const changeModelDetails = (assetId: number, details: AssetDetails) => send<{ ok: true }>("PATCH", `/api/world-assets/${assetId}`, { ...details, sourceUrl: details.sourceUrl ?? "" });
export const removeModel = (assetId: number) => remove(`/api/world-assets/${assetId}`);

/// Який рух файла грати: лише для моделей зі звітом rig "file"; назви — з report.clips.
export const changeModelActs = (assetId: number, acts: ClipActs) => send<{ ok: true }>("PUT", `/api/world-assets/${assetId}/acts`, acts);

export const readCampaignModels = async (sessionId: number) => (await request<{ assets: CampaignAsset[] }>(`/api/game-sessions/${sessionId}/world-assets`)).assets;
export const allowModel = (sessionId: number, assetId: number) => send<{ ok: true }>("PUT", `/api/game-sessions/${sessionId}/world-assets/${assetId}`, {});
export const forbidModel = (sessionId: number, assetId: number) => remove(`/api/game-sessions/${sessionId}/world-assets/${assetId}`);

/// Лише майстер. null повертає істоті стандартну модель.
export const changeCreatureModel = ({ sessionId, sceneId }: WorldRef, creatureId: number, assetId: number | null) => send<{ ok: true }>("PUT", `/api/game-sessions/${sessionId}/scenes/${sceneId}/world/creatures/${creatureId}/model`, { assetId });
/// Лише майстер. null повертає вигляд із бестіарію; відмова несе пояснення, яка частина не підходить.
export const changeCreatureLook = ({ sessionId, sceneId }: WorldRef, creatureId: number, recipe: CreatureRecipe | null) => send<{ ok: true }>("PUT", `/api/game-sessions/${sessionId}/scenes/${sceneId}/world/creatures/${creatureId}/look`, { recipe });

export const readCharacterLook = (persId: number) => request<CharacterLook & { races: LookRaces }>(`/api/characters/${persId}/world-look`);
export const changeLook = (persId: number, change: LookChange) => send<CharacterLook>("PUT", `/api/characters/${persId}/world-look`, change);

export const readPrefabs = async () => (await request<{ prefabs: PrefabSummary[] }>("/api/world-prefabs")).prefabs;
export const readPrefab = (id: number) => request<Prefab>(`/api/world-prefabs/${id}`);
export const createPrefab = (name: string, nodes: readonly WorldNode[]) => send<PrefabSummary>("POST", "/api/world-prefabs", { name, nodes });
/// nodes не передано — лише нова назва.
export const changePrefab = (id: number, revision: number, name: string, nodes?: readonly WorldNode[]) => send<PrefabSummary>("PUT", `/api/world-prefabs/${id}`, { revision, name, nodes });
export const removePrefab = (id: number) => remove(`/api/world-prefabs/${id}`);
