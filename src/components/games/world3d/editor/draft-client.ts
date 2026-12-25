import type { WorldSettings } from "@/rules/world3d/nodes";
import type { DraftEdit, DraftReply, PublishReply, WorldDraft } from "@/rules/world3d/protocol";
import { WorldRequestError, type WorldRef } from "../../world-client";

const RETRY_PAUSES_MS = [600, 1500];
const REQUEST_LIMIT_MS = 30_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/// Повтор безпечний: однаковий вміст сервер не вважає конфліктом.
async function request<Reply>({ sessionId, sceneId }: WorldRef, path: "draft" | "publish", body?: unknown): Promise<Reply> {
  const url = `/api/game-sessions/${sessionId}/scenes/${sceneId}/world/${path}`;
  const init: RequestInit = body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_LIMIT_MS) }).catch(() => null);
    if (response?.ok) return (await response.json()) as Reply;
    const canRetry = !response || response.status === 429 || response.status >= 500;
    if (!canRetry || attempt >= RETRY_PAUSES_MS.length) throw new WorldRequestError(response?.status ?? 0);
    await wait(RETRY_PAUSES_MS[attempt]);
  }
}

export type DraftSave = { edits: DraftEdit[]; settings?: WorldSettings; settingsRevision?: number };

export const readDraft = (ref: WorldRef) => request<WorldDraft>(ref, "draft");
export const saveDraft = (ref: WorldRef, save: DraftSave) => request<DraftReply>(ref, "draft", save);
export const publishDraft = (ref: WorldRef, draftRevision: number, moveActors: boolean) => request<PublishReply>(ref, "publish", { draftRevision, moveActors });
export const restoreVersion = (ref: WorldRef, draftRevision: number, restore: number) => request<DraftReply>(ref, "publish", { draftRevision, restore });
