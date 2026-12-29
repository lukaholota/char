import type { Dice } from "../mesh-writer";

/// Кути погляду відносно голови, радіани: aside — ліворуч від героя, up — вгору.
export type EyeTurn = { aside: number; up: number };

const MOST: EyeTurn = { aside: 0.42, up: 0.26 };
/// Меншу похибку око наздоганяє плавно, більшу — стрибком; тривалість стрибка росте з розмахом.
const JUMP_FROM = 0.05;
const JUMP_SECONDS = 0.021;
const JUMP_SECONDS_PER_RADIAN = 0.126;
const FOLLOW_SECONDS = 0.04;
/// Око ніколи не стоїть нерухомо: кожні пів секунди-півтори ледь зсувається.
const REST_SECONDS = [0.4, 1.6] as const;
const WANDER = [0.006, 0.024] as const;

const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value));
const smooth = (share: number) => share * share * (3 - 2 * share);

export function limitTurn({ aside, up }: EyeTurn): EyeTurn {
  return { aside: clamp(aside, MOST.aside), up: clamp(up, MOST.up) };
}

/// Скільки кожне око довертає до носа, щоб обидва дивилися в одну точку.
export const findConvergence = (halfGap: number, distance: number) => Math.min(0.12, Math.atan2(halfGap, Math.max(distance, 0.01)));

/// Живий погляд: стрибає до нової цілі, плавно тримає її й ледь блукає навколо.
export class EyeGaze {
  readonly turn: EyeTurn = { aside: 0, up: 0 };
  private jump: { from: EyeTurn; passed: number; lasts: number } | null = null;
  private wander: EyeTurn = { aside: 0, up: 0 };
  private untilWander = 0;

  constructor(private readonly dice: Dice, private readonly isCalm = false) {}

  /// Повертає розмах стрибка, що почався цим кадром, або 0.
  update(wanted: EyeTurn, seconds: number): number {
    if (!this.isCalm) this.wanderAround(seconds);
    const goal = limitTurn({ aside: wanted.aside + this.wander.aside, up: wanted.up + this.wander.up });
    const miss = Math.hypot(goal.aside - this.turn.aside, goal.up - this.turn.up);
    const starts = !this.jump && miss > JUMP_FROM;
    if (starts) this.jump = { from: { ...this.turn }, passed: 0, lasts: JUMP_SECONDS + miss * JUMP_SECONDS_PER_RADIAN };
    if (this.jump) this.leap(this.jump, goal, seconds);
    else this.move(this.turn, goal, 1 - Math.exp(-seconds / FOLLOW_SECONDS));
    return starts ? miss : 0;
  }

  private leap(jump: NonNullable<EyeGaze["jump"]>, goal: EyeTurn, seconds: number) {
    jump.passed += seconds;
    this.move(jump.from, goal, smooth(Math.min(1, jump.passed / jump.lasts)));
    if (jump.passed >= jump.lasts) this.jump = null;
  }

  private move(from: EyeTurn, to: EyeTurn, share: number) {
    this.turn.aside = from.aside + (to.aside - from.aside) * share;
    this.turn.up = from.up + (to.up - from.up) * share;
  }

  private wanderAround(seconds: number) {
    this.untilWander -= seconds;
    if (this.untilWander > 0) return;
    this.untilWander = this.dice.between(...REST_SECONDS);
    const [way, far] = [this.dice.roll() * Math.PI * 2, this.dice.between(...WANDER)];
    this.wander = { aside: Math.cos(way) * far, up: Math.sin(way) * far * 0.6 };
  }
}
