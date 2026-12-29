import { prisma } from "@/lib/prisma";
import { findHeroSceneId } from "@/rules/game-scenes";
import type { Scene, Transaction } from "@/server/db/game-world-scene";
import { signalGameWorld } from "@/server/db/game-worlds";

/// Герой живе на тій сцені, яку бачить його гравець (Р85).
export async function findPlayerScenes(sessionId: number): Promise<ReadonlyMap<number, number | null>> {
  const session = await prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId }, select: { activeSceneId: true, members: { where: { heroSlot: 0 }, select: { userId: true, role: true, openSceneId: true } } } });
  return new Map(session.members.flatMap((owner) => (owner.role === "GM" ? [] : [[owner.userId, findHeroSceneId(owner, session.activeSceneId)] as const])));
}

type Newcomer = { userId: number; role: string; sceneTokens: { sceneId: number }[] };

/// Герой гравця заходить туди, де його гравець. Герой майстра гравця не має, тож не заходить лише тоді, коли вже стоїть там, де всі.
export async function pickPartyHere<T extends Newcomer>({ sessionId, sceneId }: Scene, heroes: T[]): Promise<T[]> {
  const [playerScenes, { activeSceneId }] = await Promise.all([findPlayerScenes(sessionId), prisma.gameSession.findUniqueOrThrow({ where: { id: sessionId }, select: { activeSceneId: true } })]);
  const isBusyElsewhere = ({ sceneTokens }: Newcomer) => activeSceneId !== sceneId && sceneTokens.some((token) => token.sceneId === activeSceneId);
  return heroes.filter((hero) => (hero.role === "GM" ? !isBusyElsewhere(hero) : playerScenes.get(hero.userId) === sceneId));
}

/// «Поставити» переводить героя разом із гравцем, а зі сцени, яку той бачив, герой зникає (Р85).
/// shortcut: коли перейшли всі, активною лишається стара сцена, доки майстер не натисне «Показати гравцям»; міняти її тут — взаємне блокування з чужим рухом.
export async function bringPlayerAlong(tx: Transaction, { sessionId, sceneId }: Scene, hero: { memberId: number; userId: number; isHidden: boolean }, leftSceneId: number | null): Promise<void> {
  await tx.gameSessionMember.updateMany({ where: { gameSessionId: sessionId, heroSlot: 0, userId: hero.userId, role: { not: "GM" } }, data: { openSceneId: sceneId } });
  if (leftSceneId === null) return;
  await tx.gameWorldActor.deleteMany({ where: { memberId: hero.memberId, world: { sceneId: leftSceneId } } });
  await tx.gameSceneHeroToken.deleteMany({ where: { memberId: hero.memberId, sceneId: leftSceneId } });
  await signalGameWorld(sessionId, leftSceneId, hero.isHidden, [hero.userId], tx);
}
