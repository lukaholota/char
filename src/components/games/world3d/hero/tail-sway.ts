import { Matrix4, Quaternion, Vector3 } from "three";
import type { HeroRig } from "../motion/hero-rig";
import type { SwayBone } from "./tailored-parts";

const DRAG = 5;
const MOST = 0.22;
const [ASIDE, UP] = [new Vector3(1, 0, 0), new Vector3(0, 1, 0)];

/// Хвіст живе власним життям: повільно веде кінчиком і відстає від розворотів та кроку.
export class TailSway {
  private readonly bones: number[];
  private readonly rests: Vector3[];
  private readonly behind = { turn: 0, lift: 0 };
  private readonly last = { spot: new Vector3(), yaw: NaN };
  private clock: number;

  constructor(private readonly rig: HeroRig, bones: readonly SwayBone[], seed: number, private readonly base = "pelvis") {
    this.bones = bones.map(({ name }) => rig.findBone(name));
    this.rests = [base, ...bones.map(({ name }) => name)].map(rig.findRest);
    this.clock = seed % 7;
  }

  update(place: Matrix4, wind: Vector3, seconds: number) {
    if (!seconds) return;
    this.clock += seconds;
    this.follow(place, seconds);
    const { rig, bones, base, clock, behind } = this;
    const [turn, step, spot] = [rig.findTurn(base).clone(), new Quaternion(), new Vector3()];
    bones.forEach((bone, link) => {
      const wave = Math.sin(clock * 0.9 - link * 0.55) * 0.05 * (1 + link * 0.35) + Math.sin(clock * 2.3 - link * 0.8) * 0.012 * link;
      const parent = link ? bones[link - 1] : rig.findBone(base);
      spot.copy(this.rests[link + 1]).sub(this.rests[link]).applyQuaternion(rig.turns[parent]).add(rig.spots[parent]);
      turn.multiply(step.setFromAxisAngle(UP, wave + behind.turn + wind.x * 0.01)).multiply(step.setFromAxisAngle(ASIDE, Math.sin(clock * 0.6 - link * 0.4) * 0.025 + behind.lift));
      rig.turns[bone].copy(turn);
      rig.spots[bone].copy(spot);
    });
  }

  private follow(place: Matrix4, seconds: number) {
    const spot = new Vector3().setFromMatrixPosition(place);
    const yaw = Math.atan2(place.elements[8], place.elements[10]);
    const spin = Number.isNaN(this.last.yaw) ? 0 : Math.atan2(Math.sin(yaw - this.last.yaw), Math.cos(yaw - this.last.yaw)) / seconds;
    const speed = Number.isNaN(this.last.yaw) ? 0 : spot.distanceTo(this.last.spot) / seconds;
    const clamp = (value: number) => Math.max(-MOST, Math.min(MOST, value));
    const share = 1 - Math.exp(-DRAG * seconds);
    this.behind.turn += (clamp(-spin * 0.04) - this.behind.turn) * share;
    this.behind.lift += (clamp(Math.min(speed, 8) * 0.018) - this.behind.lift) * share;
    this.last.spot.copy(spot);
    this.last.yaw = yaw;
  }
}
