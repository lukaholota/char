import { promisify } from "node:util";
import { gzip } from "node:zlib";
import { NextResponse } from "next/server";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { WorldBusyError } from "@/server/db/game-world-busy";
import { findMemberRequest, NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { isWorldEntryOpen } from "@/server/game-sessions/world-access";

type WorldRequest = { userId: number; sessionId: number; sceneId: number; isGm: boolean; isArchived: boolean };

/// Гравець звертається лише до сцени, яку зараз бачить; майстер — до будь-якої своєї.
export async function findWorldRequest({ id, sceneId: rawSceneId }: { id: string; sceneId: string }): Promise<WorldRequest | NextResponse> {
  const member = await findMemberRequest(id);
  if (member instanceof NextResponse) return member;
  if (!isWorldEntryOpen()) return respondWithError(404, "worlds_closed");
  const sceneId = parseRowNumber(rawSceneId);
  if (sceneId === null) return respondWithError(404, "bad_scene");
  if (!member.isGm && member.viewedSceneId !== sceneId) return respondWithError(404, "bad_scene");
  return { userId: member.userId, sessionId: member.sessionId, sceneId, isGm: member.isGm, isArchived: member.isArchived };
}

const compress = promisify(gzip);
const COMPRESS_FROM_BYTES = 1024;

function acceptsGzip(request: Request): boolean {
  const gzipOffer = (request.headers.get("accept-encoding") ?? "").split(",").find((offer) => /^\s*gzip\s*(;|$)/i.test(offer));
  return gzipOffer !== undefined && !/;\s*q=0(\.0*)?\s*$/i.test(gzipOffer);
}

/// Next стискає лише сторінки, а відповідь на хід у людній сцені важить десятки кілобайтів.
async function buildWorldResponse(json: string, request: Request): Promise<NextResponse> {
  const headers = { ...NO_STORE_HEADERS, "Content-Type": "application/json", Vary: "Accept-Encoding" };
  if (Buffer.byteLength(json) <= COMPRESS_FROM_BYTES || !acceptsGzip(request)) return new NextResponse(json, { headers });
  return new NextResponse(new Uint8Array(await compress(json)), { headers: { ...headers, "Content-Encoding": "gzip" } });
}

/// 503 каже клієнтові повторити той самий запит, а не показувати поломку; порожньо — цієї сцени глядачеві вже не показують.
export async function respondWithWorldReply(reply: Promise<unknown>, request: Request): Promise<NextResponse> {
  try {
    const body = await reply;
    return body === null ? respondWithError(404, "bad_scene") : await buildWorldResponse(JSON.stringify(body), request);
  } catch (error) {
    if (error instanceof WorldBusyError) return respondWithError(503, "busy");
    throw error;
  }
}

export type BodyRefusal = "too_large" | "too_slow" | "no_room";
type BodyLimits = { bytes: number; totalMs: number; idleMs: number; /** false — у спільній памʼяті для цих байтів немає місця */ holdBytes?(count: number): boolean };
const JSON_TIME = { totalMs: 60_000, idleMs: 15_000 };

/// Тіло читаємо частинами й кидаємо, щойно воно перевищило межу: Content-Length можна не надіслати або збрехати. Хто шле по байту чи замовк, той не тримає сервер.
export async function readBoundedBody(request: Request, { bytes, totalMs, idleMs, holdBytes }: BodyLimits): Promise<Uint8Array | BodyRefusal> {
  if (Number(request.headers.get("content-length") ?? 0) > bytes) return "too_large";
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  const endsAt = Date.now() + totalMs;
  let size = 0;
  const refuse = (refusal: BodyRefusal) => {
    void reader.cancel().catch(() => undefined);
    return refusal;
  };
  for (;;) {
    const part = await waitFor(reader.read(), Math.min(idleMs, endsAt - Date.now()));
    if (part === "too_slow") return refuse(part);
    if (part.done) return Buffer.concat(chunks, size);
    size += part.value.byteLength;
    if (size > bytes) return refuse("too_large");
    if (holdBytes && !holdBytes(part.value.byteLength)) return refuse("no_room");
    chunks.push(part.value);
  }
}

async function waitFor<Value>(work: Promise<Value>, ms: number): Promise<Value | "too_slow"> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([work, new Promise<"too_slow">((resolve) => (timer = setTimeout(resolve, Math.max(ms, 0), "too_slow")))]);
  } finally {
    clearTimeout(timer);
  }
}

export async function readBoundedJson(request: Request, limitBytes: number): Promise<unknown | NextResponse> {
  const body = await readBoundedBody(request, { bytes: limitBytes, ...JSON_TIME });
  if (typeof body === "string") return respondWithError(body === "too_slow" ? 408 : 413, body);
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}
