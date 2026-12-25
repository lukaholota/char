import type { Leg, PathFailure, PathResult } from "../path";
import { BLOCKS_MOVE } from "../solids";
import { STEP_UP_MM, type Body, type WorldSpace } from "../space";
import { findDistanceMm, roundVec, type Vec3Mm } from "../units";
import { findCrowdFactor, isTaken } from "./crowd";
import { listSamples, measureLength } from "./line";
import { AIR, DEEP, spendMove, widenLimits, type Factors, type Footing, type Limits } from "./pace";
import { StepQueue } from "./step-queue";
import type { Steps } from "./steps";
import { BUDGET_SLACK_MM } from "./walk-path";

const GRID_MM = 500;
const GRID_STRETCH = 1.16;
/// Просвіт дверей буває вужчим за крок решітки: де тіло не вміщається, пробуємо трохи вище й нижче.
const NUDGES_MM = [0, 170, -170];
/// Скільки разів можна приміряти тіло за весь маршрут: саме це й коштує часу.
const MAX_CHECKS = 65_000;
/// Промінь через півмапи коштує як кілька примірок.
const RAY_CHECKS = 4;
/// Навпростець до мети важливіше за останній відсоток довжини: решту все одно випрямить pullStraight.
const GOAL_PULL = 1.25;
const REST_EVERY = 32;
const PROBE_AFTER = 1500;
const PROBE_CELLS = 4000;
const NEAR_GOAL_MM = 3000;
const STRAIGHT_EVERY = 8;
/// Затиснуте тіло вибирається на волю лише коротким кроком.
const ESCAPE_REACH_MM = 1000;

/// Клітинка: у скільки обходиться рух у ній (null — не пустить чужа істота) і чи вміщається тіло; приміряємо його, лише коли черга дійшла.
/// at — вузол решітки, spot — де тіло справді вміщається біля нього.
/// isShaky — найдешевший перехід сюди не пройшов: далі приймаємо переходи від усіх сусідів, а не лише дешевші.
type Cell = { at: Vec3Mm; spot: Vec3Mm | null | undefined; key: number; factors: Factors | null; isShaky: boolean; cost: number; restMm: number; step: Step | null };
type Step = { at: Vec3Mm; cell: Cell | null; cost: number; from: Step | null };
type Volume = {
  isClear: (point: Vec3Mm) => boolean; isSeen: (from: Vec3Mm, to: Vec3Mm) => boolean;
  findCrowd: (point: Vec3Mm) => number; findFactors: (point: Vec3Mm, crowd: number) => Factors; slipMm: number; effort: Leg["effort"];
};

const isAirClear = (space: WorldSpace, [x, y, z]: Vec3Mm, body: Body) => space.isBodyClear([x, y - STEP_UP_MM + 60, z], { ...body, height: body.height + STEP_UP_MM - 60 });

export const findFlyingPath = (space: WorldSpace, leg: Leg): Steps<PathResult> => findVolumePath(space, leg, (point) => isAirClear(space, point, leg.body), () => AIR);

const SHORE: Footing = { isDifficult: false };

/// Під водою тіло рухається в усі боки, але лише всередині води.
export function findDivingPath(space: WorldSpace, leg: Leg): Steps<PathResult> {
  const isWet = (point: Vec3Mm) => space.findWaterTop(point) !== null;
  return findVolumePath(space, leg, (point) => isWet(point) && isAirClear(space, point, leg.body), (point) => (isWet(point) ? DEEP : SHORE));
}

function* findVolumePath(space: WorldSpace, leg: Leg, isClear: Volume["isClear"], findFooting: (point: Vec3Mm) => Footing): Steps<PathResult> {
  const { from, goal, body, occupants, pace, limits } = leg;
  if (!isClear(goal) || isTaken(goal, body, occupants)) return { ok: false, reason: "blocked" };
  const spend = (checks: number) => (leg.effort.left -= checks / MAX_CHECKS);
  const middle = body.height / 2;
  const volume: Volume = {
    isClear: (point) => {
      spend(1);
      return isClear(point);
    },
    isSeen: (a, b) => {
      spend(RAY_CHECKS);
      return space.isRayClear([a[0], a[1] + middle, a[2]], [b[0], b[1] + middle, b[2]], BLOCKS_MOVE);
    },
    slipMm: body.radius,
    findCrowd: (point) => (occupants.length ? findCrowdFactor(point, body, occupants) : 1),
    findFactors: (point, crowd) => pace.findFactors(findFooting(point), crowd),
    effort: leg.effort,
  };
  const found = yield* searchVolume(volume, from, goal, widenLimits(limits, GRID_STRETCH));
  if (!Array.isArray(found)) return { ok: false, reason: found };
  const points = (yield* pullStraight(found, (a, b) => canGoStraight(volume, a, b))).map(roundVec);
  const costMm = Math.round(points.slice(1).reduce((spentMm, point, index) => spendStretch(volume, spentMm, points[index], point, widenLimits(limits, 1, BUDGET_SLACK_MM)), 0));
  if (costMm === Infinity) return { ok: false, reason: "out_of_range" };
  return { ok: true, path: { points, lengthMm: Math.round(measureLength(points)), costMm, supportId: space.findSurfaceNear(goal, 30)?.supportId ?? null } };
}

function spendStretch(volume: Volume, spentMm: number, from: Vec3Mm, to: Vec3Mm, limits: Limits): number {
  const samples = listSamples(from, to);
  const strideMm = findDistanceMm(from, to) / samples.length;
  return samples.reduce((spent, point) => spendMove(spent, strideMm, volume.findFactors(point, volume.findCrowd(point)), limits), spentMm);
}

const snap = (value: number) => Math.round(value / GRID_MM) * GRID_MM;
/// Увесь світ (1024 × 1024 м, 240 м угору) вміщається в 31 біт: довший ключ шукався б у Map удвічі довше.
const buildKey = (column: number, level: number, row: number) => (column * 2048 + row) * 512 + level;
const buildCellKey = ([x, y, z]: Vec3Mm) => buildKey(Math.round(x / GRID_MM) + 1024, Math.round(y / GRID_MM) + 256, Math.round(z / GRID_MM) + 1024);

const AROUND = [-1, 0, 1];
const NEIGHBOURS = AROUND.flatMap((dx) => AROUND.flatMap((dy) => AROUND.map((dz) => ({ dx: dx * GRID_MM, dy: dy * GRID_MM, dz: dz * GRID_MM, key: buildKey(dx, dy, dz), lengthMm: Math.hypot(dx, dy, dz) * GRID_MM }))))
  .filter(({ lengthMm }) => lengthMm > 0);

type Cells = { findNear: (at: Vec3Mm, key: number, neighbour: (typeof NEIGHBOURS)[number]) => Cell; findSpot: (cell: Cell) => Vec3Mm | null };

function openCells(volume: Volume, goal: Vec3Mm): Cells {
  const cells = new Map<number, Cell>();
  const addCell = (at: Vec3Mm, key: number) => {
    const crowd = volume.findCrowd(at);
    const cell: Cell = { at, spot: undefined, key, factors: crowd === Infinity ? null : volume.findFactors(at, crowd), isShaky: false, cost: Infinity, restMm: estimateRest(at, goal), step: null };
    cells.set(key, cell);
    return cell;
  };
  return {
    findNear: ([x, y, z], key, { dx, dy, dz, key: shift }) => cells.get(key + shift) ?? addCell([x + dx, y + dy, z + dz], key + shift),
    findSpot: (cell) => {
      if (cell.spot === undefined) {
        const [x, y, z] = cell.at;
        cell.spot = (cell.factors && NUDGES_MM.map((nudge): Vec3Mm => [x, y + nudge, z]).find(volume.isClear)) ?? null;
      }
      return cell.spot;
    },
  };
}

function* searchVolume(volume: Volume, from: Vec3Mm, goal: Vec3Mm, limits: Limits): Steps<Vec3Mm[] | PathFailure> {
  const maxCost = Math.max(limits.ownMm, limits.footMm);
  if (findDistanceMm(from, goal) > maxCost) return "out_of_range";
  const cells = openCells(volume, goal);
  const queue = new StepQueue<Step>();
  let visited = 0;
  let isCutByCost = false;
  const reach = (step: Step, next: Cell, lengthMm: number) => {
    if (next.step || next.spot === null || !next.factors) return;
    const cost = spendMove(step.cost, lengthMm, next.factors, limits);
    if (cost >= next.cost && cost !== Infinity) return;
    if (cost + next.restMm > maxCost) {
      isCutByCost = true;
      return;
    }
    if (!next.isShaky) next.cost = cost;
    queue.push({ at: next.at, cell: next, cost, from: step }, cost + next.restMm * GOAL_PULL);
  };
  const reachFromOthers = (cell: Cell, failed: Step) => {
    Object.assign(cell, { isShaky: true, cost: Infinity });
    for (const neighbour of NEIGHBOURS) {
      const { step } = cells.findNear(cell.at, cell.key, neighbour);
      if (step && step !== failed) reach(step, cell, neighbour.lengthMm);
    }
  };
  queue.push({ at: from, cell: null, cost: 0, from: null }, 0);
  for (let step = queue.pop(); step; step = queue.pop()) {
    if (volume.effort.left < 0) return "out_of_range";
    const { cell } = step;
    if (cell && step.from) {
      const spot = cell.step ? null : cells.findSpot(cell);
      if (!spot) continue;
      step.at = spot;
      if (!canSlip(volume, step.from, step.at)) {
        if (!cell.isShaky) reachFromOthers(cell, step.from);
        continue;
      }
      cell.step = step;
    }
    if ((visited % STRAIGHT_EVERY === 0 || findDistanceMm(step.at, goal) < NEAR_GOAL_MM) && canGoStraight(volume, step.at, goal)) return [...unwind(step), goal];
    visited += 1;
    if (visited % REST_EVERY === 0) yield;
    if (visited === PROBE_AFTER && (yield* isSealed(cells, goal, from))) return "blocked";
    /// Перша точка маршруту клітинкою не буває: вона стоїть, де стоїть тіло.
    const here: Vec3Mm = cell ? cell.at : [snap(from[0]), snap(from[1]), snap(from[2])];
    const hereKey = cell?.key ?? buildCellKey(here);
    for (const neighbour of NEIGHBOURS) {
      const next = cells.findNear(here, hereKey, neighbour);
      reach(step, next, cell ? neighbour.lengthMm : findDistanceMm(from, next.at));
    }
  }
  return isCutByCost ? "out_of_range" : "blocked";
}

/// Дві вільні клітинки ще не означають вільного проміжку: крихітне тіло менше за крок решітки, а стіна — тонша.
/// Примірки через радіус не пропустять жодної стіни; ріг тіло зачепить щонайбільше на чотири сантиметри.
/// Хто затиснутий там, де стоїть, вибирається на волю, але назад у перешкоду не вертається.
function canSlip(volume: Volume, step: Step, to: Vec3Mm): boolean {
  let isOut = step.from !== null || volume.isClear(step.at);
  if (!isOut && findDistanceMm(step.at, to) > ESCAPE_REACH_MM) return false;
  /// Сам кінець уже приміряно.
  return listSamples(step.at, to, volume.slipMm).slice(0, -1).every((point) => {
    const isClear = volume.isClear(point);
    if (isOut && !isClear) return false;
    isOut = isClear;
    return volume.findCrowd(point) !== Infinity;
  });
}

/// Найкоротша дорога клітинками з рухом навскоси у трьох осях.
function estimateRest(from: Vec3Mm, to: Vec3Mm): number {
  const [x, y, z] = [Math.abs(from[0] - to[0]), Math.abs(from[1] - to[1]), Math.abs(from[2] - to[2])];
  const [low, high] = [Math.min(x, y, z), Math.max(x, y, z)];
  return (Math.sqrt(3) - Math.SQRT2) * low + (Math.SQRT2 - 1) * (x + y + z - low - high) + high - GRID_MM;
}

/// Зачинену кімнату дешевше обійти зсередини, ніж облітати всю мапу в пошуках входу.
function* isSealed(cells: Cells, goal: Vec3Mm, from: Vec3Mm): Steps<boolean> {
  const middle: Vec3Mm = [snap(goal[0]), snap(goal[1]), snap(goal[2])];
  const seen = new Map<number, Vec3Mm>([[buildCellKey(middle), middle]]);
  let probed = 0;
  for (const [key, at] of seen) {
    probed += 1;
    if (probed % REST_EVERY === 0) yield;
    if (seen.size > PROBE_CELLS || findDistanceMm(at, from) < GRID_MM * 2) return false;
    for (const neighbour of NEIGHBOURS) {
      const next = cells.findNear(at, key, neighbour);
      if (!seen.has(next.key) && cells.findSpot(next)) seen.set(next.key, next.at);
    }
  }
  return true;
}

function unwind(last: Step): Vec3Mm[] {
  const points: Vec3Mm[] = [];
  for (let step: Step | null = last; step; step = step.from) points.push(step.at);
  return points.reverse();
}

const canGoStraight = (volume: Volume, from: Vec3Mm, to: Vec3Mm) => volume.isSeen(from, to) && listSamples(from, to).every((point) => volume.isClear(point) && volume.findCrowd(point) === 1);

function* pullStraight(points: Vec3Mm[], canSkip: (from: Vec3Mm, to: Vec3Mm) => boolean): Steps<Vec3Mm[]> {
  const pulled = [points[0]];
  let index = 0;
  while (index < points.length - 1) {
    let next = points.length - 1;
    while (next > index + 1 && !canSkip(points[index], points[next])) {
      yield;
      next -= 1;
    }
    pulled.push(points[next]);
    index = next;
  }
  return pulled;
}
