import { NextResponse, type NextRequest } from "next/server";
import { parseDraftSave } from "@/rules/world3d/protocol";
import { findWorldDraft, saveWorldDraft } from "@/server/db/game-world-draft";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { tryTakeWorldDraftSlot } from "@/server/game-sessions/game-session-limits";
import { findWorldRequest, readBoundedJson, respondWithWorldReply } from "@/server/game-sessions/world-request";

export const dynamic = "force-dynamic";
/// Тисяча правок, серед них кілька повних рельєфів 65×65.
const DRAFT_BYTES = 4 * 1024 * 1024;
type Context = { params: Promise<{ id: string; sceneId: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  const draft = await findWorldDraft(world.sessionId, world.userId, world.sceneId);
  return draft ? NextResponse.json(draft, { headers: NO_STORE_HEADERS }) : respondWithError(403, "forbidden");
}

export async function POST(request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  if (!tryTakeWorldDraftSlot(world.userId)) return respondWithError(429, "too_fast");
  const body = await readBoundedJson(request, DRAFT_BYTES);
  if (body instanceof NextResponse) return body;
  const save = parseDraftSave(body);
  if (!save) return respondWithError(400, "bad_draft");
  return respondWithWorldReply(saveWorldDraft(world.sessionId, world.userId, world.sceneId, save.edits, save.settings, save.settingsRevision), request);
}
