import type { Leg, PathResult, WorldPath } from "../path";
import type { Body, WorldSpace } from "../space";
import { findDistanceMm, findFlatDistanceMm, roundVec, toMm, type Vec3Mm } from "../units";
import { findCrowdFactor, isTaken } from "./crowd";
import { listSamples, measureLength } from "./line";
import type { Steps } from "./steps";
import { BUDGET_SLACK_MM, findNearestWalk } from "./walk-path";

export type JumpReach = { longMm: number; highMm: number };

export const RUN_UP_MM = toMm(10);
const DEFAULT_STRENGTH = 10;
const ARC_STEP_MM = 300;
const ARC_LIFT = 0.18;
const DROP_LIMIT_MM = toMm(10) - 1;
/// Спершу рідке коло місць для відриву, а коли з нього не стрибнути — густе, лише з розбігом: між речами у дворі йому часто лишається вузький сектор.
const TAKEOFF_CIRCLES = [{ turns: 24, runs: [false, true] }, { turns: 72, runs: [true] }];
type TakeoffCircle = (typeof TAKEOFF_CIRCLES)[number];
const MAX_TAKEOFFS = 12;
/// Обмацати одне місце — дуга й розбіг — коштує як 1/1500 усієї праці маршруту.
const SPOT_EFFORT = 1 / 1500;

/// Обидві редакції: у довжину — футів стільки, скільки Сили, у висоту — 3 + модифікатор; без розбігу 10 футів — половина.
export function findJumpReach(strength: number, hasRunUp: boolean): JumpReach {
  const share = hasRunUp ? 1 : 0.5;
  return { longMm: toMm(strength * share), highMm: toMm(Math.max(0, 3 + Math.floor((strength - 10) / 2)) * share) };
}

type Takeoff = { at: Vec3Mm; runFrom: Vec3Mm | null; arc: Vec3Mm[]; costMm: number };
/// Місце для відриву, ще не перевірене: leastMm — менше за цю ціну через нього не стрибнути.
type Spot = { at: Vec3Mm; runFrom: Vec3Mm | null; reach: JumpReach; leastMm: number };

/// Стрибок з місця, якщо сили досить; інакше — підхід, розбіг по прямій і відрив найближче до мети.
export function* findJumpingPath(space: WorldSpace, leg: Leg): Steps<PathResult> {
  const { body, occupants } = leg;
  const landing = space.findSurfaceNear(leg.goal);
  const start = space.findSurfaceNear(leg.from, 900);
  if (!landing || !start) return { ok: false, reason: "invalid" };
  const goal: Vec3Mm = [leg.goal[0], landing.y, leg.goal[2]];
  const from: Vec3Mm = [leg.from[0], start.y, leg.from[2]];
  if (!space.isBodyClear(goal, body) || isTaken(goal, body, occupants)) return { ok: false, reason: "blocked" };
  const maxCost = leg.limits.footMm;
  if (findDistanceMm(from, goal) > maxCost + BUDGET_SLACK_MM) return { ok: false, reason: "out_of_range" };
  const strength = leg.strength ?? DEFAULT_STRENGTH;
  const standing = buildTakeoff(space, leg, from, goal, null, findJumpReach(strength, false));
  if (standing) return finish(standing.arc, standing.costMm, landing.supportId, maxCost);
  const best = yield* findBestApproach(space, { ...leg, from }, goal, strength);
  return best ? finish(best.points, best.costMm, landing.supportId, maxCost) : { ok: false, reason: findDistanceMm(from, goal) > maxCost ? "out_of_range" : "blocked" };
}

function finish(points: Vec3Mm[], costMm: number, supportId: string, maxCost: number): PathResult {
  if (costMm > maxCost + BUDGET_SLACK_MM) return { ok: false, reason: "out_of_range" };
  return { ok: true, path: { points: points.map(roundVec), costMm: Math.round(costMm), lengthMm: Math.round(measureLength(points)), supportId } };
}

/// Беремо найдешевші на вигляд місця, з яких справді можна стрибнути, а котре з них ближче — каже один спільний пошук.
function* findBestApproach(space: WorldSpace, leg: Leg, goal: Vec3Mm, strength: number): Steps<Pick<WorldPath, "points" | "costMm"> | null> {
  for (const circle of TAKEOFF_CIRCLES) {
    const takeoffs = yield* listTakeoffs(space, leg, goal, strength, circle);
    if (!takeoffs.length) continue;
    const ends = takeoffs.map(({ at, runFrom, costMm }) => ({ at: runFrom ?? at, extraMm: costMm }));
    const walk = yield* findNearestWalk(space, { ...leg, mode: "walk" }, ends);
    if (!walk.ok) continue;
    const { runFrom, arc, costMm } = takeoffs[ends.indexOf(walk.end)];
    return { points: [...walk.path.points, ...(runFrom ? arc : arc.slice(1))], costMm: walk.path.costMm + costMm };
  }
  return null;
}

function* listTakeoffs(space: WorldSpace, leg: Leg, goal: Vec3Mm, strength: number, { turns, runs }: TakeoffCircle): Steps<Takeoff[]> {
  const spots: Spot[] = [];
  for (const isRunning of runs) spots.push(...(yield* listSpots(space, leg, goal, findJumpReach(strength, isRunning), isRunning, turns)));
  spots.sort((a, b) => a.leastMm - b.leastMm);
  const takeoffs: Takeoff[] = [];
  for (const spot of spots) {
    if (takeoffs.length === MAX_TAKEOFFS || leg.effort.left < 0 || spot.leastMm >= leg.limits.footMm + BUDGET_SLACK_MM) break;
    leg.effort.left -= SPOT_EFFORT;
    yield;
    if (spot.runFrom && !isRunClear(space, leg, spot.runFrom, spot.at)) continue;
    const takeoff = buildTakeoff(space, leg, spot.at, goal, spot.runFrom, spot.reach);
    if (takeoff) takeoffs.push(takeoff);
  }
  return takeoffs;
}

function* listSpots(space: WorldSpace, leg: Leg, goal: Vec3Mm, reach: JumpReach, isRunning: boolean, turns: number): Steps<Spot[]> {
  const spots: Spot[] = [];
  for (let turn = 0; turn < turns; turn += 1) {
    yield;
    const [dx, dz] = [Math.sin((turn / turns) * 2 * Math.PI), Math.cos((turn / turns) * 2 * Math.PI)];
    for (let far = Math.floor(reach.longMm / 250) * 250; far >= 500; far -= 250) {
      const [x, z] = [goal[0] + dx * far, goal[2] + dz * far];
      for (const { y } of space.listSurfaces(x, z)) {
        if (goal[1] - y > reach.highMm + 1 || y - goal[1] > DROP_LIMIT_MM || !space.isBodyClear([x, y, z], leg.body)) continue;
        const at: Vec3Mm = [x, y, z];
        const runFrom = isRunning ? findRunStart(space, at, [dx, dz]) : null;
        if (isRunning && !runFrom) continue;
        spots.push({ at, runFrom, reach, leastMm: findDistanceMm(leg.from, runFrom ?? at) + (runFrom ? RUN_UP_MM : 0) + far + Math.max(0, goal[1] - y) });
      }
    }
  }
  return spots;
}

/// Розбіг — рівно 10 футів по прямій у бік стрибка; важка місцевість чи перешкода його зриває.
function findRunStart(space: WorldSpace, at: Vec3Mm, [dx, dz]: readonly [number, number]): Vec3Mm | null {
  const [x, z] = [at[0] + dx * RUN_UP_MM, at[2] + dz * RUN_UP_MM];
  const surface = space.findSurfaceNear([x, at[1], z], 900);
  return surface && [x, surface.y, z];
}

function isRunClear(space: WorldSpace, { body, occupants }: Leg, from: Vec3Mm, to: Vec3Mm): boolean {
  let y = from[1];
  return space.isBodyClear(from, body) && listSamples(from, to).every(([x, , z]) => {
    const surface = space.findSurfaceNear([x, y, z]);
    if (!surface || surface.isDifficult) return false;
    y = surface.y;
    const point: Vec3Mm = [x, y, z];
    return space.isBodyClear(point, body) && findCrowdFactor(point, body, occupants) === 1;
  }) && Math.abs(y - to[1]) <= 60;
}

function buildTakeoff(space: WorldSpace, { body, occupants }: Leg, at: Vec3Mm, goal: Vec3Mm, runFrom: Vec3Mm | null, reach: JumpReach): Takeoff | null {
  const flat = findFlatDistanceMm(at, goal);
  const rise = goal[1] - at[1];
  if (flat > reach.longMm + 1 || rise > reach.highMm + 1 || -rise > DROP_LIMIT_MM) return null;
  const lift = Math.min(reach.highMm, Math.max(0, rise) + flat * ARC_LIFT);
  const arc = [lift, reach.highMm, Math.max(0, rise)].map((peak) => buildArc(at, goal, peak)).find((points) => isArcClear(space, body, points) && points.every((point) => findCrowdFactor(point, body, occupants) !== Infinity));
  if (!arc) return null;
  const landing = space.findSurfaceNear(goal);
  const costMm = flat + Math.max(0, rise) + (runFrom ? findDistanceMm(runFrom, at) : 0) + (landing?.isDifficult ? Math.min(flat, body.radius) : 0);
  return { at, runFrom, arc, costMm };
}

/// Парабола від відриву до приземлення з вершиною на peak над відривом.
function buildArc(from: Vec3Mm, to: Vec3Mm, peak: number): Vec3Mm[] {
  const rise = to[1] - from[1];
  const top = Math.max(peak, rise, 1);
  const up = Math.sqrt(top) + Math.sqrt(top - rise);
  const count = Math.max(4, Math.ceil(findFlatDistanceMm(from, to) / ARC_STEP_MM));
  return Array.from({ length: count + 1 }, (_, index) => {
    const share = index / count;
    const y = index === count ? to[1] : from[1] + 2 * Math.sqrt(top) * up * share - up * up * share * share;
    return [from[0] + (to[0] - from[0]) * share, y, from[2] + (to[2] - from[2]) * share];
  });
}

const isArcClear = (space: WorldSpace, body: Body, points: Vec3Mm[]) => points.every((point) => space.isBodyClear(point, body));
