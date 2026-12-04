import { NextResponse } from "next/server";
import { findCreatureLoreGroup } from "@/lib/bestiaryLore";
import { readRuleset, respondBadRequest } from "@/server/api/read-params";
import { findCustomCreatureId } from "@/server/db/custom-creatures";
import { findCreatureStatblock } from "@/server/db/room-creatures";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const ruleset = readRuleset(params);
  const key = params.get("key");
  if (!ruleset || !key) return respondBadRequest("Потрібні key і ruleset");

  if (findCustomCreatureId(key)) await (await import("@/server/db/linked-creatures")).refreshLinkedCreatures([key]);
  const creature = await findCreatureStatblock(key, ruleset);
  return NextResponse.json({
    creature,
    loreGroup: creature ? findCreatureLoreGroup(creature.creatureId, ruleset) : null,
  });
}
