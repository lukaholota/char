import { runSlice, type Steps } from "@/rules/world3d/movement/steps";
import type { Lamps } from "./lamps";

/// Готове перебираємо, доки вистачає часу, а нову програму беремо одну на кадр: найважча й сама займає відчутну його частку.
const SLICE_MS = 1;
/// Погашене світло часто запалюють знову, тож назад не поспішаємо.
const DARK_SECONDS = 10;

type Warm = { list(): Steps<void>; wait(sliceMs: number): Promise<void>; countLights(): void; compile(): Promise<void>; draw(): Promise<void> };

/// Доки не горить жодна лампа, світел у сцені нема й шейдери їх не рахують. Число світел вшите в програму, тож інший набір збираємо порціями й вмикаємо готовим.
export class LampSwitch {
  private steps: Steps<void> | null = null;
  private isWaiting = false;
  private isStale = false;
  private darkSeconds = 0;
  private canGoDark = false;

  constructor(private readonly lamps: Pick<Lamps, "root" | "hasLit">, private readonly warm: Warm) {}

  /// Світу ще не видно: збиратимуть одразу потрібний набір.
  setAtOnce() {
    this.lamps.root.visible = this.lamps.hasLit;
  }

  /// Відеокарта доробляє програму аж на першому малюванні, по пів секунди на велику. У темному світі малюємо набір із лампами раз за завісою входу, щоб перша лампа не спинила гри.
  async open() {
    const { root } = this.lamps;
    if (root.visible) return this.warm.compile();
    const darkReady = this.warm.compile();
    root.visible = true;
    const litReady = this.warm.compile();
    root.visible = false;
    await Promise.all([darkReady, litReady]);
    root.visible = true;
    const drawn = this.warm.draw();
    this.show();
    this.canGoDark = true;
    await drawn;
  }

  /// У сцені зʼявилося нове, і в наступному наборі його ще нема.
  refresh() {
    this.isStale = this.isWaiting;
    this.steps = null;
  }

  update(seconds: number) {
    const { root, hasLit } = this.lamps;
    this.darkSeconds = hasLit ? 0 : this.darkSeconds + seconds;
    if (this.isWaiting) return;
    if (root.visible === hasLit || (!hasLit && (!this.canGoDark || this.darkSeconds < DARK_SECONDS))) {
      this.steps = null;
      return;
    }
    this.steps ??= this.warm.list();
    root.visible = hasLit;
    const isListed = runSlice(this.steps, SLICE_MS);
    root.visible = !hasLit;
    if (isListed) void this.finish();
  }

  /// Не дочекалися готових програм — three збере їх сам посеред кадру.
  private async finish() {
    this.steps = null;
    this.isWaiting = true;
    await this.warm.wait(SLICE_MS).catch(() => undefined);
    this.isWaiting = false;
    if (!this.isStale) this.show();
    this.isStale = false;
  }

  /// Тіні three малює раніше, ніж рахує світла кадру: зі старим числом ламп вони зібрали б посеред нього ще один набір.
  private show() {
    this.lamps.root.visible = this.lamps.hasLit;
    this.warm.countLights();
  }
}
