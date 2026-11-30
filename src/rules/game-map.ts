export type TokenPosition = { x: number; y: number };
type Rect = { left: number; top: number; width: number; height: number };

const clampToMap = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 10_000) / 10_000;

/// Позиція токена — частка ширини й висоти мапи, тож не залежить від розміру екрана.
export function parseTokenPosition(raw: unknown): TokenPosition | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { x, y } = raw as Record<string, unknown>;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: clampToMap(x), y: clampToMap(y) };
}

/// Частки мапи без обрізання: інструменти (лінійка, туман) тягнуть і за край мапи.
/// isQuarterTurned: мапу повернуто CSS на 90° за годинниковою стрілкою, rect — її рамка на екрані.
export function findMapShareInRect(point: { clientX: number; clientY: number }, rect: Rect, isQuarterTurned = false): TokenPosition | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  return isQuarterTurned
    ? { x: (point.clientY - rect.top) / rect.height, y: (rect.left + rect.width - point.clientX) / rect.width }
    : { x: (point.clientX - rect.left) / rect.width, y: (point.clientY - rect.top) / rect.height };
}

/// Точка поза мапою — null: так токен прибирають з мапи назад у ряд.
export function findTokenPositionInRect(point: { clientX: number; clientY: number }, rect: Rect, isQuarterTurned = false): TokenPosition | null {
  const share = findMapShareInRect(point, rect, isQuarterTurned);
  return !share || share.x < 0 || share.x > 1 || share.y < 0 || share.y > 1 ? null : parseTokenPosition(share);
}

export function shiftTokenPosition(from: TokenPosition, step: TokenPosition): TokenPosition {
  return parseTokenPosition({ x: from.x + step.x, y: from.y + step.y })!;
}

const PASTE_SHIFT = 0.03;

/// Копії лягають так, щоб середина скопійованого опинилась під курсором; група тримає свій вигляд.
export function findShiftToPoint(points: TokenPosition[], target: TokenPosition): TokenPosition {
  if (!points.length) return { x: 0, y: 0 };
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return { x: target.x - (Math.min(...xs) + Math.max(...xs)) / 2, y: target.y - (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/// Кожна наступна вставка лягає далі за попередню, а біля краю мапи — у протилежний бік.
export function findPastePosition(from: TokenPosition, step: number): TokenPosition {
  const offset = PASTE_SHIFT * step;
  const shift = (share: number) => (share + offset <= 1 ? share + offset : share - offset);
  return parseTokenPosition({ x: shift(from.x), y: shift(from.y) })!;
}
