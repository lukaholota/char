import type { Prisma } from "@prisma/client";
import { signalGameWorld } from "@/server/db/game-worlds";

type Transaction = Prisma.TransactionClient;

export const signalHeroWorlds = (tx: Transaction, persId: number): Promise<void> => signalWorlds(tx, { member: { persId } });
/// Картинку чи силует істоти міняє пласка мапа, а вигляд на 3D-полі від них залежить.
export const signalCreatureWorlds = (tx: Transaction, creature: Prisma.GameMapCreatureWhereInput): Promise<void> => signalWorlds(tx, { creature });
export const signalModelWearers = (tx: Transaction, assetId: number): Promise<void> => signalWorlds(tx, { OR: [{ assetId }, { member: { pers: { appearance: { assetId } } } }] });

async function signalWorlds(tx: Transaction, where: Prisma.GameWorldActorWhereInput): Promise<void> {
  const actors = await tx.gameWorldActor.findMany({ where, distinct: ["worldId"], select: { world: { select: { sceneId: true, scene: { select: { sessionId: true } } } } } });
  for (const { world } of actors) await signalGameWorld(world.scene.sessionId, world.sceneId, false, [], tx);
}
