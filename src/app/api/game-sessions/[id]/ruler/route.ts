import { NextResponse, type NextRequest } from "next/server";
import { parseMapRuler } from "@/rules/map-ruler";
import { signalMapRuler } from "@/server/db/game-sessions";
import { tryTakeMapRulerSlot } from "@/server/game-sessions/game-session-limits";
import { findMemberRequest, NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";

export const dynamic = "force-dynamic";

/// Лінійка лише показується іншим на цій сцені й не зберігається; null прибирає її.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const member = await findMemberRequest((await params).id);
  if (member instanceof NextResponse) return member;
  if (member.isArchived) return respondWithError(409, "archived");
  if (member.viewedSceneId === null) return respondWithError(409, "no_scene");
  const raw: unknown = await request.json().catch(() => undefined);
  const ruler = parseMapRuler(raw);
  if (!ruler && raw !== null) return respondWithError(422, "bad_ruler");
  if (!tryTakeMapRulerSlot(member.userId)) return respondWithError(429, "too_many_rulers");
  await signalMapRuler(member.sessionId, member.userId, member.viewedSceneId, ruler);
  return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
}
