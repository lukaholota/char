import { findCrowdFactor, isTaken, rateObstacles } from "./movement/crowd";
import { findPointAlong } from "./movement/line";
import { AIR, buildPace, DEEP, findReachMm, spendMove, WALL, widenLimits, type Factors, type Footing, type Limits } from "./movement/pace";
import type { Hazard } from "./nodes";
import type { PathRequest, WorldMoveMode, WorldPath } from "./path";
import type { Body, WorldSpace } from "./space";
import { findDistanceMm, findFlatDistanceMm, type Vec3Mm } from "./units";

/// factor — у скільки разів дорожчий рух; з повзанням, якщо воно додається до причини.
export type Slowdown = { reason: "swim" | "climb" | "terrain"; factor: number };
export type PathStep = { at: Vec3Mm; costMm: number; slowdown: Slowdown | null; hazard?: Hazard };
/// isOffGround — шлях не тримається поверхонь: дугу стрибка, політ і пірнання показують такими, як вони є.
export type PathPlan = { steps: PathStep[]; costMm: number; stop: PathStep | null; turns: number; isOffGround: boolean };

type Budget = { leftMm: number; wholeMm: number };
/// walk — межа ходьби поруч із власною швидкістю плавання чи лазіння: сушею йдуть за нею.
export type MoveBudget = Budget & { walk?: Budget };
type MoveTerms = Pick<PathRequest, "ownSpeeds" | "isCrawling" | "occupants" | "zones" | "ruleset">;
type PlanSpace = Pick<WorldSpace, "findSurfaceNear" | "isBodyClear" | "findWaterTop">;
type Stride = { at: Vec3Mm; lengthMm: number; factors: Factors; slowdown: Slowdown | null; hazard?: Hazard };

const STEP_MM = 150;
const GROUND_REACH_MM = 450;
const LANDED_MM = 60;
/// Сервер рахує той самий шлях наново до місця зупинки, тож лишаємо йому запас на округлення.
const STOP_MARGIN_MM = 80;
const ROUNDING_MM = 1;
const NO_LIMITS: Limits = { ownMm: Infinity, footMm: Infinity };

/// Розкладає шлях на кроки з ціною, щоб показати важкі ділянки й місце, де закінчиться рух цього ходу.
export function planPath(space: PlanSpace, path: WorldPath, body: Body, budget: MoveBudget | null, mode: WorldMoveMode = "walk", terms: MoveTerms = {}): PathPlan {
  const isOffGround = mode !== "walk" && mode !== "climb";
  const crowd = rateObstacles(path.points[0], body, terms.occupants ?? [], terms.zones ?? [], terms.ruleset ?? "RULES_2014");
  const pace = buildPace({ mode, ...terms });
  const strides = scaleStrides(listStrides(space, path, mode, isOffGround, (footing, at) => {
    const factor = findCrowdFactor(at, body, crowd);
    const factors = pace.findFactors(footing, factor);
    return { factors, slowdown: findSlowdown(footing, factor, factors) };
  }), path.costMm);
  const toLimits = (amount: keyof Budget): Limits => (budget ? (pace.hasOwnSpeed ? { ownMm: budget[amount], footMm: (budget.walk ?? budget)[amount] } : { ownMm: 0, footMm: budget[amount] }) : NO_LIMITS);
  const [left, whole] = [toLimits("leftMm"), toLimits("wholeMm")];
  const { costs, turns } = spendTurns(strides, left, whole);
  const steps = strides.map(({ at, slowdown, hazard }, index) => ({ at, slowdown, costMm: costs[index], ...(hazard && { hazard }) }));
  const costMm = costs.at(-1) ?? 0;
  if (turns === 1) return { steps, costMm, stop: null, turns, isOffGround };
  const { fitting } = spendTurns(strides, widenLimits(left, 1, -STOP_MARGIN_MM), whole);
  const canStop = ({ at, costMm: spentMm }: PathStep) =>
    spentMm > 0 && (mode === "fly" || mode === "swim" || space.findSurfaceNear(at, LANDED_MM) !== null) && space.isBodyClear(at, body) && !isTaken(at, body, crowd);
  return { steps, costMm, stop: steps.slice(0, fitting).reverse().find(canStop) ?? null, turns, isOffGround };
}

/// Проходить кроки хід за ходом: крок, на який не вистачило руху, ділиться між ходами. fitting — скільки кроків уклалось у перший.
function spendTurns(strides: readonly Stride[], first: Limits, whole: Limits): { costs: number[]; turns: number; fitting: number } {
  let [limits, turnMm, totalMm, turns, fitting] = [first, 0, 0, 1, strides.length];
  const walkOn = (lengthMm: number, factors: Factors) => {
    const spentMm = spendMove(turnMm, lengthMm, factors, limits);
    totalMm += spentMm - turnMm;
    turnMm = spentMm;
  };
  const costs = strides.map(({ lengthMm, factors }, index) => {
    let restMm = lengthMm;
    for (let reachMm = findReachMm(turnMm, factors, limits); restMm > reachMm + ROUNDING_MM; reachMm = findReachMm(turnMm, factors, limits)) {
      if (turns === 1) fitting = index;
      walkOn(reachMm * (1 - 1e-9), factors);
      restMm -= reachMm;
      const isStuck = findReachMm(0, factors, whole) <= ROUNDING_MM;
      [limits, turnMm, turns] = [isStuck ? NO_LIMITS : whole, 0, isStuck ? Infinity : turns + 1];
    }
    walkOn(Math.min(restMm, findReachMm(turnMm, factors, limits) * (1 - 1e-9)), factors);
    return totalMm;
  });
  return { costs, turns, fitting };
}

/// Пошук міряв шлях дрібніше: вирівнюємо довжини, щоб сума збіглася з його ціною.
function scaleStrides(strides: Stride[], costMm: number): Stride[] {
  const rawMm = strides.reduce((sum, { lengthMm, factors }) => sum + lengthMm * Math.min(factors.own, factors.foot), 0);
  const scale = rawMm > 0 ? costMm / rawMm : 1;
  return strides.map((stride) => ({ ...stride, lengthMm: stride.lengthMm * scale }));
}

function listStrides(space: PlanSpace, { points, climbs = [] }: WorldPath, mode: WorldMoveMode, isOffGround: boolean, rate: (footing: Footing, at: Vec3Mm) => Pick<Stride, "factors" | "slowdown">): Stride[] {
  let last = points[0];
  return points.flatMap((to, index) => {
    const from = points[index - 1] ?? to;
    const isClimb = climbs.includes(index);
    const count = index === 0 ? 1 : Math.max(1, Math.ceil(findDistanceMm(from, to) / STEP_MM));
    return Array.from({ length: count }, (_, part): Stride => {
      const flat = findPointAlong(from, to, (part + 1) / count);
      const ground = mode === "fly" || mode === "jump" ? null : space.findSurfaceNear(flat, GROUND_REACH_MM);
      const at: Vec3Mm = isOffGround || isClimb || part + 1 === count ? flat : [flat[0], ground?.y ?? flat[1], flat[2]];
      const lengthMm = findDistanceMm(last, at);
      last = at;
      /// Стрибок і політ поверхні не торкаються, крім кінця: саме там видно, куди опустилися.
      const isLanding = index === points.length - 1 && part + 1 === count;
      const hazard = (isLanding ? (ground ?? space.findSurfaceNear(flat, LANDED_MM)) : ground)?.hazard;
      return { at, lengthMm, ...rate(isClimb ? WALL : findFooting(space, mode, at, ground), at), ...(hazard && { hazard }) };
    });
  });
}

const FLOOR: Footing = { isDifficult: false };

/// Хто пливе чи лізе власною швидкістю, того сповільнює лише зона чи натовп, а не сама вода чи стіна.
function findSlowdown({ isDeep, isWall, isDifficult }: Footing, crowd: number, { own, foot }: Factors): Slowdown | null {
  const isOwn = own !== Infinity;
  const reason = !isOwn && isDeep ? "swim" : !isOwn && isWall ? "climb" : crowd > 1 || (!isOwn && isDifficult) ? "terrain" : null;
  return reason && { reason, factor: Math.min(own, foot) };
}

/// Кожна причина один раз, з найбільшим множником, у порядку шляху. Перший крок — місце старту, за нього не платять.
export function listSlowdowns(steps: readonly Pick<PathStep, "slowdown">[]): Slowdown[] {
  const worst = new Map<Slowdown["reason"], Slowdown>();
  for (const { slowdown } of steps.slice(1)) if (slowdown && slowdown.factor > (worst.get(slowdown.reason)?.factor ?? 0)) worst.set(slowdown.reason, slowdown);
  return [...worst.values()];
}

function findFooting(space: PlanSpace, mode: WorldMoveMode, at: Vec3Mm, ground: ReturnType<WorldSpace["findSurfaceNear"]>): Footing {
  if (mode === "fly") return AIR;
  if (mode !== "swim") return ground ?? FLOOR;
  if (ground && Math.abs(ground.y - at[1]) <= LANDED_MM) return ground;
  return space.findWaterTop(at) === null ? (ground ?? FLOOR) : DEEP;
}

const PASSED_MM = 2;
const PASSED_RISE_MM = 600;

/// Скільки проміжних точок лишилось позаду місця зупинки: решту сервер вів би далі, ніж є руху.
export function countPassedPoints({ steps }: Pick<PathPlan, "steps">, stop: PathStep, via: readonly Vec3Mm[]): number {
  const end = steps.indexOf(stop);
  let at = 0;
  for (const [index, point] of via.entries()) {
    at = steps.findIndex((step, order) => order >= at && findFlatDistanceMm(step.at, point) < PASSED_MM && Math.abs(step.at[1] - point[1]) < PASSED_RISE_MM);
    if (at < 0 || at >= end) return index;
  }
  return via.length;
}
