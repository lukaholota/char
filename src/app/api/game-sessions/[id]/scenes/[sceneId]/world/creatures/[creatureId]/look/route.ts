import type { NextRequest } from "next/server";
import { z } from "zod";
import { setCreatureLook } from "@/server/db/world-asset-creature";
import { receiveCreatureChange, type CreatureParams } from "@/server/game-sessions/creature-request";

export const dynamic = "force-dynamic";
const lookBody = z.strictObject({ recipe: z.record(z.string(), z.unknown()).nullable() });

export const PUT = (request: NextRequest, context: CreatureParams) =>
  receiveCreatureChange(request, context, lookBody, ({ sessionId, userId, sceneId, creatureId }, { recipe }) => setCreatureLook(sessionId, userId, sceneId, creatureId, recipe));
