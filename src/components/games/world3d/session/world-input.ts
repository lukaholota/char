import { isDrag, NO_RUN, readWheel } from "@/rules/world3d/camera-moves";
import type { ScreenSpot } from "./world-picker";

/// Чим ще зайняті Пробіл і Shift: tap — короткий дотик має свою дію, а утримання лишається камері; alone — клавішу тримають заради іншого жесту.
export type LiftClaim = "tap" | "alone" | null;

export type InputHandlers = {
  tap(spot: ScreenSpot): void; menu(spot: ScreenSpot): void; hover(spot: ScreenSpot | null): void;
  pan(deltaX: number, deltaY: number): void; turn(deltaX: number, deltaY: number): void; zoom(factor: number, spot: ScreenSpot): void; cycle(step: number): void; press(code: string, event: KeyboardEvent): boolean;
  findClaim(code: string): LiftClaim; wake(): void;
  toolKey(event: KeyboardEvent): boolean; dragStart(spot: ScreenSpot): boolean; dragMove(spot: ScreenSpot): void; dragEnd(spot: ScreenSpot | null): void;
};

const HOLD_MS = 480;
const RADIANS_PER_PIXEL = 0.0062;
const HELD_CODES = ["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE"];
const LIFT_CODES = ["Space", "ShiftLeft", "ShiftRight"];
/// Коротше — дотик клавіші, довше — утримання. Shift ще й частина Shift+дотик, тож камера рушає не одразу.
const LIFT_WAIT_MS = 180;
type Finger = { x: number; y: number; startX: number; startY: number; startedAt: number; button: number; type: "mouse" | "touch" | "pen"; hasMoved: boolean; isDragging: boolean };

/// Жести миші, пальців і клавіатури стають однаковими подіями; клавіші — фізичні, тож працюють і на українській розкладці.
export class WorldInput {
  private readonly fingers = new Map<number, Finger>();
  private readonly held = new Set<string>();
  private readonly off = new AbortController();
  private hold: ReturnType<typeof setTimeout> | null = null;
  private wasPinch = false;
  private wheelRun = NO_RUN;
  /// Клавіша сама вмикає :focus-visible, тож він не скаже, чи до кнопки дійшли клавіатурою.
  private hasTabbed = false;
  private waiting: { code: string; claim: LiftClaim; timer: ReturnType<typeof setTimeout> } | null = null;

  constructor(private readonly host: HTMLElement, private readonly handlers: InputHandlers) {
    const signal = this.off.signal;
    host.addEventListener("pointerdown", this.onDown, { signal });
    host.addEventListener("pointermove", this.onMove, { signal });
    host.addEventListener("pointerup", this.onUp, { signal });
    host.addEventListener("pointercancel", this.onCancel, { signal });
    host.addEventListener("pointerleave", () => this.handlers.hover(null), { signal });
    /// Інакше середня кнопка вмикає прокручування сторінки.
    host.addEventListener("mousedown", (event) => event.button === 1 && event.preventDefault(), { signal });
    host.addEventListener("wheel", this.onWheel, { signal, passive: false });
    host.addEventListener("contextmenu", (event) => event.preventDefault(), { signal });
    window.addEventListener("pointerdown", () => { this.hasTabbed = false; }, { signal, capture: true });
    window.addEventListener("keydown", (event) => { this.hasTabbed ||= event.code === "Tab"; }, { signal, capture: true });
    window.addEventListener("keydown", this.onKeyDown, { signal });
    window.addEventListener("keyup", this.onKeyUp, { signal });
    window.addEventListener("blur", () => this.dropKeys(), { signal });
  }

  /// Затиснуті клавіші як напрямок цього кадру.
  readHeld(): { right: number; back: number; turn: number; rise: number } {
    const read = (plus: string, minus: string) => Number(this.held.has(plus)) - Number(this.held.has(minus));
    return { right: read("KeyD", "KeyA"), back: read("KeyS", "KeyW"), turn: read("KeyE", "KeyQ"), rise: Number(this.held.has("Space")) - Number(this.held.has("ShiftLeft") || this.held.has("ShiftRight")) };
  }

  dispose() {
    this.off.abort();
    this.stopHold();
    this.dropKeys();
  }

  private spotOf(event: { clientX: number; clientY: number }): ScreenSpot {
    const box = this.host.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  private readonly onDown = (event: PointerEvent) => {
    if (event.button === 0) this.releaseShift();
    else if (this.waiting?.claim) this.stopWaiting();
    const spot = this.spotOf(event);
    this.host.setPointerCapture(event.pointerId);
    this.host.focus({ preventScroll: true });
    this.fingers.set(event.pointerId, { ...spot, startX: spot.x, startY: spot.y, startedAt: event.timeStamp, button: event.button, type: event.pointerType as Finger["type"], hasMoved: false, isDragging: false });
    this.wasPinch = this.fingers.size > 1;
    if (this.wasPinch) this.dropDrag();
    this.stopHold();
    if (event.pointerType !== "mouse" && !this.wasPinch) this.hold = setTimeout(() => this.finishHold(event.pointerId), HOLD_MS);
  };

  private readonly onMove = (event: PointerEvent) => {
    const spot = this.spotOf(event);
    const finger = this.fingers.get(event.pointerId);
    if (!finger) return event.pointerType === "mouse" ? this.handlers.hover(spot) : undefined;
    const before = { ...finger };
    Object.assign(finger, spot);
    const heldMs = this.wasPinch ? Infinity : event.timeStamp - finger.startedAt;
    if (!finger.hasMoved && !isDrag(Math.hypot(spot.x - finger.startX, spot.y - finger.startY), heldMs, finger.type)) return;
    this.stopHold();
    if (!finger.hasMoved) {
      finger.hasMoved = true;
      before.x = spot.x;
      before.y = spot.y;
      if (finger.button === 0 && this.fingers.size === 1) finger.isDragging = this.handlers.dragStart({ x: finger.startX, y: finger.startY });
    }
    if (this.fingers.size > 1) return this.pinch(event.pointerId, before, spot);
    if (finger.isDragging) this.handlers.dragMove(spot);
    else if (finger.button !== 0) this.handlers.turn(-(spot.x - before.x) * RADIANS_PER_PIXEL, (spot.y - before.y) * RADIANS_PER_PIXEL);
    else this.handlers.pan(spot.x - before.x, spot.y - before.y);
  };

  private pinch(id: number, before: ScreenSpot, spot: ScreenSpot) {
    const other = [...this.fingers].find(([key]) => key !== id)?.[1];
    if (!other) return;
    const [was, now] = [{ x: before.x - other.x, y: before.y - other.y }, { x: spot.x - other.x, y: spot.y - other.y }];
    const middle = { x: (spot.x + other.x) / 2, y: (spot.y + other.y) / 2 };
    this.handlers.zoom(Math.hypot(was.x, was.y) / Math.max(20, Math.hypot(now.x, now.y)), middle);
    const turn = Math.atan2(now.y, now.x) - Math.atan2(was.y, was.x);
    this.handlers.turn(Math.atan2(Math.sin(turn), Math.cos(turn)), ((spot.y - before.y) / 2) * RADIANS_PER_PIXEL);
  }

  private readonly onUp = (event: PointerEvent) => {
    const finger = this.fingers.get(event.pointerId);
    this.fingers.delete(event.pointerId);
    const hadHold = this.hold !== null;
    this.stopHold();
    if (finger?.isDragging) this.handlers.dragEnd(this.spotOf(event));
    if (!finger || finger.hasMoved || this.wasPinch) return;
    if (finger.type !== "mouse" && !hadHold) return;
    const spot = this.spotOf(event);
    if (finger.button === 2) this.handlers.menu(spot);
    else if (finger.button === 0) this.handlers.tap({ ...spot, isAdditive: event.shiftKey || event.ctrlKey || event.metaKey });
  };

  private readonly onCancel = (event: PointerEvent) => {
    this.dropDrag();
    this.fingers.delete(event.pointerId);
    this.stopHold();
  };

  private dropDrag() {
    const dragged = [...this.fingers.values()].find((finger) => finger.isDragging);
    if (!dragged) return;
    dragged.isDragging = false;
    this.handlers.dragEnd(null);
  }

  private finishHold(id: number) {
    this.hold = null;
    const finger = this.fingers.get(id);
    if (finger && !finger.hasMoved) this.handlers.menu({ x: finger.x, y: finger.y });
  }

  private stopHold() {
    if (this.hold) clearTimeout(this.hold);
    this.hold = null;
  }

  private readonly onWheel = (event: WheelEvent) => {
    event.preventDefault();
    if (this.waiting?.claim) this.stopWaiting();
    if (event.altKey) return this.handlers.cycle(Math.sign(event.deltaY));
    const { factor, run } = readWheel(event, this.wheelRun);
    this.wheelRun = run;
    this.handlers.zoom(factor, this.spotOf(event));
  };

  private readonly onKeyDown = (event: KeyboardEvent) => {
    // macOS не надсилає keyup для літери, відпущеної під затиснутим Cmd.
    if (event.metaKey) this.dropKeys();
    if (!LIFT_CODES.includes(event.code) && !HELD_CODES.includes(event.code)) this.releaseShift();
    if (event.defaultPrevented || this.host.closest('[aria-hidden="true"]') || !this.host.offsetParent && getComputedStyle(this.host).position !== "fixed") return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, select, [contenteditable], [role="dialog"], [role="menu"]')) return;
    const isElsewhere = target !== this.host && target !== document.body;
    if (isElsewhere && (event.code === "Enter" || event.code.startsWith("Arrow"))) return;
    /// Після клацання кнопка лишається у фокусі, та Пробіл її вже не стосується: він її лише, коли до неї дійшли клавіатурою.
    if (isElsewhere && event.code === "Space" && this.hasTabbed) return;
    if (this.handlers.toolKey(event)) return event.preventDefault();
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (LIFT_CODES.includes(event.code)) {
      if (event.code === "Space") event.preventDefault();
      if (!event.repeat) this.startLift(event.code);
      return;
    }
    if (HELD_CODES.includes(event.code)) this.held.add(event.code);
    else if (!event.repeat || event.code.startsWith("Arrow")) {
      if (!this.handlers.press(event.code, event)) return;
    } else return;
    event.preventDefault();
  };

  private readonly onKeyUp = (event: KeyboardEvent) => {
    /// Кнопка у фокусі спрацьовує, коли Пробіл відпускають.
    if (event.code === "Space" && (this.held.has("Space") || this.waiting?.code === "Space")) event.preventDefault();
    this.held.delete(event.code);
    if (this.waiting?.code !== event.code) return;
    const { claim } = this.waiting;
    this.stopWaiting();
    if (claim) this.handlers.press(event.code, event);
    else this.nudge(event.code);
  };

  private startLift(code: string) {
    this.stopWaiting();
    const claim = this.handlers.findClaim(code);
    if (code === "Space" && !claim) return void this.held.add(code);
    this.waiting = { code, claim, timer: setTimeout(() => {
      if (claim === "alone") return;
      this.waiting = null;
      this.held.add(code);
      this.handlers.wake();
    }, LIFT_WAIT_MS) };
  }

  /// Короткий дотик Shift теж має бути видно.
  private nudge(code: string) {
    this.held.add(code);
    this.handlers.wake();
    setTimeout(() => this.held.delete(code), LIFT_WAIT_MS);
  }

  /// Shift+дотик і Shift+Tab — інші жести: камера спиняється.
  private releaseShift() {
    if (this.waiting?.code !== "Space") this.stopWaiting();
    this.held.delete("ShiftLeft");
    this.held.delete("ShiftRight");
  }

  private stopWaiting() {
    if (this.waiting) clearTimeout(this.waiting.timer);
    this.waiting = null;
  }

  private dropKeys() {
    this.stopWaiting();
    this.held.clear();
  }
}
