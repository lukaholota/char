import { NextResponse, type NextRequest } from "next/server";
import { listCampaignAssets } from "@/server/db/world-asset-access";
import { findMemberRequest, NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { isWorldEntryOpen } from "@/server/game-sessions/world-access";

export const dynamic = "force-dynamic";

/// Майстер бачить усі дозволені кампанії моделі, гравець — лише ті, якими поділився сам.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const member = await findMemberRequest((await params).id);
  if (member instanceof NextResponse) return member;
  if (!isWorldEntryOpen()) return respondWithError(404, "worlds_closed");
  return NextResponse.json({ assets: await listCampaignAssets(member.sessionId, member.userId, member.isGm) }, { headers: NO_STORE_HEADERS });
}
