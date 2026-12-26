import type { TerrainNode } from "../nodes";
import { findNoise } from "../templates/terrain";
import type { FlatPoint } from "./outline";
import { findGroundHeight } from "./terrain-brush";

export type Grotto = { x: number; z: number; radius: number };

const BENDS = [{ wave: 5200, share: 0.75 }, { wave: 2300, share: 0.25 }] as const;
const MOST_BEND_MM = 1400;
const GROTTO_EVERY_MM = 14_000;
const GROTTO_MM = { least: 1300, most: 1900 } as const;
/// Наскільки далі за овал сягає зала з гротами: на стільки ширше її склепіння.
export const GROTTO_REACH_MM = 1400;
/// Мала зала з гротами була б уже не залою, а зіркою.
const LEAST_RADIUS_MM = 3500;
const ROCK_BEHIND_MM = 3600;

/// Найбільше, на скільки край відходить від рівного. Менше за половину ширини, тож середина ходу завжди вільна.
export const findBend = (reach: number) => Math.min(MOST_BEND_MM, reach * 0.35);

/// Зсув залежить лише від місця у світі, тож повтор нічого не міняє.
export function bendPoint(x: number, z: number, bend: number): FlatPoint {
  const shift = (a: number, b: number) => BENDS.reduce((sum, { wave, share }) => sum + findNoise(a, b, wave) * share, 0) * bend;
  return [x + shift(x + 40_000, z), z + shift(z, x - 70_000)];
}

/// Ніші в стіні зали, у кожної зали свої, але завжди ті самі. Де за нішею скінчилася б земля, її немає.
export function planGrottoes(hall: { x: number; z: number; rx: number; rz: number }, land: readonly TerrainNode[]): Grotto[] {
  const { x, z, rx, rz } = hall;
  if (Math.min(rx, rz) < LEAST_RADIUS_MM) return [];
  const count = Math.max(2, Math.round((Math.PI * (rx + rz)) / GROTTO_EVERY_MM));
  return Array.from({ length: count }, (_, index): Grotto => {
    const vary = (salt: number) => findNoise(x + index * 7919 + salt, z - index * 3571, 1700);
    const angle = ((index + vary(0) * 0.35) / count + 0.09) * Math.PI * 2;
    const radius = GROTTO_MM.least + ((vary(911) + 1) / 2) * (GROTTO_MM.most - GROTTO_MM.least);
    const inward = radius - GROTTO_REACH_MM;
    return { x: x + Math.cos(angle) * (rx - inward), z: z + Math.sin(angle) * (rz - inward), radius };
  }).filter((grotto) => [[ROCK_BEHIND_MM, 0], [-ROCK_BEHIND_MM, 0], [0, ROCK_BEHIND_MM], [0, -ROCK_BEHIND_MM]].every(([dx, dz]) => findGroundHeight(land, grotto.x + dx, grotto.z + dz) !== null));
}

export const findGrottoAway = (grottoes: readonly Grotto[], x: number, z: number) => Math.min(...grottoes.map((grotto) => Math.hypot(x - grotto.x, z - grotto.z) - grotto.radius), Infinity);
