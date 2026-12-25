import type { Ruleset } from "@/rules/types";
import type { Vec3Mm } from "./units";
import type { SpellVolume } from "./volumes";

export type ZoneRemains = { rounds: number } | { ms: number } | null;
/// Зона заклинання, яка живе між ходами. volume — уже там, де зона є зараз; id не змінюється, поки вона жива.
/// isHidden — бачать лише майстер і той, хто її створив.
export type ZoneView = {
  id: number; spell: string; choice?: string; name: string; ruleset: Ruleset; volume: SpellVolume;
  anchorKey: string | null; ownerKey: string | null;
  ageMs: number; remains: ZoneRemains;
  isConcentration: boolean; isHidden: boolean; canRemove: boolean;
};

const ROUND_SECONDS = 6;
const UNIT_SECONDS: readonly (readonly [RegExp, number])[] = [[/(\d+)\s*раунд/iu, ROUND_SECONDS], [/(\d+)\s*хвилин/iu, 60], [/(\d+)\s*годин/iu, 3600], [/(\d+)\s*(?:день|дні|днів)/iu, 86_400]];

/// Скільки секунд тримається закляття: 0 — миттєве, null — доки не розвіють.
export function parseSpellDuration(text: string): number | null {
  for (const [pattern, seconds] of UNIT_SECONDS) {
    const count = pattern.exec(text)?.[1];
    if (count) return Number(count) * seconds;
  }
  return /миттєв/iu.test(text) ? 0 : null;
}

export type ZoneClock = { startedRound: number | null; startedAtMs: number; durationSeconds: number | null };
export type ZoneNow = { ms: number; round: number | null };

/// У бою час іде раундами, поза ним — годинником; null у відповіді — зона вже скінчилася.
/// shortcut: зона, поставлена до бою, починає його з повною тривалістю, а кінець настає на початку раунду, а не на ході заклинача; уточнити, коли майстри попросять.
export function findZoneTime({ startedRound, startedAtMs, durationSeconds }: ZoneClock, now: ZoneNow): { ageMs: number; remains: ZoneRemains } | null {
  const ageMs = Math.max(0, now.ms - startedAtMs);
  if (durationSeconds === null) return { ageMs, remains: null };
  if (now.round !== null) {
    const rounds = Math.ceil(durationSeconds / ROUND_SECONDS) - Math.max(0, now.round - (startedRound ?? 1));
    return rounds > 0 ? { ageMs, remains: { rounds } } : null;
  }
  const ms = durationSeconds * 1000 - ageMs;
  return ms > 0 ? { ageMs, remains: { ms } } : null;
}

const shift = (point: Vec3Mm, by: Vec3Mm): Vec3Mm => [point[0] + by[0], point[1] + by[1], point[2] + by[2]];

/// Привʼязана зона зберігається відносно свого учасника й ходить за ним.
export function moveVolume(volume: SpellVolume, by: Vec3Mm): SpellVolume {
  return { ...volume, origin: shift(volume.origin, by), ...(volume.points ? { points: volume.points.map((point) => shift(point, by)) } : {}) };
}
export const detachVolume = (volume: SpellVolume, from: Vec3Mm) => moveVolume(volume, [-from[0], -from[1], -from[2]]);

export function describeRemains(remains: ZoneRemains): string {
  if (!remains) return "доки не розвіють";
  if ("rounds" in remains) return `ще ${remains.rounds} р.`;
  const minutes = Math.ceil(remains.ms / 60_000);
  return minutes > 90 ? `ще ${Math.round(minutes / 60)} год` : `ще ${minutes} хв`;
}
