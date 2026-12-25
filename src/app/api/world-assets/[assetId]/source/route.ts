import { NextResponse, type NextRequest } from "next/server";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { findCurrentSource } from "@/server/db/world-assets";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { findLibraryUser } from "@/server/media/world3d/asset-request";
import { findAssetStore } from "@/server/media/world3d/asset-store";

export const dynamic = "force-dynamic";
const SOURCE_HEADERS = { ...NO_STORE_HEADERS, "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", "Content-Type": "model/gltf-binary", "Content-Disposition": 'attachment; filename="model.glb"' };

/// Вихідний файл лише власникові, щоб вирівняти модель наново; усім іншим відповідь та сама, що й про неіснуючу.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ assetId: string }> }) {
  const userId = await findLibraryUser();
  if (userId instanceof NextResponse) return userId;
  const assetId = parseRowNumber((await params).assetId);
  const source = assetId === null ? null : await findCurrentSource(userId, assetId);
  const bytes = source && (await findAssetStore()?.get(source.storageKey, "source.glb"));
  return bytes ? new NextResponse(bytes as Uint8Array<ArrayBuffer>, { headers: { ...SOURCE_HEADERS, "Content-Length": String(bytes.byteLength) } }) : respondWithError(404, "bad_asset");
}
