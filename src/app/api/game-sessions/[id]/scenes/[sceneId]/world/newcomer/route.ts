import { NextResponse, type NextRequest } from "next/server";
import type { WorldActorRef } from "@/rules/world3d/protocol";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { findNewcomerBody } from "@/server/db/game-world-newcomer";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { findWorldRequest } from "@/server/game-sessions/world-request";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string; sceneId: string }> };

/// ?hero= чи ?creature= — як виглядатиме учасник, якого майстер ще несе на сцену.
export async function GET(request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  if (!world.isGm) return respondWithError(403, "gm_only");
  const ref = readRef(request.nextUrl.searchParams);
  if (!ref) return respondWithError(400, "bad_actor");
  const body = await findNewcomerBody(world.sessionId, world.sceneId, ref);
  return body ? NextResponse.json(body, { headers: NO_STORE_HEADERS }) : respondWithError(404, "bad_actor");
}

function readRef(query: URLSearchParams): WorldActorRef | null {
  const [memberId, creatureId] = [parseRowNumber(query.get("hero")), parseRowNumber(query.get("creature"))];
  if (memberId) return { kind: "hero", memberId };
  return creatureId ? { kind: "creature", creatureId } : null;
}
