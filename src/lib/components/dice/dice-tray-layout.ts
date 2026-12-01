export const DICE_TRAY_HEIGHT_VAR = "--dice-tray-height";
export const DICE_TRAY_WIDTH_VAR = "--dice-tray-width";

export type DiceFieldInsets = { bottom: number; right: number };

/// На компʼютері лоток — картка справа: високий лоток лишив би кубикам смугу під верхом екрана,
/// тож кубики летять ліворуч від нього, якщо там просторіше, ніж над ним.
export function findDiceFieldInsets(tray: { top: number; left: number }, viewport: { width: number; height: number }): DiceFieldInsets {
  const top = Math.max(0, Math.round(tray.top));
  const left = Math.max(0, Math.round(tray.left));
  return left > top ? { bottom: 0, right: viewport.width - left } : { bottom: viewport.height - top, right: 0 };
}
export const DICE_TRAY_Z_INDEX = 2147483646;
export const DICE_OVERLAY_Z_INDEX = DICE_TRAY_Z_INDEX - 1;

const NARROW_SCREEN_PX = 640;
const SIDE_FIELD_REFERENCE_PX = 560;

/// Камера бібліотеки тримає сталий вертикальний кут, тож кубик росте з висотою поля. Поле збоку
/// від лотка займає всю висоту екрана — масштаб зменшується до розміру, звичного над лотком.
export function findDiceScale(preset: "free" | "roll", viewport: { width: number; height: number }, field: { right: number; height: number } | null): number {
  const isNarrowScreen = viewport.width < NARROW_SCREEN_PX;
  const scale = preset === "roll" ? (isNarrowScreen ? 6 : 8) : isNarrowScreen ? 5 : 6;
  const isBesideTray = field !== null && field.height > 0 && field.right < viewport.width - 1;
  return isBesideTray ? Math.round(scale * Math.min(1, SIDE_FIELD_REFERENCE_PX / field.height) * 10) / 10 : scale;
}

/// Бібліотека на `resize` перемальовує полотно, але кубики, що вже лежать, знову не рендерить —
/// стіл порожніє до наступного кидка (виміряно 2026-09-19: рядок результату підріс на 2 px).
/// Тому поки на столі є кубики, resize притримується і йде лише перед наступним кидком, за
/// два кадри до нього: обробник бібліотеки відкладений на requestAnimationFrame.
let isTrayResizeHeld = false;
let hasPendingTrayResize = false;

export function holdTrayResize(shouldHold: boolean): void {
  isTrayResizeHeld = shouldHold;
  if (!shouldHold && hasPendingTrayResize) dispatchTrayResize();
}

export function requestTrayResize(): "dispatched" | "held" {
  if (isTrayResizeHeld) {
    hasPendingTrayResize = true;
    return "held";
  }
  dispatchTrayResize();
  return "dispatched";
}

export function rollAfterHeldTrayResize(roll: () => void): void {
  if (!hasPendingTrayResize) {
    roll();
    return;
  }
  dispatchTrayResize();
  void waitForAnimationFrames(2).then(roll);
}

function dispatchTrayResize(): void {
  hasPendingTrayResize = false;
  window.dispatchEvent(new Event("resize"));
}

export function waitForAnimationFrames(count: number): Promise<void> {
  return new Promise((resolve) => {
    const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    step(count);
  });
}
