import { Quaternion, Vector3 } from "three";
import type { HeroRig, RigBody, RigCore, Side } from "./hero-rig";
import type { HandRest } from "./stances";

const TRUNK = ["pelvis", "spine_01", "spine_02", "spine_03"] as const;
const WIDENS = new Set<string>([...TRUNK, "thigh_l", "thigh_r"]);
const SLICE = 0.04;
/// Відступи від шкіри: одяг і товщина самої руки.
const GAP = { elbow: 0.075, wrist: 0.055, knuckles: 0.05, resting: 0.034 };
/// На скільки метрів зад має виступати далі, ніж живіт, щоб вважати стегна великими.
const BULGE = 0.07;
/// Складені попереду долоні: права ближче до тіла, ліва зверху на ній.
const FOLDED = { l: { aside: -0.018, gap: 0.066 }, r: { aside: 0.02, gap: 0.03 } };

type Slice = { wide: number; back: number; front: number };
export type TrunkSpots = { spots: ArrayLike<number>; boneIds: ArrayLike<number>; count: number };

/// Обхват тулуба саме цього героя: руки лягають на тіло, а не проходять крізь нього, хоч який він кремезний.
export class BodyGirth {
  private readonly slices = new Map<number, Slice>();
  private readonly round: number;

  /// worn — речі поверх тіла, щоб обхват рахувався по одягу.
  constructor(private readonly rig: HeroRig, core: RigCore, body: RigBody, worn: readonly TrunkSpots[] = []) {
    // Одягнений кремезний тулуб у перерізі квадратніший за еліпс.
    this.round = worn.length ? 3 : 2;
    const widens = core.bones.map(({ name }) => WIDENS.has(name));
    for (const { spots, boneIds, count } of [{ spots: body.spots, boneIds: core.boneIds, count: core.body }, ...worn]) {
      for (let at = 0; at < count; at += 1) {
        if (!widens[boneIds[at * 4]]) continue;
        const [x, y, z] = [Math.abs(spots[at * 3]), Math.floor(spots[at * 3 + 1] / SLICE), spots[at * 3 + 2]];
        const slice = this.slices.get(y) ?? { wide: 0, back: z, front: z };
        this.slices.set(y, { wide: Math.max(slice.wide, x), back: Math.min(slice.back, z), front: Math.max(slice.front, z) });
      }
    }
  }

  /// Лікоть і кисть виходять із тулуба; рука, що спочиває на тілі, навпаки тягнеться до нього. much — наскільки все це діє.
  clearArm(side: Side, rest: HandRest | undefined, share: number, much: number) {
    const restShare = rest ? share : 0;
    const { rig } = this;
    const [shoulder, elbow] = [rig.findSpot(`upperarm_${side}`), rig.findSpot(`lowerarm_${side}`)];
    const freeElbow = this.settle(elbow, GAP.elbow);
    if (freeElbow) rig.turnBranch(`upperarm_${side}`, new Quaternion().setFromUnitVectors(elbow.clone().sub(shoulder).normalize(), freeElbow.lerp(elbow, 1 - much).sub(shoulder).normalize()));
    const wrist = rig.findSpot(`hand_${side}`);
    const goal = wrist.clone();
    const knuckles = rig.findSpot(`middle_01_${side}`).clone();
    const free = this.settle(knuckles, GAP.knuckles);
    const resting = restShare > 0 ? this.settle(knuckles, rest === "front" ? FOLDED[side].gap : GAP.resting, rest === "front" ? FOLDED[side].aside : "near") : null;
    if (free) goal.addScaledVector(free.sub(knuckles), 1 - restShare);
    if (resting) goal.addScaledVector(resting.sub(knuckles), restShare);
    goal.copy(this.settle(goal, GAP.wrist) ?? goal).lerp(wrist, 1 - much);
    if (goal.distanceToSquared(wrist) > 1e-8) rig.reach(`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, goal);
  }

  /// Точка на відстані gap від тулуба; null — рухати її нема потреби. pull тягне до тіла й ту, що зовні; число — відступ від середини живота.
  settle(spot: Vector3, gap: number, pull: "near" | number | null = null): Vector3 | null {
    const { rig } = this;
    const local = new Vector3();
    const bone = TRUNK.findLast((name) => local.copy(spot).sub(rig.findSpot(name)).applyQuaternion(rig.findTurn(name).clone().invert()).add(rig.findRest(name)).y >= rig.findRest(name).y) ?? TRUNK[0];
    const slice = this.slices.get(Math.floor(local.y / SLICE));
    if (!slice) return null;
    if (typeof pull === "number") local.x = pull;
    // Великі стегна широкі й спереду: еліпс, відтягнутий задом назад, лишив би кисть на боці в стегні.
    const isBulging = -slice.front - slice.back > BULGE && local.y < rig.findRest("spine_02").y;
    const back = isBulging ? -slice.front : slice.back;
    const middle = (slice.front + back) / 2;
    const round = isBulging ? 4 : this.round;
    const far = (Math.abs(local.x / (slice.wide + gap)) ** round + Math.abs((local.z - middle) / ((slice.front - back) / 2 + gap)) ** round) ** (1 / round);
    if (far < 0.2 || (far >= 1 && pull === null)) return null;
    local.set(local.x / far, local.y, middle + (local.z - middle) / far);
    return local.sub(rig.findRest(bone)).applyQuaternion(rig.findTurn(bone)).add(rig.findSpot(bone));
  }
}
