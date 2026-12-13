import { NextResponse, type NextRequest } from "next/server";
import { findSceneTerrain } from "@/server/db/game-scene-terrain";
import { findMemberRequest, NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";

export const dynamic = "force-dynamic";

/// Знімок кімнати несе лише номер версії: місцевість буває на сотні кілобайтів, а знімок летить після кожного ходу.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string; sceneId: string }> }) {
  const { id, sceneId: rawSceneId } = await params;
  const member = await findMemberRequest(id);
  if (member instanceof NextResponse) return member;
  const sceneId = Number(rawSceneId);
  const terrain = Number.isSafeInteger(sceneId) && sceneId > 0 ? await findSceneTerrain(member.sessionId, member.userId, member.isGm, sceneId) : null;
  return terrain ? NextResponse.json(terrain, { headers: NO_STORE_HEADERS }) : respondWithError(404, "bad_scene");
}
