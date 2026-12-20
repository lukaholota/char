export type TokenPosition = { x: number; y: number };
type Rect = { left: number; top: number; width: number; height: number };

/// Майстер кладе обʼєкти, малюнки й нотатки в чорне поле біля мапи — до половини її ширини чи висоти за краєм.
export const OFF_MAP_REACH = 0.5;

const clampToMap = (value: number, reach: number) => Math.round(Math.min(1 + reach, Math.max(reach ? -reach : 0, value)) * 10_000) / 10_000;

/// Позиція токена — частка ширини й висоти мапи, тож не залежить від розміру екрана.
export function parseTokenPosition(raw: unknown, reach = 0): TokenPosition | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { x, y } = raw as Record<string, unknown>;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: clampToMap(x, reach), y: clampToMap(y, reach) };
}

export const clampTokenPosition = (point: TokenPosition, reach = 0): TokenPosition => ({ x: clampToMap(point.x, reach), y: clampToMap(point.y, reach) });

export const isOnMap = (point: TokenPosition) => point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;

/// Частки мапи без обрізання: інструменти (лінійка, туман) тягнуть і за край мапи.
/// isQuarterTurned: мапу повернуто CSS на 90° за годинниковою стрілкою, rect — її рамка на екрані.
export function findMapShareInRect(point: { clientX: number; clientY: number }, rect: Rect, isQuarterTurned = false): TokenPosition | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  return isQuarterTurned
    ? { x: (point.clientY - rect.top) / rect.height, y: (rect.left + rect.width - point.clientX) / rect.width }
    : { x: (point.clientX - rect.left) / rect.width, y: (point.clientY - rect.top) / rect.height };
}

/// Точка поза мапою — null: так токен прибирають з мапи назад у ряд. reach розширює мапу на чорне поле довкола.
export function findTokenPositionInRect(point: { clientX: number; clientY: number }, rect: Rect, isQuarterTurned = false, reach = 0): TokenPosition | null {
  const share = findMapShareInRect(point, rect, isQuarterTurned);
  const isInReach = (value: number) => value >= -reach && value <= 1 + reach;
  return share && isInReach(share.x) && isInReach(share.y) ? parseTokenPosition(share, reach) : null;
}

export function shiftTokenPosition(from: TokenPosition, step: TokenPosition, reach = 0): TokenPosition {
  return parseTokenPosition({ x: from.x + step.x, y: from.y + step.y }, reach)!;
}

const PASTE_SHIFT = 0.03;

/// Копії лягають так, щоб середина скопійованого опинилась під курсором; група тримає свій вигляд.
export function findShiftToPoint(points: TokenPosition[], target: TokenPosition): TokenPosition {
  if (!points.length) return { x: 0, y: 0 };
  const centre = findPointsCentre(points);
  return { x: target.x - centre.x, y: target.y - centre.y };
}

/// Середина рамки довкола точок, а не їхнє середнє: три коні біля воза не тягнуть середину до себе.
export function findPointsCentre(points: TokenPosition[]): TokenPosition {
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/// Кожна наступна вставка лягає далі за попередню, а біля краю мапи — у протилежний бік.
export function findPastePosition(from: TokenPosition, step: number, reach = 0): TokenPosition {
  const offset = PASTE_SHIFT * step;
  const shift = (share: number) => (share + offset <= 1 + reach ? share + offset : share - offset);
  return parseTokenPosition({ x: shift(from.x), y: shift(from.y) }, reach)!;
}
