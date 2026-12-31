import { mixPose, sampleClip, type ClipName, type MotionClips, type Pose } from "./motion-clips";

/// marks — частки кола: ліва стопа стала (0), відірвалась, права стала, відірвалась; start — де коло починається в кліпі; step — скільки тіло проходить над опорною стопою.
type Beat = { clip: ClipName; speed: number; marks: readonly number[]; start: number; step: number };

/// Повільніше, у довжинах ноги за секунду, — уже стоїть.
export const STANDING = 0.12;
const START_SECONDS = 0.2;
const STOP_SECONDS = 0.3;
/// Записаний крок навпочіпки надто глибокий: наполовину випрямлений читається як обережна хода.
export const SNEAK_RISE = 0.5;
/// Частіше ноги не переступають, кіл за секунду: далі крок довшає, хоч би якої довжини просили.
const FASTEST_CYCLES = 2.4;
const STRIDE_RATE = 8;

/// Хода від повільної до спринту. Миті дотику й відриву стоп у сусідніх кліпів збігаються, а крок довшає разом зі швидкістю, тож стопа не ковзає на будь-якій.
export class Gait {
  private phase = 0;
  private moving = 0;
  private footfalls = 0;
  /// Яку частку записаного кроку робить нога: решту планувальник стоп бере з розмаху.
  stride = 1;
  private style = 1;
  private readonly plain: readonly Beat[];
  private readonly sneaking: readonly Beat[];

  constructor(private readonly motion: MotionClips, private readonly spare: Pose) {
    this.plain = (["walk", "jog", "sprint"] as const).map((clip) => readBeat(motion, clip));
    this.sneaking = [readBeat(motion, "sneak")];
  }

  halt() {
    this.moving = 0;
  }

  /// Скільки разів стопа стала на землю від минулого запиту.
  takeFootfalls(): number {
    const { footfalls } = this;
    this.footfalls = 0;
    return footfalls;
  }

  /// speed — у довжинах ноги за секунду; isGoing каже про зупинку відразу, бо згладжена швидкість ще третину секунди тримала б героя завмерлим посеред кроку. Повертає, наскільки герой іде, а не стоїть.
  step(speed: number, isGoing: boolean, seconds: number, into: Pose, sneaks = false, longest = Infinity): number {
    const shown = sneaks ? speed : this.shorten(speed, longest, seconds);
    const { low, high, share, marks, step: whole } = findBeat(sneaks ? this.sneaking : this.plain, shown);
    const step = (sneaks ? whole + (this.plain[0].step - whole) * SNEAK_RISE : whole) * this.stride;
    if (!this.moving) this.phase = (marks[2] + marks[3]) / 2;
    const wasMoving = this.moving > 0;
    const ahead = this.phase + ((Math.max(speed, 0) * marks[1]) / step) * seconds;
    this.footfalls += countLandings(ahead, marks[2]) - countLandings(this.phase, marks[2]);
    this.phase = ahead % 1;
    this.moving += Math.max(-seconds / STOP_SECONDS, Math.min(seconds / START_SECONDS, Number(isGoing) - this.moving));
    if (wasMoving && !this.moving && !isBothPlanted(this.phase, marks)) this.footfalls += 1;
    this.read(low, marks, into);
    if (sneaks) mixPose(into, this.read(this.plain[0], marks, this.spare), SNEAK_RISE);
    if (share) mixPose(into, this.read(high, marks, this.spare), share);
    return this.moving * this.moving * (3 - 2 * this.moving);
  }

  /// Коротший крок — це крок повільнішої ходи, а коли й він задовгий, то лише частка його. Повертає швидкість, з якої береться рух.
  private shorten(speed: number, longest: number, seconds: number): number {
    const least = Math.max(longest, speed / FASTEST_CYCLES / 2);
    const measure = (shown: number) => { const { marks, step } = findBeat(this.plain, shown); return step / marks[1] / 2; };
    let [slow, shown] = [Math.min(speed, this.plain[0].speed), speed];
    if (measure(shown) > least) for (let at = 0; at < 8; at += 1) {
      const middle = (slow + shown) / 2;
      if (measure(middle) > least) shown = middle;
      else slow = middle;
    }
    const ease = 1 - Math.exp(-STRIDE_RATE * seconds);
    this.style += ((speed ? shown / speed : 1) - this.style) * ease;
    this.stride += (Math.min(1, least / measure(shown)) - this.stride) * ease;
    return speed * this.style;
  }

  private read({ clip, start, marks: own }: Beat, marks: readonly number[], into: Pose): Pose {
    const at = Math.max(0, marks.findLastIndex((mark) => mark <= this.phase));
    const [from, until] = [marks[at], marks[at + 1] ?? 1];
    const place = own[at] + ((this.phase - from) / Math.max(1e-4, until - from)) * ((own[at + 1] ?? 1) - own[at]);
    const { count } = this.motion.clips[clip];
    return sampleClip(this.motion, clip, ((start + place) * (count - 1)) / this.motion.rate, into);
  }
}

/// Ліва стає на початку кола, права — на позначці right.
const countLandings = (phase: number, right: number) => Math.floor(phase) + Math.floor(phase + 1 - right);
const isBothPlanted = (phase: number, [, leftUp, right, rightUp]: readonly number[]) => phase <= leftUp && phase >= right && phase <= rightUp;

function findBeat(beats: readonly Beat[], speed: number) {
  const after = beats.findIndex((beat) => beat.speed > speed);
  const high = beats[after < 0 ? beats.length - 1 : after];
  const low = beats[Math.max(0, after < 0 ? beats.length - 1 : after - 1)];
  const share = high === low ? 0 : (speed - low.speed) / (high.speed - low.speed);
  return { low, high, share, marks: low.marks.map((mark, at) => mark + (high.marks[at] - mark) * share), step: low.step + (high.step - low.step) * share };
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
