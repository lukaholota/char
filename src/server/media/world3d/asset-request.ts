import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { ASSET_FILE_TYPES, isAssetFile, type AssetFile, type AssetVersion } from "@/rules/world3d/assets/asset-address";
import { parseAssetDetails, parseAssetPurpose } from "@/rules/world3d/assets/asset-details";
import { parseAssetFit } from "@/rules/world3d/assets/fit-model";
import { ASSET_LIMITS, writeNumber } from "@/rules/world3d/assets/limits";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { findCurrentUserId } from "@/server/db/current-user";
import type { StoredAssetFile } from "@/server/db/world-asset-access";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { canImportModels, isWorldEntryOpen, isWorldPartOn } from "@/server/game-sessions/world-access";
import { readBoundedBody, type BodyRefusal } from "@/server/game-sessions/world-request";
import { findAssetStore } from "./asset-store";
import { CANCELLED, saveModel, type ModelSave } from "./save-model";
import type { ModelWatch } from "./prepare-model";
import { takeUploadSlot, type UploadSlot } from "./upload-slots";

const THUMBNAIL_BYTES = 1024 * 1024;
const FORM_BYTES = 64 * 1024;
const STAGES_TYPE = "application/x-ndjson";
const UPLOAD_TIME = { totalMs: 5 * 60_000, idleMs: 20_000 };
/// Право могли забрати, тож браузер щоразу питає; сам файл версії незмінний, і досить відповіді 304.
const FILE_HEADERS = { "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" };
const REFUSALS = { too_fast: [429, "Забагато завантажень поспіль. Спробуйте за кілька хвилин."], busy: [503, "Ще обробляємо попередню модель. Спробуйте за хвилину."] } as const;

export async function findLibraryUser(): Promise<number | NextResponse> {
  const userId = await findCurrentUserId();
  if (userId === null) return respondWithError(401, "unauthorized");
  return isWorldEntryOpen() ? userId : respondWithError(404, "worlds_closed");
}

export function parseAssetAddress({ assetId, version, file }: { assetId: string; version: string; file: string }): { asset: AssetVersion; file: AssetFile } | null {
  const [id, number] = [parseRowNumber(assetId), parseRowNumber(version)];
  return id && number && isAssetFile(file) ? { asset: { assetId: id, version: number }, file } : null;
}

const explain = (status: number, error: string, message: string) => NextResponse.json({ error, message }, { status, headers: NO_STORE_HEADERS });

/// Кличуть лише після перевірки прав: 304 теж каже, що файл доступний.
export async function respondWithAssetFile(request: NextRequest, stored: StoredAssetFile | null, file: AssetFile): Promise<NextResponse> {
  if (!stored) return respondWithError(404, "bad_asset");
  const tag = `"${createHash("sha256").update(`${stored.storageKey}/${file}`).digest("base64url")}"`;
  const headers = { ...FILE_HEADERS, ETag: tag };
  if (request.headers.get("if-none-match")?.split(",").some((known) => known.trim().replace(/^W\//, "") === tag)) return new NextResponse(null, { status: 304, headers });
  const bytes = await findAssetStore()?.get(stored.storageKey, file);
  if (!bytes) return respondWithError(404, "bad_asset");
  return new NextResponse(bytes as Uint8Array<ArrayBuffer>, { headers: { ...headers, "Content-Type": ASSET_FILE_TYPES[file], "Content-Length": String(bytes.byteLength) } });
}

/// Приймає і нову модель (assetId null), і нову версію наявної; для версії файл необовʼязковий.
export async function receiveModel(request: NextRequest, assetId: number | null): Promise<NextResponse> {
  const userId = await findLibraryUser();
  if (userId instanceof NextResponse) return userId;
  if (!isWorldPartOn("import")) return explain(503, "import_off", "Завантаження моделей тимчасово вимкнено. Уже збережені моделі працюють.");
  if (!canImportModels(userId)) return explain(403, "import_closed", "Завантажувати власні моделі поки можуть не всі. Моделі, дозволені в кампанії, вам доступні.");
  const slot = takeUploadSlot(userId);
  if ("refusal" in slot) return explain(REFUSALS[slot.refusal][0], slot.refusal, REFUSALS[slot.refusal][1]);
  const save = await readModelForm(request, slot.holdBytes, userId, assetId).catch((error: unknown) => {
    if (request.signal.aborted) return explain(CANCELLED.status, CANCELLED.error, CANCELLED.message);
    slot.release();
    throw error;
  });
  if (save instanceof NextResponse) {
    slot.release();
    return save;
  }
  const work = (watch: ModelWatch) => storeModel(save, watch).finally(slot.release);
  if (request.headers.get("accept")?.includes(STAGES_TYPE)) return streamStages(work, request.signal);
  const { status, body } = await work({ signal: request.signal });
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

type Outcome = { status: number; body: object };

async function storeModel(save: ModelSave, watch: ModelWatch): Promise<Outcome> {
  const reply = await saveModel(save, watch);
  if (!reply.ok) return { status: reply.status, body: { error: reply.error, message: reply.message } };
  return { status: 200, body: reply.asset };
}

/// Рядок на кожен крок обробки, останній — статус і тіло звичайної відповіді. Хто пішов, того модель далі не рахуємо.
function streamStages(work: (watch: ModelWatch) => Promise<Outcome>, signal: AbortSignal): NextResponse {
  const gone = new AbortController();
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (line: object) => gone.signal.aborted || controller.enqueue(encoder.encode(`${JSON.stringify(line)}\n`));
      const outcome = await work({ signal: AbortSignal.any([signal, gone.signal]), onStage: (stage) => write({ stage }) }).catch((error: unknown): Outcome => {
        console.error("Не вдалося обробити модель", error);
        return { status: 500, body: { error: "failed" } };
      });
      write(outcome);
      if (!gone.signal.aborted) controller.close();
    },
    cancel: () => gone.abort(),
  });
  return new NextResponse(stream, { headers: { "Content-Type": STAGES_TYPE, "Cache-Control": "private, no-store, no-transform", "X-Accel-Buffering": "no" } });
}

const BODY_REFUSALS: Record<BodyRefusal, [status: number, error: string, message: string]> = {
  too_large: [413, "too_large", `Файл завеликий: можна до ${writeNumber(ASSET_LIMITS.sourceBytes / 1024 / 1024)} МБ. Зменште текстури або спростіть геометрію.`],
  too_slow: [408, "too_slow", "Файл завантажується надто повільно. Перевірте звʼязок і спробуйте ще раз."],
  no_room: [503, "busy", "Зараз завантажують інші моделі. Спробуйте за хвилину."],
};

async function readModelForm(request: NextRequest, holdBytes: Extract<UploadSlot, { release(): void }>["holdBytes"], userId: number, assetId: number | null): Promise<ModelSave | NextResponse> {
  const body = await readBoundedBody(request, { bytes: ASSET_LIMITS.sourceBytes + THUMBNAIL_BYTES + FORM_BYTES, ...UPLOAD_TIME, holdBytes });
  if (typeof body === "string") return explain(...BODY_REFUSALS[body]);
  const form = await parseForm(body, request.headers.get("content-type"));
  if (!form) return explain(400, "bad_form", "Не вдалося прочитати форму. Оновіть сторінку й спробуйте ще раз.");
  const text = (name: string) => (typeof form.get(name) === "string" ? String(form.get(name)) : "");
  if (text("rightsConfirmed") !== "yes") return explain(400, "bad_form", "Підтвердьте, що маєте право використовувати цю модель");
  const described = parseAssetDetails({ name: text("name"), author: text("author"), sourceUrl: text("sourceUrl"), license: text("license") });
  if (!described.ok) return explain(400, "bad_form", described.reason);
  const [purpose, fit] = [parseAssetPurpose(text("purpose")), parseAssetFit(parseJson(text("fit")))];
  if (!purpose || !fit) return explain(400, "bad_form", "Оберіть, що це за модель, і перевірте її розмір");
  const [bytes, thumbnail] = await Promise.all([readFile(form.get("file")), readFile(form.get("thumbnail"))]);
  if (!bytes && assetId === null) return explain(400, "bad_form", "Оберіть файл моделі");
  if (thumbnail && thumbnail.byteLength > THUMBNAIL_BYTES) return explain(413, "too_large", "Мініатюра завелика. Оновіть сторінку й спробуйте ще раз.");
  return { userId, assetId, purpose, fit, details: described.details, bytes, thumbnail };
}

async function parseForm(body: Uint8Array, contentType: string | null): Promise<FormData | null> {
  try {
    return await new Response(body as Uint8Array<ArrayBuffer>, { headers: { "Content-Type": contentType ?? "" } }).formData();
  } catch {
    return null;
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const readFile = async (entry: FormDataEntryValue | null) => (entry instanceof File && entry.size > 0 ? new Uint8Array(await entry.arrayBuffer()) : null);
