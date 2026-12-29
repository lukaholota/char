import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { HeroRig } from "../motion/hero-rig";
import type { SwayBone } from "./tailored-parts";
import { TailSway } from "./tail-sway";

const FIRST_TAIL_BONE = 7;
const DRAG = 7;
const [UP, ALONG, ASIDE] = [new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0)];
const ON_SIDE = MathUtils.degToRad(82);
const HALF_WIDTH = 0.2;
/// Задня нога ступає разом із протилежною передньою — рись.
const LEGS = [{ side: "l", front: "foot_r" }, { side: "r", front: "foot_l" }] as const;
type FindFloor = (x: number, z: number) => number;

/// Кінське тіло кентавра: передні ноги веде хода героя, круп тримається рівно за тазом, задні копита ступають у ритм і лишаються на землі.
export class SteedGait {
  private readonly tail: TailSway;
  private readonly spine: number;
  private yaw = NaN;

  constructor(private readonly rig: HeroRig, bones: readonly SwayBone[], seed: number) {
    this.tail = new TailSway(rig, bones.slice(FIRST_TAIL_BONE), seed, "barrel");
    this.spine = rig.findRest("pelvis").z - rig.findRest("hind_thigh_l").z;
  }

  update(place: Matrix4, wind: Vector3, seconds: number, _lean: number, findFloor: FindFloor) {
    const fallen = MathUtils.smoothstep(1 - UP.clone().applyQuaternion(this.rig.findTurn("pelvis")).y, 0.3, 0.75);
    this.follow(seconds, fallen);
    this.placeBarrel(fallen, findFloor);
    for (const leg of LEGS) this.step(leg, fallen, findFloor);
    this.tail.update(place, wind, seconds);
  }

  /// Лежачи герой може дивитися в небо, тож круп пам'ятає, куди стояв.
  private follow(seconds: number, fallen: number) {
    const ahead = ALONG.clone().applyQuaternion(this.rig.findTurn("pelvis"));
    const wanted = Math.atan2(ahead.x, ahead.z);
    if (Number.isNaN(this.yaw)) this.yaw = wanted;
    const turn = Math.atan2(Math.sin(wanted - this.yaw), Math.cos(wanted - this.yaw));
    this.yaw += turn * (1 - Math.exp(-DRAG * seconds)) * (1 - fallen);
  }

  private placeBarrel(fallen: number, findFloor: FindFloor) {
    const [barrel, spot] = [this.rig.findBone("barrel"), this.rig.findSpot("pelvis").clone()];
    const behind = { x: spot.x - Math.sin(this.yaw) * this.spine, z: spot.z - Math.cos(this.yaw) * this.spine };
    const climb = Math.atan2(findFloor(spot.x, spot.z) - findFloor(behind.x, behind.z), this.spine) * (1 - fallen);
    this.rig.turns[barrel].setFromAxisAngle(UP, this.yaw)
      .multiply(new Quaternion().setFromAxisAngle(ASIDE, -climb))
      .multiply(new Quaternion().setFromAxisAngle(ALONG, ON_SIDE * fallen));
    spot.y = Math.max(spot.y, findFloor(spot.x, spot.z) + HALF_WIDTH * fallen);
    this.rig.spots[barrel].copy(spot);
    this.rig.placeFrom(barrel + 1);
  }

  private step({ side, front }: (typeof LEGS)[number], fallen: number, findFloor: FindFloor) {
    const { rig } = this;
    const [hoof, level] = [`hind_hoof_${side}`, new Quaternion().setFromAxisAngle(UP, this.yaw)];
    const lying = rig.findSpot(hoof).clone();
    const foot = rig.findSpot(front);
    const stride = foot.clone().sub(rig.findSpot("pelvis")).applyQuaternion(level.clone().invert()).sub(rig.findRest(front)).add(rig.findRest("pelvis"));
    const goal = rig.findRest(hoof).clone().sub(rig.findRest("pelvis"));
    goal.x += stride.x * 0.35;
    goal.z += stride.z;
    goal.applyQuaternion(level).add(rig.findSpot("pelvis"));
    goal.y = findFloor(goal.x, goal.z) + rig.findRest(hoof).y + Math.max(0, foot.y - findFloor(foot.x, foot.z) - rig.findRest(front).y);
    rig.reach(`hind_thigh_${side}`, `hind_shin_${side}`, hoof, goal.lerp(lying, fallen));
    rig.findTurn(hoof).slerp(level, 1 - fallen);
  }
}
