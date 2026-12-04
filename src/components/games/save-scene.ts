import type { ActionResult } from "@/server/game-sessions/game-action";

const SAVE_TIMEOUT_MS = 180_000;
const SAVE_FAILED = { ok: false as const, error: "Не вдалося зберегти сцену. Файл на місці — спробуйте ще раз" };

export async function saveScene(sessionId: number, form: FormData): Promise<ActionResult<unknown>> {
  try {
    const response = await fetch(`/api/game-sessions/${sessionId}/scenes`, { method: "POST", body: form, signal: AbortSignal.timeout(SAVE_TIMEOUT_MS) });
    return response.ok ? await response.json() : SAVE_FAILED;
  } catch {
    return SAVE_FAILED;
  }
}
