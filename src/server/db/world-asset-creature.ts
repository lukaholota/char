import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isTokenInvisible } from "@/rules/token-conditions";
import { checkRecipe } from "@/rules/world3d/creatures/creature-recipe";
import { toJson } from "@/server/db/game-world-documents";
import { findMembership } from "@/server/db/game-sessions";
import { signalGameWorld } from "@/server/db/game-worlds";
import { CREATURE_PURPOSES, allowUsedAsset } from "@/server/db/world-asset-access";

type Refusal = { ok: false; status: 400 | 403 | 404 | 409; error: "forbidden" | "archived" | "bad_creature" | "bad_asset" | "bad_look" | "own_picture"; reason?: string };
export type CreatureReply = { ok: true } | Refusal;
type ActorChange = { ok: true; data: Prisma.GameWorldActorUncheckedUpdateInput };

/// Майстер показує істоту своєю моделлю; assetId null повертає стандартну. Дозвіл той самий, що й для моделей на сцені.
export const setCreatureModel = (sessionId: number, userId: number, sceneId: number, creatureId: number, assetId: number | null): Promise<CreatureReply> =>
  changeCreature({ sessionId, userId, sceneId, creatureId, isReset: assetId === null }, async (tx) => {
    const assetVersion = assetId === null ? null : await allowUsedAsset(tx, sessionId, userId, assetId, CREATURE_PURPOSES);
    return assetId !== null && assetVersion === null ? { ok: false, status: 404, error: "bad_asset" } : { ok: true, data: { assetId, assetVersion } };
  });

/// Вигляд, складений майстром із частин; recipe null повертає вигляд із бестіарію.
export const setCreatureLook = (sessionId: number, userId: number, sceneId: number, creatureId: number, recipe: unknown): Promise<CreatureReply> =>
  changeCreature({ sessionId, userId, sceneId, creatureId, isReset: recipe === null }, async () => {
    if (recipe === null) return { ok: true, data: { creatureLook: Prisma.DbNull } };
    const check = checkRecipe(recipe);
    return check.isReady ? { ok: true, data: { creatureLook: toJson(check.recipe) } } : { ok: false, status: 400, error: "bad_look", reason: check.reason };
  });

type CreatureTarget = { sessionId: number; userId: number; sceneId: number; creatureId: number; isReset: boolean };

function changeCreature({ sessionId, userId, sceneId, creatureId, isReset }: CreatureTarget, findChange: (tx: Prisma.TransactionClient) => Promise<ActorChange | Refusal>): Promise<CreatureReply> {
  return prisma.$transaction(async (tx): Promise<CreatureReply> => {
    const active = await tx.$queryRaw<unknown[]>`SELECT 1 FROM game_session WHERE game_session_id = ${sessionId} AND archived_at IS NULL FOR SHARE`;
    if (!active.length) return { ok: false, status: 409, error: "archived" };
    if ((await findMembership(sessionId, userId, tx))?.role !== "GM") return { ok: false, status: 403, error: "forbidden" };
    const actor = await tx.gameWorldActor.findFirst({ where: { creatureId, world: { sceneId, scene: { sessionId } } }, select: { id: true, creature: { select: { customImageKey: true, conditions: true, controller: { select: { userId: true } } } } } });
    if (!actor) return { ok: false, status: 404, error: "bad_creature" };
    if (!isReset && actor.creature?.customImageKey) return { ok: false, status: 409, error: "own_picture" };
    const change = await findChange(tx);
    if (!change.ok) return change;
    await tx.gameWorldActor.update({ where: { id: actor.id }, data: change.data });
    const owner = actor.creature?.controller;
    await signalGameWorld(sessionId, sceneId, isTokenInvisible(actor.creature?.conditions ?? []), owner ? [owner.userId] : [], tx);
    return { ok: true };
  });
}
