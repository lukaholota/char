import { NextResponse, type NextRequest } from "next/server";
import { findEmote } from "@/rules/world3d/emotes";
import { signalActorEmote } from "@/server/db/game-world-emote";
import { tryTakeActorEmoteSlot } from "@/server/game-sessions/game-session-limits";
import { findMemberRequest, NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";

export const dynamic = "force-dynamic";

const REFUSAL_STATUS = { gone: 404, forbidden: 403, helpless: 409 } as const;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const member = await findMemberRequest((await params).id);
  if (member instanceof NextResponse) return member;
  if (member.isArchived) return respondWithError(409, "archived");
  if (member.viewedSceneId === null) return respondWithError(409, "no_scene");
  const body = (await request.json().catch(() => null)) as { key?: unknown; emote?: unknown } | null;
  const emote = findEmote(body?.emote);
  if (!emote || typeof body?.key !== "string") return respondWithError(422, "bad_emote");
  if (!tryTakeActorEmoteSlot(member.userId)) return respondWithError(429, "too_many_emotes");
  const refusal = await signalActorEmote(member.sessionId, member.userId, member.viewedSceneId, body.key, emote.id);
  if (refusal) return respondWithError(REFUSAL_STATUS[refusal], refusal);
  return new NextResponse(null, { status: 204, headers: NO_STORE_HEADERS });
}
