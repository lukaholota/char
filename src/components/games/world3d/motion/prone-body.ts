import type { Act, ActName } from "./hero-acts";
import type { Side } from "./hero-rig";
import { createPose, findClipSeconds, mixPose, sampleClip, type MotionClips, type Pose } from "./motion-clips";
import { StillBody } from "./still-body";

const FLINCH: Act = { clips: ["flinch"], contact: 0.18, isLow: true, grips: true };
/// Лежачому не до перекатів: він здригається, а непритомніє там, де лежав.
export const PRONE_ACTS: Partial<Record<ActName, Act>> = { hurt: FLINCH, hurtHead: FLINCH, block: FLINCH, dodge: FLINCH, fall: { clips: ["slump"], contact: 0.6, stays: true, isLow: true } };
/// Опритомнів горілиць, але ще не встав: сідає, стає на коліно й лягає на лікті.
export const RISE_TO_KNEE: Act = { clips: ["standUp"], contact: 0.6, isLow: true, kneels: true, until: 1 };

const SECONDS = { lie: 0.22, leave: 0.35, settle: 0.3, crawl: 0.2, halt: 0.4, kneel: 0.24, sink: 0.45 };
/// Частіше перебирати ліктями людина не встигає: далі тіло просто ковзає.
const FASTEST_STROKES = 2.4;
const CRAWLING = 0.12;
const ARM = /^(clavicle|upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)_/;
/// Тут правий лікоть стоїть, де й у спокої, а лівий уже в повітрі: рушаючи звідси, герой не тягне руки по землі.
const FIRST_STROKE = 0.75;
/// Доки гребок між цими частками, у повітрі правий лікоть, решту часу — лівий; на самих межах вагу несуть обидва.
const [RIGHT_LIFTS, LEFT_LIFTS] = [0.08, 0.58];
const LIFTING = 0.1;
/// Стопа, що відштовхується, стоїть цю частку гребка; права впирається трохи раніше за правий лікоть, ліва — за лівий.
const PUSHING = 0.24;
const PUSH_STARTS = [0.51, 0.01] as const;
const PUSH_EDGE = 0.05;
/// Плече людини, з якої знято повзання, у довжинах ноги: довшою рукою гребок довший, і лікоть не ковзає.
const DRAWN_ARM = 0.263;

/// Герой на землі: лягає, лежить на ліктях, повзе, заради удару стає на коліно й підводиться. arm — його плече в довжинах ноги.
export class ProneBody {
  isProne = false;
  private shift: "drop" | "getUp" | null = null;
  private clock = 0;
  private lying = 0;
  private settled = 0;
  private crawling = 0;
  private kneeling = 0;
  private halted = 0;
  private stroke = 0;
  private readonly body: Pose;
  private readonly still: StillBody;
  private readonly arms: Record<Side, Float32Array>;

  constructor(private readonly motion: MotionClips, private readonly spare: Pose, seed: number, private readonly arm: number) {
    this.body = createPose(motion);
    this.still = new StillBody(motion, spare, seed);
    const maskArm = (side: Side) => Float32Array.from(motion.bones, (name) => (ARM.test(name) && name.endsWith(`_${side}`) ? 1 : 0));
    this.arms = { l: maskArm("l"), r: maskArm("r") };
  }

  /// Наскільки тіло тримає земля, а не ноги.
  get share() { return smooth(this.lying); }
  get kneelShare() { return smooth(this.kneeling); }
  /// Наскільки вагу несуть лікті: і в повзанні, і коли герой просто лежить.
  get elbowShare() { return smooth(this.settled) * this.share * (1 - this.kneelShare); }

  /// Наскільки повзе й стопи можуть упертися в землю.
  get crawlShare() { return smooth(this.crawling) * this.elbowShare; }

  set(isProne: boolean) {
    this.isProne = isProne;
    this.shift = isProne ? "drop" : "getUp";
    this.clock = 0;
  }

  /// Одразу в кінцевій позі, без падіння чи підйому.
  finish() {
    this.shift = null;
    this.lying = this.settled = this.isProne ? 1 : 0;
    this.kneeling = 0;
  }

  /// speed — у довжинах ноги за секунду; kneels — рукам потрібен розмах, якого лежачи немає.
  lay(into: Pose, speed: number, seconds: number, kneels: boolean) {
    if (this.shift) this.clock += seconds;
    const left = this.shift ? findClipSeconds(this.motion, this.shift) - this.clock : 0;
    if (left <= 0 && (this.shift === "drop" || !this.lying)) this.shift = null;
    const isDown = this.isProne || left > SECONDS.leave;
    this.lying = near(this.lying, isDown ? 1 : 0, seconds / (isDown ? SECONDS.lie : SECONDS.leave));
    if (!this.lying) return;
    this.settled = near(this.settled, this.shift ? 0 : 1, seconds / SECONDS.settle);
    this.kneeling = near(this.kneeling, kneels ? 1 : 0, seconds / (kneels ? SECONDS.kneel : SECONDS.sink));
    mixPose(into, this.poseBody(speed, seconds), this.share);
  }

  private poseBody(speed: number, seconds: number): Pose {
    const { motion, body, spare } = this;
    this.still.stand("prone", seconds, body);
    this.crawl(speed, seconds);
    if (this.settled < 1) mixPose(body, sampleClip(motion, this.isProne ? "drop" : "getUp", this.shift ? this.clock : Infinity, spare), 1 - smooth(this.settled));
    if (this.kneeling) mixPose(body, sampleClip(motion, "onKnee", 0, spare), this.kneelShare);
    return body;
  }

  /// Зупинившись, герой лишається лежати так, як повз: опертий лікоть стоїть, а піднята рука опускається. До спокійної пози його повертають коліно й підйом.
  private crawl(speed: number, seconds: number) {
    const { motion, spare, body } = this;
    const isMoving = speed > CRAWLING;
    if (!this.settled || this.kneeling === 1) this.crawling = 0;
    if (!this.crawling) [this.stroke, this.halted] = [FIRST_STROKE, 0];
    if (isMoving) this.crawling = near(this.crawling, 1, seconds / SECONDS.crawl);
    if (!this.crawling) return;
    this.halted = near(this.halted, isMoving ? 0 : 1, seconds / (isMoving ? SECONDS.crawl : SECONDS.halt));
    const { speed: pace, count } = motion.clips.crawl;
    const length = (count - 1) / motion.rate;
    if (isMoving) this.stroke = (this.stroke + Math.min(FASTEST_STROKES, ((speed / pace / length) * DRAWN_ARM) / this.arm) * seconds) % 1;
    sampleClip(motion, "crawl", this.stroke * length, spare);
    if (this.halted) this.lowerArm(spare, body);
    mixPose(body, spare, smooth(this.crawling));
    PUSH_STARTS.forEach((start, side) => { body.touch[side] = findPush((this.stroke - start + 1) % 1); });
  }

  private lowerArm(crawled: Pose, rested: Pose) {
    const { stroke } = this;
    const isRight = stroke > RIGHT_LIFTS && stroke < LEFT_LIFTS;
    const fromEdge = Math.min(...[RIGHT_LIFTS, LEFT_LIFTS].map((edge) => Math.min(Math.abs(stroke - edge), 1 - Math.abs(stroke - edge))));
    mixPose(crawled, rested, smooth(this.halted) * smooth(Math.min(1, fromEdge / LIFTING)), this.arms[isRight ? "r" : "l"]);
    this.still.breathe(crawled, smooth(this.halted));
  }
}

const findPush = (since: number) => smooth(Math.max(0, Math.min(1, since / PUSH_EDGE, (PUSHING - since) / PUSH_EDGE)));
const near = (value: number, goal: number, step: number) => value + Math.max(-step, Math.min(step, goal - value));
const smooth = (share: number) => share * share * (3 - 2 * share);
