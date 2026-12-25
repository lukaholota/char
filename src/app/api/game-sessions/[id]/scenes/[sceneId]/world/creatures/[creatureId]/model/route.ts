import type { NextRequest } from "next/server";
import { z } from "zod";
import { rowNumber } from "@/rules/world3d/row-number";
import { setCreatureModel } from "@/server/db/world-asset-creature";
import { receiveCreatureChange, type CreatureParams } from "@/server/game-sessions/creature-request";

export const dynamic = "force-dynamic";
const modelBody = z.strictObject({ assetId: rowNumber.nullable() });

export const PUT = (request: NextRequest, context: CreatureParams) =>
  receiveCreatureChange(request, context, modelBody, ({ sessionId, userId, sceneId, creatureId }, { assetId }) => setCreatureModel(sessionId, userId, sceneId, creatureId, assetId));
