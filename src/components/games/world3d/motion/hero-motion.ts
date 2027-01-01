import { Quaternion, Vector3 } from "three";
import type { CastPart } from "@/rules/world3d/spells/effect-steps";
import { EMOTES } from "@/rules/world3d/emotes";
import type { WorldMoveMode } from "@/rules/world3d/path";
import { Footing } from "./footing";
import { ElbowAnchor } from "./elbow-anchor";
import { FootPlanter, turnShortly, type FindGround, type Stand } from "./foot-planter";
import { Gait, SNEAK_RISE, STANDING } from "./gait";
import { HandShapes } from "./hand-shapes";
import { findHandSpot } from "./hand-spots";
import { ACTS, type Act, type ActName } from "./hero-acts";
import type { HeroRig, Side } from "./hero-rig";
import { IdleGaze } from "./idle-gaze";
import { copyPose, createPose, findClipSeconds, hasFrames, limitTurns, mixPose, sampleClip, type ClipName, type MotionClips, type Pose } from "./motion-clips";
import { PRONE_ACTS, ProneBody, RISE_TO_KNEE } from "./prone-body";
import { isCalmStance, RESTING_HANDS } from "./stances";
import { StillBody } from "./still-body";
import { Travel } from "./travel";
import { findDraw } from "./weapon-acts";

export { ACTS, type ActName } from "./hero-acts";

/// stance — поза на місці; keepsArms — частка, з якою руки тримають її й на ходу; holds — які долоні стиснуті на речі; acts — рухи саме цієї зброї замість загальних; plants — у спокої права рука впирає держак у землю; restsOnHilt — ліва лежить на руківʼї в піхвах.
export type Carry = { stance: ClipName; keepsArms?: number; holds: Record<Side, boolean>; plants?: boolean; restsOnHilt?: boolean; acts?: Partial<Record<ActName, Act>> };
/// way — як сервер веде героя; пішки — якщо не сказано. stride — найдовший крок у метрах, коли сходи не дають ступити ширше.
export type Bearing = Stand & { speed: number; way?: WorldMoveMode; sneaks?: boolean; stride?: number; lookAt?: Vector3 | null; lookRadius?: number };
/// plants — наскільки держак упертий у землю, drops — наскільки зброя випала з рук на підлогу, still — наскільки герой спокійно стоїть у стійці stance, moving — наскільки він іде;
/// grips — наскільки ліва рука зараз на держаку, isArmed — чи дія вимагає зброї в руках, string — наскільки пальці тримають тятиву, null — лук спущений.
export type HandsFacts = { plants: number; drops: number; still: number; moving: number; grips: number; isArmed: boolean; stows?: boolean; string: number | null; stance: ClipName; findFloor: (x: number, z: number) => number };
type Running = { act: Act; seconds: number; length: number; fade: number; from: number; room: number };

const FADE = { in: 0.2, out: 0.32 };
/// Кубики вже впали, тож довгий замах закляття, пострілу й кидка починається з середини. Удар зблизька — цілий: крок до цілі має вміститися.
const MOST_WINDUP = 0.38;
const SHORTENED: ReadonlySet<ActName> = new Set(["cast", "shoot", "throw"]);
/// Крок до цілі під час удару: найбільше most метрів, закінчений до by частки шляху до дотику. Тулуб займає body радіуса ворога, а Середній — той, чий радіус невідомий.
const LUNGE = { most: 1.25, by: 0.85, body: 0.4, radius: 0.4 };
/// Емоцію хід перериває, а дію бою — ні: удар на бігу має дійти до цілі.
const EMOTE_ACTS: ReadonlySet<ActName> = new Set(EMOTES.map(({ act }) => act));
const STANCE_SECONDS = 0.35;
const NOCK_SECONDS = 0.1;
/// Долоня не кидається на держак чи на пояс тієї ж миті, коли змінилася стійка.
const HAND_SECONDS = 0.25;
/// Посох і спис на суші не ховають, тож у воді їх кладуть за спину тим самим рухом, що й дворучний меч.
const STOW_SHAFT = findDraw({ main: "greatsword", off: null })!;
/// Стільки секунд той, хто підводиться, ще вирівнюється після схилу, на якому лежав, а стопи беруть його вагу.
const RISE_SECONDS = 0.9;
/// Швидше за це (780° за секунду) тіло повертається лише в ударі, а ноги — ще й на ходу.
const EASY_TURN = 13.6;
/// 1090° за секунду: швидше нога не махає й у спринті, а на крутих сходах опора просила б удвічі більше.
const LEG_TURN = 19;
const UP = new Vector3(0, 1, 0);
const LIMB_BONES = { arm: ["upperarm", "lowerarm", "hand"], leg: ["thigh", "calf", "foot"] } as const;
const LIMBS = /^(clavicle|upperarm|lowerarm|hand|index|middle|ring|pinky|thumb)_/;
/// Кістки, на яких у кентавра висять передні кінські ноги.
const FORELEGS = /^(pelvis$|(thigh|calf|foot|ball)_)/;
const AT_REST = new Quaternion();

/// Рух одного героя: хода, стійка, дія поверх них, погляд і опора на стопи.
export class HeroMotion {
  private readonly pose: Pose;
  private readonly spare: Pose;
  private readonly walk: Pose;
  /// Поза на мить зміни стійки: нова розчиняє її, а не стрибає.
  private readonly before: Pose;
  private readonly still: StillBody;
  private readonly hands: HandShapes;
  private readonly gait: Gait;
  private readonly planter: FootPlanter;
  private readonly elbows: ElbowAnchor;
  private readonly travel: Travel;
  private readonly footing: Footing;
  private readonly prone: ProneBody;
  private readonly upperBody: Float32Array;
  private readonly whole: Float32Array;
  private readonly arms: Float32Array;
  private readonly mask: Float32Array;
  private readonly gaze: IdleGaze;
  private readonly look = new Vector3();
  private shown: Pose | null = null;
  private lookSpot: Vector3 | null = null;
  private act: Running | null = null;
  private leaving: Running | null = null;
  private speed = 0;
  private moving = 0;
  private stanceShare = 1;
  private carry: Carry = { stance: "idle", holds: { l: false, r: false } };
  /// Стійка, за якою зараз лежать долоні, і наскільки вони там.
  private resting: ClipName = "idle";
  private readonly ease = { still: 0, grips: 0, plants: 0, clears: 1, drops: 0 };
  private lunge = 0;
  /// Наскільки тіло лежить непритомне: стопи його вже чи ще не тримають.
  private fallenShare = 0;
  private wasBusy = false;
  private isEmoting = false;
  private stows = false;
  /// Якими кінцівки показали минулого кадру: хват, опора й обхід тулуба накладаються вже після обмеження пози.
  private readonly limbs: Record<string, Quaternion[]> = {};
  private stand: Stand = { spot: new Vector3(), yaw: 0 };

  constructor(private readonly rig: HeroRig, private readonly motion: MotionClips, private readonly findGround: FindGround, seed = 0, private readonly standsOnFour = false) {
    const names = motion.bones;
    [this.pose, this.spare, this.walk, this.before] = [0, 1, 2, 3].map(() => createPose(motion));
    this.gait = new Gait(motion, this.spare);
    this.planter = new FootPlanter(rig, (x, y, z, hasSteep) => this.travel.findFoothold(x, y, z, hasSteep));
    this.elbows = new ElbowAnchor(rig);
    this.travel = new Travel(motion, this.spare, findGround, rig);
    this.footing = new Footing(findGround);
    this.prone = new ProneBody(motion, this.spare, seed, rig.findRest("upperarm_l").distanceTo(rig.findRest("lowerarm_l")) / rig.leg);
    this.arms = Float32Array.from(names, (name) => (LIMBS.test(name) ? 1 : 0));
    const spine: Record<string, number> = { spine_01: 0.45, spine_02: 0.75, spine_03: 1, neck_01: 1, head: 1 };
    this.upperBody = Float32Array.from(names, (name) => (LIMBS.test(name) ? 1 : spine[name] ?? 0));
    this.mask = new Float32Array(names.length);
    this.whole = new Float32Array(names.length).fill(1);
    this.still = new StillBody(motion, this.spare, seed);
    this.hands = new HandShapes(motion);
    this.gaze = new IdleGaze(seed);
  }

  get isActing() { return Boolean(this.act); }
  get handsFacts(): HandsFacts {
    return { ...this.ease, moving: this.moving, isArmed: Boolean(this.act?.act.armed), stows: this.stows, string: this.findString(), stance: this.resting, findFloor: this.findFloor };
  }
  /// Руки гребуть чи тримаються за стіну: зброї в них не місце.
  get isHandsBusy() { return this.travel.isHandsBusy; }
  get slopeLean() { return this.travel.lean; }
  /// Куди герой дивиться цієї миті: на названу ціль або куди саме забрів погляд.
  get looksAt() { return this.lookSpot; }
  /// Наскільки тілом зараз володіє дія.
  get actShare() { return smooth(Math.max(this.act?.fade ?? 0, this.leaving?.fade ?? 0)); }
  /// У бойовій стійці ліва рука сходить із держака лише заради дії однієї руки; у спокої, навпаки, береться за нього лише для удару.
  private get gripShare() {
    const isReady = !isCalmStance(this.carry.stance);
    const share = [this.act, this.leaving].reduce((most, running) => Math.max(most, running && Boolean(running.act.grips) !== isReady ? smooth(running.fade) : 0), 0);
    return isReady ? 1 - share : share;
  }

  /// Руки лежачого зайняті землею: опора на лікті важливіша за держак і спокійну стійку.
  private get lieShare() { return this.prone.share * (1 - this.prone.kneelShare); }

  private easeHands(stance: ClipName, seconds: number) {
    const { ease, carry } = this;
    const step = this.shown ? seconds / HAND_SECONDS : 1;
    const free = (1 - this.actShare) * (1 - this.prone.share);
    if (!ease.still || !this.shown) this.resting = stance;
    ease.still = near(ease.still, this.resting === stance ? (1 - this.moving) * (1 - this.travel.share) * free : 0, step);
    ease.grips = near(ease.grips, this.gripShare * (1 - this.lieShare), step);
    ease.clears = near(ease.clears, this.act?.act.isLow || this.lieShare > 0.1 ? 0 : 1, step);
    ease.drops = near(ease.drops, this.act?.act.stays && this.act.seconds >= this.act.act.contact * this.act.length ? 1 : 0, step);
    ease.plants = near(ease.plants, carry.plants ? (1 - this.travel.share) * free : 0, step);
  }

  /// Річ переходить за спину й назад, лише коли рука по неї дотяглася.
  private stowGear() {
    const isBusy = this.isHandsBusy;
    if (isBusy !== this.wasBusy && this.shown && !this.act && this.carry.holds.r) this.start(STOW_SHAFT);
    this.wasBusy = isBusy;
    const reaches = this.shown && this.act?.act.onlyArms && this.act.seconds < this.act.act.contact * this.act.length;
    if (!reaches) this.stows = isBusy;
  }

  private findString(): number | null {
    const { act, seconds } = this.act ?? {};
    const [from, until] = act?.string ?? [1, 0];
    const at = (seconds ?? 0) * (act?.rate ?? 1);
    return at < from || at > until ? null : Math.min(1, (at - from) / NOCK_SECONDS);
  }

  hold(carry: Carry) {
    copyPose(this.pose, this.before);
    this.carry = carry;
    this.stanceShare = 0;
  }

  /// Повертає секунди до дотику: ефект, звук і число шкоди чекають саме на нього.
  play(name: ActName): number {
    const act = this.pickAct(name);
    if (act === RISE_TO_KNEE && this.act?.act === PRONE_ACTS.fall) {
      this.rest();
      return 0;
    }
    const contact = this.start(act, this.findSkip(name, act));
    this.isEmoting = EMOTE_ACTS.has(name);
    return contact;
  }

  /// Ті самі секунди наперед, без руху: захист має початися раніше за чужий дотик.
  findContact(name: ActName): number {
    const act = this.pickAct(name);
    return act.contact * this.findLength(act) - this.findSkip(name, act);
  }

  private findSkip = (name: ActName, act: Act) => (SHORTENED.has(name) ? Math.max(0, act.contact * this.findLength(act) - MOST_WINDUP) : 0);

  private pickAct(name: ActName): Act {
    const own = this.prone.isProne ? (name === "rise" ? RISE_TO_KNEE : PRONE_ACTS[name]) : null;
    return own ?? this.carry.acts?.[name] ?? ACTS[name];
  }

  private findLength(act: Act): number {
    return Math.min(act.until ?? Infinity, act.clips.reduce((sum, clip) => sum + findClipSeconds(this.motion, clip), 0)) / (act.rate ?? 1);
  }

  /// Збитий з ніг лягає на лікті й повзе, доки не підведеться. isInstant — таким герой уже увійшов у світ.
  setProne(isProne: boolean, isInstant: boolean) {
    if (isProne === this.prone.isProne) return;
    this.prone.set(isProne);
    if (!isInstant) return;
    this.prone.finish();
    this.shown = null;
  }

  start(act: Act, skip = 0): number {
    this.isEmoting = false;
    const length = this.findLength(act);
    if (this.act) this.leaving = this.act;
    /// Кадри ще завантажуються: герой лишається у стійці, а звук, число й слід влучання йдуть своїм часом.
    this.act = hasFrames(this.motion, act.clips) ? { act, seconds: skip, length, fade: 0, from: this.lunge, room: 0 } : null;
    return act.contact * length - skip;
  }

  rest() {
    if (this.act) this.leaving = this.act;
    this.act = null;
  }

  /// Герой перенісся: стопи не мають тягнутися до старого місця.
  jumpTo() {
    if (this.act?.act.stays) this.finish();
    this.shown = null;
    this.fallenShare = 0;
    this.planter.forget();
    this.travel.forget();
    this.prone.finish();
    this.footing.forget();
  }

  /// Де у світі долоня, простягнута найдалі вперед: звідти летить стріла, закляття й кинуте.
  findForwardHand(part: CastPart = "wrist"): Vector3 {
    const side = this.rig.findSpot("hand_l").z > this.rig.findSpot("hand_r").z ? "l" : "r";
    return this.placeInWorld(part === "wrist" ? this.rig.findSpot(`hand_${side}`).clone() : findHandSpot(this.rig, side, part));
  }

  findJoint(bone: string) {
    return { spot: this.placeInWorld(this.rig.findSpot(bone).clone()), turn: new Quaternion().setFromAxisAngle(UP, this.stand.yaw).multiply(this.rig.findTurn(bone)) };
  }

  placeInWorld = (spot: Vector3) => spot.applyAxisAngle(UP, this.stand.yaw).add(this.stand.spot);

  /// Дія вже скінчилася: лежачий після перезавантаження лежить, а не падає знову.
  finish() {
    if (this.act) Object.assign(this.act, { seconds: this.act.length, fade: 1 });
  }

  /// У воді, на драбині, в стрибку й лежачи стопи по землі не ступають.
  takeFootfalls(): number {
    const footfalls = this.gait.takeFootfalls();
    return this.travel.share || this.prone.share ? 0 : footfalls;
  }

  update(wanted: Bearing, seconds: number) {
    const { rig, motion, pose } = this;
    const bearing = { ...wanted, ...this.footing.stand(wanted, wanted.way === "swim" ? 0 : 1 - this.travel.share, seconds) };
    const { stance, keepsArms = 0, holds } = this.carry;
    this.speed += (bearing.speed / rig.leg - this.speed) * (1 - Math.exp(-seconds * 10));
    if (this.travel.share === 1) this.gait.halt();
    const isGoing = bearing.speed / rig.leg > STANDING;
    if (isGoing && this.isEmoting) this.rest();
    const moving = this.moving = this.gait.step(this.travel.share ? bearing.speed / rig.leg : this.speed, isGoing, seconds, this.walk, bearing.sneaks, bearing.stride && bearing.stride / rig.leg);
    this.hands.relax(this.walk);
    const stood = bearing.sneaks ? "crouch" : stance;
    this.still.stand(stood, seconds, pose);
    if (bearing.sneaks) mixPose(pose, sampleClip(motion, "guard", 0, this.spare), SNEAK_RISE);
    if (motion.clips[stance].loops) this.hands.relax(pose);
    this.stanceShare = Math.min(1, this.stanceShare + seconds / STANCE_SECONDS);
    if (this.stanceShare < 1) mixPose(pose, this.before, 1 - smooth(this.stanceShare));
    if (keepsArms) mixPose(this.walk, pose, keepsArms, this.arms);
    mixPose(pose, this.walk, moving);
    this.lieDown(pose, bearing.speed / rig.leg, seconds);
    if (this.travel.carry(wanted, this.speed, rig.leg, seconds, pose) && !this.act) this.play("land");
    this.stowGear();
    this.leaving = this.layAct(this.leaving, seconds, moving, false, bearing);
    this.act = this.layAct(this.act, seconds, moving, true, bearing);
    if (this.standsOnFour) this.squareForelegs(pose);
    this.easeHands(stood, seconds);
    this.hands.close(pose, this.act?.act.freeLeft ? { ...holds, l: false } : holds);
    if (this.carry.restsOnHilt) this.hands.closeLeft(pose, this.ease.still);
    if (this.shown && !(this.act?.act.armed || this.act?.act.fast)) limitTurns(pose, this.shown, (this.travel.share ? 0.6 : 1) * EASY_TURN * seconds, moving === 1 && !this.travel.share ? this.upperBody : this.whole);
    this.shown = copyPose(pose, this.shown ?? createPose(motion));
    rig.put(pose);
    this.lookSpot = bearing.lookAt ?? (isCalmStance(stance) && !this.act && moving < 0.3 ? this.gaze.wander(rig.findSpot("head"), bearing, seconds) : null);
    this.turnHead(bearing, this.lookSpot, seconds);
    this.clearArms();
    const lunged = this.moveLunge(bearing, seconds);
    this.easeFallen(seconds);
    const laid = this.laidShare, tilt = this.footing.tiltLying(lunged, laid, seconds);
    this.elbows.hold(lunged, this.act?.act.stays ? 0 : this.prone.elbowShare, bearing.speed > 0, seconds, tilt);
    if (laid) this.layOnSlope(tilt);
    const { share, crawlShare } = this.prone;
    const hold = (1 - this.travel.share ** 3) * (1 - Math.max(share - crawlShare, this.fallenShare));
    this.planter.plant(lunged, pose.touch, moving, hold, seconds, share > 0.5 || Boolean((this.act ?? this.leaving)?.act.isLow), crawlShare, share ? 1 : 1 + (this.gait.stride - 1) * moving, laid);
    this.planter.cling(lunged, this.travel, wanted.spot.y, seconds);
    rig.write();
    this.stand = lunged;
    return lunged;
  }

  /// Останній крок кадру, коли руки вже лягли на речі.
  calmLimbs(seconds: number) {
    const isFree = !this.shown || this.act?.act.armed || this.act?.act.fast;
    const isSwitching = this.travel.share > 0;
    for (const side of ["l", "r"] as const) for (const [limb, bones] of Object.entries(LIMB_BONES)) {
      const limit = isFree ? Math.PI : (limb === "leg" && !isSwitching ? LEG_TURN : EASY_TURN) * seconds;
      this.rig.calmLimb(bones.map((bone) => `${bone}_${side}`), this.limbs[limb + side] ??= [], limit);
    }
    this.rig.write();
  }

  /// Висота підлоги в просторі моделі під точкою (x, z) моделі.
  private findFloor = (x: number, z: number) => {
    const { spot, yaw } = this.stand;
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)];
    const floor = this.findGround(spot.x + x * cos + z * sin, spot.y, spot.z - x * sin + z * cos) - spot.y;
    return Math.max(-0.3, Math.min(0.3, floor));
  };

  /// Непритомний падає по-своєму: лежача поза чекає під ним, доки падіння її не сховає.
  /// Людські позиції ніг кривлять коня: на місці він стоїть рівно, а згинає ноги лише на ходу й коли падає.
  private squareForelegs(pose: Pose) {
    const low = [this.act, this.leaving].reduce((most, running) => Math.max(most, running?.act.isLow ? smooth(running.fade) : 0), 0);
    const share = (1 - this.moving) * (1 - this.travel.share) * (1 - this.prone.share) * (1 - low);
    this.motion.bones.forEach((name, bone) => {
      if (FORELEGS.test(name)) new Quaternion().fromArray(pose.turns, bone * 4).slerp(AT_REST, share).toArray(pose.turns, bone * 4);
    });
    pose.move.forEach((offset, axis) => { pose.move[axis] = offset * (1 - share); });
    if (share > 0.5) pose.touch.fill(1);
  }

  private lieDown(pose: Pose, speed: number, seconds: number) {
    const act = this.act?.act;
    if (act?.stays && this.act?.fade === 1) this.prone.finish();
    if (!act?.stays || this.prone.share) this.prone.lay(pose, speed, seconds, Boolean(act && (!act.isLow || act.kneels)));
  }

  private easeFallen(step: number) {
    const { act, seconds, length, fade } = this.act ?? { seconds: 0, length: 1, fade: 0 };
    const falling = act?.stays ? smooth(Math.min(1, seconds / Math.max(1e-3, act.contact * length))) * smooth(fade) : 0;
    this.fallenShare = Math.max(falling, this.fallenShare - step / RISE_SECONDS);
  }

  /// Наскільки тіло лежить на землі: повзе, лежить на ліктях чи впало непритомне.
  private get laidShare() {
    return Math.max(this.fallenShare, this.lieShare) * (1 - this.travel.share);
  }

  /// Записана поза лежить на рівному, тож за землею нахиляється ціле тіло, навколо свого місця.
  private layOnSlope(tilt: Quaternion) {
    const { spots, turns } = this.rig;
    for (let at = this.rig.findBone("pelvis"); at < spots.length; at += 1) {
      spots[at].applyQuaternion(tilt);
      turns[at].premultiply(tilt);
    }
  }

  private layAct(running: Running | null, seconds: number, moving: number, isCurrent: boolean, bearing: Bearing): Running | null {
    if (!running) return null;
    const { act, length } = running;
    running.seconds += seconds;
    const isOver = running.seconds > length - (act.stays ? 0 : FADE.out * 0.6);
    const leaves = !isCurrent || (isOver && !act.stays);
    running.fade = Math.min(1, Math.max(0, running.fade + (leaves ? -seconds / FADE.out : seconds / FADE.in)));
    if (leaves && !running.fade) return null;
    let left = Math.min(running.seconds, length) * (act.rate ?? 1);
    const clip = act.clips.find((name) => { const whole = findClipSeconds(this.motion, name); if (left <= whole + 1e-4) return true; left -= whole; return false; }) ?? act.clips[act.clips.length - 1];
    sampleClip(this.motion, clip, Math.min(left, findClipSeconds(this.motion, clip)), this.spare);
    const travel = this.spare.move[2];
    if (Math.abs(travel) > 0.3 && !act.stays) this.spare.move[2] = Math.sign(travel) * 0.3;
    if (act.reach) this.stepToTarget(running, act.reach, bearing, isCurrent && !leaves);
    mixPose(this.pose, this.spare, smooth(running.fade), this.maskLegs(act.onlyArms ? 1 : Math.max(moving, act.isLow ? 0 : this.prone.share, this.travel.floatShare), act.onlyArms ? this.travel.floatShare : 0));
    return running;
  }

  /// Удар дістає на reach довжин ноги: коротшою зброєю герой ступає ближче. Погляд відпускає ціль раніше, ніж скінчиться удар, тож місце памʼятаємо.
  private stepToTarget(running: Running, reach: number, { spot, lookAt, lookRadius = LUNGE.radius }: Bearing, isStriking: boolean) {
    if (lookAt) running.room = Math.max(0, Math.min(LUNGE.most, Math.hypot(lookAt.x - spot.x, lookAt.z - spot.z) - lookRadius * LUNGE.body - reach * this.rig.leg));
    if (!isStriking || this.prone.share) return;
    const share = smooth(Math.min(1, running.seconds / (running.act.contact * running.length * LUNGE.by)));
    this.lunge = running.from + (running.room - running.from) * share;
  }

  /// Поки ноги йдуть чи гребуть, дія володіє лише верхом тіла; afloat — а то й самими руками: спину, що лягла на воду, тримає гребок.
  private maskLegs(busy: number, afloat: number) {
    for (let bone = 0; bone < this.mask.length; bone += 1) this.mask[bone] = 1 - busy * (1 - this.upperBody[bone] - (this.arms[bone] - this.upperBody[bone]) * afloat);
    return this.mask;
  }

  /// Лежачий чи той, що качається по землі, притискає руки як завгодно.
  private clearArms() {
    if (!this.ease.clears) return;
    for (const side of ["l", "r"] as const) this.rig.girth.clearArm(side, RESTING_HANDS[this.resting]?.[side], smooth(this.ease.still), smooth(this.ease.clears));
  }

  /// Після випаду герой відступає на своє місце кроками.
  private moveLunge({ spot, yaw }: Bearing, seconds: number): Stand {
    if (!this.act || this.act.seconds > this.act.length - FADE.out) this.lunge -= Math.sign(this.lunge) * Math.min(Math.abs(this.lunge), seconds * 1.3 * this.rig.leg);
    return { spot: spot.clone().add(new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(this.lunge)), yaw, lunge: this.lunge };
  }

  /// Стійки нахиляють голову по-своєму, тож поворот рахується від того, куди вона вже дивиться.
  private turnHead({ spot, yaw }: Bearing, lookAt: Vector3 | null, seconds: number) {
    const wanted = new Vector3();
    const faced = new Vector3(0, 0, 1).applyQuaternion(this.rig.findTurn("head"));
    if (lookAt && !this.act?.act.stays) {
      const eyes = this.rig.findSpot("head");
      const way = lookAt.clone().sub(spot).applyAxisAngle(UP, -yaw).sub(eyes);
      const side = turnShortly(Math.atan2(way.x, way.z));
      if (Math.abs(side) < 2.2) wanted.set(Math.max(-1.15, Math.min(1.15, side)), Math.max(-0.5, Math.min(0.45, Math.atan2(way.y, Math.hypot(way.x, way.z)))), 0);
    }
    if (!this.act) wanted.sub(new Vector3(Math.atan2(faced.x, faced.z), Math.asin(faced.y), 0).multiplyScalar(0.85));
    this.look.lerp(wanted, 1 - Math.exp(-seconds * 5));
    if (this.look.lengthSq() < 1e-5) return;
    for (const [bone, share] of [["spine_03", 0.18 * (1 - this.prone.share)], ["neck_01", 0.32], ["head", 0.5]] as const) {
      const turn = new Quaternion().setFromAxisAngle(UP, this.look.x * share);
      const side = new Vector3(Math.cos(this.look.x), 0, -Math.sin(this.look.x));
      this.rig.turnBranch(bone, turn.multiply(new Quaternion().setFromAxisAngle(side, -this.look.y * share)));
    }
  }
}

const near = (value: number, goal: number, step: number) => value + Math.max(-step, Math.min(step, goal - value));
const smooth = (share: number) => share * share * (3 - 2 * share);
