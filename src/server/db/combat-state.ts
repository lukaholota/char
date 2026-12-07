import type { Prisma } from "@prisma/client";
import { findDeathHpThreshold, parseCampaignHouseRules } from "@/rules/house-rules";
import { prisma } from "@/lib/prisma";
import { signalPersRooms } from "@/server/db/game-sessions";

const combatStateSelect = {
  currentHp: true,
  maxHp: true,
  tempHp: true,
  deathSaveSuccesses: true,
  deathSaveFailures: true,
  isDead: true,
  heroicInspirationCount: true,
  canStackHeroicInspiration: true,
} satisfies Prisma.PersSelect;

export function findCombatState(persId: number) {
  return prisma.pers.findUnique({ where: { persId }, select: combatStateSelect });
}

export async function saveCombatState(persId: number, data: Prisma.PersUpdateInput) {
  const saved = await prisma.pers.update({ where: { persId }, data, select: combatStateSelect });
  await signalPersRooms(persId).catch(() => undefined);
  return saved;
}


export async function findCampaignDeathHpThreshold(persId: number, client: Pick<Prisma.TransactionClient, "gameSessionMember"> = prisma, sessionId?: number) {
  const memberships = await client.gameSessionMember.findMany({
    where: { persId, gameSession: { archivedAt: null } },
    select: { gameSessionId: true, gameSession: { select: { houseRules: true } } },
  });
  const campaign = memberships.find((member) => member.gameSessionId === sessionId);
  return campaign ? parseCampaignHouseRules(campaign.gameSession.houseRules).deathHpThreshold ?? null : findDeathHpThreshold(memberships);
}
