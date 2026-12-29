import type { Leg, PathFailure, WorldPath } from "../path";
import { findNearestSurface, isSteep, STEP_UP_MM, type Body, type WorldSpace } from "../space";
import { findDistanceMm, roundVec, type Vec3Mm } from "../units";
import { findCrowdFactor, indexCrowd, isTaken } from "./crowd";
import { dropStraightPoints, listSamples, measureLength } from "./line";
import { spendMove, WALL, widenLimits, type Footing } from "./pace";
import { findFreePlace } from "./place";
import { exploreRegion, isInOtherRegion, listLastPlaces, needsFeeling } from "./regions";
import { StepQueue } from "./step-queue";
import type { Steps } from "./steps";
import { findWalkGraph, toPlace, type Climb, type Place, type Visit, type WalkGraph } from "./walk-graph";

export const BUDGET_SLACK_MM = 50;
/// Сітка з восьми напрямків довша за пряму щонайбільше на 8,3 %: межу звіряємо після спрямлення.
const GRID_STRETCH = 1.09;
/// Скільки місць можна оглянути за весь маршрут.
const MAX_VISITED = 220_000;
const REST_EVERY = 32;
const LINE_REST_EVERY = 8;
/// Близьку мету пошук знаходить раніше, ніж окупилася б проба.
const PROBE_AFTER = 512;
const ESCAPE_REACH_MM = 1000;

type Costs = Pick<Leg, "pace" | "limits"> & { canClimb: boolean; canClimbWalls: boolean; findCrowd: (place: Place) => number; findZoneFactor: ((at: Vec3Mm) => number) | null };

/// Куди можна прийти: extraMm — скільки ще коштуватиме решта дороги звідти.
export type WalkEnd = { at: Vec3Mm; extraMm: number };
export type WalkResult = { ok: true; path: WorldPath; end: WalkEnd } | { ok: false; reason: PathFailure };
type Goal = { place: Place; end: WalkEnd };

export const findWalkingPath = (space: WorldSpace, leg: Leg): Steps<WalkResult> => findNearestWalk(space, leg, [{ at: leg.goal, extraMm: 0 }]);

/// Один пошук на всі кінці: виграє той, де дорога разом із рештою найдешевша.
export function* findNearestWalk(space: WorldSpace, leg: Leg, ends: readonly WalkEnd[]): Steps<WalkResult> {
  const { body, occupants, limits, effort } = leg;
  const start = findStart(space, leg);
  const standing = ends.flatMap((end): Goal[] => {
    const place = stand(space, end.at, STEP_UP_MM);
    return place ? [{ place, end }] : [];
  });
  if (!start || !standing.length) return { ok: false, reason: "invalid" };
  const goals = standing.filter(({ place }) => space.isBodyClear(place.at, body) && !isTaken(place.at, body, occupants));
  if (!goals.length) return { ok: false, reason: "blocked" };
  const costs = buildCosts(leg);
  const found = yield* searchPlaces(findWalkGraph(space, body), start, goals, { ...costs, limits: widenLimits(limits, GRID_STRETCH) }, effort);
  if (typeof found === "string") return { ok: false, reason: found };
  const path = yield* smoothWalk(space, found.visits, body, { ...costs, limits: widenLimits(limits, 1, BUDGET_SLACK_MM) });
  return path.costMm === Infinity ? { ok: false, reason: "out_of_range" } : { ok: true, path, end: found.end };
}

/// Лежачи не полізеш ні драбиною, ні стіною.
function buildCosts({ body, occupants, mode, isCrawling, pace, limits }: Leg): Costs {
  const zones = occupants.filter((other) => "isIn" in other);
  const findCrowd = indexCrowd(body, occupants);
  return {
    pace, limits, canClimb: !isCrawling, canClimbWalls: mode === "climb",
    findCrowd: ({ at }) => findCrowd(at),
    findZoneFactor: zones.length ? (at) => findCrowdFactor(at, body, zones) : null,
  };
}

const spendStep = ({ pace, limits }: Costs, spentMm: number, lengthMm: number, footing: Footing, crowd: number) => spendMove(spentMm, lengthMm, pace.findFactors(footing, crowd), limits);

/// Зона дорожчить рівно ті фути підйому, що в ній; крізь суцільну не лізуть.
function spendClimb(costs: Costs, spentMm: number, from: Place, { to, via = [], lengthMm }: Climb): number | null {
  const { findZoneFactor } = costs;
  if (!findZoneFactor) return spendStep(costs, spentMm, lengthMm, WALL, 1);
  let cost = spentMm;
  let foot = from.at;
  for (const next of [...via, to.at]) {
    const samples = listSamples(foot, next);
    const pieceMm = findDistanceMm(foot, next) / samples.length;
    for (const at of samples) {
      const factor = findZoneFactor(at);
      if (factor === Infinity) return null;
      cost = spendStep(costs, cost, pieceMm, WALL, factor);
    }
    foot = next;
  }
  return cost;
}

/// Після поштовху на крутий схил звідти лише лізуть, але рушити з нього можна.
function findFoothold(space: WorldSpace, from: Vec3Mm): Place | null {
  const steep = findNearestSurface(space.listAllSurfaces(from[0], from[2]), from[1], STEP_UP_MM * 2);
  return stand(space, from, STEP_UP_MM * 2) ?? (steep && toPlace(from[0], from[2], steep));
}

function stand(space: WorldSpace, point: Vec3Mm, reach: number): Place | null {
  const surface = space.findSurfaceNear(point, reach);
  return surface ? toPlace(point[0], point[2], surface) : null;
}

/// Якщо тіло затисло зачиненою стулкою чи меблями, шлях починається з найближчого вільного місця поруч.
function findStart(space: WorldSpace, { from, body }: Leg): Place | null {
  const start = findFoothold(space, from);
  if (!start || space.isBodyClear(start.at, body)) return start;
  for (let reach = 250; reach <= ESCAPE_REACH_MM; reach += 250)
    for (let turn = 0; turn < 8; turn += 1) {
      const place = stand(space, [from[0] + Math.cos((turn * Math.PI) / 4) * reach, start.at[1], from[2] + Math.sin((turn * Math.PI) / 4) * reach], STEP_UP_MM);
      if (!place || !space.isBodyClear(place.at, body)) continue;
      return { ...start, steps: [place], walls: [] };
    }
  /// Після перетворення чи збільшення вільне місце буває далі, ніж сягає короткий крок.
  const free = findFreePlace(space, start.at, body, [], body.radius * 2);
  const place = free && stand(space, free.at, STEP_UP_MM);
  return place ? { ...start, steps: [place], walls: [] } : start;
}

type Found = { visits: Visit[]; end: WalkEnd };

/// Позначки кожного пошуку лежать у своїй комірці місця, тож перерваний пошук не псує того, що йде поруч.
function* searchPlaces(graph: WalkGraph, start: Place, goals: readonly Goal[], costs: Costs, effort: Leg["effort"]): Steps<Found | PathFailure> {
  let slot = 0;
  while (graph.busySlots.has(slot)) slot += 1;
  graph.busySlots.add(slot);
  const marks: Visit[] = [];
  try {
    return yield* spreadFrom(graph, start, goals, costs, effort, slot, marks);
  } finally {
    graph.busySlots.delete(slot);
    /// Місця живуть довше за пошук: без прибирання позначки важили б більше за саму сітку.
    for (const { place } of marks) {
      if (graph.busySlots.size && place.visits) place.visits[slot] = undefined;
      else place.visits = null;
    }
  }
}

function* spreadFrom(graph: WalkGraph, start: Place, goals: readonly Goal[], costs: Costs, effort: Leg["effort"], slot: number, marks: Visit[]): Steps<Found | PathFailure> {
  const maxCost = Math.max(costs.limits.ownMm, costs.limits.footMm);
  if (goals.every(({ place, end }) => findDistanceMm(start.at, place.at) + end.extraMm > maxCost)) return "out_of_range";
  const places = goals.map(({ place }) => place);
  const mover = { ...costs, hasWalls: costs.canClimbWalls };
  if (needsFeeling(start, mover)) yield* graph.feelWalls(start);
  if (isInOtherRegion(graph, start, places, mover)) return "blocked";
  /// Замкнену кімнату дешевше обійти зсередини, ніж шукати до неї вхід по всій мапі. Проба йде поруч із пошуком, тож недосяжне коштує вдвічі більше за меншу з двох областей.
  let probe = graph.isTwoWay ? exploreRegion(graph, listLastPlaces(graph, places), mover, (place) => place.visits?.[slot] !== undefined) : null;
  const queue = new StepQueue<{ visit: Visit; cost: number }>();
  let visited = 0;
  let isCutByCost = false;
  const mark = (visit: Visit) => {
    marks.push(visit);
    return ((visit.place.visits ??= [])[slot] = visit);
  };
  const reach = (from: Visit, place: Place, climb: Climb | null) => {
    const to = place.visits?.[slot] ?? mark({ place, cost: Infinity, crowd: costs.findCrowd(place), from: null, climb: null });
    if (to.crowd === Infinity) return;
    const cost = climb && !climb.isSlope ? spendClimb(costs, from.cost, from.place, climb) : spendStep(costs, from.cost, climb?.lengthMm ?? findDistance(from.place.at, place.at), climb ? WALL : place, to.crowd);
    if (cost === null || (cost >= to.cost && cost !== Infinity)) return;
    const estimate = cost + estimateRest(place, goals);
    if (estimate > maxCost) {
      isCutByCost = true;
      return;
    }
    to.cost = cost;
    to.from = from;
    to.climb = climb;
    queue.push({ visit: to, cost }, estimate);
  };
  queue.push({ visit: mark({ place: start, cost: 0, crowd: 1, from: null, climb: null }), cost: 0 }, 0);
  for (let step = queue.pop(); step; step = queue.pop()) {
    const { visit } = step;
    const { place } = visit;
    if (visit.cost < step.cost) continue;
    const reached = goals.find((goal) => goal.place === place);
    if (reached) return { visits: unwind(visit), end: reached.end };
    visited += 1;
    if (visited % REST_EVERY === 0) {
      yield;
      let probed = visited >= PROBE_AFTER ? probe?.next() : undefined;
      while (probed?.value === false && !probed.done) {
        yield;
        probed = probe?.next();
      }
      if (probed?.done && probed.value) return "blocked";
      if (probed?.done) probe = null;
    }
    effort.left -= 1 / MAX_VISITED;
    if (effort.left < 0) return "out_of_range";
    if (needsFeeling(place, mover)) yield* graph.feelWalls(place);
    for (const to of graph.listSteps(place)) reach(visit, to, null);
    if (costs.canClimb) for (const climb of graph.listClimbs(place, costs.canClimbWalls)) reach(visit, climb.to, climb);
    for (const { place: goal } of goals) {
      const finish = graph.findFinish(place, goal);
      if (finish) reach(visit, goal, finish.climb);
    }
  }
  if (isCutByCost) return "out_of_range";
  if (graph.isTwoWay && costs.canClimb) for (const rest = exploreRegion(graph, [start], mover, () => false); !rest.next().done; ) yield;
  return "blocked";
}

/// Math.hypot у гарячому циклі вчетверо повільніший.
function findDistance(from: Vec3Mm, to: Vec3Mm): number {
  const x = to[0] - from[0];
  const y = to[1] - from[1];
  const z = to[2] - from[2];
  return Math.sqrt(x * x + y * y + z * z);
}

const DIAGONAL_EXTRA = Math.SQRT2 - 1;
/// На рівному полі сотні маршрутів мають однакову ціну: крихта ваги веде до мети, а не вшир.
const GOAL_PULL = 1.002;

function estimateRest(from: Place, goals: readonly Goal[]): number {
  let least = Infinity;
  for (const { place, end } of goals) {
    const rest = estimateWalk(from.at, place.at) + end.extraMm;
    if (rest < least) least = rest;
  }
  return least;
}

function estimateWalk(from: Vec3Mm, to: Vec3Mm): number {
  const dx = Math.abs(to[0] - from[0]);
  const dy = to[1] - from[1];
  const dz = Math.abs(to[2] - from[2]);
  const flat = Math.max(dx, dz) + DIAGONAL_EXTRA * Math.min(dx, dz);
  return Math.sqrt(flat * flat + dy * dy) * GOAL_PULL;
}

function unwind(last: Visit): Visit[] {
  const visits: Visit[] = [];
  /// Копії: позначки в самих місцях затре наступний пошук.
  for (let visit: Visit | null = last; visit; visit = visit.from) visits.push({ ...visit });
  return visits.reverse();
}

type Run = { points: Vec3Mm[]; isClimb: boolean };

/// Спрямляємо лише там, де місцевість однакова: пряма крізь багно не дешевша за обхід, який знайшов пошук.
function* smoothWalk(space: WorldSpace, visits: Visit[], body: Body, costs: Costs): Steps<WorldPath> {
  const runs: Run[] = [];
  const append = (isClimb: boolean, points: Vec3Mm[]) => {
    const last = runs[runs.length - 1];
    if (last?.isClimb === isClimb) last.points.push(...points);
    else runs.push({ isClimb, points: [last ? last.points[last.points.length - 1] : visits[0].place.at, ...points] });
  };
  const runEnds = listRunEnds(visits);
  let costMm = 0;
  let from = 0;
  while (from < visits.length - 1) {
    const next = visits[from + 1];
    const isSlope = next.climb?.isSlope === true;
    if (next.climb && !isSlope) {
      append(true, [...(next.climb.via ?? []), next.place.at]);
      costMm = spendClimb(costs, costMm, visits[from].place, next.climb) ?? Infinity;
      from += 1;
      continue;
    }
    const leap = yield* findFarthestStraight(space, visits, from, runEnds[from], body, costs, costMm, isSlope);
    append(isSlope, leap?.walked ?? (yield* goStraight(space, visits[from].place, next.place, body, costs, costMm, isSlope))?.points ?? [next.place.at]);
    costMm = leap?.cost ?? spendStep(costs, costMm, findDistance(visits[from].place.at, next.place.at), isSlope ? WALL : next.place, next.crowd);
    from = leap?.to ?? from + 1;
  }
  return { ...joinRuns(runs, visits[0].place.at), costMm: Math.round(costMm), supportId: visits[visits.length - 1].place.supportId };
}

/// Підйом і підхід спрощуються окремо: за межею між ними план знає, де лізуть.
function joinRuns(runs: readonly Run[], start: Vec3Mm): Pick<WorldPath, "points" | "climbs" | "lengthMm"> {
  const points = [roundVec(start)];
  const climbs: number[] = [];
  for (const run of runs)
    for (const point of dropStraightPoints(run.points).slice(1)) {
      if (run.isClimb) climbs.push(points.length);
      points.push(roundVec(point));
    }
  return { points, climbs, lengthMm: Math.round(measureLength(points)) };
}

/// Для кожного місця — останнє, до якого рухаються так само: ходою чи схилом.
function listRunEnds(visits: Visit[]): number[] {
  const ends = visits.map((_, index) => index + 1);
  for (let index = visits.length - 3; index >= 0; index -= 1) if (visits[index + 1].climb?.isSlope === visits[index + 2].climb?.isSlope && !isWallClimb(visits[index + 2])) ends[index] = ends[index + 1];
  return ends;
}

const isWallClimb = ({ climb }: Visit) => climb !== null && !climb.isSlope;

/// cost — загальна витрата маршруту до кінця відрізка.
type Straight = { points: Vec3Mm[]; cost: number };

/// Відрізок подвоюємо, доки він прямий, далі шукаємо межу діленням: на довгому маршруті це десятки перевірок замість тисяч.
function* findFarthestStraight(space: WorldSpace, visits: Visit[], from: number, limit: number, body: Body, costs: Costs, spentMm: number, isSlope: boolean): Steps<{ to: number; walked: Vec3Mm[]; cost: number } | null> {
  const tryStraight = function* (to: number): Steps<Straight | null> {
    const straight = yield* goStraight(space, visits[from].place, visits[to].place, body, costs, spentMm, isSlope);
    return straight && straight.cost - spentMm <= visits[to].cost - visits[from].cost + 20 ? straight : null;
  };
  let best: { to: number; walked: Vec3Mm[]; cost: number } | null = null;
  let [low, high] = [from + 1, limit + 1];
  for (let reach = 2; from + reach <= limit; reach = Math.min(reach * 2, Math.max(reach + 1, limit - from))) {
    yield;
    const straight = yield* tryStraight(from + reach);
    if (!straight) {
      high = from + reach;
      break;
    }
    best = { to: from + reach, walked: straight.points, cost: straight.cost };
    low = from + reach;
  }
  while (best && high - low > 1) {
    yield;
    const middle = (low + high) >> 1;
    const straight = yield* tryStraight(middle);
    if (straight) best = { to: middle, walked: straight.points, cost: straight.cost };
    [low, high] = straight ? [middle, high] : [low, middle];
  }
  return best;
}

/// Лише останній крок схилом виводить туди, де стоять.
function* goStraight(space: WorldSpace, from: Place, to: Place, body: Body, costs: Costs, spentMm: number, isSlope: boolean): Steps<Straight | null> {
  const points: Vec3Mm[] = [];
  let previous = from.at;
  let cost = spentMm;
  const samples = listSamples(from.at, to.at);
  for (const [index, [x, , z]] of samples.entries()) {
    if (index % LINE_REST_EVERY === LINE_REST_EVERY - 1) yield;
    const isStanding = !isSlope || (index === samples.length - 1 && !isSteep(to));
    const surface = isStanding ? space.findSurfaceNear([x, previous[1], z]) : findNearestSurface(space.listAllSurfaces(x, z).filter(isSteep), previous[1]);
    if (!surface) return null;
    const place = toPlace(x, z, surface);
    const crowd = costs.findCrowd(place);
    if (crowd === Infinity || !space.isBodyClear(place.at, body)) return null;
    cost = spendStep(costs, cost, findDistanceMm(previous, place.at), isSlope ? WALL : place, crowd);
    if (cost === Infinity) return null;
    points.push(place.at);
    previous = place.at;
  }
  return Math.abs(previous[1] - to.at[1]) <= 60 ? { points, cost } : null;
}
