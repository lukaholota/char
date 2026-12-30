import type { HeroPose } from "@/rules/world3d/heroes/items";
import { createDice, type Dice } from "../mesh-writer";
import type { ActName } from "../motion/hero-motion";

/// Порядок — номери форм у сітці обличчя; самі форми ліпить head_morphs.py. uneven — природна нерівність лиця, а не вираз.
export const EXPRESSIONS = ["blink", "smile", "raise", "frown", "strain", "pain", "uneven"] as const;
type Expression = (typeof EXPRESSIONS)[number];
type Mood = Partial<Record<Expression, number>>;

export const FACE_MOODS = {
  calm: { smile: 0.05 },
  smile: { smile: 1 },
  anger: { frown: 1, strain: 0.8 },
  tense: { frown: 0.55, blink: 0.08 },
  pain: { pain: 1, blink: 0.2 },
  dead: { pain: 0.75, strain: 0.4, uneven: 1 },
} as const satisfies Record<string, Mood>;

const MOODS: Partial<Record<ActName, Mood>> = {
  chop: FACE_MOODS.anger, slash: FACE_MOODS.anger, cut: FACE_MOODS.anger, punch: FACE_MOODS.anger, bash: FACE_MOODS.anger, throw: FACE_MOODS.anger,
  shoot: { frown: 0.6 }, cast: { frown: 0.6, strain: 0.25 }, block: { frown: 0.8, strain: 0.4 }, dodge: { strain: 0.4 }, rise: { strain: 0.4 },
  hurt: FACE_MOODS.pain, hurtHead: FACE_MOODS.pain, fall: { blink: 1 }, cheer: { smile: 1, raise: 0.5 }, nod: { smile: 0.4 },
  like: { smile: 1, raise: 0.4 }, threat: FACE_MOODS.anger, despair: FACE_MOODS.pain, rage: FACE_MOODS.anger, dance: { smile: 1, raise: 0.5 }, bow: { smile: 0.4 },
};

const EASE_SECONDS = 0.1;
/// У спокої обличчя ледь міняється: куди й на скільки, вирішується раз на кілька секунд.
const DRIFT: Mood = { smile: 0.08, raise: 0.14, frown: 0.03 };
const DRIFT_SECONDS = 0.8;
const UNTIL_DRIFT = [3, 8] as const;

const BLINK = { close: 0.075, hold: 0.03, open: 0.17 };
const BLINK_SECONDS = BLINK.close + BLINK.hold + BLINK.open;
const UNTIL_BLINK = [1.6, 6.4] as const;
/// Буває, що людина моргає двічі поспіль; і майже завжди — коли далеко переводить погляд.
const TWICE = { chance: 0.15, seconds: 0.12 };
const GLANCE = 0.35;

/// Наскільки зімкнуті повіки через since секунд після початку кліпання: падають швидко, підіймаються повільніше.
export function findLidDrop(since: number): number {
  if (since <= 0 || since >= BLINK_SECONDS) return 0;
  if (since < BLINK.close) return (since / BLINK.close) ** 1.5;
  return (1 - Math.max(0, since - BLINK.close - BLINK.hold) / BLINK.open) ** 1.6;
}

/// Живе обличчя: моргає, супроводжує дію виразом, а повіки йдуть за поглядом.
export class FaceMotion {
  readonly shares: number[] = EXPRESSIONS.map(() => 0);
  private readonly mood: number[] = EXPRESSIONS.map(() => 0);
  private readonly drift: { goal: number; now: number }[] = EXPRESSIONS.map(() => ({ goal: 0, now: 0 }));
  private readonly dice: Dice;
  private readonly uneven: number;
  /// Частка кліпання, за якої повіки саме цієї голови стоять спокійно.
  restingLid = 0;
  /// Частка кліпання, за якої вони зімкнені.
  closedLid = 1;
  private rest: Mood = FACE_MOODS.calm;
  private act: ActName | null = null;
  private untilBlink = Infinity;
  private untilDrift = 0;

  /// fixed — вираз, який не змінюють ні поза, ні дрібні рухи: так дивиться мрець.
  constructor(seed: number, private readonly isCalm = false, private readonly fixed?: Mood) {
    this.dice = createDice(seed);
    this.uneven = (this.dice.roll() < 0.5 ? -1 : 1) * this.dice.between(0.2, 0.4);
    if (!isCalm) this.untilBlink = this.dice.between(0.5, UNTIL_BLINK[1]);
    if (fixed) this.rest = fixed;
  }

  play(act: ActName | null) {
    this.act = act;
  }

  hold(pose: HeroPose) {
    this.rest = this.fixed ?? (pose === "armed" ? FACE_MOODS.tense : FACE_MOODS.calm);
  }

  /// actShare — наскільки тілом володіє дія; up — кут погляду вгору в радіанах; glance — розмах стрибка очей, що почався цим кадром.
  update(seconds: number, { isActing, actShare, up, glance }: { isActing: boolean; actShare: number; up: number; glance: number }) {
    if (!isActing && !actShare) this.act = null;
    const mood: Mood = (this.act && MOODS[this.act]) || {};
    const step = 1 - Math.exp(-seconds / EASE_SECONDS);
    if (!this.isCalm) this.driftAround(seconds);
    EXPRESSIONS.forEach((name, at) => {
      const wanted = ((this.rest[name] ?? 0) + this.drift[at].now) * (1 - actShare) + (mood[name] ?? 0) * actShare;
      this.mood[at] += (wanted - this.mood[at]) * step;
      this.shares[at] = this.mood[at];
    });
    const drop = this.blink(seconds, glance);
    const still = this.restingLid + this.mood[0] * (this.closedLid - this.restingLid);
    const lids = still + (up > 0 ? -up * 0.5 : -up * 1.1) * (1 - still);
    this.shares[0] = Math.min(this.closedLid, lids + (this.closedLid - lids) * drop);
    this.shares[EXPRESSIONS.indexOf("uneven")] = this.uneven * (1 - Math.max(0, this.shares[0]));
  }

  private blink(seconds: number, glance: number): number {
    if (glance > GLANCE && this.untilBlink > 0 && this.untilBlink <= UNTIL_BLINK[1]) this.untilBlink = 0;
    this.untilBlink -= seconds;
    if (this.untilBlink <= -BLINK_SECONDS) this.untilBlink = this.dice.roll() < TWICE.chance ? TWICE.seconds : this.dice.between(...UNTIL_BLINK);
    return findLidDrop(-this.untilBlink);
  }

  private driftAround(seconds: number) {
    this.untilDrift -= seconds;
    const isNew = this.untilDrift <= 0;
    if (isNew) this.untilDrift = this.dice.between(...UNTIL_DRIFT);
    EXPRESSIONS.forEach((name, at) => {
      const drift = this.drift[at];
      if (isNew) drift.goal = this.dice.roll() * (DRIFT[name] ?? 0);
      drift.now += (drift.goal - drift.now) * (1 - Math.exp(-seconds / DRIFT_SECONDS));
    });
  }
}
