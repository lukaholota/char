import type { Prisma } from "@prisma/client";
import { findDeathHpThreshold, parseCampaignHouseRules } from "@/rules/house-rules";
import { prisma } from "@/lib/prisma";
import { signalPersRooms } from "@/server/db/game-sessions";
import { endZonesOfFallenHero } from "@/server/db/game-world-zone-end";
import { COMBAT_STATE_SELECT } from "@/server/db/hero-combat-state";
import { leaveFormOfFallenHero } from "@/server/db/wildshape";

export function findCombatState(persId: number) {
  return prisma.pers.findUnique({ where: { persId }, select: COMBAT_STATE_SELECT });
}

export async function saveCombatState(persId: number, data: Prisma.PersUpdateInput) {
  const saved = await prisma.$transaction(async (tx) => {
    const updated = await tx.pers.update({ where: { persId }, data, select: COMBAT_STATE_SELECT });
    if (data.currentHp !== undefined && updated.currentHp <= 0) {
      await endZonesOfFallenHero(tx, persId);
      await leaveFormOfFallenHero(tx, persId);
    }
    return updated;
  });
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
