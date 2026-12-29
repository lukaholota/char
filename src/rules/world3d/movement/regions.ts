import type { Steps } from "./steps";
import type { Place, WalkGraph } from "./walk-graph";

/// hasWalls — чи лізуть стінами: пішки той самий світ ділиться на більше областей.
type Mover = { hasWalls: boolean; canClimb: boolean; findCrowd: (place: Place) => number };

const REST_EVERY = 32;
let regions = 0;

export const needsFeeling = (place: Place, { hasWalls, canClimb }: Pick<Mover, "hasWalls" | "canClimb">) => hasWalls && canClimb && !place.walls;

const listLeads = (graph: WalkGraph, place: Place, { hasWalls, canClimb }: Mover) => [...graph.listSteps(place), ...(canClimb ? graph.listClimbs(place, hasWalls).map(({ to }) => to) : [])];

export const listLastPlaces = (graph: WalkGraph, goals: readonly Place[]) => goals.flatMap((goal) => graph.listAround(goal).filter((place) => graph.findFinish(place, goal)));

/// Обходить усе, звідки й куди можна дійти, і позначає область числом у самих місцях: наступну відмову видно без пошуку, а памʼяті це не коштує. true — жодне місце не isFound, тобто дороги нема. Перепочинок true — обійдено ще REST_EVERY місць, false — посеред обмацування стін.
export function* exploreRegion(graph: WalkGraph, from: readonly Place[], mover: Mover, isFound: (place: Place) => boolean): Steps<boolean, boolean> {
  const [seen, crowded] = [new Set<Place>(), new Set<Place>()];
  const add = (place: Place) => {
    if (!seen.has(place) && !crowded.has(place)) (mover.findCrowd(place) === Infinity ? crowded : seen).add(place);
  };
  from.forEach(add);
  let explored = 0;
  for (const place of seen) {
    if (isFound(place)) return false;
    if (needsFeeling(place, mover)) for (const feeling = graph.feelWalls(place); !feeling.next().done; ) yield false;
    listLeads(graph, place, mover).forEach(add);
    explored += 1;
    if (explored % REST_EVERY === 0) yield true;
  }
  if (!mover.canClimb) return true;
  /// Хто стоїть посеред кімнати, той її не ділить; хто заступив двері — ділить, і лише доки стоїть.
  const { size } = seen;
  for (const place of crowded) listLeads(graph, place, mover).forEach(add);
  if (seen.size > size) return true;
  regions += 1;
  for (const place of [...seen, ...crowded]) place[mover.hasWalls ? "climbRegion" : "walkRegion"] = regions;
  return true;
}

/// true — дороги точно нема; false — ще невідомо.
export function isInOtherRegion(graph: WalkGraph, start: Place, goals: readonly Place[], mover: Mover): boolean {
  if (goals.some((goal) => graph.findFinish(start, goal))) return false;
  const [first, last] = [listLeads(graph, start, mover), listLastPlaces(graph, goals)];
  const isSplitBy = (key: "walkRegion" | "climbRegion") => first.every((from) => last.every((to) => from[key] !== to[key]));
  return isSplitBy("climbRegion") || (!mover.hasWalls && isSplitBy("walkRegion"));
}
