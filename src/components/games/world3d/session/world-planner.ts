import { findActorBody } from "@/rules/world3d/actor-body";
import { addFall, findLostFlight } from "@/rules/world3d/combat/footing";
import { stepWorldRoute, type PathFailure, type PathResult, type WorldMoveMode, type WorldPath } from "@/rules/world3d/path";
import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import { countPassedPoints, listSlowdowns, planPath, type MoveBudget, type PathPlan } from "@/rules/world3d/path-plan";
import type { WorldTurnView } from "@/rules/world3d/protocol";
import type { WorldSpace } from "@/rules/world3d/space";
import { canAct } from "@/rules/world3d/turn";
import { roundVec, type Vec3Mm } from "@/rules/world3d/units";
import { buildMoveZones, type ZoneShape } from "@/rules/world3d/zone-space";
import type { ActorCrew, CrewActor } from "../actors/actor-crew";
import type { PlanCard } from "./world-hud-store";

export type PlannedMove = { key: string; actorRev: number; asked: Vec3Mm; via: Vec3Mm[]; goal: Vec3Mm; from?: Vec3Mm; mode: WorldMoveMode; path: WorldPath; plan: PathPlan; card: PlanCard };
export type PlanOutcome = { ok: true; move: PlannedMove } | { ok: false; message: string };

/// isMaster — межі ходи для нього немає, доки не хід самого учасника.
type PlanTerms = [space: WorldSpace, crew: ActorCrew, actor: CrewActor, asked: Vec3Mm, turn: WorldTurnView | null, extras?: PlanExtras];
type PlanExtras = { via?: readonly Vec3Mm[]; from?: Vec3Mm; isMaster?: boolean; zones?: readonly ZoneShape[] };
type Way = { mode: WorldMoveMode; found: PathResult; plan: PathPlan | null; budget: MoveBudget | null; share: number };

const SEARCH_LIMIT_MM = 150_000;
const LANDED_MM = 60;
const FAILURES: Record<PathFailure, string> = { blocked: "Туди не пройти", out_of_range: "Надто далеко", invalid: "Тут не стати" };
const findCrampedMessage = (isMaster: boolean) => `Тілу тут затісно: ${isMaster ? "переставте його на вільніше місце" : "вкажіть місце поруч або попросіть майстра переставити"}`;

export const planMove = (...terms: PlanTerms): PlanOutcome => finishSteps(stepMovePlan(...terms));

/// Той самий розрахунок, що й на сервері: показане місце зупинки збігається з підтвердженим.
export function* stepMovePlan(...[space, crew, actor, asked, turn, { via = [], from, isMaster = false, zones = [] } = {}]: PlanTerms): Steps<PlanOutcome> {
  if (!isMaster && actor.person.isDown) return { ok: false, message: `${actor.person.name} зараз не може діяти` };
  const isFree = isMaster && turn?.key !== actor.key;
  const modes = listModes(space, actor, asked, findActorBody(actor.view.size).height, isFree);
  if (!modes.length) return { ok: false, message: "Зараз не зрушити: швидкість 0" };
  const body = findActorBody(actor.view.size);
  const occupants = crew.list().filter((other) => other.key !== actor.key).map((other) => ({ at: other.view.at, body: findActorBody(other.view.size), isHostile: other.view.isFoe !== actor.view.isFoe, isIncapacitated: !canAct(other.person.conditions) }));
  const { budgetsMm, ...ability } = actor.view.ability ?? {};
  const walkLimitMm = budgetsMm?.walk === 0 && !isFree ? 0 : SEARCH_LIMIT_MM;
  const start = from ?? actor.view.at;
  const fall = findLostFlight(space, start, actor.view.mode, budgetsMm?.fly ?? Infinity);
  const findWay = (mode: WorldMoveMode) => stepWorldRoute(space, { from: fall?.at ?? start, goal: asked, body, mode, occupants, maxCostMm: SEARCH_LIMIT_MM, walkLimitMm, zones: buildMoveZones(zones, mode), ...ability }, via);
  const considerWay = function* (tried: WorldMoveMode): Steps<Way> {
    const [way, limit] = [yield* findWay(tried), findBudget(actor, turn, tried)];
    yield;
    const route = way.ok ? planPath(space, way.path, body, limit, tried, { ...ability, occupants, zones: buildMoveZones(zones, tried) }) : null;
    return { mode: tried, found: way, plan: route, budget: limit, share: route ? findShare(route, limit) : Infinity };
  };
  const { mode, found, plan, budget } = yield* chooseWay(modes, considerWay);
  if (!found.ok || !plan) {
    const reason = found.ok ? "blocked" : found.reason;
    const isCramped = reason === "blocked" && !space.isBodyClear(fall?.at ?? start, body);
    return { ok: false, message: isCramped ? findCrampedMessage(isMaster) : FAILURES[reason] };
  }
  const end = found.path.points.at(-1)!;
  const isBeyond = plan.turns > 1;
  const goal = isBeyond ? (plan.stop?.at ?? end) : end;
  const card = { costMm: plan.costMm, leftMm: budget && findLeftMm(budget), riseMm: end[1] - start[1], heightMm: budgetsMm?.fly ? findHeightMm(space, asked) : null, slowdowns: listSlowdowns(plan.steps), isBeyond, canStop: !isBeyond || plan.stop !== null, turns: plan.turns, ...(mode === "climb" && !actor.view.ability?.ownSpeeds.includes("climb") ? { isHandClimb: true as const } : {}) };
  const passed = isBeyond && plan.stop ? via.slice(0, countPassedPoints(plan, plan.stop, via)) : [...via];
  /// Зупинка посеред стрибка буває лише на підході до нього.
  return { ok: true, move: { key: actor.key, actorRev: actor.view.revision, asked, via: passed, goal: roundVec(goal), from, mode: isBeyond && mode === "jump" && !passed.length ? "walk" : mode, path: addFall(found.path, start, fall), plan, card } };
}

export const isAloft = (space: WorldSpace, { view }: CrewActor) => view.mode === "fly" && !space.findSurfaceNear(view.at, LANDED_MM);

function findHeightMm(space: WorldSpace, [x, y, z]: Vec3Mm): number | null {
  const floors = space.listSurfaces(x, z).filter((surface) => surface.y <= y + LANDED_MM);
  return floors.length ? Math.max(0, y - Math.max(...floors.map((floor) => floor.y))) : null;
}

/// Поза своїм ходом межі немає. «Ривок» уже враховано в межі режиму.
function findBudget({ key, view }: CrewActor, turn: WorldTurnView | null, mode: WorldMoveMode): MoveBudget | null {
  const limits = view.ability?.budgetsMm;
  if (turn?.key !== key || !limits) return null;
  const toBudget = (wholeMm: number) => ({ wholeMm, leftMm: Math.max(0, wholeMm - turn.spentMm) });
  return { ...toBudget(limits[mode]), walk: toBudget(limits.walk) };
}

/// Пливучи, можна дотратити й ходьбу, якщо її межа більша.
const findLeftMm = ({ leftMm, walk }: MoveBudget) => Math.max(leftMm, walk?.leftMm ?? 0);

/// Частка решти руху; понад 1 — цього ходу не дійти.
function findShare({ costMm, turns }: PathPlan, budget: MoveBudget | null): number {
  const share = budget && costMm > 0 ? costMm / findLeftMm(budget) : 0;
  return turns > 1 ? Math.max(share, 1 + Number.EPSILON) : Math.min(share, 1);
}

/// Пішки, а де не пройти — стрибком чи вгору стіною; крилатий злітає, а під воду пірнають.
function listModes(space: WorldSpace, actor: CrewActor, goal: Vec3Mm, height: number, isFree: boolean): WorldMoveMode[] {
  const { view } = actor;
  const isDeep = [goal, view.at].some((at) => (space.findWaterTop(at) ?? -Infinity) - at[1] > height);
  const wings: WorldMoveMode[] = view.ability?.budgetsMm.fly ? ["fly"] : [];
  const modes: WorldMoveMode[] = isAloft(space, actor) ? ["fly", "walk"] : isDeep ? ["swim", "walk", ...wings] : ["walk", ...wings, "jump", "climb"];
  return modes.filter((mode) => (isFree && mode === "walk") || view.ability?.budgetsMm[mode] !== 0);
}

/// Перший спосіб, що вкладається в решту руху; якщо жоден — той, що забирає меншу її частку. Стрибати й лізти варто лише там, де інакше не пройти.
function* chooseWay(modes: readonly WorldMoveMode[], consider: (mode: WorldMoveMode) => Steps<Way>): Steps<Way> {
  let best = yield* consider(modes[0]);
  for (const mode of modes.slice(1)) {
    if (best.share <= 1) break;
    const isLastResort = mode === "jump" || mode === "climb";
    if (isLastResort && (best.found.ok || best.found.reason !== "blocked")) continue;
    const way = yield* consider(mode);
    if (way.share < best.share || (way.found.ok && !best.found.ok)) best = way;
  }
  return best;
}
