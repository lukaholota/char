import { FRONT_EASE } from "@/rules/world3d/spells/effect-timing";

/// Той самий фронт хвилі, що й у `effect-timing.ts`, для відеокарти.
export const READ_FRONT = /* glsl */ `
float findFront(float time){ return 1.-pow(1.-clamp(time,0.,1.),${FRONT_EASE}); }`;

/// Власний час показів: сповільнення й пауза міняють лише його, а світ іде далі.
export class EffectClock {
  readonly now = { value: 0 };
  private until = 0;
  /// Поки стоїть зона, час іде далі й між показами: від нього лічиться її вік.
  isKept = false;

  get isBusy() {
    return this.now.value < this.until;
  }

  keepUntil(at: number) {
    this.until = Math.max(this.until, at);
  }

  step(seconds: number) {
    this.now.value += seconds;
    /// Поки тихо, час вертається на початок: довга сесія не втрачає точності в шейдері.
    if (!this.isBusy && !this.isKept) this.reset();
  }

  reset() {
    this.now.value = 0;
    this.until = 0;
  }
}
