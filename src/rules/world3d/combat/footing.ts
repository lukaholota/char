import { findCrash, type Fall } from "../movement/place";
import type { WorldMoveMode, WorldPath } from "../path";
import { STEP_UP_MM, type WorldSpace } from "../space";
import { findDistanceMm, type Vec3Mm } from "../units";

/// Хто летів, а літати вже не може (скинув форму, скінчилося закляття), рушає із землі під собою. Падіння руху не коштує, а шкоду вирішує майстер.
export function findLostFlight(space: WorldSpace, at: Vec3Mm, mode: WorldMoveMode, flyMm: number): Fall | null {
  if (mode !== "fly" || flyMm > 0) return null;
  const fall = findCrash(space, at);
  return fall && at[1] - fall.at[1] > STEP_UP_MM ? fall : null;
}

export const addFall = (path: WorldPath, from: Vec3Mm, fall: Fall | null): WorldPath => (fall ? { ...path, points: [from, ...path.points], climbs: path.climbs?.map((index) => index + 1), lengthMm: path.lengthMm + findDistanceMm(from, fall.at) } : path);
