import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { ActPlayer } from "./creature-acts";
import type { CreatureRig } from "./creature-rig";

type Turn = readonly [pitch: number, yaw: number, roll: number];
type ArmPose = readonly [upper: Turn, fore: Turn, hand: Turn];
export type ArmMood = { alert: number; moving: number; phase: number; breath: number };

/// Градуси лівої руки; права дзеркальна. Відʼємний pitch піднімає руку вперед, додатні yaw і roll відводять від тіла.
const POSES = {
  hang: [[5, 0, 6], [-20, 0, 0], [36, 0, 0]],
  guard: [[-22, 6, 24], [-84, 0, 0], [16, 0, 0]],
  freeGuard: [[-26, 10, 30], [-58, -14, 0], [0, 0, 0]],
  high: [[-154, 0, 18], [-66, 0, 0], [-10, 0, 0]],
  low: [[-50, -10, 4], [-8, 0, 0], [54, 0, 0]],
  wide: [[-72, 84, 0], [-34, 0, 0], [44, 0, 0]],
  across: [[-64, -34, 0], [-12, 0, 0], [58, 0, 0]],
  counter: [[26, 0, 38], [-48, 0, 0], [0, 0, 0]],
  roar: [[-14, 18, 62], [-76, 0, 0], [6, 0, 0]],
  shield: [[-84, -26, 8], [-92, 0, 0], [0, 0, 0]],
  limp: [[-20, 44, 36], [-20, 20, 0], [10, 26, 0]],
} as const satisfies Record<string, ArmPose>;

/// На якій висоті над підлогою лежать лікоть, запʼясток і вістря зброї, у метрах моделі.
const LAID = { elbow: 0.13, wrist: 0.11, palm: 0.14, fist: 0.3, tip: 0.11, club: 0.28 };
const WEAPON_LONG = 1.15;

const mixTurn = (a: Turn, b: Turn, share: number): Turn => [MathUtils.lerp(a[0], b[0], share), MathUtils.lerp(a[1], b[1], share), MathUtils.lerp(a[2], b[2], share)];
const mix = (a: ArmPose, b: ArmPose, share: number): ArmPose => (share <= 0 ? a : [mixTurn(a[0], b[0], share), mixTurn(a[1], b[1], share), mixTurn(a[2], b[2], share)]);

/// Руки двоногої істоти: зброя завжди в правій, ліва врівноважує.
export class CreatureArms {
  private readonly arms: number[][];

  constructor(private readonly rig: CreatureRig, arms: readonly string[][]) {
    this.arms = arms.map((names) => names.map(rig.find));
  }

  write(read: ActPlayer["read"], { alert, moving, phase, breath }: ArmMood) {
    const [strike, swing, sweep] = [read("strike"), read("swing"), read("sweep")];
    this.arms.forEach((bones, at) => {
      const isArmed = at === 1;
      const side = isArmed ? -1 : 1;
      const [ready, raised, hit] = isArmed ? [POSES.guard, mix(POSES.high, POSES.wide, sweep), mix(POSES.low, POSES.across, sweep)] : [POSES.freeGuard, POSES.freeGuard, POSES.counter];
      const steps = [[ready, alert], [mix(raised, hit, swing), strike], [POSES.roar, read("roar")], [POSES.shield, read("guard")], [POSES.limp, read("limp")]] as const;
      const pose = steps.reduce<ArmPose>((before, [next, share]) => mix(before, next, share), POSES.hang);
      const stride = side * Math.sin((phase + 0.25) * Math.PI * 2) * moving * (1 - alert * 0.6) * (isArmed ? 13 : 24);
      pose.forEach(([pitch, yaw, roll], joint) => {
        const own = [stride + breath * 1.2, Math.min(0, stride) * 0.6, 0][joint];
        this.rig.bend(bones[joint], pitch + own, side * yaw, side * (roll + (joint ? 0 : breath)));
      });
    });
  }

  /// Рука лежачої істоти спирається на підлогу ліктем і кулаком, а зброя лягає поруч.
  lay(limp: number, floor: number) {
    if (limp <= 0) return;
    const { rig } = this;
    this.arms.forEach(([upper, fore, hand], at) => {
      rig.lower(upper, fore, floor + LAID.elbow, limp);
      rig.lower(fore, hand, floor + LAID.wrist, limp);
      if (at === 0) this.turnPalm(fore, hand, limp, true);
      else this.layWeapon(hand, limp);
    });
  }

  /// Збитий з ніг спирається на долоню й на кулак зі зброєю. Удар відриває руки від опори, але вістря під землю не йде.
  lean(lowered: number, freed: number, floor: number) {
    if (lowered <= 0) return;
    const { rig } = this;
    const share = lowered * (1 - freed);
    this.arms.forEach(([upper, fore, hand], at) => {
      rig.lower(upper, fore, MathUtils.lerp(floor, rig.spots[upper].y, 0.52), share);
      rig.lower(fore, hand, floor + (at ? LAID.fist : LAID.palm), share);
      if (at === 0) this.turnPalm(fore, hand, share, false);
      else {
        if (rig.spots[hand].y < floor + LAID.fist) rig.lower(fore, hand, floor + LAID.fist, lowered);
        this.layWeapon(hand, share);
        this.raiseTip(hand, lowered, floor);
      }
    });
  }

  private raiseTip(hand: number, share: number, floor: number) {
    const { rig } = this;
    const grip = new Vector3(0, 0, 1).applyQuaternion(rig.turns[hand]);
    const least = Math.max(-0.9, (floor + LAID.club - rig.spots[hand].y) / WEAPON_LONG);
    if (grip.y >= least) return;
    const flat = Math.sqrt(1 - least * least) / (Math.hypot(grip.x, grip.z) || 1);
    const raised = new Vector3(grip.x * flat, least, grip.z * flat);
    rig.turns[hand].premultiply(new Quaternion().slerp(new Quaternion().setFromUnitVectors(grip, raised.normalize()), share));
  }

  private layWeapon(hand: number, limp: number) {
    const { rig } = this;
    const grip = new Vector3(0, 0, 1).applyQuaternion(rig.turns[hand]);
    const flat = grip.clone().setY(LAID.tip).normalize();
    rig.turns[hand].premultiply(new Quaternion().slerp(new Quaternion().setFromUnitVectors(grip, flat), limp));
  }

  /// Порожня рука лягає долонею догори, а в опорі — донизу. Пальці продовжують передпліччя; половину скруту бере воно саме.
  private turnPalm(fore: number, hand: number, share: number, isUp: boolean) {
    const { rig } = this;
    const back = rig.spots[fore].clone().sub(rig.spots[hand]).setY(0).normalize();
    const side = new Vector3(0, isUp ? -1 : 1, 0);
    const flat = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(side, back, side.clone().cross(back)));
    rig.turns[hand].slerp(flat, share);
    const twist = rig.turns[fore].clone().invert().multiply(rig.turns[hand]);
    const half = new Quaternion(0, twist.y, 0, twist.w).normalize();
    rig.turns[fore].multiply(new Quaternion().slerp(half, share * 0.5));
  }
}
