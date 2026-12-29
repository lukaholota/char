import { NextResponse } from "next/server";
import { listModelledCreatureKeys } from "@/rules/world3d/modelled-creatures";
import { findCurrentUserId } from "@/server/db/current-user";
import { NO_STORE_HEADERS } from "@/server/game-sessions/game-session-request";
import { canSeeCreatureModels, isWorldEntryOpen } from "@/server/game-sessions/world-access";

/// null — 3D цьому читачеві не відкрито, тож каталог не показує й самого фільтра.
export async function GET() {
  const userId = isWorldEntryOpen() ? await findCurrentUserId() : null;
  const keys = userId !== null && canSeeCreatureModels(userId) ? listModelledCreatureKeys() : null;
  return NextResponse.json(keys, { headers: NO_STORE_HEADERS });
}
