import { NextResponse, type NextRequest } from "next/server";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { parseAssetDetails } from "@/rules/world3d/assets/asset-details";
import { hideAsset, updateAssetDetails } from "@/server/db/world-assets";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { readBoundedJson } from "@/server/game-sessions/world-request";
import { findLibraryUser, receiveModel } from "@/server/media/world3d/asset-request";
import { removeUnusedModels } from "@/server/media/world3d/save-model";

export const dynamic = "force-dynamic";
const DETAILS_BYTES = 8 * 1024;
type Context = { params: Promise<{ assetId: string }> };

/// Нова версія моделі.
export async function POST(request: NextRequest, { params }: Context) {
  const assetId = parseRowNumber((await params).assetId);
  return assetId ? receiveModel(request, assetId) : respondWithError(404, "bad_asset");
}

export async function PATCH(request: NextRequest, { params }: Context) {
  const userId = await findLibraryUser();
  if (userId instanceof NextResponse) return userId;
  const body = await readBoundedJson(request, DETAILS_BYTES);
  if (body instanceof NextResponse) return body;
  const described = parseAssetDetails(body);
  if (!described.ok) return NextResponse.json({ error: "bad_form", message: described.reason }, { status: 400, headers: NO_STORE_HEADERS });
  const assetId = parseRowNumber((await params).assetId);
  const isUpdated = assetId !== null && (await updateAssetDetails(userId, assetId, described.details));
  return isUpdated ? NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS }) : respondWithError(404, "bad_asset");
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  const userId = await findLibraryUser();
  if (userId instanceof NextResponse) return userId;
  const assetId = parseRowNumber((await params).assetId);
  if (!assetId || !(await hideAsset(userId, assetId))) return respondWithError(404, "bad_asset");
  await removeUnusedModels(userId);
  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}
