import { Quaternion, Vector3 } from "three";
import { mixPose, readFrame, sampleClip, type ClipName, type MotionClips, type Pose } from "./motion-clips";

const [SIDEWAYS, ALONG] = [new Vector3(1, 0, 0), new Vector3(0, 0, 1)];
const REST_SECONDS = [5, 13] as const;
const SHIFT_SECONDS = [1.1, 1.9] as const;
const BREATH_SECONDS = 3.7;
/// Вдих: груди вгору, плечі слідом.
const BREATH = [["spine_02", SIDEWAYS, -0.011], ["spine_03", SIDEWAYS, -0.022], ["clavicle_l", ALONG, 0.028], ["clavicle_r", ALONG, -0.028]] as const;
const SWAY = { aside: 0.007, along: 0.005 };

/// Герой, що стоїть: час від часу переносить вагу, дихає й ледь хитається. Кожен — у власному ритмі.
export class StillBody {
  private clock: number;
  private from = 0;
  private to = 0;
  private share = 1;
  private shiftSeconds = 1;
  private untilShift: number;
  private dice: number;
  private readonly breathing: { bone: number; axis: Vector3; angle: number }[];

  constructor(private readonly motion: MotionClips, private readonly spare: Pose, seed: number) {
    this.dice = Math.abs(Math.floor(seed * 7919)) + 1;
    this.clock = seed * 7.3 + this.roll([0, 9]);
    this.untilShift = this.roll([0.5, REST_SECONDS[1]]);
    this.breathing = BREATH.map(([name, axis, angle]) => ({ bone: motion.bones.indexOf(name), axis, angle }));
  }

  stand(stance: ClipName, seconds: number, into: Pose): Pose {
    this.clock += seconds;
    if (this.motion.clips[stance].loops) return sampleClip(this.motion, stance, this.clock, into);
    this.shiftWeight(this.motion.clips[stance].count, seconds);
    const share = this.share * this.share * (3 - 2 * this.share);
    readFrame(this.motion, stance, this.from, into);
    if (share) mixPose(into, readFrame(this.motion, stance, this.to, this.spare), share);
    this.breathe(into);
    return into;
  }

  private shiftWeight(poses: number, seconds: number) {
    if (this.from >= poses || this.to >= poses) this.from = this.to = 0;
    if (this.share < 1) {
      this.share = Math.min(1, this.share + seconds / this.shiftSeconds);
      return;
    }
    this.untilShift -= seconds;
    if (this.untilShift > 0) return;
    this.from = this.to;
    this.to = (this.to + 1 + Math.floor(this.roll([0, poses - 1]))) % poses;
    this.share = 0;
    this.shiftSeconds = this.roll(SHIFT_SECONDS);
    this.untilShift = this.roll(REST_SECONDS);
  }

  /// Повороти задані у просторі моделі, тож нахил грудей не тягне за собою руки й голову.
  breathe({ turns, move }: Pose, share = 1) {
    const breath = share * Math.sin((this.clock / BREATH_SECONDS) * Math.PI * 2);
    const [bent, turn] = [new Quaternion(), new Quaternion()];
    for (const { bone, axis, angle } of this.breathing) bent.fromArray(turns, bone * 4).premultiply(turn.setFromAxisAngle(axis, angle * breath)).toArray(turns, bone * 4);
    move[0] += share * SWAY.aside * (Math.sin(this.clock * 0.61) + 0.6 * Math.sin(this.clock * 1.37 + 1));
    move[2] += share * SWAY.along * (Math.sin(this.clock * 0.47 + 2) + 0.6 * Math.sin(this.clock * 1.13));
  }

  private roll([low, high]: readonly [number, number]): number {
    this.dice = (this.dice * 16807) % 2147483647;
    return low + (this.dice / 2147483647) * (high - low);
  }
}
