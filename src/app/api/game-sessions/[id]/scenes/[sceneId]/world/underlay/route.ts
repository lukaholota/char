import { NextResponse, type NextRequest } from "next/server";
import { findSeenFloor } from "@/server/db/game-world-floor";
import { parseFloorQuery } from "@/server/game-sessions/floor-request";
import { respondWithError } from "@/server/game-sessions/game-session-request";
import { tryTakeWorldFloorSlot } from "@/server/game-sessions/game-session-limits";
import { findWorldRequest, respondWithWorldReply } from "@/server/game-sessions/world-request";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string; sceneId: string }> };

/// Перелік шматків картинки мапи, які бачили герої; самі шматки — окремими файлами.
export async function GET(request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  const query = parseFloorQuery(request);
  if (!query) return respondWithError(400, "bad_floor");
  if (!tryTakeWorldFloorSlot(world.userId)) return respondWithError(429, "too_fast");
  return respondWithWorldReply(findSeenFloor({ ...world, ...query }), request);
}
