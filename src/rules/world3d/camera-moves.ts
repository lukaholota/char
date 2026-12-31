/// Рух камери рукою: коліща, клавіші, межа між клацанням і перетягуванням. Відстані в метрах, кути в радіанах, час у мс.
export type Tilt = { pitch: number; tilt: number };
export type WheelRun = { pixels: number; at: number };
type Wheel = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "shiftKey" | "timeStamp">;
type Look = { target: { x: number; y: number; z: number }; yaw: number; pitch: number; distance: number };
type Point = { x: number; y: number; z: number };

/// Нижче камера лягає на землю, вище губиться, де верх кадру.
export const ORBIT_PITCH = { min: 0.262, max: 1.484 };
export const CAMERA_DISTANCE = { min: 3.2, max: 78 };
/// 19° впритул і 40° за 12 м, як у BG3; далі, де камера BG3 вже не ходить, крутішає вдвічі повільніше: 47° на звичних 24 м.
const NEAREST_PITCH = 0.3325;
const FAR_FROM = 15;
const PITCH_PER_FOLD = { near: 0.27621, far: 0.12936 };

export const NO_RUN: WheelRun = { pixels: 0, at: 0 };
const PER_PIXEL = 0.0005;
const PINCH_PER_PIXEL = 0.009;
const MOST_PINCH = 50;
const MOST_PIXELS = 140;
const LINE_PIXELS = 36;
const PAGE_PIXELS = 400;
/// macOS шле за клік коліщати кратне цьому числу, але в кілька разів менше за інші системи.
const MAC_NOTCH = 4.000244140625;
const LEAST_NOTCH = 60;
const RUN_MEMORY_MS = 250;
const FREE_RUN = 120;
const RUN_PER_GAIN = 240;
const MOST_GAIN = 3;

const QUICK_MS = 300;
const WANDER = { mouse: { quick: 12, held: 6 }, pen: { quick: 14, held: 9 }, touch: { quick: 18, held: 12 } };

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const boundPitch = (pitch: number) => clamp(pitch, ORBIT_PITCH.min, ORBIT_PITCH.max);

/// Що далі камера, то вище вона й крутіше дивиться.
export const findZoomPitch = (distance: number) => NEAREST_PITCH + PITCH_PER_FOLD.near * Math.log(Math.min(distance, FAR_FROM) / CAMERA_DISTANCE.min) + PITCH_PER_FOLD.far * Math.log(Math.max(distance, FAR_FROM) / FAR_FROM);

/// tilt — наскільки гравець сам нахилив погляд проти звичного: коліща цей вибір лишає.
export function findZoomedTilt({ pitch, tilt }: Tilt, from: number, to: number): Tilt {
  if (pitch < ORBIT_PITCH.min) return { pitch, tilt };
  const isUntouched = Math.abs(boundPitch(findZoomPitch(from) + tilt) - pitch) < 1e-6;
  const own = isUntouched ? tilt : pitch - findZoomPitch(from);
  return { pitch: boundPitch(findZoomPitch(to) + own), tilt: own };
}

/// Куди перейти цілі погляду, щоб точка під курсором лишилася під ним після зміни відстані й нахилу.
export function findZoomedTarget({ target, yaw, pitch, distance }: Look, to: { pitch: number; distance: number }, point: Point): { x: number; z: number } {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const [byX, high, byZ] = [point.x - target.x, point.y - target.y, point.z - target.z];
  const [right, ahead] = [byX * cos - byZ * sin, -byX * sin - byZ * cos];
  const depth = distance + ahead * Math.cos(pitch) - high * Math.sin(pitch);
  const up = (ahead * Math.sin(pitch) + high * Math.cos(pitch)) / depth;
  const flatness = Math.sin(to.pitch) - up * Math.cos(to.pitch);
  if (depth < 0.1 || flatness < 0.1) {
    const share = 1 - to.distance / distance;
    return { x: target.x + byX * share, z: target.z + byZ * share };
  }
  const nextAhead = (up * (to.distance - high * Math.sin(to.pitch)) - high * Math.cos(to.pitch)) / flatness;
  const nextRight = (right / depth) * (to.distance + nextAhead * Math.cos(to.pitch) - high * Math.sin(to.pitch));
  return { x: point.x - nextRight * cos + nextAhead * sin, z: point.z + nextRight * sin + nextAhead * cos };
}

/// Один клік коліщати — дрібний крок; що довше крутять поспіль в один бік, то більший.
export function readWheel(wheel: Wheel, run: WheelRun): { factor: number; run: WheelRun } {
  const pixels = countPixels(wheel);
  if (wheel.ctrlKey && Math.abs(pixels) < MOST_PINCH) return { factor: Math.exp(pixels * PINCH_PER_PIXEL), run: NO_RUN };
  const kept = pixels * run.pixels > 0 ? run.pixels * Math.exp((run.at - wheel.timeStamp) / RUN_MEMORY_MS) : 0;
  const gain = clamp(1 + (Math.abs(kept + pixels) - FREE_RUN) / RUN_PER_GAIN, 1, MOST_GAIN);
  return { factor: Math.exp(pixels * PER_PIXEL * gain), run: { pixels: kept + pixels, at: wheel.timeStamp } };
}

function countPixels({ deltaX, deltaY, deltaMode, shiftKey }: Wheel): number {
  /// Із затиснутим Shift браузер крутить убік.
  const delta = deltaY || (shiftKey ? deltaX : 0);
  if (deltaMode !== 0) return clamp(delta * (deltaMode === 1 ? LINE_PIXELS : PAGE_PIXELS), -MOST_PIXELS, MOST_PIXELS);
  const isMacNotch = delta !== 0 && delta % MAC_NOTCH === 0;
  return clamp(isMacNotch ? Math.sign(delta) * Math.max(LEAST_NOTCH, Math.abs(delta)) : delta, -MOST_PIXELS, MOST_PIXELS);
}

/// Швидке клацання часто трохи тягне мишу за собою; затиснута кнопка, що рушила, — вже перетягування.
export function isDrag(movedPixels: number, heldMs: number, pointer: string): boolean {
  const wander = pointer === "touch" || pointer === "pen" ? WANDER[pointer] : WANDER.mouse;
  return movedPixels > (heldMs < QUICK_MS ? wander.quick : wander.held);
}

/// Близько ширини екрана за секунду на будь-якій відстані, але й зблизька не повзе.
export const findPanSpeed = (distance: number) => 4 + 1.2 * distance;
