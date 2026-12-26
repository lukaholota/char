import { Vector3, type Quaternion } from "three";
import type { Stand } from "./foot-planter";
import type { HeroRig, Side } from "./hero-rig";

const UP = new Vector3(0, 1, 0);
/// Поки герой повзе, вагу несе лікоть, не вищий за найнижчий на стільки; у довжинах ноги. Хто спинився, той завжди на щось спирається.
const PRESSED = 0.03;
/// Довше за це тіло за ліктем не гойдається; у довжинах ноги.
const FARTHEST = 0.14;
/// Спинившись, тіло ще дотягується над ліктем туди, де закінчився гребок.
const STILL_FARTHEST = 0.22;
const LET_GO = 7;

/// Лікоть, на який сперся лежачий, лишається на місці: рушає, зупиняється й гойдається тіло над ним, а не рука по землі.
export class ElbowAnchor {
  private side: Side | null = null;
  private lowest = Infinity;
  private readonly lock = new Vector3();
  private readonly sway = new Vector3();

  constructor(private readonly rig: HeroRig) {}

  /// share — наскільки герой лежить на ліктях, tilt — як земля його нахилить.
  hold({ spot, yaw }: Stand, share: number, isMoving: boolean, seconds: number, tilt: Quaternion) {
    if (!share) {
      this.side = null;
      this.lowest = Infinity;
      this.sway.set(0, 0, 0);
      return;
    }
    const { rig, sway } = this;
    const [left, right] = [rig.findSpot("lowerarm_l"), rig.findSpot("lowerarm_r")];
    const [side, elbow]: [Side, Vector3] = left.y < right.y ? ["l", left] : ["r", right];
    const wanted = elbow.clone().applyQuaternion(tilt).applyAxisAngle(UP, yaw).add(spot);
    this.lowest = Math.min(this.lowest, elbow.y);
    if (isMoving && elbow.y > this.lowest + PRESSED * rig.leg) {
      this.side = null;
      sway.multiplyScalar(Math.exp(-LET_GO * seconds));
    } else {
      if (this.side === side) sway.copy(this.lock).sub(wanted).setY(0).clampLength(0, (isMoving ? FARTHEST : STILL_FARTHEST) * rig.leg);
      this.side = side;
      this.lock.copy(wanted).add(sway);
    }
    const pelvis = rig.findBone("pelvis");
    rig.spots[pelvis].addScaledVector(sway.clone().applyAxisAngle(UP, -yaw), share);
    rig.placeFrom(pelvis + 1);
  }
}
