import { Prisma } from "@prisma/client";
import { CONCENTRATION_EFFECT_KEY } from "@/rules/concentration";
import { ACTIONLESS_CONDITIONS, canAct } from "@/rules/world3d/turn";
import { GAME_SESSION_SIGNAL_CHANNEL } from "@/server/db/game-sessions";

const OWNER_USER = Prisma.sql`COALESCE(
  (SELECT m.user_id FROM game_session_member m WHERE m.game_session_member_id = z.owner_member_id),
  (SELECT m.user_id FROM game_map_creature c JOIN game_session_member m ON m.game_session_member_id = c.controller_member_id WHERE c.game_map_creature_id = z.owner_creature_id))`;

/// Кімнати без 3D-сцен ходять тими самими шляхами, тож зони зникають у чинному запиті, а не ще одному.
/// source — додаткове джерело рядків для where, наприклад інший крок того самого WITH.
export const removeZones = (where: Prisma.Sql, source: Prisma.Sql = Prisma.empty) => Prisma.sql`
  DELETE FROM game_world_zone z USING game_world w, game_scene s ${source}
  WHERE w.world_id = z.world_id AND s.game_scene_id = w.game_scene_id AND ${where}
  RETURNING s.game_session_id AS session_id, s.game_scene_id AS scene_id, z.is_hidden, z.is_concentration, z.spell_id, z.owner_member_id, ${OWNER_USER} AS owner_user_id`;

/// Той самий сигнал, що й signalGameWorld: про таємну зону чують лише майстер і її власник.
export const countToldZones = (channel: string) => Prisma.sql`
  SELECT count(*)::int FROM gone, LATERAL pg_notify(${channel}, (jsonb_build_object('s', session_id, 'k', 'world', 'c', scene_id)
    || CASE WHEN is_hidden THEN jsonb_build_object('g', 1, 'o', to_jsonb(array_remove(ARRAY[owner_user_id], NULL))) ELSE '{}'::jsonb END)::text)`;

/// Зона й концентрація, що її тримала, закінчуються разом — лише коли на листі досі саме це закляття.
export const endZones = (where: Prisma.Sql, source?: Prisma.Sql) => Prisma.sql`
  gone AS (${removeZones(where, source)}),
  dropped AS (
    SELECT DISTINCT e.pers_id FROM gone JOIN game_session_member m ON m.game_session_member_id = gone.owner_member_id
    JOIN pers_effect e ON e.pers_id = m.pers_id AND e.effect_key = ${CONCENTRATION_EFFECT_KEY} AND e.spell_id = gone.spell_id
    WHERE gone.is_concentration
  ),
  ended AS (DELETE FROM pers_effect e USING dropped WHERE e.pers_id = dropped.pers_id AND (e.effect_key = ${CONCENTRATION_EFFECT_KEY} OR e.ends_with_concentration))`;

/// Крім сцени, про кінець концентрації чують усі кімнати героя: лист у них той самий.
export const countToldRooms = (channel: string) => Prisma.sql`
  SELECT (${countToldZones(channel)}) + (
    SELECT count(pg_notify(${channel}, jsonb_build_object('s', room.game_session_id, 'k', 'members')::text))::int
    FROM dropped JOIN game_session_member m ON m.pers_id = dropped.pers_id JOIN game_session room ON room.game_session_id = m.game_session_id AND room.archived_at IS NULL)`;

export async function endWorldZone(tx: Pick<Prisma.TransactionClient, "$executeRaw">, zoneId: number): Promise<void> {
  await tx.$executeRaw`WITH ${endZones(Prisma.sql`z.zone_id = ${zoneId}`)} ${countToldRooms(GAME_SESSION_SIGNAL_CHANNEL)}`;
}

/// Кличе той, хто щойно записав герою 0 ПЗ, у тій самій транзакції. Концентрацію без живої зони не чіпає.
export async function endZonesOfFallenHero(tx: Pick<Prisma.TransactionClient, "$executeRaw">, persId: number): Promise<void> {
  const held = Prisma.sql`z.is_concentration AND z.owner_member_id = holder.game_session_member_id AND holder.pers_id = ${persId}`;
  await tx.$executeRaw`WITH ${endZones(held, Prisma.sql`, game_session_member holder`)} ${countToldRooms(GAME_SESSION_SIGNAL_CHANNEL)}`;
}

const canHolderAct = (conditions: Prisma.Sql) => Prisma.sql`NOT ${conditions} && ${ACTIONLESS_CONDITIONS}::text[]`;
/// Дзеркало isHeld з game-world-zones.ts: між читанням і цим запитом власник міг підвестися.
const IS_HELD = Prisma.sql`COALESCE(CASE WHEN z.owner_creature_id IS NOT NULL
  THEN (SELECT COALESCE(c.hp_current, 1) > 0 AND ${canHolderAct(Prisma.sql`c.conditions`)} FROM game_map_creature c WHERE c.game_map_creature_id = z.owner_creature_id)
  ELSE (SELECT p.current_hp > 0 AND ${canHolderAct(Prisma.sql`m.conditions`)} AND (z.spell_id IS NULL OR EXISTS (
      SELECT 1 FROM pers_effect e WHERE e.pers_id = p.pers_id AND e.effect_key = ${CONCENTRATION_EFFECT_KEY} AND e.spell_id = z.spell_id))
    FROM game_session_member m JOIN pers p ON p.pers_id = m.pers_id WHERE m.game_session_member_id = z.owner_member_id) END, FALSE)`;

export async function endUnheldZones(client: Pick<Prisma.TransactionClient, "$executeRaw">, zoneIds: readonly number[]): Promise<void> {
  await client.$executeRaw`WITH ${endZones(Prisma.sql`z.zone_id = ANY(${[...zoneIds]}::int[]) AND z.is_concentration AND NOT ${IS_HELD}`)} ${countToldRooms(GAME_SESSION_SIGNAL_CHANNEL)}`;
}

/// update — чинний UPDATE станів героя. Без живої зони концентрація на листі лишається рішенням гравця.
export async function addHeroCondition(client: Pick<Prisma.TransactionClient, "$executeRaw" | "$queryRaw">, update: Prisma.Sql, condition: string): Promise<number> {
  if (canAct([condition])) return client.$executeRaw(update);
  const [{ changed }] = await client.$queryRaw<{ changed: number }[]>`
    WITH hero AS (${update} RETURNING game_session_member_id AS id), ${endZones(Prisma.sql`z.is_concentration AND z.owner_member_id = hero.id`, Prisma.sql`, hero`)}
    SELECT (SELECT count(*)::int FROM hero) AS changed, (${countToldRooms(GAME_SESSION_SIGNAL_CHANNEL)}) AS told`;
  return changed;
}
