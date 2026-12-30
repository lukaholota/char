import { findActorBody } from "@/rules/world3d/actor-body";
import { finishStepsWithRests, type Steps } from "@/rules/world3d/movement/steps";
import { warmWalkGraphs } from "@/rules/world3d/movement/warm-up";
import type { WorldSpace } from "@/rules/world3d/space";
import type { WorldBase, WorldExtension } from "./world-extension";

const SLICE_MS = 4;
const REST_MS = 40;

/// Safari не має requestIdleCallback. timeout — щоб кадри руху не відклали прогрів назавжди.
const waitForIdle = () => new Promise<unknown>((resolve) => ("requestIdleCallback" in window ? requestIdleCallback(resolve, { timeout: REST_MS * 5 }) : setTimeout(resolve, REST_MS)));

/// Перший шлях після входу чи відчинених дверей не має чекати, доки порахуються місця довкола.
export function openWalkWarmUp({ stage }: Pick<WorldBase, "stage">): WorldExtension {
  let warming: Steps<void> | null = null;
  let warmedSpace: WorldSpace | null = null;
  let warmedKeys = "";
  return {
    showWorld({ actors }) {
      const movable = actors.filter(({ ability }) => ability);
      const keys = movable.map(({ key }) => key).join();
      if (stage.space === warmedSpace && keys === warmedKeys) return;
      [warmedSpace, warmedKeys] = [stage.space, keys];
      warming?.return();
      const steps = warmWalkGraphs(stage.walkSpace, movable.map(({ at, size }) => ({ at, body: findActorBody(size) })));
      warming = steps;
      void waitForIdle().then(() => finishStepsWithRests(steps, waitForIdle, SLICE_MS));
    },
    dispose: () => void warming?.return(),
  };
}
