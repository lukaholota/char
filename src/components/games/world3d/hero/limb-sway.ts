import { Line3, Matrix4, Quaternion, Vector3 } from "three";
import type { BodyGirth } from "../motion/body-girth";
import type { HeroRig, Side } from "../motion/hero-rig";
import type { SwayBone } from "./tailored-parts";

const DRAG = 6;
const MOST = 0.3;
const SETTLE = 8;
const ASIDE = new Vector3(1, 0, 0);

/// Напрямки плеча й передпліччя лівої руки відносно грудей; права — дзеркало.
const FOLDS = {
  prayer: [[0.35, -0.72, 0.6], [-0.3, 0.68, 0.67]],
  high: [[0.27, -0.26, 0.93], [-0.1, 0.71, 0.7]],
  cup: [[0.5, -0.2, 0.84], [-0.1, 0.82, 0.56]],
  wide: [[0.61, -0.71, -0.35], [0.68, 0.3, 0.67]],
  flank: [[0.35, -0.8, -0.5], [0.1, -0.3, 0.95]],
  low: [[0.6, -0.72, -0.35], [0, -0.6, 0.8]],
  spread: [[0.85, -0.45, 0.25], [0.2, 0.7, 0.68]],
} satisfies Record<string, [number[], number[]]>;
type Fold = keyof typeof FOLDS;
const CALM: readonly Fold[] = ["prayer", "high", "cup", "low", "wide", "spread", "flank"];
const RAISED: readonly Fold[] = ["spread", "wide", "high", "cup", "prayer", "low", "flank"];
/// Відрізки справжньої руки й найменша відстань від них до осі другої.
const MAIN_ARM = [["upperarm", "lowerarm", 0.09], ["lowerarm", "hand", 0.085], ["hand", "middle_03", 0.075]] as const;
const TORSO_GAP = 0.04;
const CLOTH_GAP = 0.025;
/// Сума заглиблень, яку під одягом не видно.
const UNSEEN = 0.05;
/// Обрану позу тримають, поки справжні руки не зрушили й заглиблення мале, щоб друга пара не смикалася від дихання й у такт.
const BEARABLE = 0.07;
const MOVED = 0.14;
const HOLD = 0.6;
/// Коли обидві долоні попереду, між ними інструмент чи держак.
const HELD = { ahead: 0.12, gap: 0.11 };
const CLAW = 0.08;

type Blocker = { line: Line3; gap: number };
type Arm = { upper: number; side: number; ways: Vector3[]; lengths: number[]; turns: Quaternion[] | null };

/// Друга пара рук три-кріна тримається там, де не заважає ні справжнім рукам, ні тулубу: складена на грудях, піднята перед собою, при боках чи розведена.
export class LimbSway {
  private readonly arms: Arm[];
  private readonly last = new Vector3(NaN);
  private clock: number;
  private tuck = 0;
  private folds: Fold[] = [];
  private chosenFor = [new Vector3(NaN), new Vector3(NaN)];
  private held = 0;

  constructor(private readonly rig: HeroRig, bones: readonly SwayBone[], seed: number, private readonly clothed?: { girth: BodyGirth; share: number }) {
    const first = rig.findBone(bones[0].name);
    this.arms = [1, -1].map((side, at) => {
      const ways = bones.slice(at * 2, at * 2 + 2).map(({ head, tail }) => new Vector3().fromArray(tail).sub(new Vector3().fromArray(head)));
      return { upper: first + at * 2, side, ways: ways.map((way) => way.clone().normalize()), lengths: ways.map((way) => way.length()), turns: null };
    });
    this.clock = seed % 7;
  }

  update(place: Matrix4, _wind: Vector3, seconds: number) {
    this.clock += seconds;
    this.follow(place, seconds);
    const [{ upper: first }] = this.arms;
    this.rig.placeFrom(first);
    const folds = this.keepFolds(seconds);
    this.arms.forEach((arm, at) => this.move(arm, folds[at], seconds));
    this.rig.placeFrom(first, true);
  }

  private findHands(): Vector3[] {
    const back = this.rig.findTurn("spine_02").clone().invert();
    const chest = this.rig.findSpot("spine_02");
    return (["l", "r"] as const).map((side: Side) => this.rig.findSpot(`hand_${side}`).clone().sub(chest).applyQuaternion(back));
  }

  private listBlockers(hands: readonly Vector3[]): Blocker[] {
    const arms = (["l", "r"] as const).flatMap((side: Side) => MAIN_ARM.map(([from, to, gap]) => ({ line: new Line3(this.rig.findSpot(`${from}_${side}`), this.rig.findSpot(`${to}_${side}`)), gap })));
    const [left, right] = [this.rig.findSpot("hand_l"), this.rig.findSpot("hand_r")];
    const isHolding = hands.every((hand) => hand.z > HELD.ahead);
    return isHolding ? [...arms, { line: new Line3(left, right), gap: HELD.gap }] : arms;
  }

  private keepFolds(seconds: number): Fold[] {
    this.held += seconds;
    const hands = this.findHands();
    const blockers = this.listBlockers(hands);
    const isStill = this.held < HOLD || hands.every((hand, at) => hand.distanceTo(this.chosenFor[at]) < MOVED);
    const isBearable = this.arms.every((arm, at) => this.folds[at] && this.measureOverlap(arm, this.folds[at], blockers) <= BEARABLE);
    if (isStill && isBearable) return this.folds;
    [this.folds, this.chosenFor, this.held] = [this.findFolds(blockers), hands, 0];
    return this.folds;
  }

  /// Обидві руки тримаються однаково, поки є поза, чиста для обох; інакше кожна шукає свою.
  private findFolds(blockers: readonly Blocker[]): Fold[] {
    const isRaised = ["l", "r"].some((side) => this.rig.findSpot(`hand_${side}`).y > this.rig.findSpot("spine_03").y);
    const order = isRaised ? RAISED : CALM;
    const overlaps = this.arms.map((arm) => order.map((fold) => this.measureOverlap(arm, fold, blockers)));
    const both = order.findIndex((_, at) => overlaps.every((side) => side[at] <= UNSEEN));
    return overlaps.map((side) => order[both >= 0 ? both : side.indexOf(Math.min(...side))]);
  }

  private measureOverlap(arm: Arm, fold: Fold, blockers: readonly Blocker[]): number {
    const chest = this.rig.turns[arm.upper];
    const shoulder = this.rig.spots[arm.upper];
    const [along, ahead] = findWays(arm, fold).map((way) => way.applyQuaternion(chest));
    const elbow = shoulder.clone().addScaledVector(along, arm.lengths[0]);
    const wrist = elbow.clone().addScaledVector(ahead, arm.lengths[1]);
    const hand = wrist.clone().addScaledVector(ahead, CLAW);
    const outer = [elbow, elbow.clone().lerp(wrist, 0.33), elbow.clone().lerp(wrist, 0.66), wrist, hand];
    const nearest = new Vector3();
    const crossing = [shoulder.clone().lerp(elbow, 0.7), ...outer].flatMap((spot) => blockers.map(({ line, gap }) => Math.max(0, gap - line.closestPointToPoint(spot, true, nearest).distanceTo(spot))));
    const sunk = outer.map((spot) => this.measureSunk(spot));
    return [...crossing, ...sunk].reduce((sum, depth) => sum + depth, 0);
  }

  private measureSunk(spot: Vector3): number {
    const skin = this.rig.girth.settle(spot, TORSO_GAP)?.distanceTo(spot) ?? 0;
    const { girth, share = 0 } = this.clothed ?? {};
    return share ? Math.max(skin, share * (girth!.settle(spot, CLOTH_GAP)?.distanceTo(spot) ?? 0)) : skin;
  }

  private move(arm: Arm, fold: Fold, seconds: number) {
    const { rig, tuck } = this;
    const wanted = findWays(arm, fold).map((way, order) => new Quaternion().setFromUnitVectors(arm.ways[order], way));
    arm.turns ??= wanted;
    arm.turns.forEach((turn, order) => turn.slerp(wanted[order], 1 - Math.exp(-SETTLE * seconds)));
    const beat = this.clock + (arm.side < 0 ? 1.7 : 0);
    const chest = rig.turns[arm.upper].clone();
    const step = new Quaternion();
    rig.turns[arm.upper].copy(chest).multiply(arm.turns[0]).multiply(step.setFromAxisAngle(ASIDE, Math.sin(beat * 1.1) * 0.03));
    rig.turns[arm.upper + 1].copy(chest).multiply(step.setFromAxisAngle(ASIDE, Math.sin(beat * 1.3) * 0.05 - tuck)).multiply(arm.turns[1]);
  }

  private follow(place: Matrix4, seconds: number) {
    const spot = new Vector3().setFromMatrixPosition(place);
    const speed = Number.isNaN(this.last.x) || !seconds ? 0 : spot.distanceTo(this.last) / seconds;
    this.tuck += (Math.min(MOST, speed * 0.06) - this.tuck) * (1 - Math.exp(-DRAG * seconds));
    this.last.copy(spot);
  }
}

const findWays = ({ side }: Arm, fold: Fold) => FOLDS[fold].map(([x, y, z]) => new Vector3(x * side, y, z).normalize());
