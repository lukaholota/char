import { NextResponse, type NextRequest } from "next/server";
import { parseRowNumber, rowNumber } from "@/rules/world3d/row-number";
import { z } from "zod";
import { canEditPers } from "@/lib/actions/pers";
import { findLookRaces } from "@/lib/content/look-races";
import { parseHeroAppearance } from "@/rules/world3d/parse-appearance";
import { parseWeaponLook } from "@/rules/world3d/assets/weapon-look";
import { changeCharacterLook, findCharacterLook, type LookChange } from "@/server/db/character-appearance";
import { findCharacterOwnerId } from "@/server/db/character-api";
import { NO_STORE_HEADERS, respondWithError } from "@/server/game-sessions/game-session-request";
import { readBoundedJson } from "@/server/game-sessions/world-request";
import { findLibraryUser } from "@/server/media/world3d/asset-request";

export const dynamic = "force-dynamic";
const LOOK_BYTES = 32 * 1024;
type Context = { params: Promise<{ characterId: string }> };

const heroLook = z.unknown().transform((raw, check) => parseHeroAppearance(raw) ?? refuse(check));
const weaponLook = z.unknown().transform((raw, check) => parseWeaponLook(raw) ?? refuse(check));
const lookChange = z.discriminatedUnion("change", [
  z.strictObject({ change: z.literal("draft"), draftRevision: rowNumber, look: heroLook }),
  z.strictObject({ change: z.literal("drop"), draftRevision: rowNumber }),
  z.strictObject({ change: z.literal("apply"), revision: rowNumber, draftRevision: rowNumber }),
  z.strictObject({ change: z.literal("model"), revision: rowNumber, assetId: rowNumber.nullable() }),
  z.strictObject({ change: z.literal("weapon"), persWeaponId: rowNumber, revision: rowNumber, look: weaponLook, assetId: rowNumber.nullable() }),
]);

function refuse(check: z.RefinementCtx): never {
  check.addIssue({ code: "custom", message: "bad_look" });
  return z.NEVER;
}

export async function GET(_request: NextRequest, { params }: Context) {
  const target = await findTarget(params);
  if (target instanceof NextResponse) return target;
  if (!target.isOwner && !(await canEditPers(target.persId, target.userId))) return respondWithError(404, "bad_character");
  const look = await findCharacterLook(target.persId);
  return NextResponse.json(target.isOwner ? { ...look, races: findLookRaces() } : { revision: look.revision, model: look.model }, { headers: NO_STORE_HEADERS });
}

export async function PUT(request: NextRequest, { params }: Context) {
  const target = await findTarget(params);
  if (target instanceof NextResponse) return target;
  const body = await readBoundedJson(request, LOOK_BYTES);
  if (body instanceof NextResponse) return body;
  const parsed = lookChange.safeParse(body);
  if (!parsed.success) return respondWithError(400, "bad_look");
  if (!(await isAllowed(target, parsed.data))) return respondWithError(404, "bad_character");
  const reply = await changeCharacterLook(target.persId, target.userId, parsed.data);
  if (!reply.ok) return respondWithError(reply.status, reply.error);
  return NextResponse.json(target.isOwner ? reply.look : { ok: true }, { headers: NO_STORE_HEADERS });
}

type Target = { persId: number; userId: number; isOwner: boolean };

async function findTarget(params: Context["params"]): Promise<Target | NextResponse> {
  const userId = await findLibraryUser();
  if (userId instanceof NextResponse) return userId;
  const persId = parseRowNumber((await params).characterId);
  if (!persId) return respondWithError(404, "bad_character");
  return { persId, userId, isOwner: (await findCharacterOwnerId(persId)) === userId };
}

/// Вигляд змінює лише власник. Майстер кімнати може тільки прибрати з героя чужу модель.
const isAllowed = async ({ persId, userId, isOwner }: Target, change: LookChange) => isOwner || (change.change === "model" && change.assetId === null && (await canEditPers(persId, userId)));
