import { NextResponse, type NextRequest } from "next/server";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { parseActs } from "@/rules/world3d/assets/parse-acts";
import { updateAssetActs } from "@/server/db/world-assets";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { readBoundedJson } from "@/server/game-sessions/world-request";
import { findLibraryUser } from "@/server/media/world3d/asset-request";

export const dynamic = "force-dynamic";

/// Який рух моделі грати, коли вона стоїть, іде, бʼє й чаклує. Файл не перераховується.
export async function PUT(request: NextRequest, { params }: { params: Promise<{ assetId: string }> }) {
  const userId = await findLibraryUser();
  if (userId instanceof NextResponse) return userId;
  const body = await readBoundedJson(request, 4096);
  if (body instanceof NextResponse) return body;
  const [assetId, acts] = [parseRowNumber((await params).assetId), parseActs(body)];
  if (!acts) return respondWithError(400, "bad_clip");
  const saved = assetId ? await updateAssetActs(userId, assetId, acts) : "missing";
  if (saved !== "saved") return respondWithError(saved === "missing" ? 404 : 400, saved === "missing" ? "bad_asset" : saved);
  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}
