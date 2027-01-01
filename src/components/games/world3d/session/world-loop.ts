import { diceService } from "@/lib/components/dice/diceService";
import { warmDiceBox } from "@/lib/components/dice/start-dice-box";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { isWorldHeld, watchWorldHold } from "../../world-hold";
import { FrameBudget, STEPS, type Step, type Thrift } from "./frame-budget";

const IDLE_AFTER_SECONDS = 8;
const IDLE_GAP_MS = 50;
/// Знижену роздільність видно саме на нерухомій картинці, тож там повертаємо повну раніше й малюємо рідше.
const SHARPEN_AFTER_SECONDS = 1.5;
/// Рушій кубиків ділить із нами відеокарту: під повним світом він стартує секундами, а то й не встигає зовсім.
const DICE_START_GAP_MS = 250;
/// Прогрів у першу ж тишу, щоб перший каст не смикав світ. Чекати нікому, тож кадрів лишаємо більше, а за DICE_WARM_UP_MS повертаємо їх усі.
const WARM_DICE_AFTER_SECONDS = 1;
const DICE_WARM_UP_MS = 4000;
const LONGEST_GAP_MS = 1000;
/// Екран подає кадри з кроком: чекати рівно 1000/fps означало б пропускати кожен другий.
const LIMIT_SLACK_MS = 3;
const SLOW_MS = { desk: 22, phone: 40 };

/// canSave — «Авто»: крім роздільності, можна поступитися й дрібницями сцени.
type Props = { canSave?: boolean; fps?: number | null; draw(seconds: number): boolean; isNeverIdle?(): boolean; onScale(scale: number, thrift: Thrift): void; onReturn(): void };

/// isNeverIdle — краплям і снігу рідші кадри видно як смикання.
/// Кадри йдуть лише на видимій вкладці, поки світ ніхто не тримає; у тиші рідшають, а на слабкій відеокарті падає якість, не плавність.
export class WorldLoop {
  private frame = 0;
  private last = 0;
  private quietSeconds = 0;
  private isStopped = false;
  private diceWarmedAt: number | null = null;
  private step: Step = STEPS[0];
  private shown = "1:0";
  private readonly off = new AbortController();
  private readonly offHold: () => void;
  private budget!: FrameBudget;
  private limitGap = 0;

  constructor(private readonly props: Props) {
    this.limitFrames(props.fps ?? null);
    document.addEventListener("visibilitychange", this.followScreen, { signal: this.off.signal });
    this.offHold = watchWorldHold(this.followScreen);
    if (!isWorldHeld()) this.schedule();
  }

  wake() {
    this.quietSeconds = 0;
  }

  limitFrames(fps: number | null) {
    this.limitGap = fps ? 1000 / fps - LIMIT_SLACK_MS : 0;
    const slow = matchMedia("(pointer: coarse)").matches ? SLOW_MS.phone : SLOW_MS.desk;
    /// Обмежені людиною кадри — не слабкість відеокарти.
    this.budget = new FrameBudget(Math.max(slow, fps ? (1000 / fps) * 1.3 : 0), this.props.canSave ?? false);
    this.step = STEPS[0];
    this.wake();
  }

  stop() {
    this.isStopped = true;
    this.off.abort();
    this.offHold();
    cancelAnimationFrame(this.frame);
  }

  private schedule() {
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number) => {
    if (this.isStopped) return;
    this.schedule();
    const gap = now - this.last;
    const isIdle = !this.props.isNeverIdle?.() && this.quietSeconds > (this.step.scale < 1 ? SHARPEN_AFTER_SECONDS : IDLE_AFTER_SECONDS);
    const diceGap = this.findDiceGap(now);
    if (gap < (diceGap || Math.max(isIdle ? IDLE_GAP_MS : 0, this.limitGap))) return;
    this.last = now;
    const seconds = Math.min(0.1, gap / 1000);
    this.quietSeconds = this.props.draw(seconds) ? 0 : this.quietSeconds + seconds;
    if (!isIdle && !diceGap && gap < LONGEST_GAP_MS) this.step = this.budget.measure(gap) ?? this.step;
    this.showStep(isIdle ? 1 : this.step.scale, this.step.thrift);
    if (this.quietSeconds > WARM_DICE_AFTER_SECONDS) this.warmDice(now);
  };

  private warmDice(now: number) {
    if (this.diceWarmedAt !== null || diceService.isInitialized() || diceService.isStarting() || !useGameSessionStore.getState().areDiceAnimated) return;
    this.diceWarmedAt = now;
    void warmDiceBox();
  }

  private findDiceGap(now: number) {
    if (diceService.isInitialized()) return 0;
    if (diceService.isStarting()) return DICE_START_GAP_MS;
    return this.diceWarmedAt !== null && now - this.diceWarmedAt < DICE_WARM_UP_MS ? IDLE_GAP_MS : 0;
  }

  /// Зміна розміру будить цикл, як і зміна вікна; тут вона наша, тиша триває.
  private showStep(scale: number, thrift: Thrift) {
    const key = `${scale}:${thrift}`;
    if (key === this.shown) return;
    this.shown = key;
    const quiet = this.quietSeconds;
    this.props.onScale(scale, thrift);
    this.quietSeconds = quiet;
  }

  private readonly followScreen = () => {
    cancelAnimationFrame(this.frame);
    if (document.hidden || isWorldHeld()) return;
    this.last = performance.now();
    this.budget.forget();
    this.wake();
    this.schedule();
    this.props.onReturn();
  };
}
