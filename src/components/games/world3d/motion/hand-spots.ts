import type { Vector3 } from "three";
import type { CastPart } from "@/rules/world3d/spells/effect-steps";
import type { HeroRig, Side } from "./hero-rig";

const PALM_SHARE = 0.72;
/// Від кісток долоні до шкіри, на якій лежить річ, і від останнього суглоба до нігтя.
const PALM_METERS = 0.024;
const NAIL_SHARE = 1.05;

/// Де в просторі тіла кінчик вказівного пальця чи середина долоні.
export function findHandSpot(rig: HeroRig, side: Side, part: Exclude<CastPart, "wrist">): Vector3 {
  const find = (name: string) => rig.findSpot(`${name}_${side}`).clone();
  if (part === "finger") {
    const tip = find("index_03");
    return tip.addScaledVector(tip.clone().sub(find("index_02")), NAIL_SHARE);
  }
  const [wrist, middle] = [find("hand"), find("middle_01")];
  const palm = find("index_01").sub(find("pinky_01")).cross(middle.clone().sub(wrist)).normalize().multiplyScalar(side === "l" ? -1 : 1);
  return wrist.lerp(middle, PALM_SHARE).addScaledVector(palm, PALM_METERS);
}
