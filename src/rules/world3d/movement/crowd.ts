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

/// Пошук шляху питає про кожного на кожному кроці, а поруч майже ніхто: далеких відсіює різниця координат.
function isTouching(point: Vec3Mm, body: Body, other: Occupant, overlap: number): boolean {
  const reach = other.body.radius + body.radius - overlap;
  if (Math.abs(point[0] - other.at[0]) >= reach || Math.abs(point[2] - other.at[2]) >= reach) return false;
  return point[1] < other.at[1] + other.body.height && other.at[1] < point[1] + body.height && findFlatDistanceMm(point, other.at) < reach;
}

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

const CROWD_CELL_MM = 1000;
const toCrowdCell = (mm: number) => Math.floor(mm / CROWD_CELL_MM);
const toCrowdKey = (column: number, row: number) => column * 65_536 + row;

/// Те саме, що findCrowdFactor, для пошуку на тисячі місць: у кожній клітинці лише ті, хто до неї дістає. Зони форми не мають, тож питаємо їх усюди.
export function indexCrowd(body: Body, obstacles: readonly RatedObstacle[]): (point: Vec3Mm) => number {
  const zones = obstacles.filter((other) => "isIn" in other);
  const byCell = new Map<number, RatedObstacle[]>();
  for (const other of obstacles) {
    if ("isIn" in other || other.factor <= 1) continue;
    const reach = other.body.radius + body.radius;
    for (let column = toCrowdCell(other.at[0] - reach); column <= toCrowdCell(other.at[0] + reach); column += 1)
      for (let row = toCrowdCell(other.at[2] - reach); row <= toCrowdCell(other.at[2] + reach); row += 1) {
        const key = toCrowdKey(column, row);
        const near = byCell.get(key);
        if (near) near.push(other);
        else byCell.set(key, [...zones, other]);
      }
  }
  return (point) => findCrowdFactor(point, body, byCell.get(toCrowdKey(toCrowdCell(point[0]), toCrowdCell(point[2]))) ?? zones);
}
