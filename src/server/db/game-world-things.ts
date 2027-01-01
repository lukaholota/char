import { findActorBody } from "@/rules/world3d/actor-body";
import { canTouchThing } from "@/rules/world3d/combat/touch";
import { findPulledState } from "@/rules/world3d/mechanisms";
import { buildOpeningKey, type WorldWeather } from "@/rules/world3d/nodes";
import { listWorldThings, type WorldThing } from "@/rules/world3d/things";
import { rotateFlat } from "@/rules/world3d/units";
import { digest, readWorldRuntime } from "@/server/db/game-world-documents";
import { isInTurn, refuse, refuseIdle, type Planned, type Refusal, type Scene } from "@/server/db/game-world-scene";
import { canCommandActor } from "@/server/db/game-worlds";

export function planOpening(scene: Scene, key: string, state: "open" | "closed" | "barred"): Planned {
  const thing = findThing(scene, key);
  if (!thing || thing.kind === "light" || thing.kind === "lever") return refuse("gone");
  if (!scene.viewer.isGm) {
    if (state === "barred") return refuse("forbidden");
    const refusal = refuseTouch(scene, thing);
    if (refusal) return refusal;
    if (isBarred(scene, key)) return refuse("locked");
  }
  if (isDoorwayBusy(scene, thing)) return refuse("occupied");
  const { isGm } = scene.viewer;
  return {
    changeRuntime: (runtime) => ({
      ...runtime, openings: { ...runtime.openings, [key]: state },
      ...(isGm && runtime.barred ? { barred: runtime.barred.filter((known) => known !== key) } : {}),
    }),
  };
}

/// Займає прохід той, хто стоїть у самій проймі, а не перед широкою брамою.
const isDoorwayBusy = ({ actors }: Scene, { at, yaw, width, depth }: WorldThing) =>
  actors.some((actor) => {
    const flat = rotateFlat(actor.at[0] - at[0], actor.at[2] - at[2], -yaw), edge = findActorBody(actor.size).radius / 2;
    return Math.abs(flat.x) < width / 2 + edge && Math.abs(flat.z) < depth / 2 + edge && Math.abs(actor.at[1] - at[1]) < Math.max(width, depth) / 2 + edge;
  });

/// Що саме перемикає важіль, гравцеві не показано: цілі беремо з повного світу. Стан пораховано тут, тож два смикання водночас дають той самий.
export function planPull(scene: Scene, nodeId: string): Planned {
  const { viewer, whole, world } = scene;
  const lever = findThing(scene, nodeId);
  if (lever?.kind !== "lever") return refuse("gone");
  const refusal = viewer.isGm ? null : refuseTouch(scene, lever);
  if (refusal) return refusal;
  const runtime = readWorldRuntime(world.runtime);
  const pulls = whole.nodes.flatMap((node) => (node.kind === "prop" && node.id === nodeId ? (node.pulls ?? []) : []));
  const pulled = findPulledState(whole.nodes, runtime, pulls);
  const isStuck = listWorldThings(whole.nodes, runtime).some((thing) => pulled.openings[thing.key] && pulled.openings[thing.key] !== thing.state && isDoorwayBusy(scene, thing));
  if (isStuck) return refuse("blocked", "Важіль не піддається");
  return {
    outcome: digest(pulled),
    changeRuntime: (now) => ({ ...now, openings: { ...now.openings, ...pulled.openings }, lights: { ...now.lights, ...pulled.lights }, barred: pulled.barred }),
    apply: async () => ({ message: "Важіль клацнув" }),
  };
}

export function planCurtain(scene: Scene, key: string, state: "open" | "drawn"): Planned {
  const thing = findThing(scene, key);
  if (thing?.isCurtained === undefined) return refuse("gone");
  const refusal = scene.viewer.isGm ? null : refuseTouch(scene, thing);
  return refusal ?? { changeRuntime: (runtime) => ({ ...runtime, curtains: { ...runtime.curtains, [key]: state } }) };
}

const findThing = ({ document, runtime }: Pick<Scene, "document" | "runtime">, key: string) => listWorldThings(document.nodes, runtime).find((thing) => thing.key === key);
/// Засув гравцеві не показано: він дізнається про нього, лише взявшись за двері.
const isBarred = ({ whole, world }: Scene, key: string) => findThing({ document: whole, runtime: readWorldRuntime(world.runtime) }, key)?.state === "barred";

/// У бою до речей береться лише той, чий хід.
function refuseTouch(scene: Scene, thing: WorldThing): Refusal | null {
  const { viewer, combat, space, document, actors } = scene;
  const acting = actors.filter((actor) => canCommandActor(actor, viewer) && (!combat || isInTurn(scene, actor)));
  if (combat && !acting.length) return refuse("out_of_turn");
  const near = acting.filter(({ at, size }) => canTouchThing(space, document.nodes, thing, at, findActorBody(size)));
  if (!near.length) return refuse("too_far");
  const refusals = near.map((actor) => refuseIdle(scene, actor));
  return refusals.includes(null) ? null : refusals[0];
}

export function planLight(scene: Scene, nodeId: string, state: "on" | "off"): Planned {
  const thing = findThing(scene, nodeId);
  if (thing?.kind !== "light") return refuse("gone");
  const refusal = scene.viewer.isGm ? null : refuseTouch(scene, thing);
  return refusal ?? { changeRuntime: (runtime) => ({ ...runtime, lights: { ...runtime.lights, [nodeId]: state } }) };
}

export function planHour(scene: Scene, hour: number | null): Planned {
  if (!scene.viewer.isGm) return refuse("forbidden");
  return { changeRuntime: ({ hour: _replaced, ...runtime }) => (hour === null ? runtime : { ...runtime, hour }) };
}

export function planWeather(scene: Scene, weather: WorldWeather | null): Planned {
  if (!scene.viewer.isGm) return refuse("forbidden");
  return { changeRuntime: ({ weather: _replaced, ...runtime }) => (weather === null ? runtime : { ...runtime, weather }) };
}

export function planReveal(scene: Scene, key: string, isRevealed: boolean): Planned {
  if (!scene.viewer.isGm) return refuse("forbidden");
  const isKnown = scene.document.nodes.some((node) => node.id === key || (node.kind === "wall" && node.openings.some((opening) => buildOpeningKey(node.id, opening.id) === key)));
  if (!isKnown) return refuse("gone");
  return {
    changeRuntime: (runtime) => {
      const others = runtime.revealed.filter((known) => known !== key);
      return { ...runtime, revealed: isRevealed ? [...others, key] : others };
    },
  };
}
