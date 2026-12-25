import type { Ruleset } from "@/rules/spell-buffs";
import { findSizeRank } from "../actor-body";
import type { Occupant } from "../path";
import type { Body } from "../space";
import { findFlatDistanceMm, type Vec3Mm } from "../units";

/// factor — у скільки разів дорожчий рух крізь простір цієї істоти; Infinity — крізь неї не пройти.
export type RatedOccupant = Occupant & { factor: number };
/// Зона заклинання на дорозі: множник руху крізь неї; у суцільній ще й не стати.
export type MoveZone = { factor: number; isSolid: boolean; isIn: (at: Vec3Mm, body: Body) => boolean };
export type Obstacle = Occupant | MoveZone;
export type RatedObstacle = RatedOccupant | MoveZone;

const DIFFICULT_FACTOR = 2;
const SQUEEZE_RANKS = 2;
const STAND_OVERLAP_MM = 50;
const PASS_OVERLAP_MM = 150;

const isTouching = (point: Vec3Mm, body: Body, other: Occupant, overlap: number) =>
  findFlatDistanceMm(point, other.at) < other.body.radius + body.radius - overlap && point[1] < other.at[1] + other.body.height && other.at[1] < point[1] + body.height;

/// Зупинитися в чужому просторі чи в суцільній стіні не можна ні в кого.
export const isTaken = (point: Vec3Mm, body: Body, obstacles: readonly Obstacle[]) => obstacles.some((other) => ("isIn" in other ? other.isSolid && other.isIn(point, body) : isTouching(point, body, other, STAND_OVERLAP_MM)));

export const rateObstacles = (from: Vec3Mm, body: Body, occupants: readonly Occupant[], zones: readonly MoveZone[], ruleset: Ruleset): RatedObstacle[] =>
  [...rateCrowd(from, body, occupants, ruleset), ...zones.map((zone) => (zone.isSolid && zone.isIn(from, body) ? { ...zone, factor: DIFFICULT_FACTOR } : zone))];

/// Хто вже стоїть впритул до когось (спавн, штовхання, велетень над головою), має змогу вийти: чужий простір для нього — важка місцевість.
export const rateCrowd = (from: Vec3Mm, body: Body, occupants: readonly Occupant[], ruleset: Ruleset): RatedOccupant[] =>
  occupants.map((other) => ({ ...other, factor: isTouching(from, body, other, PASS_OVERLAP_MM) ? Math.min(DIFFICULT_FACTOR, ratePassing(body, other, ruleset)) : ratePassing(body, other, ruleset) }));

/// 2014: простір будь-кого — важка місцевість, ворога минає лише той, хто на два розміри більший чи менший.
/// 2024: союзник і крихітна істота не сповільнюють, а крізь недієздатного ворога теж можна пройти.
function ratePassing(body: Body, { body: other, isHostile, isIncapacitated }: Occupant, ruleset: Ruleset): number {
  const [own, their] = [findSizeRank(body), findSizeRank(other)];
  const isModern = ruleset === "RULES_2024";
  if (isModern && (!isHostile || their === 0)) return 1;
  return !isHostile || Math.abs(own - their) >= SQUEEZE_RANKS || (isModern && isIncapacitated) ? DIFFICULT_FACTOR : Infinity;
}

export function findCrowdFactor(point: Vec3Mm, body: Body, obstacles: readonly RatedObstacle[]): number {
  let factor = 1;
  for (const other of obstacles) if (other.factor > factor && ("isIn" in other ? other.isIn(point, body) : isTouching(point, body, other, PASS_OVERLAP_MM))) factor = other.factor;
  return factor;
}
