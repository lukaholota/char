import { NextResponse, type NextRequest } from "next/server";
import { findOwnAssetFile } from "@/server/db/world-asset-access";
import { respondWithError } from "@/server/game-sessions/game-session-request";
import { findLibraryUser, parseAssetAddress, respondWithAssetFile } from "@/server/media/world3d/asset-request";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ assetId: string; version: string; file: string }> }) {
  const userId = await findLibraryUser();
  if (userId instanceof NextResponse) return userId;
  const address = parseAssetAddress(await params);
  return address ? respondWithAssetFile(request, await findOwnAssetFile(userId, address.asset, address.file), address.file) : respondWithError(404, "bad_asset");
}
