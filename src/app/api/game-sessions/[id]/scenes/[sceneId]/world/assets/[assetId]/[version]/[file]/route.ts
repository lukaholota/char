import { NextResponse, type NextRequest } from "next/server";
import { findRoomAssetFile } from "@/server/db/world-asset-access";
import { respondWithError } from "@/server/game-sessions/game-session-request";
import { findWorldRequest } from "@/server/game-sessions/world-request";
import { parseAssetAddress, respondWithAssetFile } from "@/server/media/world3d/asset-request";

export const dynamic = "force-dynamic";
type Params = { id: string; sceneId: string; assetId: string; version: string; file: string };

export async function GET(request: NextRequest, { params }: { params: Promise<Params> }) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  const address = parseAssetAddress(await params);
  return address ? respondWithAssetFile(request, await findRoomAssetFile(world.sessionId, world.sceneId, world, address.asset, address.file), address.file) : respondWithError(404, "bad_asset");
}
