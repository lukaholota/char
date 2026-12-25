export type Rect = { left: number; right: number; top: number; bottom: number };
/// Що видно з полотна: його край і місця, зайняті панелями.
export type LabelFrame = { width: number; height: number; walls: readonly Rect[] };
/// `x`, `y` — середина низу таблички, коли їй ніхто не заважає; `body` — місце самої фігури на екрані, `headY` — її тімʼя, `hasHiddenFeet` — ноги за стіною.
export type LabelSpot = { key: string; x: number; y: number; width: number; height: number; body: Rect; rank: number; isHero: boolean; slot: number; headY: number; hasHiddenFeet?: boolean };
/// `line` — риска від зсунутої таблички до своєї фігури: до голови, а з-під ніг — до ніг.
export type LabelPlace = { slot: number; x: number; bottom: number; line: { x: number; y: number; toX: number; toY: number } | null };

/// Над головою, вище, ще вище, ліворуч і праворуч від голови, під ногами; далі ті самі місця поверх чужої фігури, тоді сама смужка здоровʼя, а де й вона лягла б на чужу табличку, — нічого.
const LEFT_SLOT = 3;
export const RIGHT_SLOT = 4;
export const BELOW_SLOT = 5;
export const OVER_BODIES = 6;
export const FOLDED_SLOT = 12;
export const HIDDEN_SLOT = 13;
const NAMED_SLOTS = Array.from({ length: FOLDED_SLOT }, (_, slot) => slot);
/// Частка ширини: табличка збоку ще починається біля своєї голови.
const SIDE_SHIFT = 0.6;
const BAR = { width: 48, height: 4 };
/// На краще місце табличка вертається лише тоді, коли там вільно із запасом: інакше на межі вона тремтіла б.
const RETURN_GAP = 10;
/// Голови майже врівень порядку не задають.
const LEVEL_HEADS = 6;
const UNDER_FEET = 8;

const isSameSide = (one: number, other: number) => one > 0 === other > 0;
const isTouching = (one: Rect, other: Rect, gap: number) => one.left - gap < other.right && one.right + gap > other.left && one.top - gap < other.bottom && one.bottom + gap > other.top;

/// Табличка не лягає на іншу табличку, на панель і за край полотна, не міняється місцем із сусідньою, а на чужу фігуру лягає — лише як більше нема де. Вибрані й активні вибирають місце першими, за ними — герої гравців; обидва тримають імʼя навіть ціною порядку, але чужого імені не закривають.
export function findLabelPlaces(spots: readonly LabelSpot[], frame: LabelFrame): Map<string, LabelPlace> {
  const places = new Map<string, LabelPlace>();
  const taken: { spot: LabelSpot; rect: Rect; isNamed: boolean }[] = [];
  const seen = spots.filter((spot) => isBodySeen(spot, frame));
  for (const spot of [...seen].sort((one, other) => other.rank - one.rank || Number(other.isHero) - Number(one.isHero) || (one.key < other.key ? -1 : 1))) {
    const tryRect = (slot: number, isOrdered = true): Rect | null => {
      const gap = slot < spot.slot ? RETURN_GAP : 0;
      const slack = slot === spot.slot ? LEVEL_HEADS + RETURN_GAP : LEVEL_HEADS;
      const rect = pushAside(placeLabel(spot, slot, frame), frame);
      if (!rect || taken.some((other) => isTouching(rect, other.rect, gap))) return null;
      if (isOrdered && slot !== FOLDED_SLOT && taken.some((other) => other.isNamed && isSwapped(spot, rect, other.spot, other.rect, slack))) return null;
      return slot < OVER_BODIES && spots.some((other) => other !== spot && (isTouching(rect, other.body, gap) || isPastBody(spot, rect, other, slack))) ? null : rect;
    };
    const keepsName = spot.rank > 0 || spot.isHero;
    const slots = NAMED_SLOTS.filter((option) => isOwnSlot(spot, option, keepsName));
    const slot = slots.find((option) => tryRect(option))
      ?? (keepsName ? slots.find((option) => tryRect(option, false)) : undefined)
      ?? (tryRect(FOLDED_SLOT) ? FOLDED_SLOT : HIDDEN_SLOT);
    const rect = slot === HIDDEN_SLOT ? null : pushAside(placeLabel(spot, slot, frame), frame);
    if (rect) taken.push({ spot, rect, isNamed: slot !== FOLDED_SLOT });
    places.set(spot.key, rect ? { slot, x: (rect.left + rect.right) / 2, bottom: rect.bottom, line: drawLine(spot, slot, rect) } : { slot: HIDDEN_SLOT, x: spot.x, bottom: spot.y, line: null });
  }
  return places;
}

/// Ноги за стіною: табличка під ними лягла б на того, хто перед стіною, а поверх чужої фігури видавала б її за сховану істоту.
function isOwnSlot({ hasHiddenFeet }: LabelSpot, slot: number, keepsName: boolean): boolean {
  return !hasHiddenFeet || (slot % OVER_BODIES !== BELOW_SLOT && (keepsName || slot < OVER_BODIES));
}

/// Таблички одна над одною чи поруч стоять у тому ж порядку, що й голови їхніх фігур.
function isSwapped(one: LabelSpot, rect: Rect, other: LabelSpot, otherRect: Rect, slack: number): boolean {
  if (rect.left < otherRect.right && rect.right > otherRect.left) return Math.abs(one.y - other.y) > slack && !isSameSide(one.y - other.y, rect.bottom - otherRect.bottom);
  if (rect.top < otherRect.bottom && rect.bottom > otherRect.top) return Math.abs(one.x - other.x) > slack && !isSameSide(one.x - other.x, rect.left + rect.right - otherRect.left - otherRect.right);
  return false;
}

/// Імʼя нижчого над головою вищого чи імʼя вищого під ногами нижчого читалося б як чуже.
function isPastBody(one: LabelSpot, rect: Rect, other: LabelSpot, slack: number): boolean {
  if (rect.left >= other.body.right || rect.right <= other.body.left) return false;
  return (one.y - other.y > slack && rect.bottom <= other.body.top) || (other.y - one.y > slack && rect.top >= other.body.bottom);
}

function drawLine(spot: LabelSpot, slot: number, rect: Rect): LabelPlace["line"] {
  if (slot === FOLDED_SLOT || (slot === 0 && Math.abs((rect.left + rect.right) / 2 - spot.x) < 1)) return null;
  const x = Math.min(Math.max(spot.x, rect.left + 4), rect.right - 4);
  const isUnder = slot % OVER_BODIES === BELOW_SLOT;
  return { x, y: isUnder ? rect.top : rect.bottom, toX: spot.x, toY: isUnder ? spot.body.bottom : Math.max(spot.headY, rect.bottom) };
}

/// Імʼя того, хто сам за панеллю чи за краєм, лише збивало б з пантелику.
function isBodySeen({ x, body, slot }: LabelSpot, { width, height, walls }: LabelFrame): boolean {
  const y = (body.top + body.bottom) / 2;
  const gap = slot === HIDDEN_SLOT ? RETURN_GAP : 0;
  return x > gap && x < width - gap && y > gap && y < height - gap && !walls.some((wall) => isTouching({ left: x, right: x, top: y, bottom: y }, wall, gap));
}

function placeLabel(spot: LabelSpot, slot: number, frame: LabelFrame): Rect {
  const { width, height } = slot === FOLDED_SLOT ? BAR : spot;
  /// Голова вже за верхнім краєм, а тіло ще видно: табличка лишається біля краю.
  const y = Math.min(Math.max(spot.y, height), frame.height);
  const step = slot === FOLDED_SLOT ? 0 : slot % OVER_BODIES;
  const bottom = step === BELOW_SLOT ? spot.body.bottom + UNDER_FEET + height : step < LEFT_SLOT ? y - step * (height + 2) : y;
  const x = spot.x + (step === LEFT_SLOT ? -1 : step === RIGHT_SLOT ? 1 : 0) * SIDE_SHIFT * width;
  return { left: x - width / 2, right: x + width / 2, top: bottom - height, bottom };
}

/// Убік, але не далі, ніж на пів таблички: інакше незрозуміло, чиє це імʼя.
function pushAside(rect: Rect, { width, height, walls }: LabelFrame): Rect | null {
  if (rect.top < 0 || rect.bottom > height) return null;
  const blocking = walls.filter((wall) => rect.top < wall.bottom && rect.bottom > wall.top);
  const isClear = (shift: number) => rect.left + shift >= 0 && rect.right + shift <= width && !blocking.some((wall) => rect.left + shift < wall.right && rect.right + shift > wall.left);
  const shifts = [0, -rect.left, width - rect.right, ...blocking.flatMap((wall) => [wall.left - rect.right, wall.right - rect.left])];
  const shift = shifts.filter((option) => Math.abs(option) <= (rect.right - rect.left) / 2 && isClear(option)).sort((one, other) => Math.abs(one) - Math.abs(other))[0];
  return shift === undefined ? null : { ...rect, left: rect.left + shift, right: rect.right + shift };
}
