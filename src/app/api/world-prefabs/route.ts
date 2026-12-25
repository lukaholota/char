import { NextResponse, type NextRequest } from "next/server";
import { createPrefab, listPrefabs } from "@/server/db/game-world-prefabs";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { readPrefabForm, respondWithPrefab } from "@/server/game-sessions/prefab-request";
import { findLibraryUser } from "@/server/media/world3d/asset-request";

export const dynamic = "force-dynamic";

export async function GET() {
  const userId = await findLibraryUser();
  return userId instanceof NextResponse ? userId : NextResponse.json({ prefabs: await listPrefabs(userId) }, { headers: NO_STORE_HEADERS });
}

export async function POST(request: NextRequest) {
  const userId = await findLibraryUser();
  if (userId instanceof NextResponse) return userId;
  const form = await readPrefabForm(request);
  if (form instanceof NextResponse) return form;
  return form.nodes ? respondWithPrefab(await createPrefab(userId, form.name, form.nodes)) : respondWithError(400, "bad_prefab");
}
