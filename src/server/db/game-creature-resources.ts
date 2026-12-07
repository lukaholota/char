import { prisma } from "@/lib/prisma";
import { changeCreatureResources, readCreatureResources, type CreatureResource, type CreatureResourceChange } from "@/rules/game-creature-resources";
import { findCreatureCommand } from "./game-map-creatures";
import { signalGameSession, type GameSessionResult } from "./game-sessions";

export async function saveCreatureResourceChange(sessionId: number, userId: number, creatureId: number, change: CreatureResourceChange): Promise<GameSessionResult<CreatureResource[]>> {
  const command = await findCreatureCommand(sessionId, userId, creatureId);
  if (!command.ok) return command;

  const saved = await prisma.$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ resources: unknown }[]>`
      SELECT resources FROM game_map_creature
      WHERE game_map_creature_id = ${creatureId} AND game_session_id = ${sessionId}
      FOR UPDATE`;
    if (!row) return { ok: false as const, error: "creature_gone" as const };
    const resources = changeCreatureResources(readCreatureResources(row.resources), change);
    await tx.gameMapCreature.update({ where: { id: creatureId }, data: { resources }, select: { id: true } });
    return { ok: true as const, value: resources };
  });
  if (saved.ok) await signalGameSession(sessionId, "session");
  return saved;
}
