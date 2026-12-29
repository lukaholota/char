import { NextResponse, type NextRequest } from "next/server";
import { parseSaveCommand, type SaveCommand } from "@/rules/world3d/edit/saves";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { createWorldSave, findStoredWorld, listWorldSaves, removeWorldSave, restoreWorldSave } from "@/server/db/game-world-saves";
import { respondWithError } from "@/server/game-sessions/game-session-request";
import { tryTakeWorldDraftSlot } from "@/server/game-sessions/game-session-limits";
import { findWorldRequest, readBoundedJson, respondWithWorldReply } from "@/server/game-sessions/world-request";

export const dynamic = "force-dynamic";
const SAVE_BYTES = 1024;
type Context = { params: Promise<{ id: string; sceneId: string }> };
type Scene = { sessionId: number; userId: number; sceneId: number };

/// Без параметрів — список збережень; ?save= чи ?version= — увесь світ, щоб порівняти з чернеткою.
export async function GET(request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  if (!tryTakeWorldDraftSlot(world.userId)) return respondWithError(429, "too_fast");
  const query = request.nextUrl.searchParams;
  if (!query.has("save") && !query.has("version")) return respondWithWorldReply(listWorldSaves(world), request);
  const [save, version] = [parseRowNumber(query.get("save")), parseRowNumber(query.get("version"))];
  if (save === null && version === null) return respondWithError(400, "bad_save");
  return respondWithWorldReply(findStoredWorld(world, save !== null ? { save } : { version: version ?? 0 }), request);
}

export async function POST(request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  if (!tryTakeWorldDraftSlot(world.userId)) return respondWithError(429, "too_fast");
  const body = await readBoundedJson(request, SAVE_BYTES);
  if (body instanceof NextResponse) return body;
  const command = parseSaveCommand(body);
  return command ? respondWithWorldReply(runSaveCommand(world, command), request) : respondWithError(400, "bad_save");
}

function runSaveCommand(scene: Scene, command: SaveCommand) {
  if ("remove" in command) return removeWorldSave(scene, command.remove);
  if ("restore" in command) return restoreWorldSave(scene, command.restore, command.draftRevision);
  return createWorldSave(scene, command.label, command.draftRevision);
}
