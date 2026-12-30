import { buildSpellSlug } from "@/lib/spell-link";
import { prisma } from "@/lib/prisma";
import { findActorBody } from "@/rules/world3d/actor-body";
import { PLAYER_DASHES } from "@/rules/world3d/combat/budget-offers";
import { addFall, findLostFlight } from "@/rules/world3d/combat/footing";
import { isLeapProfile } from "@/rules/world3d/combat/leap";
import { isTaken, type Obstacle } from "@/rules/world3d/movement/crowd";
import { listClosedDoors, listCrossedDoors, openDoors } from "@/rules/world3d/movement/doors";
import { isNearLine, measureLength } from "@/rules/world3d/movement/line";
import { checkTeleport, type Fall, findFreePlace, findGroupPlaces, findPushEnd, type Push, type StandingPlace, stayAtEdge } from "@/rules/world3d/movement/place";
import type { PathRequest, WorldMoveMode, WorldPath } from "@/rules/world3d/path";
import { findTrapEntry, samplePath } from "@/rules/world3d/mechanisms";
import type { ZoneNode } from "@/rules/world3d/nodes";
import { countPassedPoints, planPath } from "@/rules/world3d/path-plan";
import { buildActorKey, type WorldActorRef, type WorldCommand } from "@/rules/world3d/protocol";
import { isBodyInView } from "@/rules/world3d/sight/low-things";
import { STEP_UP_MM, type Body } from "@/rules/world3d/space";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { canAct, findDragMm, findFacing, findGroupGapMs, findMoveDurationMs, findSpendAfterChange } from "@/rules/world3d/turn";
import { findDistanceMm, findFlatDistanceMm, formatFeet, roundVec, toMm, toShownFeet, type Vec3Mm } from "@/rules/world3d/units";
import { blockRays, buildMoveZones, listSolidZones } from "@/rules/world3d/zone-space";
import { toAbilityView, type MoveStats, type WorldActor } from "@/server/db/game-world-actors";
import { loadShownSpace, readWorldRuntime, toJson } from "@/server/db/game-world-documents";
import { findKnownMoveStats } from "@/server/db/game-world-hero-sheets";
import { findPlayerScenes } from "@/server/db/game-world-party";
import { addTrap, findSprungTrap, listTrapsFor, refuseHeld } from "@/server/db/game-world-passages";
import { findRouteInSteps } from "@/server/db/game-world-routes";
import {
  findActor, isInTurn, listOccupants, placeActor, projectToken, refuse, refuseDown, refuseHelpless, refuseIdle, toColumns, toOccupant, toTurnColumns, type Plan, type Planned, type PlanResult, type Refusal, type Scene, type Transaction,
} from "@/server/db/game-world-scene";
import { findPlayerSight } from "@/server/db/game-world-sight";
import { canCommandActor, isActorShown, readTurnSpend, showScene, type StoredMove } from "@/server/db/game-worlds";

type CommandOf<Kind extends WorldCommand["kind"]> = Extract<WorldCommand, { kind: Kind }>;

const FREE_WALK_MM = 150_000;
const DEPARTURE = { reachMm: 400, lateMs: 3000 };
const NO_MOVE: MoveStats = { speeds: { walk: 0, fly: 0, climb: 0, swim: 0 }, strength: 10 };

export const findActorMoveStats = async (actor: WorldActor): Promise<MoveStats> => (await findKnownMoveStats([actor])).get(actor.id) ?? NO_MOVE;

export async function planMove(scene: Scene, { actor: ref, expect, goal, from, via = [], mode }: CommandOf<"move">): Promise<Planned> {
  const { viewer, combat } = scene;
  const actor = findActor(scene, ref);
  if (!actor) return refuse("gone");
  if (!canCommandActor(actor, viewer)) return refuse("forbidden");
  if (expect.actorRev !== actor.row.revision || expect.geometryKey !== scene.geometryKey) return refuse("stale");
  const isOwnTurn = isInTurn(scene, actor);
  if (combat && !isOwnTurn && !viewer.isGm) return refuse("out_of_turn");
  const refusal = refuseDown(scene, actor) ?? refuseHeld(scene, actor);
  if (refusal) return refusal;
  const isMeasured = isOwnTurn || !viewer.isGm || mode === "fly";
  const spend = readTurnSpend(actor, combat);
  const { budgetsMm, ...ability } = toAbilityView(await findActorMoveStats(actor), actor, spend.dashes);
  const budgetMm = isMeasured ? budgetsMm[mode] : FREE_WALK_MM;
  if (!budgetMm) return refuse("blocked");
  const doors = listClosedDoors(scene.whole.nodes, readWorldRuntime(scene.world.runtime));
  const space = doors.length ? loadShownSpace({ ...scene, runtime: openDoors(scene.runtime, doors) }) : scene.space;
  if (from && ((combat && isOwnTurn) || !isOnLiveWalk(space, actor, from))) return refuse("stale");
  const start = from ?? actor.at;
  const fall = findLostFlight(space, start, actor.row.moveMode as WorldMoveMode, budgetsMm.fly);
  const request: PathRequest = {
    from: fall?.at ?? start, goal, body: findActorBody(actor.size), mode, occupants: listOccupants(scene, actor, actor.isAlly), zones: buildMoveZones(scene.zones, mode), maxCostMm: isOwnTurn ? budgetMm - spend.spentMm : FREE_WALK_MM,
    walkLimitMm: isOwnTurn ? budgetsMm.walk - spend.spentMm : isMeasured && !budgetsMm.walk ? 0 : FREE_WALK_MM, ...ability,
  };
  const found = await findRouteInSteps(space, request, via);
  if (!found.ok) return refuse(found.reason);
  const walked = await stopEarly({ ...scene, space }, request, via, found.path, listTrapsFor(scene, actor));
  if (!walked) return refuse("blocked", CUT_SHORT);
  const path = addFall(walked.path, start, fall);
  const { points, costMm, supportId } = path;
  const walk = buildWalk(scene, actor, path, walked.mode);
  const message = [fall && describeFall(fall), walked.isCut && !walked.trap && CUT_SHORT].filter(Boolean).join(". ");
  const isStanding = points.length < 2;
  /// Прихований проходить, не видаючи себе дверима.
  const opened = actor.isHidden ? [] : listCrossedDoors(doors, points);
  const plan: Plan = {
    ...(opened.length ? { changeRuntime: (runtime) => openDoors(runtime, opened) } : {}),
    isHidden: actor.isHidden,
    outcome: describeOutcome([walked.path]),
    apply: async (tx) => {
      if (isStanding) return {};
      const actorRev = await saveMove(tx, scene, actor, walk, supportId, isOwnTurn && combat ? toTurnColumns(combat, { ...spend, spentMm: spend.spentMm + costMm }) : {});
      return { move: { points, costMm, durationMs: walk.durationMs, supportId, actorRev }, ...(message ? { message } : {}) };
    },
  };
  return addTrap(plan, walked.trap, actor);
}

/// Звернути можна лише з шляху, яким щойно йдуть: інакше «місце зараз» було б телепортом.
function isOnLiveWalk(space: Scene["space"], actor: WorldActor, at: Vec3Mm): boolean {
  const walk = actor.row.lastMove as StoredMove | null;
  if (!walk || Date.now() > walk.at + walk.durationMs + DEPARTURE.lateMs) return false;
  return isNearLine(walk.points, at, DEPARTURE.reachMm) && space.findSurfaceNear(at) !== null && space.isBodyClear(at, findActorBody(actor.size));
}

/// Те, об що спиняються поштовх, стрибок і телепортація.
const listObstacles = (scene: Scene, mover: WorldActor) => [...listOccupants(scene, mover, mover.isAlly), ...listSolidZones(scene.zones)];

const CUT_SHORT = "Далі не пройти";
const describeFall = ({ fallMm, dice }: Fall) => `Політ скінчився${fallMm ? `: падіння з ${formatFeet(fallMm)}` : ""}${dice ? `, ${dice}к6 шкоди` : ""}`;
const describeOutcome = (paths: readonly WorldPath[]) => paths.map(({ points, costMm }) => `${points[points.length - 1]}:${Math.round(costMm)}`).join("|");

type Walked = { path: WorldPath; mode: WorldMoveMode; isCut: boolean; trap: ZoneNode | null };

/// Прихований не міняє ні шляху, ні ціни: коли кінець припав на його місце, герой стає на останньому вільному перед ним (Р100). Так само перед межею пастки (Р104).
async function stopEarly({ space, unseen, zones }: Scene, request: PathRequest, via: readonly Vec3Mm[], path: WorldPath, traps: readonly ZoneNode[]): Promise<Walked | null> {
  const { from, body, mode, occupants = [] } = request;
  const hidden = unseen.map((actor) => toOccupant(actor, true));
  const isEndTaken = isTaken(path.points[path.points.length - 1], body, hidden);
  if (!isEndTaken && !traps.length) return { path, mode, isCut: false, trap: null };
  const plan = planPath(space, path, body, null, mode, request);
  const entry = findTrapEntry([from, ...plan.steps.map(({ at }) => at)], traps);
  if (!isEndTaken && !entry) return { path, mode, isCut: false, trap: null };
  const trap = entry?.trap ?? null;
  const isFree = (at: Vec3Mm) => !isTaken(at, body, [...occupants, ...hidden, ...(request.zones ?? []).filter(({ isSolid }) => isSolid)]);
  const isAfloat = mode === "fly" || mode === "swim";
  const steps = entry ? plan.steps.slice(0, entry.index - 1) : plan.steps;
  const stop = steps.findLast(({ at, costMm }) => costMm > 0 && isFree(at) && (isAfloat || space.findSurfaceNear(at, 60) !== null) && space.isBodyClear(at, body));
  const stay: Walked | null = trap && { path: { points: [from], costMm: 0, lengthMm: 0, supportId: space.findSurfaceNear(from)?.supportId ?? null }, mode, isCut: true, trap };
  if (!stop) return stay;
  const passed = via.slice(0, countPassedPoints(plan, stop, via));
  /// Зупинка посеред стрибка буває лише на підході до нього.
  const shortMode = mode === "jump" && !passed.length ? "walk" : mode;
  const short = await findRouteInSteps(space, { ...request, goal: roundVec(stop.at), mode: shortMode, zones: buildMoveZones(zones, shortMode) }, passed);
  if (!short.ok || !isFree(short.path.points[short.path.points.length - 1]) || findTrapEntry(samplePath([from, ...short.path.points]), traps)) return stay;
  return { path: short.path, mode: shortMode, isCut: true, trap };
}

const buildWalk = ({ document }: Scene, actor: WorldActor, { points, lengthMm }: Pick<WorldPath, "points" | "lengthMm">, mode: WorldMoveMode, waitMs = 0): StoredMove =>
  ({ points, durationMs: findMoveDurationMs(lengthMm + findDragMm({ points, mode }, document.nodes), mode, actor.conditions), mode, at: Date.now() + waitMs, isHidden: actor.isHidden });

type ExtraColumns = Partial<ReturnType<typeof toTurnColumns>> & { facing?: number; moveMode?: WorldMoveMode };

async function saveMove(tx: Transaction, scene: Scene, actor: WorldActor, move: StoredMove, supportId: string | null, extra: ExtraColumns = {}): Promise<number> {
  const at = move.points[move.points.length - 1];
  const { revision } = await tx.gameWorldActor.update({
    where: { id: actor.id },
    data: {
      ...toColumns(at), supportId, moveMode: move.mode, lastMove: toJson(move), revision: { increment: 1 }, updatedAt: new Date(),
      facing: findFacing(move.points[move.points.length - 2] ?? actor.at, at, actor.row.facing), ...extra,
    },
    select: { revision: true },
  });
  await projectToken(tx, scene.sceneId, actor.ref, at);
  return revision;
}

export async function planBudget(scene: Scene, { actor: ref, change }: CommandOf<"budget">): Promise<Planned> {
  const { viewer, combat } = scene;
  const actor = findActor(scene, ref);
  if (!actor) return refuse("gone");
  if (!canCommandActor(actor, viewer)) return refuse("forbidden");
  const refusal = change === "dash" ? refuseIdle(scene, actor) : refuseDown(scene, actor);
  if (refusal) return refusal;
  const isOwnTurn = isInTurn(scene, actor);
  if (!isOwnTurn && (change === "dash" || (combat && !viewer.isGm))) return refuse("out_of_turn");
  if (change === "stand" && !actor.conditions.includes("prone")) return refuse("stale");
  const before = readTurnSpend(actor, combat);
  if (change === "dash" && !viewer.isGm && before.dashes >= PLAYER_DASHES) return refuse("out_of_range", "Більше трьох ривків за хід дозволяє лише майстер");
  const { speeds } = await findActorMoveStats(actor);
  const spend = findSpendAfterChange(change, { speeds, conditions: actor.conditions, spend: before, isInTurn: isOwnTurn });
  if (!spend) return refuse("out_of_range");
  return {
    isHidden: actor.isHidden,
    changesRoom: change === "stand",
    apply: async (tx) => {
      if (isOwnTurn && combat) await tx.gameWorldActor.update({ where: { id: actor.id }, data: { ...toTurnColumns(combat, spend), updatedAt: new Date() } });
      if (change === "stand") await removeProne(tx, ref);
    },
  };
}

async function removeProne(tx: Transaction, ref: WorldActorRef): Promise<void> {
  if (ref.kind === "hero") await tx.$executeRaw`UPDATE game_session_member SET conditions = array_remove(conditions, 'prone') WHERE game_session_member_id = ${ref.memberId}`;
  else await tx.$executeRaw`UPDATE game_map_creature SET conditions = array_remove(conditions, 'prone') WHERE game_map_creature_id = ${ref.creatureId}`;
}

/// Дальність, місце й хід однакові для всіх; чи є заклинання й чи видно точку, сервер звіряє в гравця, а за майстра це вирішує він сам.
export async function planTeleport(scene: Scene, { actor: ref, goal, spell }: CommandOf<"teleport">): Promise<Planned> {
  const { viewer, combat, space } = scene;
  const actor = findActor(scene, ref);
  if (!actor) return refuse("gone");
  if (!canCommandActor(actor, viewer)) return refuse("forbidden");
  if (combat && !isInTurn(scene, actor)) return refuse("out_of_turn");
  const refusal = (canAct(actor.conditions) ? refuseDown(scene, actor) : refuseHelpless(actor)) ?? refuseHeld(scene, actor);
  if (refusal) return refusal;
  const profile = findSpatialProfile(actor.ruleset, spell);
  if (!profile || !isLeapProfile(profile)) return refuse("invalid", "Це заклинання не переносить");
  if (!viewer.isGm) {
    if (!(await knowsSpell(actor, spell))) return refuse("forbidden", "У героя немає цього заклинання");
    if (profile.blockedBy.includes("sight") && !(await isPlaceSeen(scene, actor, goal))) return refuse("blocked", "Цього місця не видно");
  }
  const check = checkTeleport(space, actor.at, goal, findActorBody(actor.size), toMm(profile.rangeFeet), listObstacles(scene, actor));
  if (!check.ok) return check.reason === "out_of_range" ? refuse("out_of_range", `Задалеко: дальність ${profile.rangeFeet} фт`) : refuse(check.reason, "Там не стати");
  const place = findPlaceBesideUnseen(scene, actor, check.place, toMm(profile.rangeFeet), findActorBody(actor.size), listObstacles(scene, actor));
  if (!place) return refuse("blocked", "Там не стати");
  return addTrap({ isHidden: actor.isHidden, apply: (tx) => placeActor(tx, scene, ref, place.at, place.supportId) }, findSprungTrap(scene, actor, [actor.at, place.at]), actor);
}

/// Місце здавалося вільним, а там прихований: заклинання вже витрачено, тож тіло опиняється поруч, у межах дальності.
export function findPlaceBesideUnseen(scene: Scene, actor: WorldActor, place: StandingPlace, rangeMm: number, body: Body, obstacles: readonly Obstacle[]): StandingPlace | null {
  const hidden = scene.unseen.map((other) => toOccupant(other, actor.isAlly));
  if (!isTaken(place.at, body, hidden)) return place;
  const beside = findFreePlace(scene.space, place.at, body, [...obstacles, ...hidden]);
  return beside && findDistanceMm(actor.at, beside.at) <= rangeMm ? beside : null;
}

/// Рядки листа вже містять і дароване видом чи рисою; речі — з їхніми заклинаннями. Комірку й приготування кімната не звіряє ні для чого.
export async function knowsSpell({ row }: WorldActor, key: string): Promise<boolean> {
  if (!row.member?.persId) return false;
  const pers = await prisma.pers.findUnique({
    where: { persId: row.member.persId },
    select: { persSpells: { select: { spell: { select: { engName: true } } } }, magicItems: { select: { magicItem: { select: { givesSpells: { select: { engName: true } } } } } } },
  });
  const spells = [...(pers?.persSpells.map(({ spell }) => spell) ?? []), ...(pers?.magicItems.flatMap(({ magicItem }) => magicItem.givesSpells) ?? [])];
  return spells.some(({ engName }) => buildSpellSlug(engName) === key);
}

/// Дивиться лише той, хто чаклує: очі решти героїв йому не допоможуть. У світі, відкритому всім, темряви на екрані немає, тож спиняють погляд лише стіни.
export async function isPlaceSeen({ viewer, world, whole, actors, unseen, space, zones }: Scene, traveller: WorldActor, goal: Vec3Mm, body = findActorBody(traveller.size)): Promise<boolean> {
  const at: Vec3Mm = [goal[0], space.findSurfaceNear(goal, STEP_UP_MM)?.y ?? goal[1], goal[2]];
  if (whole.settings.sight !== "heroes") {
    const viewerBody = { at: traveller.at, body: findActorBody(traveller.size), isProne: traveller.conditions.includes("prone") };
    return !traveller.conditions.includes("blinded") && isBodyInView(blockRays(space, zones), viewerBody, { at, body });
  }
  /// Хто стоїть за рогом зі смолоскипом, теж освітлює місце, як і в самому знімку.
  const others = [...actors, ...unseen].filter((actor) => isActorShown(actor, viewer)).map((actor) => (actor === traveller ? actor : { ...actor, ownerUserId: null }));
  const { seesAt } = await findPlayerSight(viewer.userId, world, whole, others, zones);
  return seesAt({ ...traveller, ownerUserId: null }, at);
}

export async function planPush(scene: Scene, { actor: ref, from, feet }: CommandOf<"push">): Promise<Planned> {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const actor = findActor(scene, ref);
  if (!actor) return refuse("gone");
  const away = [actor.at[0] - from[0], actor.at[2] - from[2]] as const;
  if (Math.hypot(...away) < 1) return refuse("invalid", "Незрозуміло, у який бік відкидати");
  const findEnd = (distanceMm: number) => findPushEnd(scene.space, actor.at, away, distanceMm, findActorBody(actor.size), listObstacles(scene, actor));
  const pushed = findEnd(toMm(feet));
  const line = pushed ? samplePath([actor.at, pushed.edge]) : [];
  const brink = findTrapEntry(line, listTrapsFor(scene, actor));
  const push = brink ? findEnd(findFlatDistanceMm(actor.at, line[brink.index - 1])) : pushed;
  if (!push) return refuse("invalid", "Там край світу");
  const end = (await staysAfloat(scene, actor, push.edge)) ? stayAtEdge(push, actor.at) : push;
  const text = describePushed(actor.name, end);
  const plan: Plan = { isHidden: actor.isHidden, apply: (tx) => applyPush(tx, scene, actor, end), ...(text ? { journal: { text, isForGm: !(await isKnownAtTable(scene, actor)) } } : {}) };
  return addTrap(plan, brink?.trap ?? findSprungTrap(scene, actor, samplePath([actor.at, ...end.points])), actor);
}

function describePushed(name: string, { movedMm, fallMm, slideMm }: Push): string | null {
  const parts = ([["відкинуто", movedMm], ["падіння", fallMm], ["зʼїзд схилом", slideMm]] as const).filter(([, mm]) => toShownFeet(mm) > 0);
  return parts.length ? `${name}: ${parts.map(([what, mm]) => `${what} на ${formatFeet(mm)}`).join(", ")}` : null;
}

/// Журнал один на весь стіл, тож істоту в ньому названо, лише коли її бачить кожен гравець сцени.
async function isKnownAtTable({ sessionId, sceneId, world, whole, actors, unseen, everyZone }: Scene, actor: WorldActor): Promise<boolean> {
  const watchers = [...(await findPlayerScenes(sessionId))].flatMap(([userId, openSceneId]) => (openSceneId === sceneId ? [userId] : []));
  if (actor.isHidden || !watchers.length) return false;
  if (actor.ref.kind === "hero") return true;
  const views = await Promise.all(watchers.map((userId) => showScene({ userId, isGm: false, isArchived: false }, world, whole, [...actors, ...unseen], everyZone)));
  return views.every((view) => view.actors.some(({ id }) => id === actor.id));
}

/// Той, хто летить чи пливе, від поштовху не падає на дно.
async function staysAfloat({ space }: Scene, actor: WorldActor, at: Vec3Mm): Promise<boolean> {
  if (actor.row.moveMode === "swim") return space.findWaterTop([at[0], at[1] - 1, at[2]]) !== null;
  return actor.row.moveMode === "fly" && toAbilityView(await findActorMoveStats(actor), actor, 0).budgetsMm.fly > 0;
}

async function applyPush(tx: Transaction, scene: Scene, actor: WorldActor, { points: landing, supportId, movedMm, stoppedBy, fallMm, dice, slideMm }: Push): Promise<PlanResult> {
  const moveMode = supportId ? "walk" : (actor.row.moveMode as WorldMoveMode);
  const points = [actor.at, ...landing];
  const lengthMm = measureLength(points);
  if (movedMm + fallMm + slideMm > 0) {
    await saveMove(tx, scene, actor, buildWalk(scene, actor, { points, lengthMm }, "fly"), supportId, { moveMode, facing: actor.row.facing });
  }
  return { push: { movedMm, stoppedBy, fallMm, dice }, ...(slideMm ? { message: `${actor.name} зʼїжджає схилом на ${formatFeet(slideMm)}` } : {}) };
}

export async function planGather(scene: Scene, { actors: refs, goal }: CommandOf<"gather">): Promise<Planned> {
  const { viewer, combat, space } = scene;
  const members = refs.flatMap((ref) => findActor(scene, ref) ?? []);
  if (members.length < refs.length) return refuse("gone");
  if (members.some((actor) => !canCommandActor(actor, viewer))) return refuse("forbidden");
  if (combat) return refuse("out_of_turn", "Загін ходить разом лише поза боєм");
  const helpless = members.map((actor) => refuseDown(scene, actor) ?? refuseHeld(scene, actor)).find((refusal) => refusal !== null);
  if (helpless) return helpless;
  const outsiders = scene.actors.filter((actor) => !members.includes(actor));
  const places = findGroupPlaces(space, goal, members.map((actor) => ({ key: buildActorKey(actor.ref), from: actor.at, body: findActorBody(actor.size) })), [...outsiders.map((actor) => toOccupant(actor, true)), ...listSolidZones(scene.zones)]);
  const homeless = members.find((actor) => !places.has(buildActorKey(actor.ref)));
  if (homeless) return refuse("occupied", `Тут не стане місця для всіх: ${homeless.name}`);
  const routes = await findGroupRoutes(scene, members, outsiders, places);
  return "reason" in routes ? routes : buildGatherPlan(scene, routes);
}

type GroupRoute = Walked & { actor: WorldActor };

async function findGroupRoutes(scene: Scene, members: readonly WorldActor[], outsiders: readonly WorldActor[], places: ReadonlyMap<string, StandingPlace>): Promise<GroupRoute[] | Refusal> {
  const stats = await findKnownMoveStats(members);
  const routes: GroupRoute[] = [];
  const zones = buildMoveZones(scene.zones, "walk");
  const settled: WorldActor[] = [...outsiders];
  for (const actor of members) {
    const goal = places.get(buildActorKey(actor.ref))?.at ?? actor.at;
    const { budgetsMm, ...ability } = toAbilityView(stats.get(actor.id) ?? NO_MOVE, actor, 0);
    if (!scene.viewer.isGm && !budgetsMm.walk) return refuse("blocked", `${actor.name} не може йти`);
    const fall = findLostFlight(scene.space, actor.at, actor.row.moveMode as WorldMoveMode, budgetsMm.fly);
    const request: PathRequest = { from: fall?.at ?? actor.at, goal, body: findActorBody(actor.size), mode: "walk", occupants: settled.map((other) => toOccupant(other, actor.isAlly)), zones, maxCostMm: FREE_WALK_MM, ...ability };
    const found = await findRouteInSteps(scene.space, request, []);
    if (!found.ok) return refuse(found.reason, `${actor.name} туди не дійде`);
    const walked = await stopEarly(scene, request, [], found.path, listTrapsFor(scene, actor));
    if (!walked) return refuse("blocked", CUT_SHORT);
    routes.push({ actor, ...walked, path: addFall(walked.path, actor.at, fall) });
    settled.push({ ...actor, at: walked.path.points[walked.path.points.length - 1] as WorldActor["at"] });
  }
  return routes.sort((a, b) => a.path.lengthMm - b.path.lengthMm);
}

function buildGatherPlan(scene: Scene, routes: readonly GroupRoute[]): Plan {
  const gapMs = findGroupGapMs(routes.map(({ path }) => path), scene.document.nodes);
  const plan: Plan = {
    isHidden: routes.every(({ actor }) => actor.isHidden),
    outcome: describeOutcome(routes.map(({ path }) => path)),
    apply: async (tx) => {
      for (const [index, { actor, path }] of routes.entries()) if (path.points.length > 1) await saveMove(tx, scene, actor, buildWalk(scene, actor, path, "walk", index * gapMs), path.supportId);
      return routes.some(({ isCut, trap }) => isCut && !trap) ? { message: CUT_SHORT } : {};
    },
  };
  return routes.filter(({ trap }) => trap).reduce((whole, { trap, actor }) => addTrap(whole, trap, actor), plan);
}
