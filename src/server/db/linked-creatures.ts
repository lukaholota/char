import { isDeepStrictEqual } from "node:util";
import { prisma } from "@/lib/prisma";
import { parseCreatureHitPoints } from "@/rules/wildshape";
import { findCustomCreatureId, loadStoredCreatures, storeCreature, toStatBlockJson } from "@/server/db/custom-creatures";
import { isBindablePers, signalGameSession } from "@/server/db/game-sessions";
import { canEditPers } from "@/server/db/pers-actions";
import { buildPersCreature } from "@/server/db/pers-creature";
import { PERS_SHEET_INCLUDE } from "@/server/db/pers-sheet-include";
import type { NewMapCreatures } from "@/rules/game-map-creatures";

const PERS_KEY = /^pers-(\d{1,9})$/u;

/// НІП на основі персонажа майстра: `pers-<id>` з форми стає власним статблоком, зібраним із листа. Чужий лист — null.
export async function linkPersCreature(userId: number, input: NewMapCreatures): Promise<NewMapCreatures | null> {
  const persId = Number(input.creatureKey.match(PERS_KEY)?.[1]);
  if (!persId) return input;
  const creature = (await isBindablePers(persId, userId)) ? await buildLinkedCreature(persId, userId) : null;
  if (!creature) return null;
  return { ...input, creatureKey: await storeCreature(creature), ruleset: creature.ruleset, customName: input.customName ?? creature.name.slice(0, 40) };
}

/// Лист змінюють між іграми й посеред бою: нові речі й рівні доходять до НІПа, щойно відкрили його статблок або вдарили по ньому.
/// Доступ до листа забрали чи персонажа видалили — лишається останній знімок.
export async function refreshLinkedCreatures(keys: readonly string[]): Promise<void> {
  const stored = await loadStoredCreatures(keys);
  await Promise.all(
    [...stored].map(async ([key, previous]) => {
      const { persId, linkedByUserId } = previous;
      if (!persId || !linkedByUserId || !(await canEditPers(persId, linkedByUserId))) return;
      const creature = await buildLinkedCreature(persId, linkedByUserId);
      const statBlock = creature && toStatBlockJson(creature);
      if (!statBlock || isDeepStrictEqual(statBlock, previous)) return;
      await prisma.gameCreatureStatblock.updateMany({ where: { id: findCustomCreatureId(key) ?? undefined }, data: { statBlock } });
      const [before, after] = [parseCreatureHitPoints(previous.hp), parseCreatureHitPoints(creature.hp)];
      if (before !== null && after !== null && before !== after) await changeCreatureHitPoints([key], before, after);
    }),
  );
}

export async function refreshRolledCreatures(sessionId: number, creatureIds: readonly number[]): Promise<void> {
  if (!creatureIds.length) return;
  const rows = await prisma.gameMapCreature.findMany({ where: { gameSessionId: sessionId, id: { in: [...creatureIds] }, creatureKey: { startsWith: "custom-" } }, select: { creatureKey: true } });
  await refreshLinkedCreatures(rows.map((row) => row.creatureKey));
}

/// Новий максимум зберігає отриману шкоду; повалена істота не встає. before === null — для всіх, інакше лише для тих, чий максимум майстер не міняв.
export async function changeCreatureHitPoints(keys: string[], before: number | null, after: number): Promise<void> {
  const changed = await prisma.$queryRaw<{ game_session_id: number }[]>`
    UPDATE game_map_creature SET hp_max = ${after}::int,
      hp_current = CASE WHEN hp_current <= 0 THEN hp_current ELSE GREATEST(1, ${after}::int - COALESCE(hp_max - hp_current, 0)) END
    WHERE creature_key = ANY(${keys}::text[]) AND (${before}::int IS NULL OR hp_max = ${before}::int)
    RETURNING game_session_id`;
  await Promise.all([...new Set(changed.map((row) => row.game_session_id))].map((sessionId) => signalGameSession(sessionId, "session")));
}

async function buildLinkedCreature(persId: number, linkedByUserId: number) {
  const pers = await prisma.pers.findUnique({ where: { persId }, include: PERS_SHEET_INCLUDE });
  return pers && { ...buildPersCreature(pers), persId, linkedByUserId };
}
