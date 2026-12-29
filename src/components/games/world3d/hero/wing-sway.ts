import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { FindGround } from "../motion/foot-planter";
import type { Bearing } from "../motion/hero-motion";
import type { HeroRig } from "../motion/hero-rig";
import type { FindFloor } from "./tailored-carry";
import type { SwayBone } from "./tailored-parts";

const SPREAD_SECONDS = 0.45;
/// Земля ближча за це під стопами — герой стоїть, а не летить: та сама межа, що в motion/travel.ts.
const [PROBE, STANDS] = [0.5, 0.3];
/// Мах росте до кінця крила й біжить до нього з запізненням lag.
const FLAP = { swing: 0.62, lag: 0.38, lift: 0.22, tuck: 0.3, grows: [0, 0.7, 0.9, 1, 1.1, 1.2] };
/// Зусилля: висіти важко, ширяти на швидкості full майже не треба; підйом і старт — на повну силу.
const EFFORT = { hover: 0.55, glide: 0.1, slow: 0.7, full: 3.1, rise: 1.5, takeOff: 0.8 };
const NO_TURN = new Quaternion();

/// Крила: на землі складені за спиною, у повітрі розкриті. links — промені одного крила від плеча до кінця; спершу всі ліві, тоді праві.
export class WingSway {
  private readonly bones: readonly number[];
  private readonly folds: readonly Quaternion[];
  /// Крок від попереднього променя до цього: розкритим і складеним.
  private readonly steps: readonly { opened: Vector3; folded: Vector3; between: Quaternion }[];
  private spread: number | null = null;
  private effort = 0;
  private surge = 0;
  private rise = 0;
  private lastHeight = NaN;
  private phase = 0;

  constructor(private readonly rig: HeroRig, bones: readonly SwayBone[], private readonly links: number, private readonly findGround: FindGround, private readonly isCalm: boolean) {
    this.bones = bones.map(({ name }) => rig.findBone(name));
    this.folds = bones.map(({ folded }) => new Quaternion().fromArray(folded!));
    const chest = rig.findRest("spine_03").toArray();
    this.steps = bones.map(({ head, tail }, at) => {
      const from = at % links ? bones[at - 1] : { head: chest, tail: chest };
      const [opened, folded] = [[head, from.head], [tail, from.tail]].map(([to, start]) => new Vector3(...to).sub(new Vector3(...start)));
      return { opened, folded, between: new Quaternion().setFromUnitVectors(opened.clone().normalize(), folded.clone().normalize()) };
    });
  }

  /// Наскільки крила розкриті.
  get openness() { return MathUtils.smoothstep(this.spread ?? 0, 0, 1); }

  update(place: Matrix4, _wind: Vector3, seconds: number, _lean: number, _findFloor: FindFloor, bearing: Bearing) {
    this.beat(new Vector3().setFromMatrixPosition(place), bearing, seconds);
    const { rig, bones, links, steps, folds } = this;
    const [chest, up] = [rig.findTurn("spine_03"), this.findLift()];
    const closed = 1 - this.openness * (1 - FLAP.tuck * this.effort * Math.max(0, Math.cos(this.phase)));
    const [flap, turn, step] = [new Quaternion(), new Quaternion(), new Vector3()];
    bones.forEach((bone, at) => {
      const [ray, side] = [at % links, at < links ? 1 : -1];
      flap.setFromAxisAngle(step.set(side, 0, 0).cross(up).normalize(), this.findFlap(ray));
      const { opened, folded, between } = steps[at];
      step.copy(opened).applyQuaternion(turn.slerpQuaternions(NO_TURN, between, closed)).setLength(MathUtils.lerp(opened.length(), folded.length(), closed)).applyQuaternion(flap).applyQuaternion(chest);
      rig.spots[bone].copy(ray ? rig.spots[bones[at - 1]] : rig.findSpot("spine_03")).add(step);
      rig.turns[bone].slerpQuaternions(NO_TURN, folds[at], closed).premultiply(flap).premultiply(chest);
    });
  }

  private beat(spot: Vector3, bearing: Bearing, seconds: number) {
    const isFlying = this.isFlying(spot, bearing);
    if (this.spread === null || this.isCalm) this.spread = Number(isFlying);
    else {
      if (isFlying && !this.spread) this.surge = 1;
      this.spread = MathUtils.clamp(this.spread + (isFlying ? seconds : -seconds) / SPREAD_SECONDS, 0, 1);
    }
    if (!seconds || this.isCalm) return;
    const climbing = Number.isNaN(this.lastHeight) ? 0 : (spot.y - this.lastHeight) / seconds;
    this.lastHeight = spot.y;
    this.rise = MathUtils.damp(this.rise, climbing, 8, seconds);
    this.surge = Math.max(0, this.surge - seconds / EFFORT.takeOff);
    const cruise = MathUtils.lerp(EFFORT.hover, EFFORT.glide, MathUtils.smoothstep(bearing.speed, EFFORT.slow, EFFORT.full));
    this.effort = MathUtils.damp(this.effort, Math.min(1, cruise + MathUtils.clamp(this.rise / EFFORT.rise, 0, 1) * 0.6 + this.surge), 4, seconds);
    this.phase = (this.phase + seconds * Math.PI * 2 * (0.8 + this.effort)) % (Math.PI * 2);
  }

  private isFlying({ x, y, z }: Vector3, { way, speed }: Bearing) {
    return way === "fly" && (speed > 0.05 || this.findGround(x, y - PROBE, z) <= y - STANDS);
  }

  private findFlap(ray: number) {
    const swing = Math.sin(this.phase - ray * FLAP.lag) * this.effort;
    return this.openness * FLAP.swing * FLAP.grows[ray] * (swing + FLAP.lift);
  }

  /// Куди в просторі грудей б'ють крила: угору, а в того, хто висить стоячи, ще й трохи назад.
  private findLift() {
    const up = new Vector3(0, 1, 0).applyQuaternion(this.rig.findTurn("spine_03").clone().invert());
    up.z -= 0.6;
    return up;
  }
}
