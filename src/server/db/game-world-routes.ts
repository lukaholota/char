import { findActorBody } from "@/rules/world3d/actor-body";
import { finishStepsWithRests } from "@/rules/world3d/movement/steps";
import { warmWalkGraphs } from "@/rules/world3d/movement/warm-up";
import { stepWorldRoute, type PathRequest } from "@/rules/world3d/path";
import type { WorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { WorldActor } from "@/server/db/game-world-actors";

const SLICE_MS = 10;
const letOthersWork = () => new Promise<unknown>((resolve) => setImmediate(resolve));
const warmed = new WeakMap<WorldSpace, Set<string>>();

/// Довгий маршрут одного столу не тримає решту: між шматками сервер вертається до інших запитів.
export const findRouteInSteps = (space: WorldSpace, request: PathRequest, via: readonly Vec3Mm[]) => finishStepsWithRests(stepWorldRoute(space, request, via), letOthersWork, SLICE_MS);

/// Місця довкола учасників рахуються після читання світу, а не під час першої команди; раз на простір і учасника.
export function warmRoutes(space: WorldSpace, actors: readonly Pick<WorldActor, "id" | "at" | "size">[]): void {
  const known = warmed.get(space) ?? new Set<string>();
  warmed.set(space, known);
  const cold = actors.filter(({ id, size }) => !known.has(`${id}:${size}`));
  cold.forEach(({ id, size }) => known.add(`${id}:${size}`));
  if (cold.length) void finishStepsWithRests(warmWalkGraphs(space, cold.map(({ at, size }) => ({ at, body: findActorBody(size) }))), letOthersWork, SLICE_MS).catch(() => undefined);
}
