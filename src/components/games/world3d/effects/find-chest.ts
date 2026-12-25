import type { Vector3 } from "three";
import type { CrewActor } from "../actors/actor-crew";
import { findZoneBound } from "../spell-field";
import type { EffectCue } from "./effect-cue";

/// Звідси чаклують, цілять і міряють ауру: приціл і показ мусять мати ту саму вершину.
export const CHEST_SHARE = 0.72;
export const findChest = ({ spot, figure }: Pick<CrewActor, "spot" | "figure">) => spot.clone().setY(spot.y + figure.height * CHEST_SHARE);

const SELF_METERS = 0.1;
/// Куди дивиться той, хто бʼє: на ціль, на середину кулі чи стовпа, а конус, лінія, куб і стіна ведуть до своєї середини, бо їхній початок — він сам. null — повертатися нема куди.
export function findAimSpot({ from, to, volume, targets }: Pick<EffectCue, "from" | "to" | "volume" | "targets">): Vector3 | null {
  if (!from || (!volume && !targets.length)) return null;
  const isRound = volume?.shape === "sphere" || volume?.shape === "cylinder";
  const spot = volume && !isRound ? findZoneBound(volume).center : to.clone();
  return Math.hypot(spot.x - from.x, spot.z - from.z) < SELF_METERS ? null : spot;
}
