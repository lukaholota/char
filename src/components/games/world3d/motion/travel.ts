import { Quaternion, Vector3 } from "three";
import type { WorldMoveMode } from "@/rules/world3d/path";
import type { FindGround } from "./foot-planter";
import type { HeroRig } from "./hero-rig";
import { mixPose, sampleClip, type MotionClips, type Pose } from "./motion-clips";

export type Journey = { spot: Vector3; yaw: number; speed: number; way?: WorldMoveMode };
type Kind = "fly" | "swim" | "climb" | "jump";

const ASIDE = new Vector3(1, 0, 0);
const KINDS: readonly Kind[] = ["swim", "climb", "fly", "jump"];
const BLEND_SECONDS = 0.22;
/// Перші миті кліпу — присід; тіло в цей час уже летить дугою шляху.
const TAKE_OFF = 0.3;
/// Лягти на воду чи повітря й випростатися тіло встигає за seconds, навіть коли рушило чи стало вмить.
const GLIDE = { from: 0.8, full: 3.6, seconds: 0.45, most: 1 };
/// Плавець лягає, щойно рушив, але не на повен зріст кліпу: інакше обличчя було б у воді.
const STROKE = { from: 0.3, full: 1.2, seconds: 0.35, most: 0.82 };
/// Крутіше за це герой не йде, а лізе, хоч би яким був шлях; на шляху лазіння — усюди, де не стояти. Швидше за FALL_SPEED униз — падає.
const STEEP = 1.6;
const FALL_SPEED = 3.4;
const PROBE = 0.5;
/// Кліп лазіння — по прямовисній стіні за reach довжин ноги від тіла й від foot над землею. На схилі тіло лягає вздовж нього, лишаючи колінам keeps радіанів, і нахиляється за перехід лише на turns радіана; положистішим за least ходять, а крутіше за most — уже стіна.
const SLANT = { reach: 0.45, foot: 0.14, keeps: 0.1, least: 1.05, most: 3.7, probe: 0.15, turns: 0.2 };
/// У кліпі плавання шия вища за таз спокою на стільки ніг, а має бути біля поверхні: на такій частці висоти, як у того, хто тримається на воді.
const SWIM_NECK = { inClip: 0.3, share: 0.87 };

/// Рух без ходи: політ, плавання, лазіння, стрибок і падіння.
export class Travel {
  private readonly shares: Record<Kind, number> = { fly: 0, swim: 0, climb: 0, jump: 0 };
  private last: Vector3 | null = null;
  private rise = 0;
  private flat = 0;
  private clock = 0;
  private climbed = 0;
  private leapt = 0;
  private forward = 0;
  private kind: Kind | null = null;
  private readonly swimLift: number;
  private way: WorldMoveMode | undefined;
  /// Нахил схилу, яким лізе тіло, і наскільки це схил, а не стіна.
  private tilt = 0;
  private slant = 0;
  private isAtSlope = false;
  private profile = [0, 0, 0, 0];
  private heading = 0;

  constructor(private readonly motion: MotionClips, private readonly spare: Pose, private readonly findGround: FindGround, private readonly rig: Pick<HeroRig, "leg" | "findRest">) {
    const { leg, findRest } = rig;
    this.swimLift = (findRest("neck_01").y * SWIM_NECK.share - findRest("pelvis").y) / leg - SWIM_NECK.inClip;
  }

  /// Наскільки тіло не спирається на стопи.
  get share() { return Math.min(1, KINDS.reduce((sum, kind) => sum + this.shares[kind], 0)); }
  /// Наскільки тіло нахилене вперед уздовж схилу й наскільки тримається за нього: до кінця переходу на рівне.
  get lean() { return this.tilt * this.slant * smooth(this.shares.climb); }
  get grip() { return this.slant * Math.min(1, this.shares.climb * 4); }
  /// Наскільки тіло тримає вода.
  get floatShare() { return smooth(this.shares.swim); }
  get isSwimming() { return this.kind === "swim"; }
  get isHandsBusy() { return this.kind === "climb" || this.kind === "swim"; }

  forget() {
    this.last = null;
    this.rise = this.flat = 0;
  }

  /// speed — у довжинах ноги за секунду. Повертає true тієї миті, коли герой приземлився.
  carry(journey: Journey, speed: number, leg: number, seconds: number, into: Pose): boolean {
    this.watch(journey.spot, seconds);
    this.way = journey.way;
    this.followSlope(journey, seconds);
    const before = this.kind;
    this.kind = this.findKind(journey);
    this.leapt = this.kind === "jump" && before === "jump" ? this.leapt + seconds : 0;
    this.clock += seconds;
    this.climbed += (this.rise < -0.1 ? -1 : 1) * (Math.hypot(this.rise, this.flat) / leg / this.motion.clips.climb.speed) * seconds;
    const isGliding = this.kind === "swim" || this.kind === "fly";
    const { from, full, seconds: lyingSeconds } = this.shares.swim ? STROKE : GLIDE;
    const forward = isGliding ? clamp((speed - from) / (full - from)) : 0;
    this.forward += Math.sign(forward - this.forward) * Math.min(seconds / lyingSeconds, Math.abs(forward - this.forward));
    for (const kind of KINDS) {
      const step = seconds / (kind === "swim" && kind !== this.kind ? GLIDE.seconds : BLEND_SECONDS);
      this.shares[kind] = Math.min(1, Math.max(0, this.shares[kind] + (kind === this.kind ? step : -step)));
      if (this.shares[kind]) this.lay(kind, smooth(this.shares[kind]), into);
    }
    return before === "jump" && this.kind === null;
  }

  private watch(spot: Vector3, seconds: number) {
    const last = this.last ?? spot;
    const near = 1 - Math.exp(-seconds * 8);
    this.rise += ((spot.y - last.y) / Math.max(seconds, 1e-3) - this.rise) * near;
    this.flat += (Math.hypot(spot.x - last.x, spot.z - last.z) / Math.max(seconds, 1e-3) - this.flat) * near;
    if (Math.hypot(spot.x - last.x, spot.z - last.z) > 1e-4) this.heading = Math.atan2(spot.x - last.x, spot.z - last.z);
    this.last = (this.last ?? spot.clone()).copy(spot);
  }

  private findKind({ spot, speed, way = "walk" }: Journey): Kind | null {
    const isMoving = speed > 0.05;
    if (way === "jump" && isMoving) return "jump";
    if (way === "swim") return way;
    const isGrounded = this.isGrounded(spot);
    if (!isMoving && isGrounded) return null;
    if (way === "fly") return way;
    const isSteep = this.isAtSlope || !isGrounded && (way === "climb" || Math.abs(this.rise) > Math.max(0.5, this.flat * STEEP));
    if (isSteep && this.rise < -FALL_SPEED) return "jump";
    return isMoving ? (isSteep ? "climb" : null) : way === "climb" ? "climb" : null;
  }

  /// findGround віддає задану висоту назад, коли підлоги поруч немає, тож питаємо трохи нижче.
  private isGrounded({ x, y, z }: Vector3) {
    return this.findGround(x, y - PROBE, z) > y - PROBE * 0.6;
  }

  /// Плавець не тягнеться стопами до дна, що пішло вниз; хто лізе, ступає й на схил, який здіймається перед ним.
  findFoothold(x: number, y: number, z: number, hasSteep?: boolean) {
    const floor = this.findGround(x, y, z, hasSteep);
    if (this.isSwimming) return Math.max(y, floor);
    return this.way === "climb" && !hasSteep ? Math.max(floor, this.findGround(x, y, z, true)) : floor;
  }

  /// Схил під тілом і за крок перед ним та позаду вздовж руху: на нього лягають раніше, ніж стопа зайде в камінь, і тримаються його, доки не зійдуть.
  private followSlope({ spot: { x, y, z }, yaw, way }: Journey, seconds: number) {
    if (way !== "climb" && this.kind !== "climb") return void (this.isAtSlope = false);
    const findHeight = (steps: number, guess: number) => this.findGround(x + Math.sin(this.heading) * steps * SLANT.probe, guess, z + Math.cos(this.heading) * steps * SLANT.probe, true);
    const [behind, before] = [findHeight(-1, y), findHeight(1, y)];
    const findNext = (steps: number, guess: number) => {
      const [low, high] = [guess, guess + SLANT.reach].map((height) => findHeight(steps, height));
      return low === guess && high !== guess + SLANT.reach ? high : low;
    };
    this.profile = [findNext(-3, 2 * behind - before), behind, before, findNext(3, 2 * before - behind)];
    const rises = [0, 1, 2].map((at) => (this.profile[at + 1] - this.profile[at]) / (2 * SLANT.probe));
    const slope = rises.reduce((most, rise) => (Math.abs(rise) > Math.abs(most) ? rise : most));
    const share = this.shares.climb ? seconds / BLEND_SECONDS : 1;
    this.slant = near(this.slant, isSlope(Math.abs(slope)) ? 1 : 0, share);
    const facing = Math.max(0, Math.cos(yaw - this.heading) * Math.sign(slope));
    this.isAtSlope = isSlope(rises[2]) || isSlope(-rises[0]) && facing > 0.9;
    if (isSlope(Math.abs(slope)) && (this.kind === "climb" || !this.shares.climb)) this.tilt = near(this.tilt, Math.max(0, Math.PI / 2 - Math.atan(Math.abs(slope)) - SLANT.keeps) * facing, share * SLANT.turns);
  }

  /// Приблизна висота схилу за (x, z) метрів від тіла: біля неї шукають справжню.
  guessHeight = (x: number, z: number) => {
    const steps = ((x * Math.sin(this.heading) + z * Math.cos(this.heading)) / SLANT.probe + 3) / 2;
    const at = Math.min(2, Math.max(0, Math.floor(steps)));
    return this.profile[at] + (this.profile[at + 1] - this.profile[at]) * (steps - at);
  };

  /// Стіна з кліпу повертається навколо стоп і лягає на схил під тілом.
  private leanOver(pose: Pose) {
    const { leg, findRest } = this.rig;
    const turn = new Quaternion().setFromAxisAngle(ASIDE, this.tilt * this.slant), bone = new Quaternion();
    for (let at = 0; at < pose.turns.length; at += 4) bone.fromArray(pose.turns, at).premultiply(turn).toArray(pose.turns, at);
    const rest = findRest("pelvis").clone().divideScalar(leg);
    const foot = new Vector3(0, SLANT.foot, SLANT.reach).multiplyScalar(this.slant);
    new Vector3().fromArray(pose.move).add(rest).sub(foot).applyQuaternion(turn).sub(rest).toArray(pose.move);
  }

  private lay(kind: Kind, share: number, into: Pose) {
    const { motion, spare, clock, leapt, forward } = this;
    const show = (part: number) => { spare.touch.fill(0); mixPose(into, spare, part); };
    if (kind === "swim" || kind === "fly") {
      sampleClip(motion, "float", clock, spare);
      if (kind === "fly") spare.move[1] = 0.03 * Math.sin(clock * 1.7);
      show(share);
      if (!forward) return;
      if (kind === "swim") sampleClip(motion, "swim", clock, spare).move[1] += this.swimLift;
      else sampleClip(motion, "glide", (0.5 + 0.5 * Math.sin(clock * 1.3)) / motion.rate, spare);
      return show(share * smooth(forward) * (kind === "swim" ? STROKE : GLIDE).most);
    }
    if (kind === "climb") sampleClip(motion, "climb", (this.climbed - Math.floor(this.climbed)) * ((motion.clips.climb.count - 1) / motion.rate), spare), this.leanOver(spare);
    else {
      const rising = (motion.clips.jumpUp.count - 1) / motion.rate - TAKE_OFF;
      if (leapt < rising) sampleClip(motion, "jumpUp", TAKE_OFF + leapt, spare);
      else sampleClip(motion, "jumpFly", leapt - rising, spare);
    }
    show(share);
  }
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
const isSlope = (rise: number) => rise > SLANT.least && rise < SLANT.most;
const near = (from: number, to: number, step: number) => from + Math.sign(to - from) * Math.min(step, Math.abs(to - from));
const smooth = (share: number) => share * share * (3 - 2 * share);
