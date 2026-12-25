import { NextResponse, type NextRequest } from "next/server";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { deletePrefab, findPrefab, updatePrefab } from "@/server/db/game-world-prefabs";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { readPrefabForm, respondWithPrefab, respondWithRefusal } from "@/server/game-sessions/prefab-request";
import { findLibraryUser } from "@/server/media/world3d/asset-request";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ prefabId: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  const target = await findTarget(params);
  if (target instanceof NextResponse) return target;
  const prefab = await findPrefab(target.userId, target.id);
  return prefab ? NextResponse.json(prefab, { headers: NO_STORE_HEADERS }) : respondWithRefusal("missing");
}

export async function PUT(request: NextRequest, { params }: Context) {
  const target = await findTarget(params);
  if (target instanceof NextResponse) return target;
  const form = await readPrefabForm(request);
  if (form instanceof NextResponse) return form;
  return form.revision === null ? respondWithError(400, "bad_revision") : respondWithPrefab(await updatePrefab(target.userId, target.id, form.revision, form.name, form.nodes));
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  const target = await findTarget(params);
  if (target instanceof NextResponse) return target;
  return (await deletePrefab(target.userId, target.id)) ? NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS }) : respondWithRefusal("missing");
}

async function findTarget(params: Context["params"]): Promise<{ userId: number; id: number } | NextResponse> {
  const userId = await findLibraryUser();
  if (userId instanceof NextResponse) return userId;
  const id = parseRowNumber((await params).prefabId);
  return id ? { userId, id } : respondWithRefusal("missing");
}
