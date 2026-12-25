import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { slowByExhaustion } from "@/rules/world3d/turn";
import { findMoveStats, findStatblockRef, type MoveStats, type WorldActor } from "@/server/db/game-world-actors";
import { remember } from "@/server/db/game-world-documents";
import { DARKVISION_SELECT, findHeroDarkvisionRange } from "@/server/db/hero-darkvision";

export type SheetStamps = ReadonlyMap<number, string>;

/// Таблиці з рядками листа, від яких залежать швидкість, Сила й темний зір, і колонка героя в кожній.
export const SHEET_TABLES: Record<string, string> = {
  pers: "pers_id", pers_armor: "pers_id", pers_custom_feature: "pers_id", pers_custom_skill: "pers_id", pers_effect: "pers_id", pers_feat: "pers_id",
  pers_feature: "pers_id", pers_infusion: "pers_id", pers_magic_item: "pers_id", pers_multiclass: "pers_id", pers_resource_pool: "pers_id", pers_skill: "pers_id",
  pers_weapon: "pers_id", _ChoiceOptionToPers: "B", _ClassOptionalFeatureToPers: "B", _PersToRaceChoiceOption: "A", _PersToRaceVariant: "A",
};

// shortcut: каталогу (вид, клас, обладунок) у відбитку немає — його міняє лише сід; після сіду без перезапуску число оновить перша зміна листа.
const KEPT_SHEETS = 500;
const moveStats = new Map<string, MoveStats>();
const darkvisions = new Map<string, number>();

const readingMoveStats = new Map<string, Promise<Map<string, MoveStats>>>();
const readingDarkvisions = new Map<string, Promise<Map<string, number>>>();

/// Виснаження — після кешу: у кімнаті воно міняється без зміни листа.
/// Незмінений лист удруге не читається: повний лист — десятки запитів, а потрібен він на кожен рух кожному, хто дивиться.
export async function findKnownMoveStats(actors: readonly WorldActor[], readStamps?: SheetStamps): Promise<Map<number, MoveStats>> {
  const heroes = new Map(actors.flatMap((actor) => (findStatblockRef(actor) || !actor.row.member?.persId ? [] : [[actor.id, actor.row.member.persId] as const])));
  const stamps = readStamps ?? (await findSheetStamps([...heroes.values()]));
  const findStamp = ({ id }: WorldActor) => stamps.get(heroes.get(id) ?? 0);
  const unstamped = actors.filter((actor) => !findStamp(actor));
  const [sheets, read] = await Promise.all([
    readSheetsOnce(moveStats, readingMoveStats, actors.flatMap((actor) => findStamp(actor) ?? []), async (missing) => {
      const found = actors.filter((actor) => missing.has(findStamp(actor) ?? ""));
      const stats = await findMoveStats(found);
      return new Map(found.map((actor) => [findStamp(actor)!, stats.get(actor.id)!]));
    }),
    unstamped.length ? findMoveStats(unstamped) : new Map<number, MoveStats>(),
  ]);
  return new Map(actors.flatMap((actor) => {
    const stats = sheets.get(findStamp(actor) ?? "") ?? read.get(actor.id);
    return stats ? [[actor.id, { ...stats, speeds: slowByExhaustion(stats.speeds, actor.exhaustion, actor.ruleset) }] as const] : [];
  }));
}

export async function findSheetDarkvisions(persIds: readonly number[], readStamps?: SheetStamps): Promise<Map<number, number>> {
  const stamps = readStamps ? new Map([...readStamps].filter(([persId]) => persIds.includes(persId))) : await findSheetStamps(persIds);
  const known = await readSheetsOnce(darkvisions, readingDarkvisions, [...stamps.values()], async (missing) => {
    const found = [...stamps].filter(([, stamp]) => missing.has(stamp));
    const sheets = await prisma.pers.findMany({ where: { persId: { in: found.map(([persId]) => persId) } }, select: { persId: true, ...DARKVISION_SELECT } });
    const ranges = new Map(sheets.map((pers) => [pers.persId, findHeroDarkvisionRange(pers) ?? 0]));
    return new Map(found.map(([persId, stamp]) => [stamp, ranges.get(persId) ?? 0]));
  });
  return new Map([...stamps].map(([persId, stamp]) => [persId, known.get(stamp) ?? 0]));
}

/// Лист, який уже хтось читає, удруге не питають: після зміни листа вся кімната перечитує сцену одночасно.
async function readSheetsOnce<Value>(kept: Map<string, Value>, reading: Map<string, Promise<Map<string, Value>>>, stamps: readonly string[], read: (missing: ReadonlySet<string>) => Promise<Map<string, Value>>): Promise<Map<string, Value>> {
  const known = new Map(stamps.flatMap((stamp) => (kept.has(stamp) ? [[stamp, remember(kept, stamp, () => kept.get(stamp)!, KEPT_SHEETS)] as const] : [])));
  const missing = new Set(stamps.filter((stamp) => !known.has(stamp) && !reading.has(stamp)));
  if (missing.size) {
    const batch = read(missing).then((found) => {
      for (const [stamp, value] of found) remember(kept, stamp, () => value, KEPT_SHEETS);
      return found;
    }).finally(() => missing.forEach((stamp) => reading.delete(stamp)));
    for (const stamp of missing) reading.set(stamp, batch);
  }
  const batches = await Promise.all(new Set(stamps.flatMap((stamp) => reading.get(stamp) ?? [])));
  return new Map([...known, ...batches.flatMap((found) => [...found])]);
}

/// Версії всіх рядків листа одним запитом: будь-який запис міняє xmin або кількість рядків.
export async function findSheetStamps(persIds: readonly number[]): Promise<SheetStamps> {
  if (!persIds.length) return new Map();
  const ids = Prisma.join([...persIds]);
  const own = Object.entries(SHEET_TABLES).map(([table, column]) => {
    const owner = Prisma.raw(`"${column}"`);
    return Prisma.sql`SELECT ${owner} AS pers_id, ${Prisma.raw(`'${table}'`)} || ctid::text || xmin::text AS mark FROM ${Prisma.raw(`"${table}"`)} WHERE ${owner} IN (${ids})`;
  });
  const rows = await prisma.$queryRaw<Array<{ pers_id: number; stamp: string }>>`
    SELECT pers_id, md5(string_agg(mark, ',' ORDER BY mark)) AS stamp FROM (
      ${Prisma.join(own, " UNION ALL ")}
      UNION ALL
      SELECT owned.pers_id, 'choice' || picked.ctid::text || picked.xmin::text FROM pers_feat owned JOIN pers_feat_choice picked USING (pers_feat_id) WHERE owned.pers_id IN (${ids})
      UNION ALL
      SELECT owned.pers_id, 'item' || item.ctid::text || item.xmin::text FROM pers_magic_item owned JOIN magic_item item USING (magic_item_id) WHERE owned.pers_id IN (${ids})
      UNION ALL
      SELECT seat.pers_id, 'rules' || room.game_session_id || coalesce(room.house_rules::text, '') || (room.archived_at IS NULL)::text FROM game_session_member seat JOIN game_session room USING (game_session_id) WHERE seat.pers_id IN (${ids})
    ) marks GROUP BY pers_id`;
  return new Map(rows.map(({ pers_id, stamp }) => [pers_id, stamp]));
}
