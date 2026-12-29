import { Quaternion, Vector3 } from "three";
import type { HeroRig, Side } from "./hero-rig";

/// Місце героя у світі: поворот 0 дивиться на +Z.
/// lunge — на скільки метрів випад виніс героя вперед від його місця.
export type Stand = { spot: Vector3; yaw: number; lunge?: number };
/// hasSteep — разом зі схилами, де не встояти: на них не стоять, але ними лізуть.
export type FindGround = (x: number, y: number, z: number, hasSteep?: boolean) => number;
/// lean — нахил тіла вздовж схилу, grip — наскільки воно за нього тримається.
type Slope = { lean: number; grip: number; guessHeight: (x: number, z: number) => number };
/// lock — де у світі стала подушечка стопи; gap — наскільки поза хотіла б її зрушити; floor — згладжена висота підлоги під нею; grips — тримається схилу, поки тіло ним лізе; landed — де вона стала б минулого разу за самою позою, stride — як далеко попереду другої; room — куди її зсунуто, щоб пʼята не зайшла в горішню сходинку, поки тіло дивиться туди ж, на roomYaw; sole — від подушечки до кісточки; heel — на скільки піднято пʼяту, level — на скільки її опущено проти пози; aim — де подушечка має бути цього кадру; pull — на скільки її притягнуто до схилу, і відпускає він її поступово; lift — на скільки вона вже може від нього відійти.
type Foot = { side: Side; aim: Vector3 | null; lock: Vector3 | null; lockYaw: number; gap: Vector3; gapYaw: number; step: number; stepSeconds: number; floor: number; tilt: number; pull: number; lift: number; grips: boolean; landed: Vector3 | null; stride: number; room: Vector3 | null; roomYaw: number; sole: Vector3; heel: number; level: number };

const UP = new Vector3(0, 1, 0);
const NOWHERE = new Vector3();
const ASIDE = new Vector3(1, 0, 0);
/// Від подушечки стопи до носка.
const TOE = new Vector3(0, 0, 0.07);
/// Від подушечки до краю пʼяти, у довжинах ноги.
const HEEL = new Vector3(0, 0, -0.2);
/// Вісь коліна: згин іде вперед, навіть коли нога пряма чи високо піднята.
const KNEE = new Vector3(1, 0, 0);
/// moving — у довжинах ноги: у коротконогого та сама відстань тягне таз до землі.
const LOOSE = { standing: 0.055, moving: 0.33, climbing: 0.2, yaw: 0.4 };
/// Тіло на ходу втекло від стопи: переставити, а не тягти по землі.
const HASTY_SECONDS = 0.16;
/// Так швидко, у довжинах ноги за секунду, тіло рветься вперед лише у випаді: стопи злітають услід майже разом, інакше таз сів би між ними.
const RUSH = { from: 1.2, seconds: [0.18, 0.26] };
const SETTLE = 11;
/// Відпущена стопа відривається, а не волочиться по землі; у довжинах ноги.
const TOE_LIFT = 0.025;
/// Рушаючи й спиняючись, поза змішана зі стійкою, і без цього стопа летіла б над самою землею.
const BRAKE_LIFT = 2;
/// Над сходинкою, вищою за тіло, стопа летить на стільки: повний мах закидав би її до пояса. У довжинах ноги.
const CLEARANCE = 0.08;
/// Таз сідає до опори одразу, а випростується плавно; за секунду.
const RISE_RATE = 14;
/// Тіло йде вгору чи вниз не швидше за це, метрів за секунду, хіба сам шлях крутіший: інакше кожна сходинка смикала б таз.
const BODY_RATE = 1.4;
/// На спуску, швидшому за LEAD_FROM метрів за секунду, таз сідає заздалегідь, на стільки секунд уперед і не глибше за стільки метрів. Пологим схилом герой біжить не присідаючи.
const [LEAD, LEAD_DEPTH, LEAD_FROM] = [0.2, 0.2, 0.8];
/// Стопа, що лишилася на нижчій сходинці на стільки позаду, вже відривається, а не тягне таз до себе; у довжинах ноги.
const BEHIND = 0.25;
/// А на схилі задня стопа ще стоїть, тож таз до неї присідає, але не глибше за це; у довжинах ноги.
const CROUCH = 0.2;
/// Від такого нахилу під тілом, у радіанах, присідає повністю; міряється на стільки метрів назад.
const [SLOPE_FROM, SLOPE_REACH] = [0.1, 0.15];
/// І сідає там не швидше за це, метрів за секунду: інакше на бігу таз смикався б.
const CROUCH_RATE = 2.1;
/// Нижче коліно повзучого тоне в підлозі; у довжинах ноги.
const KNEE_HEIGHT = 0.055;
/// Тіло лежить на схилі трохи стрімкіше за нього, тож кисті висіли б над каменем. Нижча за hold лягає зап'ястям на palm від нього, вища наближається на стільки ж, а пальці лишаються за skin від поверхні; у довжинах ноги.
const HAND = { palm: 0.045, hold: 0.19, skin: 0.012 };
const FLOOR_RATE = { swinging: 24, falling: 40, planted: 34 };
/// Крутіший нахил під стопою — то край сходинки, а не схил.
const SLOPE_LIMIT = 0.6;
/// Обличчям униз сходами стопа стає або за gap метрів до краю горішньої сходинки, або всією пʼятою на нижчу. Нижчий за least уступ не сходинка; край шукають діленням навпіл halvings разів; rate — як швидко стопа, що летить, туди звертає.
const EDGE = { gap: 0.03, least: 0.05, halvings: 4, rate: 22 };
/// Швидше за це герой не ходить: таке тіло перенеслося, і стопи не мають тягнутися назад. Метрів за секунду.
const FASTEST = 8;
/// На схилі таз зсувається не швидше за це, метрів за секунду: решту добирають ноги, а зігнутися їм легше, ніж дотягтися.
const SHIFT_RATE = { down: 2.5, up: 1.2 };
/// Стопа відривається від схилу не швидше за це, метрів за секунду: пряма нога не встигає зігнутися й тягла б підошву по каменю.
const LEAVE_RATE = 1;
/// Пʼята підіймається й опускається не швидше за це, радіанів за секунду.
const HEEL_RATE = 5;
/// Вище за це, у радіанах, пʼята в леті над сходами не підіймається: стопа, що відстала на сходинку, стояла б сторч.
const HEEL_TOP = 1.05;
/// Стопа, вища за опорну лише на стільки, теж тримає.
const GRIP = 0.015;

/// Опорна стопа лишається там, де стала. Коли тіло відійшло від неї, герой переступає, а не ковзає.
export class FootPlanter {
  private sunk = 0;
  /// Висота землі під тілом у минулому кадрі.
  private floor = NaN;
  /// Висота таза над шляхом минулого кадру, поки він наздоганяє потрібну.
  private pelvis = NaN;
  private readonly spot = new Vector3();
  private lunge = 0;
  private readonly feet: Foot[] = (["l", "r"] as const).map((side) => ({ side, aim: null, lock: null, lockYaw: 0, gap: new Vector3(), gapYaw: 0, step: 0, stepSeconds: 0, floor: NaN, tilt: 0, pull: 0, lift: Infinity, grips: false, landed: null, stride: 0, room: null, roomYaw: 0, sole: new Vector3(), heel: 0, level: 0 }));

  constructor(private readonly rig: HeroRig, private readonly findGround: FindGround) {}

  forget() {
    this.sunk = 0;
    this.floor = NaN;
    this.pelvis = NaN;
    for (const foot of this.feet) Object.assign(foot, { aim: null, lock: null, gapYaw: 0, step: 0, stepSeconds: 0, floor: NaN, tilt: 0, pull: 0, lift: Infinity, grips: false, landed: null, stride: 0, room: null, heel: 0, level: 0, gap: foot.gap.set(0, 0, 0) });
  }

  /// hold — наскільки героя тримає земля: у польоті, воді й на стіні ноги вільні; isLow — тіло лежить, і стопи торкаються землі не підошвою; crawls — наскільки воно ще й повзе, відштовхуючись ними; stride — частка записаного розмаху стопи вперед і назад; laid — наскільки поза вже нахилена за землею.
  plant(stand: Stand, touch: ArrayLike<number>, moving: number, hold: number, seconds: number, isLow = false, crawls = 0, stride = 1, laid = 0) {
    if (this.spot.distanceTo(stand.spot) > FASTEST * seconds) this.forget();
    const { lunge = 0 } = stand;
    const rushes = moving < 0.25 && Math.abs(lunge - this.lunge) > RUSH.from * this.rig.leg * seconds;
    this.lunge = lunge;
    this.spot.copy(stand.spot);
    if (!hold && Number.isNaN(this.pelvis)) return this.forget();
    const toeLift = TOE_LIFT * this.rig.leg * (1 + BRAKE_LIFT * 4 * moving * (1 - moving));
    const toWorld = new Quaternion().setFromAxisAngle(UP, stand.yaw);
    const toLocal = toWorld.clone().invert();
    const goals = this.feet.map((foot, at) => {
      const isPlanted = foot.grips || (touch[at] > 0.5 && hold > 0.4);
      const hip = this.rig.findSpot(`thigh_${foot.side}`).z;
      const slide = new Vector3(0, 0, (this.rig.findSpot(`ball_${foot.side}`).z - hip) * (stride - 1));
      const place = (bone: string) => this.rig.findSpot(`${bone}_${foot.side}`).clone().add(slide).applyQuaternion(toWorld).add(stand.spot);
      const [ball, ankle] = [place("ball"), place("foot")];
      if (!foot.room || Math.abs(turnShortly(stand.yaw - foot.roomYaw)) > LOOSE.yaw) Object.assign(foot, { room: null, roomYaw: stand.yaw });
      this.follow(foot, ball, stand, isPlanted, moving > 0.25 || foot.grips, rushes, seconds);
      const isAhead = this.rig.findSpot(`ball_${foot.side}`).z > hip;
      if (isLow || laid || !Number.isNaN(this.pelvis) || !isPlanted && !isAhead) foot.room = null;
      else if (!isPlanted && moving > 0.25 && foot.landed) foot.room ??= this.findRoom(foot.landed, this.feet[1 - at].stride * 2, stand);
      foot.aim = ball.clone().add(foot.gap);
      const reach = ankle.clone().sub(ball);
      const sole = stand.spot.y + this.rig.findRest(`ball_${foot.side}`).y;
      const lift = toeLift * (1 - touch[at]);
      if (laid) ball.y -= (this.findGround(ball.x, stand.spot.y, ball.z) - stand.spot.y) * laid;
      ball.y = isLow ? Math.max(sole + lift * crawls, ball.y) : Math.max(sole + lift, ball.y + (sole - ball.y) * touch[at]);
      this.feel(foot, ball.add(foot.gap), stand, reach, isPlanted, seconds, laid ? [] : stride < 1 ? [0.9, 1.8] : [0.9], laid);
      const lifted = ball.y - sole;
      ball.y = sole + Math.max(Math.min(lifted, CLEARANCE * this.rig.leg), lifted - Math.max(0, foot.floor - stand.spot.y));
      foot.level = isLow || laid ? 0 : Math.max(0, this.findHeelRise(foot) - HEEL_TOP) * Math.min(1, Math.max(0, stand.spot.y - foot.floor) / (2 * CLEARANCE * this.rig.leg));
      const goal = ball.add(turnFoot(foot, stand.yaw, reach));
      foot.sole.copy(reach).applyQuaternion(toLocal);
      goal.y += foot.floor - stand.spot.y;
      goal.y += findArc(foot);
      return ankle.lerp(goal, hold).sub(stand.spot).applyQuaternion(toLocal);
    });
    this.lowerPelvis(goals, stand.spot.y, this.findCrouch(stand), hold, seconds);
    this.feet.forEach((foot, at) => {
      const { side } = foot;
      const rise = crawls ? null : this.standOnToe(foot, goals[at], seconds);
      this.rig.reach(`thigh_${side}`, `calf_${side}`, `foot_${side}`, goals[at], crawls ? undefined : KNEE);
      if (crawls) {
        const knee = this.rig.findSpot(`calf_${side}`), { x, z } = knee.clone().applyQuaternion(toWorld).add(stand.spot);
        this.liftKnee(side, UP, KNEE_HEIGHT * this.rig.leg - knee.y + this.findGround(x, stand.spot.y, z) - stand.spot.y, crawls);
      }
      if (foot.gapYaw || foot.tilt || foot.level) this.rig.turnBranch(`foot_${side}`, findFootTurn(foot, 0, hold));
      if (!rise) return;
      this.rig.turnBranch(`foot_${side}`, rise);
      this.rig.turnBranch(`ball_${side}`, rise.invert());
    });
  }

  /// До низької опори задня нога дотягується носком: кісточка підіймається навколо подушечки, наскільки бракує ноги, але не далі, ніж прямо над нею.
  private standOnToe(foot: Foot, ankle: Vector3, seconds: number) {
    const { side, sole } = foot, hip = this.rig.findSpot(`thigh_${side}`), leg = this.rig.leg * 0.992;
    const ball = ankle.clone().sub(sole), up = hip.clone().sub(ball), far = up.length(), long = sole.length();
    const isShort = ankle.distanceTo(hip) > leg && (ankle.x - hip.x) * sole.x + (ankle.z - hip.z) * sole.z > 0;
    const wanted = isShort ? Math.min(sole.angleTo(UP), sole.angleTo(up) - Math.acos(Math.min(1, (far * far + long * long - leg * leg) / (2 * far * long)))) : 0;
    foot.heel += Math.max(-HEEL_RATE * seconds, Math.min(HEEL_RATE * seconds, wanted - foot.heel));
    if (!foot.heel) return null;
    const rise = new Quaternion().setFromAxisAngle(sole.clone().cross(up).normalize(), foot.heel);
    ankle.copy(ball).add(sole.clone().applyQuaternion(rise));
    return rise;
  }

  private findHeelRise({ side }: Foot) {
    const { y, z } = HEEL.clone().applyQuaternion(this.rig.findTurn(`foot_${side}`));
    return Math.atan2(y, -z);
  }

  /// На крутому схилі ноги не стоять рівно: таз тримається так, щоб нижча стопа пози торкалася поверхні, а стопу, що вже стала, тримає сама нога. path — висота шляху.
  cling({ spot, yaw }: Stand, { lean, grip: share, guessHeight }: Slope, path: number, seconds: number) {
    if (!share && Number.isNaN(this.pelvis)) return;
    const { rig } = this, pelvis = rig.findBone("pelvis"), wanted = rig.spots[pelvis].y, raised = spot.y - path;
    const toWorld = new Quaternion().setFromAxisAngle(UP, yaw), toLocal = toWorld.clone().invert(), level = new Quaternion().setFromAxisAngle(ASIDE, -lean);
    const normal = UP.clone().applyQuaternion(level), sole = rig.findRest("ball_l").y;
    const findGap = (point: Vector3) => {
      const { x, y, z } = point.applyQuaternion(toWorld);
      return y + spot.y - this.findGround(x + spot.x, guessHeight(x, z), z + spot.z, true) - sole;
    };
    const findNormal = ({ x, z }: Vector3) => {
      const [behind, before] = [-1, 1].map((step) => new Vector3(x, 0, z + step * SLOPE_REACH).applyQuaternion(toWorld));
      return new Vector3(0, 2 * SLOPE_REACH, guessHeight(behind.x, behind.z) - guessHeight(before.x, before.z)).normalize();
    };
    const measure = (side: Side, slide = new Vector3()) => {
      const ball = rig.findSpot(`ball_${side}`).clone().add(slide);
      return Math.min(findGap(ball.clone()), findGap(TOE.clone().applyQuaternion(rig.findTurn(`ball_${side}`)).add(ball)));
    };
    /// Стопа, що дивиться вниз схилом, лягає на нього: інакше пʼята тоне в камені.
    const liftHeel = (side: Side) => {
      const heel = HEEL.clone().multiplyScalar(rig.leg).applyQuaternion(rig.findTurn(`foot_${side}`)), ball = rig.findSpot(`ball_${side}`), flat = Math.hypot(heel.x, heel.z);
      const sinks = findGap(ball.clone()) - findGap(heel.clone().add(ball));
      if (sinks > 0) rig.turnBranch(`foot_${side}`, new Quaternion().setFromAxisAngle(heel.clone().cross(UP).normalize(), (Math.atan2(heel.y + sinks, flat) - Math.atan2(heel.y, flat)) * share));
    };
    const gaps = this.feet.map(({ side, gapYaw }) => {
      if (share) rig.turnBranch(`foot_${side}`, new Quaternion().setFromAxisAngle(UP, gapYaw * share).premultiply(level));
      if (share) liftHeel(side);
      return measure(side);
    });
    const slides = this.feet.map(({ side, aim }) => {
      const ball = rig.findSpot(`ball_${side}`);
      return aim ? aim.clone().sub(spot).applyQuaternion(toLocal).sub(ball).setY(0).multiplyScalar(share) : new Vector3();
    });
    const planted = this.feet.map(({ side }) => rig.findSpot(`foot_${side}`).y);
    const heights = this.feet.map(({ side }, at) => measure(side, slides[at]));
    /// Вище за це нога, що тримає, вже не дістала б до поверхні.
    const highest = Math.min(...this.feet.map(({ side, grips }, at) => {
      const hip = rig.findSpot(`thigh_${side}`), ankle = rig.findSpot(`foot_${side}`).clone().add(slides[at]);
      const flat = Math.hypot(ankle.x - hip.x, ankle.z - hip.z), reach = rig.leg * 0.992;
      return grips && share ? wanted - hip.y + ankle.y - heights[at] + Math.sqrt(Math.max(0, reach * reach - flat * flat)) : Infinity;
    }));
    const least = Math.min(...gaps), goal = Math.min(highest, wanted - least * share), last = Number.isNaN(this.pelvis) ? wanted : this.pelvis - raised;
    const height = last + Math.max(-SHIFT_RATE.down * seconds, Math.min(SHIFT_RATE.up * seconds, goal - last));
    this.pelvis = share || height !== goal ? height + raised : NaN;
    rig.spots[pelvis].y = height;
    rig.placeFrom(pelvis + 1);
    this.feet.forEach((foot, at) => {
      const { side } = foot, other = this.feet[1 - at], over = heights[at] + height - wanted, isOtherLeaving = other.stepSeconds > 0 || other.gap.length() > LOOSE.climbing * rig.leg;
      foot.grips = share > 0 && !foot.stepSeconds && (gaps[at] < least + GRIP || isOtherLeaving && over < (other.stepSeconds ? Infinity : GRIP));
      if (foot.grips && !foot.lock && foot.aim) Object.assign(foot, { lock: foot.aim.clone(), lockYaw: yaw + foot.gapYaw });
      foot.lift = foot.grips ? 0 : foot.lift + (LEAVE_RATE + Math.min(1, foot.lift) * SETTLE * 2) * seconds;
      foot.pull = Math.min(over - Math.min(TOE_LIFT * rig.leg, foot.lift), Math.max(over - foot.lift, foot.pull * Math.exp(-SETTLE * seconds)));
      const ankle = rig.findSpot(`foot_${side}`).clone().add(slides[at]);
      ankle.y += findArc(foot) - foot.pull;
      ankle.y = planted[at] + (ankle.y - planted[at]) * share;
      rig.reach(`thigh_${side}`, `calf_${side}`, `foot_${side}`, ankle, KNEE);
      this.liftKnee(side, normal, KNEE_HEIGHT * rig.leg - (findGap(rig.findSpot(`calf_${side}`).clone()) + sole) * normal.y, share);
      if (share) this.pressHand(side, findNormal(rig.findSpot(`hand_${side}`)), (point) => findGap(point) + sole, share);
    });
  }

  private pressHand(side: Side, normal: Vector3, findHeight: (point: Vector3) => number, share: number) {
    const { rig } = this, [hand, tip] = [`hand_${side}`, `middle_03_${side}`];
    const measure = (bone: string) => findHeight(rig.findSpot(bone).clone()) * normal.y, gap = measure(hand);
    const goal = HAND.palm * rig.leg + Math.max(0, gap - HAND.hold * rig.leg);
    rig.reach(`upperarm_${side}`, `lowerarm_${side}`, hand, rig.findSpot(hand).clone().addScaledVector(normal, (goal - gap) * share));
    const fingers = rig.findSpot(tip).clone().sub(rig.findSpot(hand)), sinks = HAND.skin * rig.leg - measure(tip), long = fingers.length();
    if (sinks <= 0) return;
    const rise = fingers.dot(normal), turn = Math.asin(Math.min(1, (rise + sinks) / long)) - Math.asin(Math.max(-1, rise / long));
    rig.turnBranch(hand, new Quaternion().setFromAxisAngle(fingers.cross(normal).normalize(), turn * share));
  }

  private follow(foot: Foot, wanted: Vector3, stand: Stand, isPlanted: boolean, isMoving: boolean, rushes: boolean, seconds: number) {
    const { yaw } = stand;
    if (foot.stepSeconds) {
      if (!isMoving && !rushes) this.renewRoom(foot, wanted, stand);
      return this.finishStep(foot, wanted, yaw, seconds);
    }
    if (!isPlanted) {
      const kept = Math.exp(-(foot.room?.lengthSq() ? EDGE.rate : SETTLE) * seconds);
      foot.lock = null;
      foot.gap.lerp(foot.room ?? NOWHERE, 1 - kept);
      foot.gapYaw *= kept;
      return;
    }
    const other = this.feet[foot === this.feet[0] ? 1 : 0];
    if (!foot.lock) {
      foot.landed = wanted.clone();
      foot.stride = isMoving && other.landed ? (wanted.x - other.landed.x) * Math.sin(yaw) + (wanted.z - other.landed.z) * Math.cos(yaw) : 0;
      foot.lock = wanted.clone().add(foot.gap);
      foot.lockYaw = yaw + foot.gapYaw;
    }
    foot.gap.copy(foot.lock).sub(wanted).setY(0);
    foot.gapYaw = turnShortly(foot.lockYaw - yaw);
    const far = foot.gap.length();
    if (isMoving) {
      if (far > (foot.grips && other.grips ? LOOSE.climbing : LOOSE.moving) * this.rig.leg) return this.beginStep(foot, HASTY_SECONDS);
      if (Math.abs(foot.gapYaw) > LOOSE.yaw * 2) foot.gapYaw = Math.sign(foot.gapYaw) * LOOSE.yaw * 2;
      foot.lock.copy(wanted).add(foot.gap);
      foot.lockYaw = yaw + foot.gapYaw;
      return;
    }
    if (rushes) return this.beginStep(foot, RUSH.seconds[other.stepSeconds ? 1 : 0]);
    this.renewRoom(foot, wanted, stand);
    if (other.stepSeconds || (foot.gap.distanceTo(foot.room!) < (foot.room!.lengthSq() ? EDGE.gap : LOOSE.standing) && Math.abs(foot.gapYaw) < LOOSE.yaw)) return;
    this.beginStep(foot, Math.min(0.34, 0.2 + far * 0.35) / (1 + Math.max(0, Math.abs(foot.gapYaw) - 0.5)));
  }

  /// Поза ще хитається після зупинки: місце шукають наново, щойно вона зсунулася, а стопа, що й так стоїть вільно, лишається.
  private renewRoom(foot: Foot, wanted: Vector3, stand: Stand) {
    if (foot.room && foot.landed && foot.landed.distanceTo(wanted) <= EDGE.gap) return;
    foot.landed = wanted.clone();
    foot.room = this.findRoom(wanted, 0, stand);
    const isRoomy = foot.lock && !foot.stepSeconds && foot.gap.length() < foot.room.length() + LOOSE.standing && !this.findRoom(foot.lock, 0, stand).lengthSq();
    if (foot.room.lengthSq() && isRoomy) foot.room = foot.gap.clone();
  }

  /// Крок рівний, тож де стопа стане, видно ще з півдороги: за stride метрів уперед від from.
  private findRoom(from: Vector3, stride: number, { spot, yaw }: Stand) {
    const back = HEEL.z * this.rig.leg - EDGE.gap, ahead = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const measure = (far: number) => this.findGround(from.x + ahead.x * (stride + far), spot.y, from.z + ahead.z * (stride + far));
    const under = measure(EDGE.gap), drop = measure(back) - under;
    if (drop < EDGE.least) return NOWHERE;
    let [upper, lower, isEdge] = [back, EDGE.gap, false];
    for (let at = 0; at < EDGE.halvings; at += 1) {
      const half = (upper + lower) / 2, share = (measure(half) - under) / drop;
      isEdge = Math.abs(share - 0.5) > 0.4;
      if (share > 0.5) upper = half;
      else lower = half;
    }
    const [stay, pass] = [upper - EDGE.gap, lower - back];
    return isEdge ? ahead.multiplyScalar(-stay < pass || Math.abs(measure(pass) - under) > GRIP ? stay : pass) : NOWHERE;
  }

  private beginStep(foot: Foot, seconds: number) {
    foot.step = 0;
    foot.stepSeconds = seconds;
  }

  private finishStep(foot: Foot, wanted: Vector3, yaw: number, seconds: number) {
    const left = 1 - ease(foot.step / foot.stepSeconds);
    foot.step = Math.min(foot.stepSeconds, foot.step + seconds);
    const share = left > 0 ? (1 - ease(foot.step / foot.stepSeconds)) / left : 0;
    foot.gap.lerp(foot.room ?? NOWHERE, 1 - share);
    foot.gapYaw *= share;
    if (foot.step < foot.stepSeconds) return;
    Object.assign(foot, { step: 0, stepSeconds: 0, lock: wanted.clone().add(foot.gap), lockYaw: yaw, gapYaw: 0 });
  }

  /// На скільки метрів таз може присісти до задньої стопи: на сходинках і рівному — нуль.
  private findCrouch({ spot: { x, y, z }, yaw }: Stand) {
    const slope = Math.atan2(this.findGround(x, y, z) - this.findGround(x - Math.sin(yaw) * SLOPE_REACH, y, z - Math.cos(yaw) * SLOPE_REACH), SLOPE_REACH);
    return slope > 0 && slope < SLOPE_LIMIT ? CROUCH * this.rig.leg * Math.min(1, slope / SLOPE_FROM) : 0;
  }

  /// Стопа, що летить, заздалегідь підіймається над сходинкою попереду, на looks своїх довжин, і помалу нахиляється по схилу; опорна лягає по ньому швидше.
  private feel(foot: Foot, ball: Vector3, { spot, yaw }: Stand, reach: Vector3, isPlanted: boolean, seconds: number, looks: readonly number[], laid: number) {
    const under = this.findGround(ball.x, spot.y, ball.z);
    const goal = foot.stepSeconds && foot.room?.lengthSq() ? ball.clone().sub(foot.gap).add(foot.room) : null;
    const next = goal ? [this.findGround(goal.x, spot.y, goal.z)] : isPlanted ? [] : looks.map((far) => this.findGround(ball.x - reach.x * far, spot.y, ball.z - reach.z * far));
    const ahead = Math.max(under, ...next);
    const rate = isPlanted ? FLOOR_RATE.planted : ahead < foot.floor ? FLOOR_RATE.falling : FLOOR_RATE.swinging;
    foot.floor = Number.isNaN(foot.floor) ? under : foot.floor + (ahead - foot.floor) * (1 - Math.exp(-rate * seconds));
    const back = HEEL.z * this.rig.leg, slope = Math.atan2(under - this.findGround(ball.x + Math.sin(yaw) * back, spot.y, ball.z + Math.cos(yaw) * back), -back);
    foot.tilt += ((Math.abs(slope) < SLOPE_LIMIT ? slope * (1 - laid) : 0) - foot.tilt) * (1 - Math.exp(-(isPlanted ? 14 : 6) * seconds));
  }

  /// Коліно обходить лінію від стегна до кісточки назовні, доки не вийде з поверхні на missing уздовж up; стопа лишається, як стояла.
  private liftKnee(side: Side, up: Vector3, missing: number, share: number) {
    if (missing * share <= 0) return;
    const { rig } = this;
    const [hip, knee, ankle] = ["thigh", "calf", "foot"].map((name) => rig.findSpot(`${name}_${side}`));
    const axis = ankle.clone().sub(hip).normalize();
    const out = knee.clone().sub(hip);
    out.addScaledVector(axis, -out.dot(axis));
    const aside = axis.clone().cross(out);
    const most = Math.hypot(out.dot(up), aside.dot(up));
    if (most < 1e-4) return;
    const top = Math.atan2(aside.dot(up), out.dot(up));
    const left = Math.acos(Math.max(-1, Math.min(1, (out.dot(up) + missing * share) / most)));
    const turn = new Quaternion().setFromAxisAngle(axis, top - Math.sign(top) * left);
    rig.turnBranch(`thigh_${side}`, turn);
    rig.turnBranch(`foot_${side}`, turn.invert());
  }

  /// Таз опускається рівно настільки, щоб нижча нога дістала до опори.
  private lowerPelvis(goals: readonly Vector3[], floor: number, crouch: number, hold: number, seconds: number) {
    const drop = Math.max(...this.feet.map((foot, at) => {
      const hip = this.rig.findSpot(`thigh_${foot.side}`);
      const flat = Math.hypot(goals[at].x - hip.x, goals[at].z - hip.z);
      const reach = this.rig.leg * 0.992;
      const left = Math.max(0, floor - foot.floor) * ease((hip.z - goals[at].z) / (BEHIND * this.rig.leg));
      return hip.y - goals[at].y - Math.max(0, left - crouch) - Math.sqrt(Math.max(0, reach * reach - flat * flat));
    }));
    const climbed = Number.isNaN(this.floor) ? 0 : floor - this.floor;
    const most = Math.max(BODY_RATE * seconds, Math.abs(climbed));
    const ahead = Math.min((-climbed / Math.max(seconds, 0.001) - LEAD_FROM) * LEAD, LEAD_DEPTH);
    const wanted = Math.max(0, drop * hold, ahead * hold, this.sunk * Math.exp(-RISE_RATE * seconds));
    const fastest = crouch ? Math.min(climbed + most, CROUCH_RATE * seconds) : climbed + most;
    this.sunk = Math.max(0, Math.min(this.sunk + fastest, Math.max(this.sunk + climbed - most, wanted)));
    this.floor = floor;
    if (!this.sunk) return;
    const pelvis = this.rig.findBone("pelvis");
    this.rig.spots[pelvis].y -= Math.min(this.sunk, this.rig.leg * 0.5);
    this.rig.placeFrom(pelvis + 1);
  }
}

/// Поворот стопи навколо подушечки: спершу по схилу, тоді туди, куди вона стала.
const findFootTurn = ({ gapYaw, tilt, level }: Foot, yaw: number, hold = 1) =>
  new Quaternion().setFromAxisAngle(UP, gapYaw * hold).multiply(new Quaternion().setFromAxisAngle(new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), -(tilt + level) * hold));
const turnFoot = (foot: Foot, yaw: number, reach: Vector3) => reach.applyQuaternion(findFootTurn(foot, yaw));
/// Стопа, що переступає, летить дугою.
const findArc = ({ step, stepSeconds, gap }: Foot) => (stepSeconds ? Math.sin(Math.PI * Math.min(1, step / stepSeconds)) * (0.035 + gap.length() * 0.12) : 0);
const ease = (value: number) => { const share = Math.min(1, Math.max(0, value)); return share * share * (3 - 2 * share); };
export const turnShortly = (turn: number) => Math.atan2(Math.sin(turn), Math.cos(turn));
