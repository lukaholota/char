import { NextResponse, type NextRequest } from "next/server";
import { WorldBusyError } from "@/server/db/game-world-busy";
import { findSeenTile } from "@/server/db/game-world-floor";
import { parseFloorQuery } from "@/server/game-sessions/floor-request";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { tryTakeWorldFloorTileSlot } from "@/server/game-sessions/game-session-limits";
import { findWorldRequest } from "@/server/game-sessions/world-request";
import { cutFloorTile } from "@/server/media/floor-tiles";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string; sceneId: string; tile: string }> };
const FILE_HEADERS = { "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" };
/// Адреса з чинним хешем веде рівно до цих пікселів; private — щоб проксі не віддав їх іншій людині.
const KEPT_HEADERS = { "Cache-Control": "private, max-age=604800, immutable" };

export async function GET(request: NextRequest, { params }: Context) {
  const { tile: rawTile, ...address } = await params;
  const world = await findWorldRequest(address);
  if (world instanceof NextResponse) return world;
  const query = parseFloorQuery(request);
  if (!query) return respondWithError(400, "bad_floor");
  if (!tryTakeWorldFloorTileSlot(world.userId)) return respondWithError(429, "too_fast");
  try {
    const source = await findSeenTile({ ...world, ...query }, rawTile);
    if (!source) return respondWithError(404, "bad_tile");
    const bytes = await cutFloorTile(source.imageKey, source.place, query.side, source.tile);
    const isCurrent = request.nextUrl.searchParams.get("v") === source.hash;
    return new NextResponse(bytes as Uint8Array<ArrayBuffer>, { headers: { ...FILE_HEADERS, ...(isCurrent ? KEPT_HEADERS : NO_STORE_HEADERS) } });
  } catch (error) {
    if (error instanceof WorldBusyError) return respondWithError(503, "busy");
    throw error;
  }
}
