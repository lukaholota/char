import { mixPose, sampleClip, type ClipName, type MotionClips, type Pose } from "./motion-clips";

/// marks — частки кола: ліва стопа стала (0), відірвалась, права стала, відірвалась; start — де коло починається в кліпі; step — скільки тіло проходить над опорною стопою.
type Beat = { clip: ClipName; speed: number; marks: readonly number[]; start: number; step: number };

/// Повільніше, у довжинах ноги за секунду, — уже стоїть.
export const STANDING = 0.12;
const START_SECONDS = 0.2;
const STOP_SECONDS = 0.3;
/// Записаний крок навпочіпки надто глибокий: наполовину випрямлений читається як обережна хода.
export const SNEAK_RISE = 0.5;

/// Хода від повільної до спринту. Миті дотику й відриву стоп у сусідніх кліпів збігаються, а крок довшає разом зі швидкістю, тож стопа не ковзає на будь-якій.
export class Gait {
  private phase = 0;
  private moving = 0;
  private readonly plain: readonly Beat[];
  private readonly sneaking: readonly Beat[];

  constructor(private readonly motion: MotionClips, private readonly spare: Pose) {
    this.plain = (["walk", "jog", "sprint"] as const).map((clip) => readBeat(motion, clip));
    this.sneaking = [readBeat(motion, "sneak")];
  }

  halt() {
    this.moving = 0;
  }

  /// speed — у довжинах ноги за секунду; isGoing каже про зупинку відразу, бо згладжена швидкість ще третину секунди тримала б героя завмерлим посеред кроку. Повертає, наскільки герой іде, а не стоїть.
  step(speed: number, isGoing: boolean, seconds: number, into: Pose, sneaks = false): number {
    const beats = sneaks ? this.sneaking : this.plain;
    const after = beats.findIndex((beat) => beat.speed > speed);
    const high = beats[after < 0 ? beats.length - 1 : after];
    const low = beats[Math.max(0, after < 0 ? beats.length - 1 : after - 1)];
    const share = high === low ? 0 : (speed - low.speed) / (high.speed - low.speed);
    const marks = low.marks.map((mark, at) => mark + (high.marks[at] - mark) * share);
    const step = sneaks ? low.step + (this.plain[0].step - low.step) * SNEAK_RISE : low.step + (high.step - low.step) * share;
    if (!this.moving) this.phase = (marks[2] + marks[3]) / 2;
    this.phase = (this.phase + ((Math.max(speed, 0) * marks[1]) / step) * seconds) % 1;
    this.moving += Math.max(-seconds / STOP_SECONDS, Math.min(seconds / START_SECONDS, Number(isGoing) - this.moving));
    this.read(low, marks, into);
    if (sneaks) mixPose(into, this.read(this.plain[0], marks, this.spare), SNEAK_RISE);
    if (share) mixPose(into, this.read(high, marks, this.spare), share);
    return this.moving * this.moving * (3 - 2 * this.moving);
  }

  private read({ clip, start, marks: own }: Beat, marks: readonly number[], into: Pose): Pose {
    const at = Math.max(0, marks.findLastIndex((mark) => mark <= this.phase));
    const [from, until] = [marks[at], marks[at + 1] ?? 1];
    const place = own[at] + ((this.phase - from) / Math.max(1e-4, until - from)) * ((own[at + 1] ?? 1) - own[at]);
    const { count } = this.motion.clips[clip];
    return sampleClip(this.motion, clip, ((start + place) * (count - 1)) / this.motion.rate, into);
  }
}

function readBeat(motion: MotionClips, clip: ClipName): Beat {
  const { at, speed, count } = motion.clips[clip];
  const last = count - 1;
  const [left, right] = [1, 2].map((bit) => findPlanted(Array.from({ length: last }, (_, frame) => (motion.touches[at + frame] & bit) > 0)));
  const landed = Math.max(left.length, (right.start - left.start + last) % last);
  const marks = [0, left.length, landed, Math.min(last, landed + right.length)].map((frame) => frame / last);
  return { clip, speed, marks, start: left.start / last, step: (speed * left.length) / motion.rate };
}

/// Найдовший ряд кадрів, коли стопа стоїть; дотик змінюється посередині між кадрами.
function findPlanted(touches: readonly boolean[]) {
  const runs = touches.map((_, start) => ({ start: start - 0.5, length: touches.findIndex((_touch, far) => !touches[(start + far) % touches.length]) }));
  return runs.reduce((best, run) => (run.length > best.length ? run : best));
}
