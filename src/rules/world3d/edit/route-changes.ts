import { findActorBody } from "../actor-body";
import { groupBuildingZones } from "../building-zones";
import { listEntranceSpots } from "../inspect";
import { findPassagePlace, findPassageTarget } from "../mechanisms";
import { findFreePlace } from "../movement/place";
import { listLastPlaces } from "../movement/regions";
import type { Steps } from "../movement/steps";
import { findWalkGraph, toPlace, type Place, type WalkGraph } from "../movement/walk-graph";
import { buildOpeningKey, EMPTY_RUNTIME, type SlabNode, type WorldDocument, type WorldNode, type WorldRuntime, type ZoneNode } from "../nodes";
import { stepWorldRoute } from "../path";
import { buildWorldSpace, type Body, type WorldSpace } from "../space";
import { findDistanceMm, placeLocal, type Vec3Mm } from "../units";

/// atBefore — де герой стоїть зараз, atAfter — куди стане після публікації; null — місця нема, про це каже перевірка фігур.
export type RouteHero = { id: string; size: string; atBefore: Vec3Mm; atAfter: Vec3Mm | null };
/// place — місце, passage — двері чи драбина. node — з чернетки.
export type RouteChange =
  | { kind: "stranded"; heroId: string; at: Vec3Mm }
  | { kind: "lost" | "gained"; target: "place" | "passage"; key: string; node: WorldNode; opening?: "door" | "arch"; at: Vec3Mm };

/// reached — усі місця, куди пішки доходять від входів.
type RouteWorld = { document: WorldDocument; space: WorldSpace; graph: WalkGraph; starts: Vec3Mm[]; reached: Set<Place> };
/// sides — де можна стати з кожного боку.
type Passage = { key: string; node: WorldNode; opening?: "door" | "arch"; at: Vec3Mm; sides: [Vec3Mm[], Vec3Mm[]] };

const HERO = findActorBody("MEDIUM");
/// Найбільший світ навскоси, туди й у обхід.
const FAR_MM = 2_000_000;
const DOOR_SIDE_MM = HERO.radius + 200;
const LADDER_SIDE_MM = 750;
const FOOTING_REACH_MM = 700;
const REST_EVERY = 32;
/// Двері, до яких на той бік треба обходити дім, проходом не є.
const DETOUR_MM = 4000;

/// Замкнене можна відчинити, тож маршрут рветься лише там, де проходу немає зовсім.
export function* stepRouteChanges(before: WorldDocument, after: WorldDocument, heroes: readonly RouteHero[], report: (change: RouteChange) => void): Steps<void> {
  const was = yield* openRouteWorld(before);
  const now = yield* openRouteWorld(after);
  if (!was.starts.length || !now.starts.length) return;
  yield* reportStranded(was, now, heroes, report);
  yield* reportPlaces(was, now, report);
  yield* reportPassages(was, now, report);
}

function* openRouteWorld(document: WorldDocument): Steps<RouteWorld> {
  const space = buildWorldSpace(document.nodes, openEverything(document.nodes));
  yield;
  const zones = document.nodes.filter((node): node is ZoneNode => node.kind === "zone");
  const starts = zones.filter(({ use }) => use === "entrance").flatMap((zone) => listEntranceSpots(zone, space, 1));
  const world: RouteWorld = { document, space, graph: findWalkGraph(space, HERO), starts, reached: new Set() };
  for (const start of starts) yield* spreadFrom(world, start);
  /// За порталом починається нова місцевість, а в ній може бути ще один портал.
  let waiting = zones.filter((zone) => findPassageTarget(zone, document.nodes));
  for (let hasOpened = starts.length > 0; hasOpened; ) {
    hasOpened = false;
    for (const zone of waiting) {
      const [here, there] = [findPassagePlace(space, zone, HERO, []), findPassagePlace(space, findPassageTarget(zone, document.nodes)!, HERO, [])];
      yield;
      if (!here || !there || !isReached(world, [here.at])) continue;
      starts.push(there.at);
      yield* spreadFrom(world, there.at);
      waiting = waiting.filter((other) => other !== zone);
      hasOpened = true;
    }
  }
  return world;
}

/// Один обхід на світ замість окремого пошуку до кожних дверей.
function* spreadFrom({ space, graph, reached }: RouteWorld, start: Vec3Mm): Steps<void> {
  const surface = space.findSurfaceNear(start);
  const queue = surface ? [toPlace(start[0], start[2], surface)] : [];
  let count = 0;
  for (const place of queue) {
    for (const next of [...graph.listSteps(place), ...graph.listClimbs(place, false).map(({ to }) => to)]) {
      if (reached.has(next)) continue;
      reached.add(next);
      queue.push(next);
    }
    count += 1;
    if (count % REST_EVERY === 0) yield;
  }
}

function openEverything(nodes: readonly WorldNode[]): WorldRuntime {
  const keys = nodes.flatMap((node) => (node.kind === "wall" ? node.openings.map(({ id }) => buildOpeningKey(node.id, id)) : node.kind === "hatch" ? [node.id] : []));
  return { ...EMPTY_RUNTIME, openings: Object.fromEntries(keys.map((key) => [key, "open" as const])) };
}

function* hasRoute(space: WorldSpace, from: Vec3Mm, goal: Vec3Mm, body: Body, maxCostMm = FAR_MM): Steps<boolean> {
  return (yield* stepWorldRoute(space, { from, goal, body, mode: "walk", maxCostMm }, [])).ok;
}

function isReached({ space, graph, reached }: RouteWorld, goals: readonly Vec3Mm[]): boolean {
  const places = goals.flatMap((goal) => {
    const surface = space.findSurfaceNear(goal);
    return surface ? [toPlace(goal[0], goal[2], surface)] : [];
  });
  return listLastPlaces(graph, places).some((place) => reached.has(place));
}

function* reportStranded(was: RouteWorld, now: RouteWorld, heroes: readonly RouteHero[], report: (change: RouteChange) => void): Steps<void> {
  const canLeave = function* ({ space, starts }: RouteWorld, at: Vec3Mm, size: string): Steps<boolean> {
    for (const start of starts) if (yield* hasRoute(space, at, start, findActorBody(size))) return true;
    return false;
  };
  for (const { id, size, atBefore, atAfter } of heroes)
    if (atAfter && !(yield* canLeave(now, atAfter, size)) && (yield* canLeave(was, atBefore, size))) report({ kind: "stranded", heroId: id, at: atAfter });
}

function* reportPlaces(was: RouteWorld, now: RouteWorld, report: (change: RouteChange) => void): Steps<void> {
  const old = new Map(was.document.nodes.map((node) => [node.id, node]));
  for (const node of listPlaces(now.document)) {
    const known = old.get(node.id);
    const [isOpen, wasOpen] = [yield* isPlaceReached(now, node), known !== undefined && (yield* isPlaceReached(was, known))];
    if (isOpen !== wasOpen) report({ kind: isOpen ? "gained" : "lost", target: "place", key: node.id, node, at: node.at });
  }
}

function* isPlaceReached(world: RouteWorld, node: WorldNode): Steps<boolean> {
  const place = node.kind === "zone" ? findPassagePlace(world.space, node, HERO, []) : findFreePlace(world.space, node.at, HERO);
  yield;
  return place !== null && isReached(world, [place.at]);
}

/// Поверх будинку — його найбільша підлога, а будівля з кількох крил — одне місце.
function listPlaces({ nodes }: WorldDocument): WorldNode[] {
  const floors = new Map<string, SlabNode>();
  const findArea = ({ size }: SlabNode) => size[0] * size[2];
  for (const node of nodes) {
    if (node.kind !== "slab" || !node.level) continue;
    const key = `${node.group ?? ""}:${node.level}`;
    const known = floors.get(key);
    if (!known || findArea(node) > findArea(known)) floors.set(key, node);
  }
  const zones = nodes.filter((node): node is ZoneNode => node.kind === "zone");
  const buildings = groupBuildingZones(zones.filter(({ use }) => use === "interior")).map(([wing]) => wing);
  return [...zones.filter(({ use }) => ["exit", "portal", "descent"].includes(use)), ...buildings, ...floors.values()];
}

/// Спершу те, що перекрили чи відкрили на місці, далі — двері, до яких тепер інакше доходять.
function* reportPassages(was: RouteWorld, now: RouteWorld, report: (change: RouteChange) => void): Steps<void> {
  const [old, fresh] = [was, now].map(({ document }) => new Map(listPassages(document.nodes).map((passage) => [passage.key, passage])));
  const [oldIds, freshIds] = [was, now].map(({ document }) => new Set(document.nodes.map(({ id }) => id)));
  const further: RouteChange[] = [];
  for (const key of new Set([...fresh.keys(), ...old.keys()])) {
    const known = (fresh.get(key) ?? old.get(key))!;
    if (!freshIds.has(known.node.id)) continue;
    /// Отвору вже чи ще нема, а стіна стоїть: дивимося, чи пройти на тому самому місці.
    const before = old.get(key) ?? (oldIds.has(known.node.id) ? known : null);
    const after = fresh.get(key) ?? known;
    const [wasReached, isStillReached] = [before !== null && isPassageReached(was, before), isPassageReached(now, after)];
    yield;
    const wasOpen = wasReached && (yield* isPassable(was, before!));
    const isOpen = isStillReached && (yield* isPassable(now, after));
    if (wasOpen === isOpen) continue;
    const { node, opening, at } = after;
    const change: RouteChange = { kind: isOpen ? "gained" : "lost", target: "passage", key, node, at, ...(opening ? { opening } : {}) };
    if (wasReached && isStillReached) report(change);
    else further.push(change);
  }
  further.forEach(report);
}

function* isPassable({ space }: RouteWorld, { sides }: Passage): Steps<boolean> {
  const [near, far] = sides.map((points) => findFooting(space, points));
  return near !== null && far !== null && (yield* hasRoute(space, near, far, HERO, findDistanceMm(near, far) * 2 + DETOUR_MM));
}

const isPassageReached = (world: RouteWorld, { sides }: Passage) => isReached(world, sides.map((points) => findFooting(world.space, points)).filter((at) => at !== null));

function findFooting(space: WorldSpace, points: readonly Vec3Mm[]): Vec3Mm | null {
  for (const [x, y, z] of points) {
    const surface = space.findSurfaceNear([x, y, z], FOOTING_REACH_MM);
    if (surface && space.isBodyClear([x, surface.y, z], HERO)) return [x, surface.y, z];
  }
  return null;
}

function listPassages(nodes: readonly WorldNode[]): Passage[] {
  return nodes.flatMap((node): Passage[] => {
    if (node.kind === "ladder") {
      const listEnds = (y: number) => [-LADDER_SIDE_MM, LADDER_SIDE_MM].map((away) => placeLocal(node.at, node.yaw, [0, y, away]));
      return [{ key: node.id, node, at: node.at, sides: [listEnds(0), listEnds(node.size[1])] }];
    }
    if (node.kind !== "wall") return [];
    return node.openings.flatMap(({ id, kind, at, sill }): Passage[] => {
      if (kind === "window") return [];
      const place = (away: number) => placeLocal(node.at, node.yaw, [at, sill, away]);
      const side = node.size[2] / 2 + DOOR_SIDE_MM;
      return [{ key: buildOpeningKey(node.id, id), node, opening: kind, at: place(0), sides: [[place(-side)], [place(side)]] }];
    });
  });
}
