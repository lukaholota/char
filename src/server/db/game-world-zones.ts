import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CONCENTRATION_EFFECT_KEY } from "@/rules/concentration";
import { buildActorKey } from "@/rules/world3d/protocol";
import { canAct } from "@/rules/world3d/turn";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { findZoneTime, moveVolume, type ZoneNow, type ZoneView } from "@/rules/world3d/zones";
import type { WorldActor } from "@/server/db/game-world-actors";
import { toJson } from "@/server/db/game-world-documents";
import { endUnheldZones } from "@/server/db/game-world-zone-end";
import type { WorldCombat, WorldViewer } from "@/server/db/game-worlds";

/// ownerActorKey — хто тримає зону, навіть коли глядач його не бачить; у відповідь іде лише видимий.
export type WorldZone = Omit<ZoneView, "ownerKey" | "canRemove"> & { ownerActorKey: string | null; ownerUserId: number | null };

const ZONE_SELECT = {
  id: true, spellKey: true, spellName: true, spellId: true, ruleset: true, volume: true, anchorActorId: true, startedRound: true, startedAt: true, durationSeconds: true, isConcentration: true, isHidden: true,
  ownerMember: { select: { id: true, userId: true, conditions: true, pers: { select: { currentHp: true, effects: { where: { effectKey: CONCENTRATION_EFFECT_KEY }, select: { spellId: true } } } } } },
  ownerCreature: { select: { id: true, conditions: true, hpCurrent: true, controller: { select: { userId: true } } } },
} as const;
type ZoneRow = Prisma.GameWorldZoneGetPayload<{ select: typeof ZONE_SELECT }>;

/// Обраний варіант закляття лежить у тому самому Json, що й форма; давні зони його не мають.
type StoredVolume = SpellVolume & { choice?: string };
export const storeVolume = (volume: SpellVolume, choice?: string) => toJson({ ...volume, ...(choice ? { choice } : {}) } satisfies StoredVolume);
const readVolume = (stored: Prisma.JsonValue) => stored as unknown as StoredVolume;

type ZoneReading = { rows: readonly ZoneRow[]; combat: WorldCombat | null; now: ZoneNow };

/// Бій читається лише після рядків: кінець бою переводить зони на годинник, і старий раунд стер би живу. Час — теж із миті читання: судити можуть значно пізніше.
export async function readZones(worldId: number, findCombat: () => Promise<WorldCombat | null>): Promise<ZoneReading> {
  const ms = Date.now();
  const readRows = () => prisma.gameWorldZone.findMany({ where: { worldId }, orderBy: { id: "asc" }, select: ZONE_SELECT });
  const rows = await readRows();
  const combat = await findCombat();
  const hasCombatJustEnded = !combat && rows.some(({ startedRound }) => startedRound !== null);
  return { rows: hasCombatJustEnded ? await readRows() : rows, combat, now: { ms, round: combat?.round ?? null } };
}

/// Лишає живі зони. Ті, чий час сплив чи концентрацію втрачено, прибираються тут же, друга — разом із позначкою на листі: окремого годинника на сервері немає.
export async function judgeZones({ rows, now }: ZoneReading, actors: readonly WorldActor[]): Promise<WorldZone[]> {
  const zones = rows.map((row) => readZone(row, actors, now));
  const ended = rows.filter((_, index) => zones[index] === null);
  const [held, unheld] = [ended.filter(isHeld), ended.filter((row) => !isHeld(row))];
  await Promise.all([held.length && removeExpired(held), unheld.length && endUnheldZones(prisma, unheld.map(({ id }) => id)).catch(() => null)]);
  return zones.flatMap((zone) => zone ?? []);
}

function readZone(row: ZoneRow, actors: readonly WorldActor[], now: ZoneNow): WorldZone | null {
  const time = findZoneTime({ startedRound: row.startedRound, startedAtMs: row.startedAt.getTime(), durationSeconds: row.durationSeconds }, now);
  const anchor = actors.find(({ id }) => id === row.anchorActorId);
  if (!time || !isHeld(row)) return null;
  const { ownerMember, ownerCreature } = row;
  const { choice, ...volume } = readVolume(row.volume);
  return {
    id: row.id, spell: row.spellKey, ...(choice ? { choice } : {}), name: row.spellName, ruleset: row.ruleset, isConcentration: row.isConcentration, isHidden: row.isHidden, ...time,
    volume: anchor ? moveVolume(volume, anchor.at) : volume,
    anchorKey: anchor ? buildActorKey(anchor.ref) : null,
    ownerActorKey: ownerMember ? buildActorKey({ kind: "hero", memberId: ownerMember.id }) : ownerCreature ? buildActorKey({ kind: "creature", creatureId: ownerCreature.id }) : null,
    ownerUserId: ownerMember?.userId ?? ownerCreature?.controller?.userId ?? null,
  };
}

/// Концентрацію тримає саме той, хто створив зону: без нього, непритомного чи зайнятого іншим закляттям її немає.
function isHeld({ isConcentration, spellId, ownerMember, ownerCreature }: ZoneRow): boolean {
  if (!isConcentration) return true;
  if (ownerCreature) return canAct(ownerCreature.conditions) && (ownerCreature.hpCurrent ?? 1) > 0;
  if (!ownerMember?.pers) return false;
  const { currentHp, effects } = ownerMember.pers;
  return canAct(ownerMember.conditions) && currentHp > 0 && (spellId === null || effects.some((effect) => effect.spellId === spellId));
}

/// Кінець бою переводить зони з раундів на годинник: рядок, змінений після читання, лишаємо наступному читанню.
const removeExpired = (rows: readonly ZoneRow[]) =>
  prisma.gameWorldZone.deleteMany({ where: { OR: rows.map(({ id, startedRound, startedAt }) => ({ id, startedRound, startedAt })) } }).catch(() => null);

export const canControlZone = ({ ownerUserId }: Pick<WorldZone, "ownerUserId">, viewer: Pick<WorldViewer, "isGm" | "userId">) => viewer.isGm || ownerUserId === viewer.userId;

export function buildZoneView({ ownerActorKey, ownerUserId, ...zone }: WorldZone, viewer: WorldViewer, visibleKeys: ReadonlySet<string>): ZoneView {
  return { ...zone, ownerKey: ownerActorKey !== null && visibleKeys.has(ownerActorKey) ? ownerActorKey : null, canRemove: canControlZone({ ownerUserId }, viewer) };
}

/// Місце привʼязаної зони тут не важить: вона там, де її учасник, а його рух уже має власну позначку.
type StampedZone = { id: number; isHidden: boolean; volume: unknown; isAnchored: boolean };
export const buildZoneStamp = (zones: readonly StampedZone[]) => zones.map(({ id, isHidden, volume, isAnchored }) => [id, isHidden, isAnchored ? null : (volume as SpellVolume).origin]).sort(([one], [other]) => Number(one) - Number(other));
