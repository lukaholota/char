import { NextResponse, type NextRequest } from "next/server";
import { findAssetLibrary } from "@/server/db/world-assets";
import { NO_STORE_HEADERS } from "@/server/game-sessions/game-session-request";
import { findLibraryUser, receiveModel } from "@/server/media/world3d/asset-request";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await findLibraryUser();
  return userId instanceof NextResponse ? userId : NextResponse.json(await findAssetLibrary(userId), { headers: NO_STORE_HEADERS });
}

export const POST = (request: NextRequest) => receiveModel(request, null);
