import { MathUtils, Quaternion, Vector3 } from "three";
import { turnShortly, type FindGround, type Stand } from "../motion/foot-planter";
import type { ActName } from "../motion/hero-motion";
import type { BodyMotion, CreatureBearing } from "./body-motion";
import { slumpBody, sprawlLeg } from "./biped-sprawl";
import { CreatureArms } from "./creature-arms";
import { ActPlayer, findAct, type Channel } from "./creature-acts";
import type { CreatureRig, LegChain } from "./creature-rig";
import { CreatureWings } from "./creature-wings";
import { findFooting, LegGait } from "./leg-gait";
import { SwayChain } from "./sway-chain";

const UP = new Vector3(0, 1, 0);
const ease = (rate: number, seconds: number) => 1 - Math.exp(-rate * seconds);
/// Глибше тіло не присідає: на сходах ззаду лапа відривається раніше, ніж коліно вилізе над спиною.
const DEEPEST = 0.22;
const wave = (turns: number) => Math.sin(turns * Math.PI * 2);
/// Помах літуна: частота, розмах і середнє крил у градусах, гойдання тіла в довжинах ноги; lag — на скільки крило відстає за згладжуванням.
const WINGBEAT = { rate: 2.6, sweep: 34, raise: 6, bob: 0.07, lag: 0.155, hunch: 16, chase: 14 } as const;
/// Розмах тіла за крок і мить кроку, коли він настає: двонога вагою лягає на опорну ногу, а плечі крутить проти таза.
const SWAY = {
  many: { bob: 0.016, bobAt: 0.1, side: 0, roll: 1.6, rollAt: 0.1, yaw: 2.2, yawAt: 0.35, twist: 5, twistAt: 0.1, lower: 1 },
  two: { bob: 0.022, bobAt: 0.63, side: 0.05, roll: -3, rollAt: -0.06, yaw: -6, yawAt: 0.25, twist: 14, twistAt: 0.25, lower: 0.4 },
} as const;

/// Збита з ніг: чотиринога лягає на груди, підібгавши лапи, двонога стає на коліна й руки. depth і ahead — у довжинах ноги, ahead — куди від сліду лягає передня й задня стопа, push — яку частку глибини й нахилу повертає замах, решта — градуси.
const PRONE = {
  four: { depth: 0.6, pitch: -6, neck: 12, ahead: [0.45, 0.3], fold: -78, push: [0.3, 0] },
  crawler: { depth: 0.58, pitch: -13, neck: 0, ahead: [0, 0], fold: 0, push: [0.3, 0] },
  two: { depth: 0.475, pitch: 58, neck: -44, ahead: [-0.4, -0.4], fold: 60, push: [0, 0.6] },
} as const;

/// Рух істоти на ногах: хода з опорою у світі, тіло за нерівностями, дихання, погляд, дія, а хвіст і вуха наздоганяють. Усі виміри рахуються в розмірі моделі, масштаб дає figure.
export class CreatureMotion implements BodyMotion {
  readonly gait: LegGait;
  readonly acts = new ActPlayer();
  /// Скільки метрів бракувало ногам: понад нуль — лапа не дістала опори.
  overreach = 0;
  /// Місце тіла разом із випадом; лапи стоять у світі окремо.
  stand: Stand = { spot: new Vector3(), yaw: 0 };
  private readonly spine: number[];
  private readonly neck: number[];
  private readonly jaw: number;
  private readonly ears: number[];
  private readonly fangs: number[];
  private readonly isCrawler: boolean;
  private readonly chest: number;
  private readonly tail: SwayChain;
  private readonly wings: CreatureWings | null;
  private readonly arms: CreatureArms | null;
  private readonly sway: (typeof SWAY)[keyof typeof SWAY];
  private readonly crouch: (typeof PRONE)[keyof typeof PRONE];
  private readonly legLength: number;
  private readonly body = { pitch: 0, lift: 0, spotY: 0 };
  private readonly gaze = { yaw: 0, pitch: 0 };
  private readonly center: Vector3;
  private readonly reachZ: number;
  /// Тіло присідає одразу, а підводиться плавно: інакше воно підстрибує на кожному кроці.
  private sunk = 0;
  private alert = 0;
  private isProne = false;
  private prone = 0;
  private moving = 0;
  private clock: number;

  constructor(readonly rig: CreatureRig, private readonly scale: number, private readonly findGround: FindGround, private readonly seed: number) {
    const { facts, legs } = rig;
    this.legLength = legs.reduce((sum, leg) => sum + rig.rest[leg.upper].y, 0) / legs.length;
    this.gait = new LegGait(legs.map(({ home }) => home.clone().multiplyScalar(scale)), this.legLength * scale, findGround);
    [this.spine, this.neck, this.ears, this.fangs] = [facts.spine, facts.neck, facts.ears, facts.fangs ?? []].map((names) => names.map(rig.find));
    this.isCrawler = facts.family === "multileg";
    this.jaw = rig.find("jaw");
    this.chest = rig.find("chest");
    this.tail = new SwayChain(facts.tail.map(rig.find));
    this.wings = facts.wings ? new CreatureWings(rig, facts.wings) : null;
    this.arms = facts.arms ? new CreatureArms(rig, facts.arms) : null;
    this.sway = legs.length === 2 ? SWAY.two : SWAY.many;
    this.crouch = this.isCrawler ? PRONE.crawler : legs.length === 2 ? PRONE.two : PRONE.four;
    const ahead = legs.map(({ home }) => home.z);
    this.reachZ = Math.max(0.1, (Math.max(...ahead) - Math.min(...ahead)) / 2);
    this.center = new Vector3(0, this.legLength, (Math.max(...ahead) + Math.min(...ahead)) / 2);
    this.clock = seed * 3.7;
  }

  play(name: ActName, isInstant = false): number {
    return this.acts.play(findAct(this.rig.facts.family, name), isInstant);
  }

  setProne(isProne: boolean, isInstant: boolean) {
    this.isProne = isProne;
    if (isInstant) this.prone = Number(isProne);
  }

  takeFootfalls(): number {
    const footfalls = this.gait.takeFootfalls();
    return this.aloft > 0 ? 0 : footfalls;
  }

  get floor(): number | undefined {
    const isFlat = Math.abs(this.gait.slope) < 0.05;
    return this.read("limp") > 0 && isFlat ? this.stand.spot.y + this.body.lift * this.scale + 0.004 : undefined;
  }

  /// NaN — істота щойно опинилася в новому місці: висоту й нахил тіла беремо одразу, без плавного переходу від старої опори.
  forget() {
    this.gait.forget();
    this.body.spotY = NaN;
  }

  update(bearing: CreatureBearing, seconds: number) {
    const { rig, gait } = this;
    this.clock += seconds;
    this.acts.step(seconds);
    this.alert += (Number(bearing.isAlert) - this.alert) * ease(5, seconds);
    this.prone += (Number(this.isProne) - this.prone) * ease(6, seconds);
    const lunged = this.moveLunge(bearing);
    this.stand = lunged;
    gait.step(lunged, seconds);
    this.moving += (Number(gait.isMoving && !this.rig.facts.flies) - this.moving) * ease(8, seconds);
    // Ступні літуна не стоять у світі: інакше після посадки вони лишились би на висоті польоту.
    if (this.aloft > 0) for (const foot of gait.feet) foot.at.y = lunged.spot.y;
    this.followGround(lunged, seconds);
    rig.clear();
    this.bendBody();
    this.turnHead(bearing, seconds);
    this.moveTail(seconds);
    this.moveWings(seconds);
    this.arms?.write(this.read, { alert: this.alert, moving: this.moving, phase: gait.phase, breath: wave(this.clock * 0.42) });
    this.breathe();
    if (this.arms) slumpBody(rig, this.read("limp"));
    rig.solve();
    this.arms?.lay(this.read("limp"), this.body.lift);
    this.arms?.lean(this.lowered, Math.max(this.read("strike"), this.read("guard"), this.read("roar")), this.body.lift);
    this.layTail(Math.max(this.read("limp"), this.lowered));
    this.placeLegs(lunged, seconds);
  }

  private read = (channel: Channel) => this.acts.read(channel);

  /// Частка польоту: літун висить, доки його не збито з ніг.
  private get aloft() {
    return this.rig.facts.flies ? 1 - Math.max(this.read("limp"), this.prone) : 0;
  }

  /// Непритомна вже лежить: частка припадання переходить у падіння.
  private get lowered() {
    return this.prone * (1 - this.read("limp"));
  }

  /// Випад зсуває все тіло, а лапи самі переступають за ним.
  private moveLunge({ spot, yaw }: CreatureBearing): Stand {
    const [ahead, side] = [this.read("ahead"), this.read("side")].map((share) => share * this.legLength * this.scale);
    return { yaw, spot: spot.clone().add(new Vector3(side, 0, ahead).applyAxisAngle(UP, yaw)) };
  }

  private followGround(stand: Stand, seconds: number) {
    const front = new Vector3(Math.sin(stand.yaw), 0, Math.cos(stand.yaw)).multiplyScalar(this.reachZ * this.scale);
    const read = (way: number) => {
      const spot = stand.spot.clone().addScaledVector(front, way);
      return findFooting(this.findGround, spot, stand.spot, this.legLength * this.scale) - stand.spot.y;
    };
    // Сходинка піднімає місце істоти ривком, а тіло має пливти: різницю тримає lift.
    const jump = (stand.spot.y - this.body.spotY) / this.scale;
    const isFresh = Number.isNaN(jump);
    if (Math.abs(jump) < this.legLength * 0.8) this.body.lift -= jump;
    this.body.spotY = stand.spot.y;
    const [ahead, behind] = this.aloft > 0.5 ? [0, 0] : [read(1), read(-1)];
    const share = isFresh ? 1 : ease(9, seconds);
    // Двонога стоїть прямо й на схилі: нерівність забирають коліна.
    const steep = (ahead - behind) / (this.reachZ * 2 * this.scale);
    this.gait.slope += (steep - this.gait.slope) * share;
    const slope = this.sway === SWAY.two ? 0 : -MathUtils.radToDeg(Math.atan(steep));
    this.body.pitch += (slope - this.body.pitch) * share;
    this.body.lift += ((ahead + behind) / 2 / this.scale - this.body.lift) * share;
  }

  private bendBody() {
    const { rig, gait, moving, legLength, sway, lowered, crouch } = this;
    const gallop = MathUtils.smoothstep(gait.pace, 1.4, 1.9) * moving;
    const [walk, phase] = [moving - gallop, gait.phase];
    const [breath, shift] = [wave(this.clock * 0.42), wave(this.clock * 0.09 + this.seed)];
    const hover = -wave(this.clock * WINGBEAT.rate - WINGBEAT.lag) * WINGBEAT.bob * this.aloft;
    const bob = walk * wave(phase * 2 + sway.bobAt) * sway.bob + gallop * wave(phase + 0.05) * 0.055 + (1 - moving) * breath * 0.004 + hover;
    const [rear, strike] = [this.read("rear"), this.read("strike")];
    // Прогин стоячого удару загнав би груди лежачої в землю.
    const give = this.arms ? 1 : 1 - lowered * 0.6;
    const pitch = this.body.pitch * 0.85 + this.read("pitch") * give + gallop * wave(phase + 0.3) * 6 + this.alert * 2.5 * (1 - moving) + this.aloft * (WINGBEAT.hunch + Number(gait.isMoving) * WINGBEAT.chase) - rear * 15 + lowered * crouch.pitch * (1 - strike * crouch.push[1]);
    const roll = this.read("roll") + walk * wave(phase + sway.rollAt) * sway.roll + (1 - moving) * shift * 1.2 + MathUtils.clamp(gait.turnRate * gait.speed * 1.6, -9, 9);
    const yaw = this.read("yaw") + walk * wave(phase + sway.yawAt) * sway.yaw;
    const down = 0.035 + this.alert * 0.055 * (1 - moving) + gallop * 0.05;
    const fall = this.read("limp");
    const turn = new Quaternion().setFromAxisAngle(UP, MathUtils.degToRad(yaw));
    turn.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), MathUtils.degToRad(roll))).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(pitch)));
    rig.turnRoot(turn);
    // Корінь сидить у тазі, а нахил має йти навколо середини тіла.
    const root = rig.rest[0].clone().sub(this.center);
    const act = this.read("rise") * (fall > 0 ? MathUtils.lerp(1, 1 - rig.facts.side / legLength, fall) : 1);
    // Лежачій нікуди присідати: удар може її лише підняти.
    const lying = MathUtils.lerp(act, Math.max(0, act) - crouch.depth * (1 - strike * crouch.push[0]), lowered);
    rig.shift.copy(root.clone().applyQuaternion(turn)).sub(root).add(new Vector3(((1 - moving) * shift * 0.012 + walk * wave(phase + sway.rollAt) * sway.side) * legLength, this.body.lift + ((bob - down * (1 - fall)) * (1 - lowered) + lying + rear * 0.1) * legLength, 0));
    const arch = this.read("arch") * give + gallop * wave(phase + 0.18) * 15;
    rig.bendChain(this.spine.slice(1), arch, walk * wave(phase + sway.twistAt) * sway.twist + MathUtils.clamp(gait.turnRate * 9, -16, 16), 0);
  }

  private turnHead({ spot, yaw, lookAt }: CreatureBearing, seconds: number) {
    const { rig, gaze, alert, moving } = this;
    const fall = this.read("limp");
    let [toYaw, toPitch] = [wave(this.clock * 0.067 + this.seed) * 16 * (1 - alert) * (1 - moving), wave(this.clock * 0.051) * 4];
    if (lookAt && fall < 0.1) {
      const way = lookAt.clone().sub(spot);
      toYaw = MathUtils.clamp(MathUtils.radToDeg(turnShortly(Math.atan2(way.x, way.z) - yaw)), -65, 65);
      toPitch = MathUtils.clamp(-MathUtils.radToDeg(Math.atan2(way.y + 1.2 - this.legLength * this.scale * 1.15, Math.hypot(way.x, way.z))), -30, 30);
    }
    gaze.yaw += (toYaw * (1 - fall) - gaze.yaw) * ease(4.5, seconds);
    gaze.pitch += (toPitch * (1 - fall) - gaze.pitch) * ease(4.5, seconds);
    const nod = moving * wave(this.gait.phase * 2 + 0.35) * 2.6;
    const lower = (alert * 17 + moving * 12) * this.sway.lower;
    const neck = this.neck.slice(0, -1);
    const head = this.neck[this.neck.length - 1];
    rig.bendChain(neck, lower + this.lowered * this.crouch.neck + nod + this.read("neck") + gaze.pitch * 0.4 - this.body.pitch * 0.4, gaze.yaw * 0.6 + this.read("neckYaw"));
    // Голова павука зрослася з тулубом: погляд лише трохи її повертає.
    const free = this.neck.length > 1 ? 1 : 0.25;
    rig.bend(head, (gaze.pitch * 0.6 - lower * 0.8 - nod * 0.8 - this.body.pitch * 0.3) * free + this.read("head"), gaze.yaw * 0.4 * free + this.read("headYaw"), this.read("headRoll"));
    const pant = (1 - alert) * 0.02 + alert * 0.24 + moving * 0.12;
    rig.bend(this.jaw, -rig.facts.jawOpen * (1 - Math.max(this.read("jaw"), pant * (1 - fall))));
    this.fangs.forEach((fang, at) => rig.bend(fang, -(this.read("jaw") * 48 + alert * 10), (at ? -1 : 1) * this.read("jaw") * 16));
    this.moveEars();
  }

  /// Вуха вперед, коли насторожена; притиснуті назад, коли бʼє чи боїться; зрідка сіпаються самі.
  private moveEars() {
    const back = this.read("ears");
    this.ears.forEach((ear, at) => {
      const beat = (this.clock * 0.23 + this.seed * 1.7 + at * 0.41) % 1;
      const twitch = beat < 0.035 ? Math.sin((beat / 0.035) * Math.PI) * 24 : 0;
      const side = at ? -1 : 1;
      this.rig.bend(ear, -back * 44 + this.alert * (1 - back) * 9, side * (back * 22 + twitch - this.alert * 8), side * back * -20);
    });
  }

  private moveTail(seconds: number) {
    const { gait, alert, moving } = this;
    const free = this.read("tail") + alert * 14 + moving * (14 + Math.min(gait.pace, 2) * 12);
    // Опущений зад підгорнув би звислий хвіст під черево.
    const lift = this.isCrawler ? free : MathUtils.lerp(free, Math.max(free, 70), this.lowered);
    const swing = wave(this.clock * 0.31 + this.seed) * (1 - moving) * (5 - alert * 3) + moving * wave(gait.phase + 0.2) * 7 - MathUtils.clamp(gait.turnRate * 14, -30, 30);
    this.tail.step(lift + wave(gait.phase * 2) * moving * 4, swing, seconds);
    this.tail.write(this.rig);
  }

  private layTail(limp: number) {
    if (limp <= 0 || this.isCrawler) return;
    const tail = this.rig.facts.tail.map(this.rig.find);
    tail.slice(1).forEach((next, at) => this.rig.lower(tail[at], next, this.body.lift + this.legLength * 0.06, limp));
    const [last, tip] = tail.slice(-2);
    if (tip !== undefined) this.rig.turns[tip].slerp(this.rig.turns[last], limp);
  }

  private moveWings(seconds: number) {
    if (!this.wings) return;
    const ruffle = Math.max(0, wave(this.clock * 0.07 + this.seed * 3) - 0.93) * 3;
    const { aloft } = this;
    const open = this.read("spread") + (this.alert * 0.1 + ruffle) * (1 - this.moving);
    const beat = wave(this.clock * WINGBEAT.rate) * WINGBEAT.sweep + WINGBEAT.raise;
    const flap = this.read("flap") + wave(this.gait.phase * 2) * this.moving * 3 + beat * aloft;
    this.wings.step(MathUtils.lerp(open, 1, aloft), flap, seconds);
    this.wings.write(this.rig);
  }

  private breathe() {
    const rate = 0.42 + this.moving * 0.6 + this.alert * 0.25;
    const breath = 1 + (0.5 + 0.5 * wave(this.clock * rate)) * 0.016 * (this.read("limp") > 0.5 ? 0 : 1);
    if (this.chest >= 0) this.rig.swells[this.chest] = breath;
    if (this.spine.length > 2) this.rig.swells[this.spine[this.spine.length - 2]] = 1 + (breath - 1) * 0.8;
  }

  private findGoal(at: number, { spot, yaw }: Stand): Vector3 {
    const goal = this.gait.feet[at].at.clone().sub(spot).applyAxisAngle(UP, -yaw).divideScalar(this.scale);
    return goal.setY(goal.y + this.rig.legs[at].home.y);
  }

  private placeLegs(stand: Stand, seconds: number) {
    const { rig, gait, lowered, crouch } = this;
    const [limp, strike] = [this.read("limp"), this.read("strike")];
    const isPawing = strike > 0 && !this.arms;
    this.overreach = 0;
    const drop = Math.max(...rig.legs.map((leg, at) => (gait.feet[at].swing < 0 ? rig.findDrop(leg, this.findGoal(at, stand)) : 0)));
    this.sunk = Math.max(Math.min(drop, this.legLength * DEEPEST), this.sunk * (1 - ease(2.5, seconds)));
    rig.sink(this.sunk * (1 - Math.max(limp, lowered, this.aloft)));
    rig.legs.forEach((leg, at) => {
      const foot = gait.feet[at];
      const goal = this.findGoal(at, stand);
      const hip = rig.spots[leg.upper];
      const behind = MathUtils.clamp((hip.z + rig.rest[leg.paw].z - rig.rest[leg.upper].z - goal.z) / this.legLength, -0.6, 0.7);
      const swing = foot.swing < 0 ? 0 : Math.sin(Math.PI * Math.min(1, foot.swing * 1.15));
      let fold = Math.max(0, behind) * 46 + Math.min(0, behind) * 16 + swing * 58;
      let paw = Math.max(0, behind - 0.22) * 70 + swing * 46 - (foot.swing > 0.72 ? 14 * (foot.swing - 0.72) / 0.28 : 0);
      if (this.isCrawler) [fold, paw] = [swing * 26, swing * 18];
      if (this.arms) [fold, paw] = [Math.max(0, behind) * 58 + swing * 24, Math.max(0, behind - 0.15) * -20 + swing * 10];
      if (!this.isCrawler) [fold, paw] = [MathUtils.lerp(fold, Math.max(crouch.fold, -leg.distalSlope), lowered), paw * (1 - lowered)];
      goal.z += crouch.ahead[leg.home.z > this.center.z ? 0 : 1] * this.legLength * lowered;
      if (this.aloft > 0) [fold, paw] = this.dangleLeg(leg, at, goal, fold, paw);
      const isStriking = isPawing && at < (this.isCrawler ? 2 : 1);
      if (isStriking) [fold, paw] = this.isCrawler ? this.raiseFeeler(leg, goal, strike, fold, paw) : this.raisePaw(leg, goal, strike, fold, paw);
      let splay = 0;
      if (limp > 0 && this.arms) ({ fold, splay } = sprawlLeg(rig, leg, at, goal, limp, this.body.lift));
      else if (limp > 0) [fold, paw] = this.dropLeg(leg, at, goal, limp, fold, paw);
      this.swingGirdle(leg, goal);
      const missed = rig.reach(leg, goal, fold, limp > 0 && this.arms ? fold : paw, limp, splay, lowered > 0 && !isStriking ? goal.y : undefined);
      if (foot.swing < 0 && !limp && !isStriking && !this.aloft) this.overreach = Math.max(this.overreach, missed * this.scale);
    });
  }

  /// Ноги літуна звисають під тілом і ледь гойдаються в такт крилам.
  private dangleLeg(leg: LegChain, at: number, goal: Vector3, fold: number, paw: number): [number, number] {
    const { aloft, legLength } = this;
    const swing = wave(this.clock * WINGBEAT.rate * 0.5 + at * 0.3) * 0.04;
    const hung = leg.home.clone().add(this.rig.shift).add(new Vector3(0, legLength * 0.16, legLength * (swing - 0.08)));
    goal.lerp(hung, aloft);
    return [MathUtils.lerp(fold, 24, aloft), MathUtils.lerp(paw, 38, aloft)];
  }

  /// Удар лапою: замах угору-вбік, далі дуга вперед і вниз.
  private raisePaw(leg: LegChain, goal: Vector3, strike: number, fold: number, paw: number): [number, number] {
    const high = new Vector3(leg.home.x * 1.9, this.legLength * 0.78, leg.home.z + this.legLength * 0.22);
    const hit = new Vector3(-leg.home.x * 0.4, this.legLength * 0.72, leg.home.z + this.legLength * 0.85);
    const share = MathUtils.smoothstep(strike, 0, 0.35);
    goal.lerp(high, share).lerp(hit, MathUtils.smoothstep(strike, 0.35, 1));
    return [MathUtils.lerp(fold, 50 - 65 * MathUtils.smoothstep(strike, 0.35, 1), share), MathUtils.lerp(paw, 40 - 70 * strike, share)];
  }

  private raiseFeeler(leg: LegChain, goal: Vector3, strike: number, fold: number, paw: number): [number, number] {
    const { legLength } = this;
    const high = new Vector3(leg.home.x * 1.1, legLength * 2.1, leg.home.z * 0.86);
    const hit = new Vector3(leg.home.x * 0.35, legLength * 0.45, leg.home.z * 1.08);
    const [raised, struck] = [MathUtils.smoothstep(strike, 0, 0.35), MathUtils.smoothstep(strike, 0.35, 1)];
    goal.lerp(high, raised).lerp(hit, struck);
    return [MathUtils.lerp(fold, 72 - 66 * struck, raised), MathUtils.lerp(paw, 60 - 60 * struck, raised)];
  }

  /// Нога лежачої істоти не шукає опори, а йде за тілом, напівзігнута.
  private dropLeg(leg: LegChain, at: number, goal: Vector3, limp: number, fold: number, paw: number): [number, number] {
    const { rig } = this;
    if (this.isCrawler) {
      const curled = new Vector3(leg.home.x * (0.42 + (at % 3) * 0.05), rig.rest[leg.upper].y - this.legLength * (0.78 - (at % 4) * 0.09), leg.home.z * 0.45).sub(rig.rest[leg.upper]);
      goal.lerp(curled.applyQuaternion(rig.turns[leg.parent]).add(rig.spots[leg.upper]), limp);
      return [MathUtils.lerp(fold, -78, limp), MathUtils.lerp(paw, -60, limp)];
    }
    const bent = [0.86, 0.93, 0.9, 0.95][at % 4];
    const lying = leg.home.clone().sub(rig.rest[leg.upper]).multiplyScalar(bent).add(new Vector3(0, 0, (leg.home.z > 0 ? 0.12 : -0.1) * this.legLength * (at % 2 ? 1 : 0.4)));
    lying.applyQuaternion(rig.turns[leg.parent]).add(rig.spots[leg.upper]);
    lying.y = Math.max(lying.y - (at % 2 ? 0 : 0.12) * this.legLength, leg.home.y + this.body.lift);
    goal.lerp(lying, limp);
    return [MathUtils.lerp(fold, 22 + (at % 2) * 14, limp), MathUtils.lerp(paw, 30, limp)];
  }

  /// Лопатка ковзає по ребрах услід за лапою: без цього крок виглядає ходою на ходулях.
  private swingGirdle(leg: LegChain, goal: Vector3) {
    if (leg.girdle < 0) return;
    const { rig } = this;
    const way = MathUtils.clamp((goal.z - rig.spots[leg.paw].z) / this.legLength, -0.7, 0.8);
    const turn = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), MathUtils.degToRad(-way * 24));
    rig.turns[leg.girdle].copy(rig.turns[this.chest]).multiply(turn);
    rig.spots[leg.upper].copy(rig.rest[leg.upper]).sub(rig.rest[leg.girdle]).applyQuaternion(rig.turns[leg.girdle]).add(rig.spots[leg.girdle]);
  }
}
