import { NextResponse, type NextRequest } from "next/server";
import { parseExplorationSave } from "@/rules/world3d/sight/exploration";
import { parseRowNumber } from "@/rules/world3d/row-number";
import { findWorldExploration, saveWorldExploration } from "@/server/db/game-world-exploration";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { tryTakeWorldExplorationSlot } from "@/server/game-sessions/game-session-limits";
import { findWorldRequest, readBoundedJson } from "@/server/game-sessions/world-request";

export const dynamic = "force-dynamic";
/// Найбільша решітка — 98 304 байти, у base64 — 131 072 символи.
const EXPLORATION_BYTES = 140_000;
type Context = { params: Promise<{ id: string; sceneId: string }> };

/// ?hero= — памʼять чужого героя: лише для майстра.
export async function GET(request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  const rawHeroId = request.nextUrl.searchParams.get("hero");
  const heroId = parseRowNumber(rawHeroId);
  if (rawHeroId && !heroId) return respondWithError(400, "bad_hero");
  const exploration = await findWorldExploration(world.sessionId, world.sceneId, world, heroId);
  return exploration ? NextResponse.json(exploration, { headers: NO_STORE_HEADERS }) : respondWithError(404, "bad_scene");
}

export async function POST(request: NextRequest, { params }: Context) {
  const world = await findWorldRequest(await params);
  if (world instanceof NextResponse) return world;
  if (!tryTakeWorldExplorationSlot(world.userId)) return respondWithError(429, "too_fast");
  const body = await readBoundedJson(request, EXPLORATION_BYTES);
  if (body instanceof NextResponse) return body;
  const save = parseExplorationSave(body);
  if (!save) return respondWithError(400, "bad_exploration");
  return NextResponse.json(await saveWorldExploration(world.sessionId, world.sceneId, world.userId, save), { headers: NO_STORE_HEADERS });
}
