/// Спершу дешевшає роздільність. Далі, лише в «Авто», те, що сцена змінює на ходу: тінь сонця, опади, лампи, далекі скелети.
export const STEPS = [
  { scale: 1, thrift: 0 }, { scale: 0.85, thrift: 0 }, { scale: 0.7, thrift: 0 }, { scale: 0.55, thrift: 0 },
  { scale: 0.55, thrift: 1 }, { scale: 0.55, thrift: 2 },
] as const;
export type Step = (typeof STEPS)[number];
export type Thrift = Step["thrift"];
const WINDOW_MS = 3000;
const CALM_MS = 15_000;
const LONGEST_CALM_MS = 240_000;
const SPARE_SHARE = 0.85;
/// Скільки кадр коштує незалежно від роздільності, у частках ціни пікселів повного масштабу. Виміряно на M2: млин і печера, згори й очима.
const FIXED_COST = 0.7;

/// Якість падає після трьох повільних секунд, а росте після пʼятнадцяти вільних; невдала спроба вгору подвоює наступне чекання, а вдала повертає його до початкового.
export class FrameBudget {
  private level = 0;
  private spent: number[] = [];
  private spentMs = 0;
  private calmMs = 0;
  private calmGoalMs = CALM_MS;
  private isTrying = false;
  private readonly steps: readonly Step[];

  constructor(private readonly slowMs: number, canSave: boolean) {
    this.steps = STEPS.filter(({ thrift }) => canSave || thrift === 0);
  }

  /// Повертає новий крок лише тоді, коли його час змінити.
  measure(gapMs: number): Step | null {
    this.spent.push(gapMs);
    this.spentMs += gapMs;
    if (this.spentMs < WINDOW_MS) return null;
    const middle = this.spent.sort((left, right) => left - right)[Math.floor(this.spent.length / 2)];
    const windowMs = this.spentMs;
    const hasRoom = this.hasRoomAbove();
    this.forget();
    if (middle > this.slowMs) return this.lower();
    this.calmMs = hasRoom && middle < this.slowMs * SPARE_SHARE ? this.calmMs + windowMs : 0;
    return this.calmMs >= this.calmGoalMs ? this.raise() : null;
  }

  forget() {
    this.spent = [];
    this.spentMs = 0;
  }

  /// Екран показує кадр 24 мс то за 17, то за 33, і медіана цього не бачить, тож питаємо середнє. Поодинокий затор його не псує.
  private hasRoomAbove(): boolean {
    const mean = this.spent.reduce((sum, gapMs) => sum + Math.min(gapMs, this.slowMs * 2), 0) / this.spent.length;
    const above = this.steps[Math.max(0, this.level - 1)];
    return predictGap(mean, this.steps[this.level].scale, above.scale) <= this.slowMs;
  }

  private lower(): Step | null {
    this.calmMs = 0;
    if (this.isTrying) this.calmGoalMs = Math.min(LONGEST_CALM_MS, this.calmGoalMs * 2);
    this.isTrying = false;
    return this.move(this.level + 1);
  }

  private raise(): Step | null {
    this.calmMs = 0;
    if (this.isTrying) this.calmGoalMs = CALM_MS;
    this.isTrying = this.level > 0;
    return this.move(this.level - 1);
  }

  private move(level: number): Step | null {
    const step = this.steps[level];
    if (!step) return null;
    this.level = level;
    return step;
  }
}

export function predictGap(gapMs: number, from: number, to: number): number {
  return (gapMs * (FIXED_COST + to ** 2)) / (FIXED_COST + from ** 2);
}
