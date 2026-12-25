import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { rowNumber } from "@/rules/world3d/row-number";
import { publishWorldDraft, restoreWorldVersion } from "@/server/db/game-world-draft";
import { respondWithError } from "@/server/game-sessions/game-session-request";
import { tryTakeWorldDraftSlot } from "@/server/game-sessions/game-session-limits";
import { findWorldRequest, readBoundedJson, respondWithWorldReply } from "@/server/game-sessions/world-request";

export const dynamic = "force-dynamic";
const PUBLISH_BYTES = 1024;
const publishBody = z.object({ draftRevision: rowNumber, restore: rowNumber.optional(), moveActors: z.boolean().optional() });

/// restore повертає стару опубліковану версію в чернетку, без нього — публікує чернетку.
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string; sceneId: string }> }) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  if (!tryTakeWorldDraftSlot(world.userId)) return respondWithError(429, "too_fast");
  const body = await readBoundedJson(request, PUBLISH_BYTES);
  if (body instanceof NextResponse) return body;
  const publication = publishBody.safeParse(body);
  if (!publication.success) return respondWithError(400, "bad_draft");
  const { sessionId, userId, sceneId } = world;
  const { draftRevision, restore, moveActors } = publication.data;
  return respondWithWorldReply(restore ? restoreWorldVersion(sessionId, userId, sceneId, restore, draftRevision) : publishWorldDraft(sessionId, userId, sceneId, draftRevision, moveActors), request);
}
