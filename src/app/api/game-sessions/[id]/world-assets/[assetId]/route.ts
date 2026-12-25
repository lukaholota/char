import { NextResponse, type NextRequest } from "next/server";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { grantAsset, revokeAsset, type GrantReply } from "@/server/db/world-asset-access";
import { findMemberRequest, NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { isWorldEntryOpen } from "@/server/game-sessions/world-access";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string; assetId: string }> };

const changeGrant = (change: (sessionId: number, userId: number, assetId: number) => Promise<GrantReply>) => async (_request: NextRequest, { params }: Context) => {
  const { id, assetId: rawAssetId } = await params;
  const member = await findMemberRequest(id);
  if (member instanceof NextResponse) return member;
  if (!isWorldEntryOpen()) return respondWithError(404, "worlds_closed");
  const assetId = parseRowNumber(rawAssetId);
  const reply: GrantReply = assetId ? await change(member.sessionId, member.userId, assetId) : { ok: false, status: 404, error: "bad_asset" };
  return reply.ok ? NextResponse.json(reply, { headers: NO_STORE_HEADERS }) : respondWithError(reply.status, reply.error);
};

export const PUT = changeGrant(grantAsset);
export const DELETE = changeGrant(revokeAsset);
