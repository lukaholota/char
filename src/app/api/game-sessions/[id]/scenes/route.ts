import { NextResponse, type NextRequest } from "next/server";
import { parseSceneMapSource } from "@/rules/game-scenes";
import { readSceneLayoutField } from "@/rules/uvtt-import";
import { createGameScene, renameGameScene, replaceGameSceneMap } from "@/server/db/game-scenes";
import { isId, rejectBadInput, runAsUser } from "@/server/game-sessions/game-action";
import { NO_STORE_HEADERS } from "@/server/game-sessions/game-session-request";

export const dynamic = "force-dynamic";

/// Мапа важить до 8 МБ. Серверна дія тут не годиться: вона зупиняє решту дій вкладки, поки файл їде,
/// а після деплою стара вкладка надсилає її в нікуди.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const sessionId = Number((await params).id);
  const form = await request.formData().catch(() => null);
  const saved = await runAsUser(async (userId) => (form && isId(sessionId) ? saveScene(sessionId, userId, form) : rejectBadInput));
  return NextResponse.json(saved, { headers: NO_STORE_HEADERS });
}

async function saveScene(sessionId: number, userId: number, form: FormData) {
  const map = parseSceneMapSource(form);
  if (!form.has("sceneId")) {
    const layout = readSceneLayoutField(form.get("layout"));
    return layout.ok ? createGameScene(sessionId, userId, form.get("name"), map, layout.value, form.get("folder")) : rejectBadInput;
  }
  const sceneId = Number(form.get("sceneId"));
  if (!isId(sceneId)) return rejectBadInput;
  const renamed = await renameGameScene(sessionId, userId, sceneId, form.get("name"), form.get("folder"));
  return renamed.ok && map.kind !== "none" ? replaceGameSceneMap(sessionId, userId, sceneId, map) : renamed;
}
