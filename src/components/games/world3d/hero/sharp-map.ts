import type { IUniform, Texture } from "three";

/// Скільки повна карта чи рівень чекають на того, кому знову знадобляться.
export const FORGET_MS = 30_000;
const RETRY_MS = 15_000;

type Source<Map> = { load: (isFull: boolean) => Promise<Map>; free: (map: Texture) => void; hasRoom: () => boolean; forgetsAfter: number };

/// Спільна комірка uniform: повна карта, доки її просять, інакше легка. Стара звільняється, лише коли нова вже на місці, тож порожнього кадру немає.
export class SharpMap<Map extends Texture = Texture> {
  private sharpening: Promise<void> | null = null;
  private isLoading = false;
  private isDisposed = false;
  private askedAt: number | null = null;
  private restUntil = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly cell: IUniform<Map>, private readonly source: Source<Map>) {}

  /// Чи займає повна карта місце: і та, що в дорозі, і та, що от-от звільниться.
  get isFull() {
    return this.sharpening !== null;
  }

  /// Герой поруч просить щокадру: перше прохання вантажить, решта лише продовжують строк.
  ask(): Promise<void> | null {
    this.askedAt = performance.now();
    if (!this.sharpening && this.askedAt >= this.restUntil && this.source.hasRoom()) this.sharpening = this.sharpen();
    return this.sharpening;
  }

  /// Герой ще близько: наявна карта лишається, нової не просимо.
  hold() {
    this.askedAt = performance.now();
  }

  /// Не чекати строку: цієї основи вже немає на екрані.
  forget() {
    this.askedAt = null;
    if (this.sharpening && !this.isLoading) void this.release();
  }

  dispose() {
    this.isDisposed = true;
    clearTimeout(this.timer);
  }

  private async sharpen() {
    const full = await this.bring(true);
    if (full && this.findTimeLeft() > 0) {
      this.put(full);
      return this.wait(this.findTimeLeft());
    }
    if (full) this.source.free(full);
    else this.restUntil = performance.now() + RETRY_MS;
    this.sharpening = null;
  }

  private release = async () => {
    clearTimeout(this.timer);
    if (this.findTimeLeft() > 0) return this.wait(this.findTimeLeft());
    const light = await this.bring(false);
    if (!light) return this.wait(RETRY_MS);
    if (this.findTimeLeft() > 0) {
      this.source.free(light);
      return this.wait(this.findTimeLeft());
    }
    this.put(light);
    this.sharpening = null;
  };

  private async bring(isFull: boolean): Promise<Map | null> {
    this.isLoading = true;
    try {
      const map = await this.source.load(isFull);
      return this.isDisposed ? null : map;
    } catch (error) {
      console.error(`${isFull ? "Повна" : "Легка"} карта героя не завантажилась`, error);
      return null;
    } finally {
      this.isLoading = false;
    }
  }

  private put(map: Map) {
    const old = this.cell.value;
    this.cell.value = map;
    this.source.free(old);
  }

  private wait(ms: number) {
    if (!this.isDisposed && ms < Infinity) this.timer = setTimeout(this.release, ms);
  }

  private findTimeLeft = () => (this.askedAt === null ? 0 : this.askedAt + this.source.forgetsAfter - performance.now());
}
