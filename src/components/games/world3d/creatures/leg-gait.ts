import { MathUtils, Vector3 } from "three";
import { turnShortly, type FindGround, type Stand } from "../motion/foot-planter";

/// phases — коли кожна нога рушає; duty — частка кроку на землі; rise — висота переносу, усе в довжинах ноги.
type Pace = { from: number; phases: readonly number[]; duty: number; rise: number };
export type Foot = { home: Vector3; at: Vector3; start: Vector3; goal: Vector3; swing: number; seconds: number; span: number; phase: number; lift: number; ground: number };

/// Порядок ніг: передня ліва, передня права, задня ліва, задня права.
const FOUR_LEGS: readonly Pace[] = [
  { from: 0, phases: [0.25, 0.75, 0, 0.5], duty: 0.64, rise: 0.1 }, { from: 0.62, phases: [0, 0.5, 0.5, 0], duty: 0.47, rise: 0.14 }, { from: 1.55, phases: [0.52, 0.64, 0.12, 0], duty: 0.3, rise: 0.2 },
];
const TWO_LEGS: readonly Pace[] = [{ from: 0, phases: [0, 0.5], duty: 0.62, rise: 0.09 }, { from: 0.9, phases: [0, 0.5], duty: 0.38, rise: 0.2 }];
/// Павук переставляє ноги двома четвірками, навхрест.
const EIGHT_LEGS: readonly Pace[] = [{ from: 0, phases: [0, 0.5, 0.55, 0.05, 0.1, 0.6, 0.65, 0.15], duty: 0.58, rise: 0.22 }];
const PACES: Record<number, readonly Pace[]> = { 2: TWO_LEGS, 4: FOUR_LEGS, 8: EIGHT_LEGS };
const GRAVITY = 9.8;
const SETTLE_SECONDS = 0.26;
const FAR_STEP = 0.55;
const STEEPEST = 0.75;
/// Далі від стегна опорна нога не дістає без присідання: швидше — отже, частіше, а не ширше.
const REACH = 0.46;

/// Опора, до якої нога дістає: сходи й схил — так, урвище чи стіл поруч — ні. Інакше нога тримається рівня тіла.
export function findFooting(findGround: FindGround, spot: Vector3, from: Vector3, legLength: number): number {
  const ground = findGround(spot.x, from.y, spot.z);
  const far = Math.hypot(spot.x - from.x, spot.z - from.z);
  return Math.abs(ground - from.y) > legLength * FAR_STEP + far * STEEPEST ? from.y : ground;
}

/// Опорна лапа лишається у світі там, де стала; переносна летить туди, де тіло буде за мить. Тому ковзання немає за побудовою.
export class LegGait {
  readonly feet: Foot[];
  phase = 0;
  speed = 0;
  /// Швидкість у частках власного розміру: однакова хода у вовка й у коня.
  pace = 0;
  turnRate = 0;
  /// Тангенс схилу під тілом: угору сходами крок коротший, бо задня нога не дістає вниз.
  slope = 0;
  readonly velocity = new Vector3();
  private readonly paces: readonly Pace[];
  private readonly before = { spot: new Vector3(), yaw: 0, isKnown: false };
  /// Навскісні ноги переступають разом, решта тим часом тримає вагу.
  private readonly teams: readonly boolean[];
  private duty = 0.64;
  private wasMoving = false;
  private footfalls = 0;
  private isRunning = false;
  /// Розставлені ноги павука вже майже випростані, тож він дріботить.
  private readonly strideShare: number;
  private readonly settleSeconds: number;

  constructor(homes: readonly Vector3[], private readonly legLength: number, private readonly findGround: FindGround) {
    this.paces = PACES[homes.length] ?? FOUR_LEGS;
    this.strideShare = homes.length === 8 ? 0.7 : 1;
    this.settleSeconds = SETTLE_SECONDS * Math.max(0.7, Math.sqrt(legLength));
    this.teams = this.paces[Math.min(1, this.paces.length - 1)].phases.map((phase) => phase >= 0.5);
    this.feet = homes.map((home, at) => ({ home, at: new Vector3(), start: new Vector3(), goal: new Vector3(), swing: -1, seconds: 0, span: 0, phase: this.paces[0].phases[at], lift: 0, ground: 0 }));
  }

  forget() {
    this.before.isKnown = false;
  }

  /// Скільки лап стало на землю від минулого запиту.
  takeFootfalls(): number {
    const { footfalls } = this;
    this.footfalls = 0;
    return footfalls;
  }

  get isMoving() {
    return this.speed > this.legLength * 0.08;
  }

  step(stand: Stand, seconds: number) {
    if (!this.before.isKnown || stand.spot.distanceTo(this.before.spot) > this.legLength * 3) this.land(stand);
    this.measure(stand, seconds);
    const paceAt = Math.max(0, this.paces.findLastIndex(({ from }) => from <= this.pace));
    const pace = this.paces[paceAt];
    this.isRunning = pace.duty < 0.5;
    this.duty += (pace.duty - this.duty) * (1 - Math.exp(-seconds * 8));
    const stride = this.strideShare * this.legLength * Math.min(1 + 1.35 * this.pace, (2 * REACH) / this.duty) * (1 - 0.5 * Math.min(1, Math.abs(this.slope) * 1.6));
    const rate = this.speed / stride;
    // Перший крок починається одразу, а не коли до ноги дійде черга.
    if (this.isMoving && !this.wasMoving) this.phase = this.duty;
    this.wasMoving = this.isMoving;
    if (this.isMoving) this.phase = (this.phase + rate * seconds) % 1;
    this.feet.forEach((foot, at) => {
      foot.phase += turnShare(pace.phases[at] - foot.phase) * (1 - Math.exp(-seconds * 6));
      const phase = MathUtils.euclideanModulo(this.phase - foot.phase, 1);
      if (foot.swing < 0) this.lift(foot, at, phase, stand, rate, stride);
      if (foot.swing >= 0) this.carry(foot, stand, stride, pace.rise, rate, seconds);
      else foot.lift = 0;
    });
  }

  private measure(stand: Stand, seconds: number) {
    const share = 1 - Math.exp(-seconds * 14);
    if (seconds > 0) {
      const moved = stand.spot.clone().sub(this.before.spot).setY(0).divideScalar(seconds);
      this.velocity.lerp(moved, share);
      this.turnRate += (turnShortly(stand.yaw - this.before.yaw) / seconds - this.turnRate) * share;
    }
    this.speed = this.velocity.length();
    this.pace = this.speed / Math.sqrt(GRAVITY * this.legLength);
    this.before.spot.copy(stand.spot);
    this.before.yaw = stand.yaw;
  }

  private land(stand: Stand) {
    this.velocity.set(0, 0, 0);
    this.turnRate = 0;
    Object.assign(this.before, { yaw: stand.yaw, isKnown: true }).spot.copy(stand.spot);
    for (const foot of this.feet) {
      this.findHome(foot, stand, 0, foot.at);
      Object.assign(foot, { swing: -1, lift: 0, ground: foot.at.y });
    }
  }

  private lift(foot: Foot, at: number, phase: number, stand: Stand, rate: number, stride: number) {
    if (this.isMoving) {
      if (phase < this.duty && !this.isLeftBehind(foot, at, stand, stride)) return;
      foot.span = 1 - phase;
      foot.seconds = Infinity;
    } else {
      const gap = this.findHome(foot, stand, 0, foot.goal).distanceTo(foot.at);
      if (gap < this.legLength * 0.07 || this.isHolding(at)) return;
      foot.span = 0;
      foot.seconds = this.settleSeconds;
    }
    foot.start.copy(foot.at);
    foot.swing = 0;
  }

  /// Нога тримає вагу, доки інша пара в повітрі.
  private isHolding(at: number) {
    return this.feet.some((other, index) => other.swing >= 0 && other.swing < 0.8 && this.teams[index] !== this.teams[at]);
  }

  /// Після старту чи ривка нога відстає більше, ніж за рівної ходи: тоді вона рушає поза чергою.
  private isLeftBehind(foot: Foot, at: number, stand: Stand, stride: number) {
    const lag = this.findHome(foot, stand, 0, foot.goal).sub(foot.at).dot(this.velocity) / this.speed;
    return lag > (stride * this.duty) / 2 + this.legLength * 0.04 && (this.isRunning || !this.isHolding(at));
  }

  private carry(foot: Foot, stand: Stand, stride: number, rise: number, rate: number, seconds: number) {
    // Істота ще розганяється: перенос пришвидшується разом із нею.
    if (foot.span && this.isMoving) foot.seconds = Math.max(0.09, Math.min(foot.seconds, foot.span / rate));
    // Лапа, піднята на гальмуванні, інакше зависла б: останній крок рахувався за майже нульовою швидкістю.
    if (!this.isMoving) foot.seconds = Math.min(foot.seconds, this.settleSeconds);
    const left = foot.seconds * (1 - foot.swing);
    this.findHome(foot, stand, left, foot.goal);
    if (this.isMoving) this.reachAhead(foot, stand, (stride * this.duty) / 2);
    foot.swing = Math.min(1, foot.swing + seconds / foot.seconds);
    const t = foot.swing;
    const share = t * t * (3 - 2 * t);
    foot.at.lerpVectors(foot.start, foot.goal, share);
    const step = Math.max(0, foot.goal.y - foot.start.y);
    const high = Math.min(rise * this.legLength, 0.04 * this.legLength + foot.start.distanceTo(foot.goal) * 0.3) + step * 0.35;
    foot.lift = Math.sin(Math.PI * Math.pow(t, 0.8)) * high;
    foot.at.y += foot.lift;
    if (foot.swing < 1) return;
    foot.at.copy(foot.goal);
    this.footfalls += 1;
    Object.assign(foot, { swing: -1, lift: 0, ground: foot.goal.y });
  }

  private reachAhead(foot: Foot, stand: Stand, far: number) {
    foot.goal.addScaledVector(this.velocity, far / Math.max(this.speed, 0.001));
    foot.goal.y = this.findStep(foot.goal, stand);
  }

  /// Де лапа стояла б рівно під тілом за left секунд.
  private findHome(foot: Foot, stand: Stand, left: number, into: Vector3): Vector3 {
    const yaw = stand.yaw + this.turnRate * Math.min(left, 0.3);
    // Нахилене тіло коротше в плані, тож і лапи стоять ближче.
    const ahead = foot.home.z / Math.hypot(1, this.slope);
    into.set(foot.home.x * Math.cos(yaw) + ahead * Math.sin(yaw), 0, ahead * Math.cos(yaw) - foot.home.x * Math.sin(yaw)).add(stand.spot).addScaledVector(this.velocity, left);
    into.y = this.findStep(into, stand);
    return into;
  }

  private findStep(spot: Vector3, stand: Stand): number {
    return findFooting(this.findGround, spot, stand.spot, this.legLength);
  }
}

const turnShare = (share: number) => share - Math.round(share);
