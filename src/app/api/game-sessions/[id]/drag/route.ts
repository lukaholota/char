import { NextResponse, type NextRequest } from "next/server";
import { parseLiveTokenDrags } from "@/rules/live-token-drag";
import { signalTokenDrag } from "@/server/db/game-sessions";
import { tryTakeTokenDragSlot } from "@/server/game-sessions/game-session-limits";
import { findMemberRequest, NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";

export const dynamic = "force-dynamic";

/// Рух під пальцем лише показується іншим і не зберігається; справжній хід приходить окремим запитом при відпусканні.
// shortcut: права на токен не перевіряються, бо підробка лише на мить зсуне чужий токен у глядачів; перевіряти, якщо хтось почне цим бавитись.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const member = await findMemberRequest((await params).id);
  if (member instanceof NextResponse) return member;
  if (member.isArchived) return respondWithError(409, "archived");
  if (member.viewedSceneId === null) return respondWithError(409, "no_scene");
  const drags = parseLiveTokenDrags(await request.json().catch(() => null));
  if (!drags) return respondWithError(422, "bad_drag");
  if (!tryTakeTokenDragSlot(member.userId)) return respondWithError(429, "too_many_drags");
  await signalTokenDrag(member.sessionId, member.userId, member.viewedSceneId, drags);
  return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
}
