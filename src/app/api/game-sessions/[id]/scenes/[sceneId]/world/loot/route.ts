import { NextResponse, type NextRequest } from "next/server";
import { listBag } from "@/server/db/game-world-loot-items";
import { findHeroPersId, searchLootCatalog } from "@/server/db/game-world-loot-view";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { tryTakeWorldReadSlot } from "@/server/game-sessions/game-session-limits";
import { findWorldRequest } from "@/server/game-sessions/world-request";

export const dynamic = "force-dynamic";
const QUERY_LENGTH = 80;
type Context = { params: Promise<{ id: string; sceneId: string }> };

/// `memberId` — спорядження героя, щоб покласти чи передати; `q` — каталог, з якого майстер кладе здобич.
export async function GET(request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  if (!tryTakeWorldReadSlot(world.userId)) return respondWithError(429, "too_fast");
  const query = request.nextUrl.searchParams;
  if (query.has("memberId")) {
    const persId = await findHeroPersId(world.sessionId, Number(query.get("memberId")) || 0, world);
    return persId === null ? respondWithError(404, "not_found") : NextResponse.json(await listBag(persId), { headers: NO_STORE_HEADERS });
  }
  if (!world.isGm) return respondWithError(403, "forbidden");
  return NextResponse.json(await searchLootCatalog(world.sessionId, (query.get("q") ?? "").trim().slice(0, QUERY_LENGTH)), { headers: NO_STORE_HEADERS });
}
