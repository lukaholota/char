import type { Body, WorldSpace } from "../space";
import type { Vec3Mm } from "../units";
import type { Steps } from "./steps";
import { findWalkGraph, toPlace, type Place, type WalkGraph } from "./walk-graph";

export type WarmStart = { at: Vec3Mm; body: Body };

const REACH_MM = 900;
/// Місця живуть разом із простором, тож гріємо околицю учасників, а не весь світ.
const MAX_PLACES = 14_000;
const REST_EVERY = 32;

/// Те, що інакше чекав би перший пошук: місця навколо учасників, сусіди та стіни, якими можна лізти. На сам маршрут не впливає; спинити можна будь-коли.
export function* warmWalkGraphs(space: WorldSpace, starts: readonly WarmStart[]): Steps<void> {
  for (const { graph, places } of listByBody(space, starts)) yield* warmAround(graph, places);
}

function listByBody(space: WorldSpace, starts: readonly WarmStart[]): { graph: WalkGraph; places: Place[] }[] {
  const byGraph = new Map<WalkGraph, Place[]>();
  for (const { at, body } of starts) {
    const [graph, surface] = [findWalkGraph(space, body), space.findSurfaceNear(at, REACH_MM)];
    byGraph.set(graph, [...(byGraph.get(graph) ?? []), ...(surface ? [toPlace(at[0], at[2], surface)] : [])]);
  }
  return [...byGraph].map(([graph, places]) => ({ graph, places }));
}

function* warmAround(graph: WalkGraph, starts: readonly Place[]): Steps<void> {
  const seen = new Set<Place>(starts);
  let warmed = 0;
  for (const canClimbWalls of [false, true])
    for (const place of seen) {
      if (seen.size < MAX_PLACES) for (const to of graph.listSteps(place)) seen.add(to);
      if (canClimbWalls) yield* graph.feelWalls(place);
      for (const { to } of graph.listClimbs(place, canClimbWalls)) if (seen.size < MAX_PLACES) seen.add(to);
      warmed += 1;
      if (warmed % REST_EVERY === 0) yield;
    }
}
