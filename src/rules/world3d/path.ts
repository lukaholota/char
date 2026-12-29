import type { Ruleset } from "@/rules/spell-buffs";
import { findDivingPath, findFlyingPath } from "./movement/air-path";
import { rateObstacles, type MoveZone, type RatedObstacle } from "./movement/crowd";
import { findJumpingPath } from "./movement/jump";
import { buildPace, type Limits, type Pace } from "./movement/pace";
import { finishSteps, type Steps } from "./movement/steps";
import { findWalkingPath } from "./movement/walk-path";
import type { Body, WorldSpace } from "./space";
import type { Vec3Mm } from "./units";

export const WORLD_MOVE_MODES = ["walk", "fly", "climb", "swim", "jump"] as const;
export type WorldMoveMode = (typeof WORLD_MOVE_MODES)[number];
export const WAYPOINTS_LIMIT = 12;
export const GROUP_LIMIT = 12;
/// Хто стоїть на дорозі: чи пройти крізь нього й за яку ціну, вирішують розмір, ворожість і редакція. Зупинитися не можна в жодному.
export type Occupant = { at: Vec3Mm; body: Body; isHostile: boolean; isIncapacitated?: boolean };
/// maxCostMm — межа швидкості режиму, walkLimitMm — межа ходьби, коли в режиму є власна швидкість; витрата на обидві спільна.
/// ownSpeeds — що істота вміє власною швидкістю: без неї лазіння й плавання коштують удвічі. strength міряє стрибок.
export type PathRequest = {
  from: Vec3Mm; goal: Vec3Mm; body: Body; mode: WorldMoveMode;
  occupants?: readonly Occupant[]; maxCostMm?: number; walkLimitMm?: number; ownSpeeds?: readonly ("climb" | "swim")[]; strength?: number;
  isCrawling?: boolean; ruleset?: Ruleset; zones?: readonly MoveZone[];
};
/// climbs — номери точок, до яких лізуть, а не йдуть.
export type WorldPath = { points: Vec3Mm[]; climbs?: number[]; costMm: number; lengthMm: number; supportId: string | null };
export type PathFailure = "blocked" | "out_of_range" | "invalid";
export type PathResult = { ok: true; path: WorldPath } | { ok: false; reason: PathFailure };
/// Одна ділянка маршруту. effort — скільки місць ще можна оглянути: спільне на весь маршрут, щоб дванадцять точок не коштували дванадцяти пошуків.
export type Leg = Pick<PathRequest, "from" | "goal" | "body" | "mode" | "strength"> & { occupants: readonly RatedObstacle[]; pace: Pace; limits: Limits; isCrawling: boolean; effort: { left: number } };

const DEFAULT_MAX_COST_MM = 120_000;
/// Частка 1 — уся праця маршруту; пішки, у повітрі й під водою місце коштує різного часу, тож кожен пошук віднімає своє.
const ROUTE_EFFORT = 1;

const FINDERS: Record<WorldMoveMode, (space: WorldSpace, leg: Leg) => Steps<PathResult>> = {
  walk: findWalkingPath,
  climb: findWalkingPath,
  fly: findFlyingPath,
  jump: findJumpingPath,
  swim: (space, leg) => (isUnderwater(space, leg.goal) || isUnderwater(space, leg.from) ? findDivingPath(space, leg) : findWalkingPath(space, leg)),
};

const SURFACE_SWIM_MM = 1400;
const isUnderwater = (space: WorldSpace, point: Vec3Mm) => (space.findWaterTop(point) ?? -Infinity) - point[1] > SURFACE_SWIM_MM;

export const findWorldPath = (space: WorldSpace, request: PathRequest): PathResult => findWorldRoute(space, request, []);

/// Маршрут через проміжні точки: кожна ділянка — окремий пошук, межа руху спільна.
export const findWorldRoute = (space: WorldSpace, request: PathRequest, via: readonly Vec3Mm[]): PathResult => finishSteps(stepWorldRoute(space, request, via));

/// Той самий маршрут кроками. Між ними можуть іти інші пошуки, навіть у тому самому світі.
export function* stepWorldRoute(space: WorldSpace, request: PathRequest, via: readonly Vec3Mm[]): Steps<PathResult> {
  let leg = buildFirstLeg(request);
  let route: WorldPath | null = null;
  for (const goal of [...via, request.goal]) {
    const found = yield* FINDERS[request.mode](space, { ...leg, goal });
    if (!found.ok) return found;
    const { path } = found;
    route = route ? joinPaths(route, path) : path;
    leg = { ...leg, from: path.points[path.points.length - 1], limits: { ownMm: leg.limits.ownMm - path.costMm, footMm: leg.limits.footMm - path.costMm } };
  }
  return route ? { ok: true, path: route } : { ok: false, reason: "invalid" };
}

function buildFirstLeg(request: PathRequest): Leg {
  const { from, goal, body, mode, strength, isCrawling = false, occupants = [], zones = [], ruleset = "RULES_2014", maxCostMm = DEFAULT_MAX_COST_MM } = request;
  const pace = buildPace(request);
  const limits = pace.hasOwnSpeed ? { ownMm: maxCostMm, footMm: request.walkLimitMm ?? maxCostMm } : { ownMm: 0, footMm: maxCostMm };
  return { from, goal, body, mode, strength, isCrawling, pace, limits, occupants: rateObstacles(from, body, occupants, zones, ruleset), effort: { left: ROUTE_EFFORT } };
}

const joinPaths = (first: WorldPath, next: WorldPath): WorldPath => ({
  points: [...first.points, ...next.points.slice(1)], costMm: first.costMm + next.costMm, lengthMm: first.lengthMm + next.lengthMm, supportId: next.supportId,
  climbs: [...(first.climbs ?? []), ...(next.climbs ?? []).map((index) => index + first.points.length - 1)],
});
