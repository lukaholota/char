import { NextResponse, type NextRequest } from "next/server";
import { parseWorldCommand } from "@/rules/world3d/protocol";
import { runWorldCommand } from "@/server/db/game-world-commands";
import { findWorldSnapshot } from "@/server/db/game-world-snapshot";
import { respondWithError } from "@/server/game-sessions/game-session-request";
import { tryTakeWorldCommandSlot, tryTakeWorldReadSlot } from "@/server/game-sessions/game-session-limits";
import { findWorldRequest, readBoundedJson, respondWithWorldReply } from "@/server/game-sessions/world-request";

export const dynamic = "force-dynamic";
const COMMAND_BYTES = 4096;
type Context = { params: Promise<{ id: string; sceneId: string }> };

/// Світ віддаємо цілком лише тоді, коли в глядача ще немає саме такої геометрії.
export async function GET(request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  if (!tryTakeWorldReadSlot(world.userId)) return respondWithError(429, "too_fast");
  return respondWithWorldReply(findWorldSnapshot(world.sessionId, world.sceneId, world, request.nextUrl.searchParams.get("geometry")), request);
}

export async function POST(request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  if (!tryTakeWorldCommandSlot(world.userId)) return respondWithError(429, "too_fast");
  const body = await readBoundedJson(request, COMMAND_BYTES);
  if (body instanceof NextResponse) return body;
  const command = parseWorldCommand(body);
  if (!command) return respondWithError(400, "bad_command");
  return respondWithWorldReply(runWorldCommand(world.sessionId, world.userId, world.sceneId, command), request);
}
