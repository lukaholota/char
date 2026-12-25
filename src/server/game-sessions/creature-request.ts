import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { parseRowNumber } from "@/rules/world3d/row-number";
import type { CreatureReply } from "@/server/db/world-asset-creature";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { tryTakeWorldCommandSlot } from "@/server/game-sessions/game-session-limits";
import { findWorldRequest, readBoundedJson } from "@/server/game-sessions/world-request";

export type CreatureParams = { params: Promise<{ id: string; sceneId: string; creatureId: string }> };
type CreatureTarget = { sessionId: number; userId: number; sceneId: number; creatureId: number };

/// Спільний шлях для всього, що майстер міняє у вигляді однієї істоти світу.
export async function receiveCreatureChange<Choice>(request: NextRequest, { params }: CreatureParams, choiceBody: z.ZodType<Choice>, change: (target: CreatureTarget, choice: Choice) => Promise<CreatureReply>): Promise<NextResponse> {
  const { creatureId: rawCreatureId, ...scene } = await params;
  const world = await findWorldRequest(scene);
  if (world instanceof NextResponse) return world;
  if (!tryTakeWorldCommandSlot(world.userId)) return respondWithError(429, "too_fast");
  const body = await readBoundedJson(request, 1024);
  if (body instanceof NextResponse) return body;
  const [creatureId, choice] = [parseRowNumber(rawCreatureId), choiceBody.safeParse(body)];
  if (!creatureId || !choice.success) return respondWithError(400, "bad_request");
  const reply = await change({ sessionId: world.sessionId, userId: world.userId, sceneId: world.sceneId, creatureId }, choice.data);
  return reply.ok ? NextResponse.json(reply, { headers: NO_STORE_HEADERS }) : NextResponse.json({ error: reply.error, reason: reply.reason }, { status: reply.status, headers: NO_STORE_HEADERS });
}
