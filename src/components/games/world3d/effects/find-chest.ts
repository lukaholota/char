import { Vector3 } from "three";
import type { CrewActor } from "../actors/actor-crew";
import { findZoneBound } from "../spell-field";
import type { EffectCue } from "./effect-cue";

/// Звідси чаклують, цілять і міряють ауру: приціл і показ мусять мати ту саму вершину.
export const CHEST_SHARE = 0.72;
export const findChest = ({ spot, figure }: Pick<CrewActor, "spot" | "figure">) => spot.clone().setY(spot.y + figure.height * CHEST_SHARE);

const SELF_METERS = 0.1;
/// Дробильний промах іде повз край цілі праворуч від нападника; лезо не відводимо: його мах тоді, навпаки, зачіпає піднятий щит.
const MISS_CLEAR_METERS = 0.34;
const MEDIUM_RADIUS = 0.4;
/// Синус 50°: далі герой уже бив би не в бій, а вбік. Спрацьовує, лише коли ціль впритул або над головою.
const MAX_ASIDE_SINE = 0.77;
/// Куди дивиться той, хто бʼє: на ціль, на середину кулі чи стовпа, а конус, лінія, куб і стіна ведуть до своєї середини, бо їхній початок — він сам. null — повертатися нема куди.
export function findAimSpot({ from, to, volume, targets, spell, isShot, damageType }: Pick<EffectCue, "from" | "to" | "volume" | "targets" | "spell" | "isShot" | "damageType">): Vector3 | null {
  if (!from || (!volume && !targets.length)) return null;
  const isRound = volume?.shape === "sphere" || volume?.shape === "cylinder";
  const spot = volume && !isRound ? findZoneBound(volume).center : to.clone();
  const [ahead, gap] = [spot.clone().sub(from), Math.hypot(spot.x - from.x, spot.z - from.z)];
  if (gap < SELF_METERS) return null;
  const isMissedBlow = !volume && !spell && !isShot && damageType === "BLUDGEONING" && targets.length === 1 && targets[0].outcome === "miss";
  if (!isMissedBlow) return spot;
  const sine = Math.min(((targets[0].radius ?? MEDIUM_RADIUS) + MISS_CLEAR_METERS) / gap, MAX_ASIDE_SINE);
  return spot.add(new Vector3(-ahead.z, 0, ahead.x).multiplyScalar(Math.tan(Math.asin(sine))));
}
