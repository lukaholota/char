import { Matrix4, Quaternion, Vector3 } from "three";
import type { HeroRig } from "../motion/hero-rig";
import type { SwayBone } from "./tailored-parts";

const DRAG = 6;
const MOST = 0.3;
const [ASIDE, ALONG] = [new Vector3(1, 0, 0), new Vector3(0, 0, 1)];

/// Друга пара рук три-кріна складена перед животом: дихає разом із тулубом, перебирає кистями й притискається на ходу.
export class LimbSway {
  private readonly first: number;
  private readonly last = new Vector3(NaN);
  private clock: number;
  private tuck = 0;

  constructor(private readonly rig: HeroRig, bones: readonly SwayBone[], seed: number) {
    this.first = rig.findBone(bones[0].name);
    this.clock = seed % 7;
  }

  update(place: Matrix4, _wind: Vector3, seconds: number) {
    this.clock += seconds;
    this.follow(place, seconds);
    this.rig.placeFrom(this.first);
    for (const [at, side] of [1, -1].entries()) this.move(this.first + at * 2, side);
    this.rig.placeFrom(this.first, true);
  }

  private move(upper: number, side: number) {
    const { rig, clock, tuck } = this;
    const beat = clock + (side < 0 ? 1.7 : 0);
    const step = new Quaternion();
    rig.turns[upper].multiply(step.setFromAxisAngle(ALONG, side * (Math.sin(beat * 0.8) * 0.04 - tuck * 0.35))).multiply(step.setFromAxisAngle(ASIDE, Math.sin(beat * 1.1) * 0.035));
    rig.turns[upper + 1].copy(rig.turns[upper]).multiply(step.setFromAxisAngle(ASIDE, Math.sin(beat * 1.3) * 0.08 - tuck));
  }

  private follow(place: Matrix4, seconds: number) {
    const spot = new Vector3().setFromMatrixPosition(place);
    const speed = Number.isNaN(this.last.x) || !seconds ? 0 : spot.distanceTo(this.last) / seconds;
    this.tuck += (Math.min(MOST, speed * 0.06) - this.tuck) * (1 - Math.exp(-DRAG * seconds));
    this.last.copy(spot);
  }
}
