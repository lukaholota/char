export type Rect = { left: number; right: number; top: number; bottom: number };
/// Що видно з полотна: його край і місця, зайняті панелями.
export type LabelFrame = { width: number; height: number; walls: readonly Rect[] };
/// `x`, `y` — середина низу таблички, коли їй ніхто не заважає; `body` — місце самої фігури на екрані, `headY` — її тімʼя, `hasHiddenFeet` — ноги за стіною, `shortWidth` — ширина з коротким іменем, `distance` — метри до камери.
export type LabelSpot = { key: string; x: number; y: number; width: number; shortWidth: number; height: number; distance: number; body: Rect; rank: number; isHero: boolean; slot: number; headY: number; hasHiddenFeet?: boolean };
/// `line` — риска від зсунутої таблички до своєї фігури: до голови, а з-під ніг — до ніг.
export type LabelPlace = { slot: number; x: number; bottom: number; line: { x: number; y: number; toX: number; toY: number } | null };

/// Над головою, вище, ще вище, ліворуч і праворуч від голови, під ногами. Ці шість місць пробуємо для кожного вигляду з `STAGES`, далі лишається сама смужка здоровʼя, а де й вона заважала б, — нічого.
const LEFT_SLOT = 3;
export const RIGHT_SLOT = 4;
export const BELOW_SLOT = 5;
const STEPS = 6;
type Cover = "none" | "farther" | "any";
/// `cover` — на чиї фігури табличка може лягти. Поверх чужих повне імʼя має лише той, у кого `rank` > 0.
const STAGES: readonly { isShort: boolean; cover: Cover; isForRanked: boolean }[] = [
  { isShort: false, cover: "none", isForRanked: false },
  { isShort: false, cover: "farther", isForRanked: true },
  { isShort: false, cover: "any", isForRanked: true },
  { isShort: true, cover: "none", isForRanked: false },
  { isShort: true, cover: "farther", isForRanked: false },
  { isShort: true, cover: "any", isForRanked: true },
];
export const OVER_BODIES = STEPS;
export const SHORT_SLOTS = 3 * STEPS;
export const FOLDED_SLOT = STAGES.length * STEPS;
export const HIDDEN_SLOT = FOLDED_SLOT + 1;
const NAMED_SLOTS = Array.from({ length: FOLDED_SLOT }, (_, slot) => slot);
/// Частка ширини: табличка збоку ще починається біля своєї голови.
const SIDE_SHIFT = 0.6;
const BAR = { width: 48, height: 4 };
/// На краще місце табличка вертається лише тоді, коли там вільно із запасом: інакше на межі вона тремтіла б.
const RETURN_GAP = 10;
/// Голови майже врівень порядку не задають.
const LEVEL_HEADS = 6;
const UNDER_FEET = 8;
/// Двоє майже на одній відстані від камери не міняються роллю ближчого щокроку.
const LEVEL_METERS = 0.5;

const isSameSide = (one: number, other: number) => one > 0 === other > 0;
const isTouching = (one: Rect, other: Rect, gap: number) => one.left - gap < other.right && one.right + gap > other.left && one.top - gap < other.bottom && one.bottom + gap > other.top;

/// Табличка не лягає на іншу табличку, на панель, за край полотна й на фігуру, ближчу до камери, і не міняється місцем із сусідньою. Вибрані й активні вибирають місце першими й мають імʼя навіть поверх ближчих, за ними — герої гравців; обидва тримають імʼя ціною порядку, але чужого імені не закривають.
export function findLabelPlaces(spots: readonly LabelSpot[], frame: LabelFrame): Map<string, LabelPlace> {
  const places = new Map<string, LabelPlace>();
  const taken: Taken[] = [];
  const seen = spots.filter((spot) => isBodySeen(spot, frame));
  for (const spot of seen.sort((one, other) => other.rank - one.rank || Number(other.isHero) - Number(one.isHero) || (one.key < other.key ? -1 : 1))) {
    const near = spots.filter((other) => other !== spot && isWithinReach(spot, other.body));
    const nearTaken = taken.filter(({ rect }) => isWithinReach(spot, rect));
    const slot = findSlot(spot, frame, near, nearTaken);
    const place = placeAtSlot(spot, slot, frame);
    if (slot !== HIDDEN_SLOT) taken.push({ spot, rect: place.rect, isNamed: slot !== FOLDED_SLOT });
    places.set(spot.key, place);
  }
  return places;
}

type Taken = { spot: LabelSpot; rect: Rect; isNamed: boolean };

function findSlot(spot: LabelSpot, frame: LabelFrame, near: readonly LabelSpot[], taken: readonly Taken[]): number {
  /// Повне й коротке імʼя на тих самих шести місцях: на які б фігури табличка не лягала, прямокутник той самий.
  const rects = [0, SHORT_SLOTS].map((first) => Array.from({ length: STEPS }, (_, step) => pushAside(placeLabel(spot, first + step, frame), frame)));
  let outOfOrder: number | null = null;
  for (const slot of NAMED_SLOTS) {
    if (!isOwnSlot(spot, slot)) continue;
    const rect = rects[slot < SHORT_SLOTS ? 0 : 1][slot % STEPS];
    if (!rect || (slot < spot.slot && !hasRoomToReturn(spot, slot, frame)) || !isFree(spot, slot, rect, near, taken)) continue;
    const [gap, slack] = [findGap(spot, slot), findSlack(spot, slot)];
    if (!taken.some((other) => other.isNamed && isSwapped(spot, rect, other.spot, other.rect, gap, slack))) return slot;
    if (keepsName(spot)) outOfOrder ??= slot;
  }
  if (outOfOrder !== null) return outOfOrder;
  const bar = pushAside(placeLabel(spot, FOLDED_SLOT, frame), frame);
  return bar && isFree(spot, FOLDED_SLOT, bar, near, taken) ? FOLDED_SLOT : HIDDEN_SLOT;
}

const findGap = (spot: LabelSpot, slot: number) => (slot < spot.slot ? RETURN_GAP : 0);
const findSlack = (spot: LabelSpot, slot: number) => (slot === spot.slot ? LEVEL_HEADS + RETURN_GAP : LEVEL_HEADS);

/// Над головою і збоку табличку й так тримає край полотна; решта місць біля краю вертається із запасом.
function hasRoomToReturn(spot: LabelSpot, slot: number, frame: LabelFrame): boolean {
  const step = slot % STEPS;
  const margin = step === 0 || step === LEFT_SLOT || step === RIGHT_SLOT ? 0 : RETURN_GAP;
  const rect = placeLabel(spot, slot, frame);
  return rect.top >= margin && rect.bottom <= frame.height - margin && pushAside(rect, frame, RETURN_GAP) !== null;
}

function isFree(spot: LabelSpot, slot: number, rect: Rect, near: readonly LabelSpot[], taken: readonly Taken[]): boolean {
  const gap = findGap(spot, slot);
  const cover = STAGES[Math.floor(slot / STEPS)]?.cover ?? (spot.rank > 0 ? "any" : "farther");
  if (taken.some((other) => isTouching(rect, other.rect, gap))) return false;
  if (cover === "any") return true;
  if (cover === "none") return !near.some(({ body, y }) => isTouching(rect, body, gap) || isPastBody(spot.y - y, rect, body, gap, findSlack(spot, slot)));
  const level = slot === spot.slot ? LEVEL_METERS : 0;
  return !near.some(({ body, distance }) => spot.distance - distance > level && isTouching(rect, body, gap));
}

/// Те саме місце, коли фігура чи камера трохи зрушили: нове вибираємо рідше.
export function placeAtSlot(spot: LabelSpot, slot: number, frame: LabelFrame): LabelPlace & { rect: Rect } {
  const wanted = placeLabel(spot, slot, frame);
  const rect = pushAside(wanted, frame) ?? wanted;
  return { slot, rect, x: (rect.left + rect.right) / 2, bottom: rect.bottom, line: slot === HIDDEN_SLOT ? null : drawLine(spot, slot, rect) };
}

const keepsName = ({ rank, isHero }: LabelSpot) => rank > 0 || isHero;

/// Далі за це вбік жодне місце таблички не сягає.
function isWithinReach({ x, width }: LabelSpot, rect: Rect): boolean {
  const reach = width * (1 + SIDE_SHIFT) + RETURN_GAP;
  return rect.left < x + reach && rect.right > x - reach;
}

/// Ноги за стіною: табличка під ними лягла б на того, хто перед стіною, а поверх чужої фігури видавала б її за сховану істоту.
function isOwnSlot(spot: LabelSpot, slot: number): boolean {
  const { cover, isForRanked } = STAGES[Math.floor(slot / STEPS)];
  if (isForRanked && !spot.rank) return false;
  return !spot.hasHiddenFeet || (slot % STEPS !== BELOW_SLOT && (keepsName(spot) || cover === "none"));
}

/// Таблички одна над одною чи поруч стоять у тому ж порядку, що й голови їхніх фігур.
function isSwapped(one: LabelSpot, rect: Rect, other: LabelSpot, otherRect: Rect, gap: number, slack: number): boolean {
  if (rect.left - gap < otherRect.right && rect.right + gap > otherRect.left) return Math.abs(one.y - other.y) > slack && !isSameSide(one.y - other.y, rect.bottom - otherRect.bottom);
  if (rect.top - gap < otherRect.bottom && rect.bottom + gap > otherRect.top) return Math.abs(one.x - other.x) > slack && !isSameSide(one.x - other.x, rect.left + rect.right - otherRect.left - otherRect.right);
  return false;
}

/// Імʼя нижчого над головою вищого чи імʼя вищого під ногами нижчого читалося б як чуже.
function isPastBody(lower: number, rect: Rect, body: Rect, gap: number, slack: number): boolean {
  if (rect.left - gap >= body.right || rect.right + gap <= body.left) return false;
  return (lower > slack && rect.bottom <= body.top) || (-lower > slack && rect.top >= body.bottom);
}

function drawLine(spot: LabelSpot, slot: number, rect: Rect): LabelPlace["line"] {
  if (slot === FOLDED_SLOT || (slot === 0 && Math.abs((rect.left + rect.right) / 2 - spot.x) < 1)) return null;
  const x = Math.min(Math.max(spot.x, rect.left + 4), rect.right - 4);
  const isUnder = slot % STEPS === BELOW_SLOT;
  return { x, y: isUnder ? rect.top : rect.bottom, toX: spot.x, toY: isUnder ? spot.body.bottom : Math.max(spot.headY, rect.bottom) };
}

/// Імʼя того, хто сам за панеллю чи за краєм, лише збивало б з пантелику.
function isBodySeen({ x, body, slot }: LabelSpot, { width, height, walls }: LabelFrame): boolean {
  const y = (body.top + body.bottom) / 2;
  const gap = slot === HIDDEN_SLOT ? RETURN_GAP : 0;
  return x > gap && x < width - gap && y > gap && y < height - gap && !walls.some((wall) => isTouching({ left: x, right: x, top: y, bottom: y }, wall, gap));
}

function placeLabel(spot: LabelSpot, slot: number, frame: LabelFrame): Rect {
  const isBar = slot >= FOLDED_SLOT;
  const width = isBar ? BAR.width : slot >= SHORT_SLOTS ? spot.shortWidth : spot.width;
  const height = isBar ? BAR.height : spot.height;
  /// Голова вже за верхнім краєм, а тіло ще видно: табличка лишається біля краю.
  const y = Math.min(Math.max(spot.y, height), frame.height);
  const step = isBar ? 0 : slot % STEPS;
  const bottom = step === BELOW_SLOT ? spot.body.bottom + UNDER_FEET + height : step < LEFT_SLOT ? y - step * (height + 2) : y;
  const x = spot.x + (step === LEFT_SLOT ? -1 : step === RIGHT_SLOT ? 1 : 0) * SIDE_SHIFT * width;
  return { left: x - width / 2, right: x + width / 2, top: bottom - height, bottom };
}

/// Убік, але не далі, ніж на пів таблички: інакше незрозуміло, чиє це імʼя.
function pushAside(rect: Rect, { width, height, walls }: LabelFrame, gap = 0): Rect | null {
  if (rect.top < 0 || rect.bottom > height) return null;
  if (rect.left >= 0 && rect.right <= width && !walls.length) return rect;
  const blocking = walls.filter((wall) => rect.top - gap < wall.bottom && rect.bottom + gap > wall.top);
  const isClear = (shift: number) => rect.left + shift >= 0 && rect.right + shift <= width && !blocking.some((wall) => rect.left + shift < wall.right && rect.right + shift > wall.left);
  const shifts = [0, -rect.left, width - rect.right, ...blocking.flatMap((wall) => [wall.left - rect.right, wall.right - rect.left])];
  const shift = shifts.filter((option) => Math.abs(option) <= (rect.right - rect.left) / 2 - gap && isClear(option)).sort((one, other) => Math.abs(one) - Math.abs(other))[0];
  return shift === undefined ? null : { ...rect, left: rect.left + shift, right: rect.right + shift };
}
