import { isChunkLoadError } from "@/lib/offline/chunk-load-error";
import type { StudioLight, StudioShot } from "../hero/hero-studio";
import type { ActName } from "../motion/hero-motion";

export type { ActName, StudioLight, StudioShot };
export type ViewerQuality = "high" | "light";
export type LookViews = Record<string, { label: string; shot: StudioShot }>;
export type Studio<Look> = {
  resize: (width: number, height: number, ratio: number) => void;
  show: (look: Look) => Promise<unknown>;
  /// Обіцянка — коли світло змінюється ще раз: довантажилось тло.
  setLight: (light: StudioLight) => void | Promise<void>;
  play: (act: ActName) => void;
  /// Той самий вид, відсунутий так, щоб дія, яка триває, була в кадрі вся.
  widen?: (shot: StudioShot) => StudioShot;
  render: (shot: StudioShot, seconds: number) => void;
  takePortrait?: () => Promise<Blob | null>;
  dispose: () => void;
};
export type OpenStudio<Look> = (canvas: HTMLCanvasElement, quality: ViewerQuality) => Studio<Look>;
type ViewerOptions<Look> = { openStudio: OpenStudio<Look>; shot: StudioShot; quality: ViewerQuality; isStill: boolean; onPhase: (phase: ViewerPhase) => void; onMove: () => void };
/// lost — обірвався код: допоможе лише сторінка, відкрита наново.
export type ViewerPhase = "loading" | "dressing" | "ready" | "failed" | "lost";

const NEAR = 1.3;
const FAR = 30;
const WHOLE_BODY = 5.4;
const TURN_PER_PIXEL = 0.009;
const SLOW_CHANGE_MS = 300;
const STILL_REST_MS = 4000;
/// Поки гортають список, кадр стоїть: відеокарта не встигає водночас і за героєм, і за гортанням.
const SCROLL_REST_MS = 150;
/// Поки камеру крутять, кадр малюється дрібніше; щойно стала — знову в повній чіткості.
const MOVING_SHARPNESS = 0.75;
const MOVE_REST_MS = 200;
/// Як швидко камера наздоганяє вид: від удару встигає відійти, назад вертається спокійно.
const GLIDE = { away: 13, home: 5.5 };
const AT_REST: StudioShot = { height: 0, yaw: 0, pitch: 0, distance: 0 };
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/// Полотно майстерні: власний канвас, жести й одна фігура за раз. Поки вантажиться один вигляд, чекає лише найновіший з наступних.
export class LookViewer<Look> {
  private readonly canvas = document.createElement("canvas");
  private readonly studio: Studio<Look>;
  private readonly observer: ResizeObserver;
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private readonly listeners = new AbortController();
  /// Вид, який обрала людина, і той, що зараз на екрані.
  private shot: StudioShot;
  private seen: StudioShot;
  private speed = AT_REST;
  private followsAct = false;
  private wanted: Look | null = null;
  private isDressing = false;
  private dressed: Promise<void> = Promise.resolve();
  private isShown = false;
  private frame = 0;
  private drawnAt = 0;
  private awakeUntil = 0;
  private scrolledUntil = 0;
  private movedUntil = 0;
  private isSoft = false;

  constructor(private readonly host: HTMLElement, private readonly options: ViewerOptions<Look>) {
    this.shot = this.seen = options.shot;
    this.canvas.className = "block h-full w-full";
    host.append(this.canvas);
    this.studio = options.openStudio(this.canvas, options.quality);
    this.observer = new ResizeObserver(() => this.fit());
    this.observer.observe(host);
    this.fit();
    this.listen();
    this.frame = requestAnimationFrame(this.draw);
  }

  show(look: Look) {
    this.wanted = look;
    if (!this.isDressing) this.dressed = this.dress();
  }

  aim(shot: StudioShot) {
    this.shot = shot;
    this.cut();
    this.wake();
  }

  setLight(light: StudioLight) {
    void Promise.resolve(this.studio.setLight(light)).then(() => this.wake());
    this.wake();
  }

  play(act: ActName) {
    this.studio.play(act);
    this.followsAct = true;
    this.wake(STILL_REST_MS);
  }

  turn(yaw: number, rise = 0) {
    this.move({ ...this.seen, yaw: this.seen.yaw + yaw, height: this.seen.height + rise });
  }

  zoom(times: number) {
    this.move({ ...this.seen, distance: this.seen.distance * times });
  }

  takePortrait = async () => {
    await this.dressed;
    this.soften(false);
    const portrait = this.studio.takePortrait?.();
    this.wake();
    return (await portrait) ?? null;
  };

  dispose() {
    this.wanted = null;
    cancelAnimationFrame(this.frame);
    this.listeners.abort();
    this.observer.disconnect();
    this.studio.dispose();
    this.canvas.remove();
  }

  private async dress() {
    this.isDressing = true;
    const slow = setTimeout(() => this.isShown && this.options.onPhase("dressing"), SLOW_CHANGE_MS);
    try {
      while (this.wanted) {
        const next = this.wanted;
        this.wanted = null;
        await this.studio.show(next);
      }
      if (this.listeners.signal.aborted) return;
      this.isShown = true;
      this.wake();
      this.options.onPhase("ready");
    } catch (error) {
      if (!this.listeners.signal.aborted) this.options.onPhase(isChunkLoadError(error) ? "lost" : "failed");
    } finally {
      clearTimeout(slow);
      this.isDressing = false;
    }
  }

  /// Людина взялася за камеру: вид лишається там, де вона його поставила. Що далі камера, то ближче погляд до середини тіла: здалеку герой не тікає з кадру.
  private move({ height, yaw, pitch, distance }: StudioShot) {
    const far = clamp(distance, NEAR, FAR);
    const reach = 0.47 * clamp((WHOLE_BODY - far) / (WHOLE_BODY - NEAR), 0, 1);
    this.shot = this.seen = { yaw, pitch, distance: far, height: clamp(height, 0.5 - reach, 0.5 + reach) };
    [this.speed, this.followsAct] = [AT_REST, false];
    this.movedUntil = performance.now() + MOVE_REST_MS;
    this.wake(MOVE_REST_MS + 100);
    this.options.onMove();
  }

  private fit() {
    const { clientWidth, clientHeight } = this.host;
    if (!clientWidth || !clientHeight) return;
    const full = Math.min(devicePixelRatio, this.options.quality === "high" ? 2 : 1.5);
    this.studio.resize(clientWidth, clientHeight, this.isSoft ? Math.max(Math.min(1, full), full * MOVING_SHARPNESS) : full);
    /// Новий розмір стирає полотно, тож чекати кінця гортання не можна.
    this.scrolledUntil = 0;
    this.wake();
  }

  private soften(isSoft: boolean) {
    if (isSoft === this.isSoft) return;
    this.isSoft = isSoft;
    this.fit();
  }

  private wake(forMs = 100) {
    this.awakeUntil = Math.max(this.awakeUntil, performance.now() + forMs);
  }

  private draw = (now: number) => {
    this.frame = requestAnimationFrame(this.draw);
    if (now < this.scrolledUntil || (this.options.isStill && now > this.awakeUntil)) return;
    this.soften(now < this.movedUntil);
    const seconds = Math.min(0.05, (now - this.drawnAt) / 1000);
    this.drawnAt = now;
    this.glide(seconds);
    this.studio.render(this.seen, seconds);
  };

  private findGoal = () => (this.followsAct && this.studio.widen?.(this.shot)) || this.shot;

  private cut() {
    [this.seen, this.speed] = [this.findGoal(), AT_REST];
  }

  private glide(seconds: number) {
    if (this.options.isStill || !this.isShown) return this.cut();
    const goal = this.findGoal();
    const rate = goal.distance > this.seen.distance ? GLIDE.away : GLIDE.home, fade = Math.exp(-rate * seconds);
    const [seen, speed] = [{ ...this.seen }, { ...this.speed }];
    for (const side of ["height", "yaw", "pitch", "distance"] as const) {
      const gap = this.seen[side] - goal[side], away = side === "yaw" ? Math.atan2(Math.sin(gap), Math.cos(gap)) : gap;
      const push = this.speed[side] + rate * away;
      seen[side] = goal[side] + (away + push * seconds) * fade;
      speed[side] = (this.speed[side] - rate * push * seconds) * fade;
    }
    [this.seen, this.speed] = [seen, speed];
  }

  private listen() {
    const { signal } = this.listeners;
    addEventListener("scroll", () => void (this.scrolledUntil = performance.now() + SCROLL_REST_MS), { signal, capture: true, passive: true });
    this.canvas.addEventListener("webglcontextlost", () => this.options.onPhase("failed"), { signal });
    this.canvas.addEventListener("wheel", (event) => (event.preventDefault(), this.zoom(Math.exp(event.deltaY * 0.0012))), { signal, passive: false });
    this.canvas.addEventListener("pointerdown", (event) => {
      this.canvas.setPointerCapture(event.pointerId);
      this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    }, { signal });
    this.canvas.addEventListener("pointermove", (event) => this.follow(event), { signal });
    for (const end of ["pointerup", "pointercancel"] as const) this.canvas.addEventListener(end, (event) => this.fingers.delete(event.pointerId), { signal });
  }

  private follow({ pointerId, clientX: x, clientY: y }: PointerEvent) {
    const before = this.fingers.get(pointerId);
    if (!before) return;
    const other = [...this.fingers].find(([id]) => id !== pointerId)?.[1];
    this.fingers.set(pointerId, { x, y });
    if (other) return this.zoom(clamp(Math.hypot(before.x - other.x, before.y - other.y) / Math.max(1, Math.hypot(x - other.x, y - other.y)), 0.5, 2));
    this.turn((before.x - x) * TURN_PER_PIXEL, ((y - before.y) / this.host.clientHeight) * this.seen.distance * 0.25);
  }
}
