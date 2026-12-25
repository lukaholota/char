import { Quaternion } from "three";
import type { Side } from "./hero-rig";
import { copyPose, createPose, mixPose, readFrame, type ClipName, type MotionClips, type Pose } from "./motion-clips";

const FINGER = /^((?:index|middle|ring|pinky|thumb)_0[123])_([lr])$/;
/// Записані кліпи тримають порожню долоню кулаком; у житті вона напівзігнута, як у спокійній стійці.
const LOOSENESS = 0.8;

type Finger = { bone: number; hand: number; side: Side; fist: Quaternion };

/// Пальці: порожня рука розслаблена, а зайнята щільно тримає руківʼя, хоч би що робило тіло.
export class HandShapes {
  private readonly fingers: Finger[];
  private readonly loose: Pose;
  private readonly mask: Float32Array;
  private readonly left: Float32Array;
  private readonly closed: Pose;

  constructor(motion: MotionClips) {
    this.fingers = motion.bones.flatMap((name, bone) => {
      const [, finger, side] = FINGER.exec(name) ?? [];
      return finger ? [{ bone, hand: motion.bones.indexOf(`hand_${side}`), side: side as Side, fist: readFinger(motion, "guard", finger, side as Side) }] : [];
    });
    this.loose = readFrame(motion, "easy", 0, createPose(motion));
    this.mask = Float32Array.from(motion.bones, (name) => Number(FINGER.test(name)));
    this.left = Float32Array.from(motion.bones, (name) => Number(FINGER.exec(name)?.[2] === "l"));
    this.closed = createPose(motion);
    const hand = new Quaternion();
    for (const { bone, hand: at, side } of this.fingers) hand.fromArray(this.loose.turns, at * 4).multiply(readFinger(motion, "easy", motion.bones[bone].slice(0, -2), side)).toArray(this.loose.turns, bone * 4);
  }

  relax(pose: Pose) {
    mixPose(pose, this.loose, LOOSENESS, this.mask);
  }

  closeLeft(pose: Pose, share: number) {
    if (!share) return;
    this.close(copyPose(pose, this.closed), { l: true, r: false });
    mixPose(pose, this.closed, share, this.left);
  }

  close({ turns }: Pose, holds: Record<Side, boolean>) {
    const hand = new Quaternion();
    for (const { bone, hand: at, side, fist } of this.fingers) if (holds[side]) hand.fromArray(turns, at * 4).multiply(fist).toArray(turns, bone * 4);
  }
}

/// Знято з правої руки: у guard вона тримає меч, в easy вільна; ліва — її дзеркало.
function readFinger({ bones, clips, turns }: MotionClips, clip: ClipName, finger: string, side: Side): Quaternion {
  const read = (name: string) => new Quaternion().fromArray(turns, (clips[clip].at * bones.length + bones.indexOf(name)) * 4);
  const turn = read("hand_r").invert().multiply(read(`${finger}_r`));
  return side === "r" ? turn : new Quaternion(turn.x, -turn.y, -turn.z, turn.w);
}
