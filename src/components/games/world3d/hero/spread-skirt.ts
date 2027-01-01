import { MathUtils } from "three";
import { COSTUME_KINDS } from "./costume-material";

/// Поли довкола ніг у метрах зразка: ряди за висотою, сектори довкола осі тіла.
const RING = { low: 0.15, high: 1.14, row: 0.03, sectors: 32, axisZ: 0.02 } as const;
const ROWS = Math.ceil((RING.high - RING.low) / RING.row);
const SKIRT_ROOM = 0.014;
const WIDEST_PUSH = 0.07;

/// Клітка рухає далеку від тіла тканину слабше за тіло, тож у повного героя штани й халяви протикають поли.
export function spreadSkirt(skirt: Float32Array, under: readonly Float32Array[]) {
  const pushes = findPushes(skirt, under);
  for (let at = 0; at < skirt.length; at += 3) {
    if (skirt[at + 1] < RING.low || skirt[at + 1] > RING.high) continue;
    const radius = Math.hypot(skirt[at], skirt[at + 2] - RING.axisZ);
    const push = radius && samplePush(pushes, skirt[at], skirt[at + 1], skirt[at + 2]);
    if (!push) continue;
    skirt[at] += (skirt[at] / radius) * push;
    skirt[at + 2] += ((skirt[at + 2] - RING.axisZ) / radius) * push;
  }
}

const findRow = (y: number) => (y - RING.low) / RING.row;
const findSector = (x: number, z: number) => (Math.atan2(x, z - RING.axisZ) / (2 * Math.PI) + 0.5) * RING.sectors;
const findCell = (row: number, sector: number) => Math.max(0, Math.min(ROWS - 1, row)) * RING.sectors + ((sector + RING.sectors) % RING.sectors);

function measureRadii(spots: Float32Array, radii: Float32Array, pick: (a: number, b: number) => number) {
  for (let at = 0; at < spots.length; at += 3) {
    if (spots[at + 1] < RING.low || spots[at + 1] > RING.high) continue;
    const cell = findCell(Math.floor(findRow(spots[at + 1])), Math.floor(findSector(spots[at], spots[at + 2])));
    radii[cell] = pick(radii[cell], Math.hypot(spots[at], spots[at + 2] - RING.axisZ));
  }
}

/// Уся клітинка зсувається разом, тож шари полотна не злипаються; сусіди беруть те саме, щоб не було сходинок.
function findPushes(skirt: Float32Array, under: readonly Float32Array[]): Float32Array {
  const inner = new Float32Array(ROWS * RING.sectors).fill(Infinity);
  const outer = new Float32Array(ROWS * RING.sectors);
  measureRadii(skirt, inner, Math.min);
  for (const spots of under) measureRadii(spots, outer, Math.max);
  const lacks = outer.map((radius, cell) => (radius && inner[cell] < Infinity ? Math.min(WIDEST_PUSH, Math.max(0, radius + SKIRT_ROOM - inner[cell])) : 0));
  return lacks.map((_, cell) => {
    const [row, sector] = [Math.floor(cell / RING.sectors), cell % RING.sectors];
    let widest = 0;
    for (let up = -1; up <= 1; up += 1) for (let around = -1; around <= 1; around += 1) widest = Math.max(widest, lacks[findCell(row + up, sector + around)]);
    return widest;
  });
}

function samplePush(pushes: Float32Array, x: number, y: number, z: number): number {
  const [row, sector] = [findRow(y) - 0.5, findSector(x, z) - 0.5];
  const [low, left] = [Math.floor(row), Math.floor(sector)];
  const [up, along] = [row - low, sector - left];
  const blend = (at: number) => pushes[findCell(at, left)] * (1 - along) + pushes[findCell(at, left + 1)] * along;
  return blend(low) * (1 - up) + blend(low + 1) * up;
}

/// Смуги зразка, у метрах: пояс із пряжкою й заклепками та кольчужний поділ.
const OVERLAYS = [
  { kinds: findKinds("velvet", "braid", "satin", "leather", "brass", "gut", "steel"), from: 0.98, low: 1, high: 1.075, to: 1.095, lift: 0.019 },
  { kinds: findKinds("mail"), from: 0.5, low: 0.55, high: 0.9, to: 0.95, lift: 0.007 },
];

function findKinds(...names: (typeof COSTUME_KINDS)[number][]): ReadonlySet<number> {
  return new Set(names.map((name) => COSTUME_KINDS.indexOf(name)));
}

const STEEL = COSTUME_KINDS.indexOf("steel");
const STUD_SIZE = 0.02;

/// Великі сідниці розтягують шари по-різному, тож нижній виходить крізь верхній. Зі сталі піднімаємо лише заклепки: лати лишаються.
export function liftOverlays(spots: Float32Array, rests: ArrayLike<number>, kinds: ArrayLike<number>, studs: ReadonlySet<number>, butt: number) {
  for (let spot = 0; spot < kinds.length; spot += 1) {
    if (kinds[spot] === STEEL && !studs.has(spot)) continue;
    const [at, y] = [spot * 3, rests[spot * 3 + 1]];
    const overlay = OVERLAYS.find((band) => y > band.from && y < band.to && band.kinds.has(kinds[spot]));
    const radius = Math.hypot(spots[at], spots[at + 2] - RING.axisZ);
    if (!overlay || !radius) continue;
    /// Ззаду повний підйом поверх drapeBack виставляє лицарський пояс полицею, а без нього крізь пояс лізуть лати.
    const behind = MathUtils.smoothstep((RING.axisZ - spots[at + 2]) / radius, 0.5, 0.9);
    const lift = overlay.lift * butt * (1 - 0.5 * behind) * MathUtils.smoothstep(y, overlay.from, overlay.low) * (1 - MathUtils.smoothstep(y, overlay.high, overlay.to));
    spots[at] += (spots[at] / radius) * lift;
    spots[at + 2] += ((spots[at + 2] - RING.axisZ) / radius) * lift;
  }
}

/// Окремий дрібний шматок сталі; грані мають власні вершини, тож спершу зшиваємо їх за місцем.
export function findStuds(rests: ArrayLike<number>, kinds: ArrayLike<number>, index: ArrayLike<number>): ReadonlySet<number> {
  const roots = Int32Array.from({ length: kinds.length }, (_, spot) => spot);
  const findRoot = (spot: number) => {
    while (roots[spot] !== spot) spot = roots[spot] = roots[roots[spot]];
    return spot;
  };
  const join = (a: number, b: number) => (roots[findRoot(a)] = findRoot(b));
  const steel = Array.from(roots).filter((spot) => kinds[spot] === STEEL);
  const places = new Map<string, number>();
  for (const spot of steel) {
    const place = `${rests[spot * 3]},${rests[spot * 3 + 1]},${rests[spot * 3 + 2]}`;
    const twin = places.get(place);
    if (twin === undefined) places.set(place, spot);
    else join(spot, twin);
  }
  for (let at = 0; at < index.length; at += 3) if (kinds[index[at]] === STEEL) join(index[at + 1], index[at]), join(index[at + 2], index[at]);
  const boxes = new Map<number, number[]>();
  for (const spot of steel) {
    const box = boxes.get(findRoot(spot)) ?? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let axis = 0; axis < 3; axis += 1) [box[axis], box[axis + 3]] = [Math.min(box[axis], rests[spot * 3 + axis]), Math.max(box[axis + 3], rests[spot * 3 + axis])];
    boxes.set(findRoot(spot), box);
  }
  return new Set(steel.filter((spot) => boxes.get(findRoot(spot))!.every((side, axis, box) => axis > 2 || box[axis + 3] - side < STUD_SIZE)));
}

/// Книгу впізнаємо за сторінками: вузький шматок полотна нижче пояса. chainTop — де ланцюги тримаються пояса.
const BOOK = { pages: findKinds("linen"), parts: findKinds("gut", "brass", "leather", "linen", "gem", "steel"), cloth: findKinds("velvet", "wool", "jacquard", "dark"), below: 1, widest: 0.16, margin: 0.02, chainTop: 1.035, gap: 0.004, most: 0.09 } as const;

/// Книга на ланцюгах цупка й лягає поверх полів: відсуваємо її цілою до найдальшої тканини під нею.
export function hangBook(spots: Float32Array, rests: ArrayLike<number>, kinds: ArrayLike<number>) {
  const pages = listSpots(kinds, (spot) => BOOK.pages.has(kinds[spot]) && rests[spot * 3 + 1] < BOOK.below);
  const [low, high] = [0, 1].map((end) => [0, 1, 2].map((axis) => pages.reduce((edge, spot) => (end ? Math.max : Math.min)(edge, rests[spot * 3 + axis]), end ? -Infinity : Infinity)));
  if (!pages.length || high[0] - low[0] > BOOK.widest || high[1] - low[1] > BOOK.widest) return;
  const isNear = (spot: number, axis: number, top: number) => rests[spot * 3 + axis] > low[axis] - BOOK.margin && rests[spot * 3 + axis] < top;
  const parts = listSpots(kinds, (spot) => BOOK.parts.has(kinds[spot]) && isNear(spot, 0, high[0] + BOOK.margin) && isNear(spot, 1, BOOK.chainTop) && isNear(spot, 2, high[2] + BOOK.margin));
  const center = [0, 2].map((axis) => pages.reduce((sum, spot) => sum + spots[spot * 3 + axis], 0) / pages.length);
  const length = Math.hypot(center[0], center[1] - RING.axisZ);
  const [outX, outZ] = [center[0] / length, (center[1] - RING.axisZ) / length];
  const findOut = (spot: number) => spots[spot * 3] * outX + (spots[spot * 3 + 2] - RING.axisZ) * outZ;
  const findAcross = (spot: number) => spots[spot * 3] * outZ - (spots[spot * 3 + 2] - RING.axisZ) * outX;
  const book = parts.filter((spot) => rests[spot * 3 + 1] < high[1] + BOOK.margin);
  const [left, right] = [Math.min(...book.map(findAcross)), Math.max(...book.map(findAcross))];
  const [bottom, top] = [Math.min(...book.map((spot) => spots[spot * 3 + 1])), Math.max(...book.map((spot) => spots[spot * 3 + 1]))];
  const under = listSpots(kinds, (spot) => BOOK.cloth.has(kinds[spot]) && spots[spot * 3 + 1] > bottom && spots[spot * 3 + 1] < top && findAcross(spot) > left && findAcross(spot) < right && findOut(spot) > 0);
  const push = MathUtils.clamp(under.reduce((far, spot) => Math.max(far, findOut(spot)), 0) + BOOK.gap - Math.min(...book.map(findOut)), 0, BOOK.most);
  for (const spot of parts) {
    const share = push * MathUtils.clamp((BOOK.chainTop - rests[spot * 3 + 1]) / (BOOK.chainTop - high[1]), 0, 1);
    spots[spot * 3] += outX * share;
    spots[spot * 3 + 2] += outZ * share;
  }
}

const listSpots = (kinds: ArrayLike<number>, isWanted: (spot: number) => boolean) => Array.from({ length: kinds.length }, (_, spot) => spot).filter(isWanted);

/// thin, thick — межі товщини, яку річ мала на зразковому тілі; keep — яка частка зайвого відступу лишається.
const BACK = { row: 0.04, thin: -0.03, thick: 0.045, spare: 0.005, keep: 0.2, fade: 0.08, wide: 0.38 } as const;

/// Полиця за спиною: вище сідниць тканина лежить на тілі, нижче звисає не далі найширшого місця.
/// Товщина кожної речі береться зі зразка, тож пояси й заклепки лишаються поверх полотна.
export function drapeBack(cloth: Float32Array, rests: ArrayLike<number>, body: ArrayLike<number>, plain: ArrayLike<number>) {
  const { findDepth, waist } = measureBack(body);
  const { findDepth: findPlainDepth } = measureBack(plain);
  for (let at = 0; at < cloth.length; at += 3) {
    const thickness = MathUtils.clamp(RING.axisZ - rests[at + 2] - findPlainDepth(rests[at + 1]), BACK.thin, BACK.thick);
    const excess = RING.axisZ - cloth[at + 2] - findDepth(cloth[at + 1]) - thickness - BACK.spare;
    if (excess > 0) cloth[at + 2] += excess * (1 - BACK.keep) * (1 - MathUtils.smoothstep(cloth[at + 1], waist, waist + BACK.fade));
  }
}

/// Наскільки далеко назад тілу дозволено тканину на кожній висоті: від талії донизу лише росте.
function measureBack(body: ArrayLike<number>) {
  let height = 0;
  for (let at = 1; at < body.length; at += 3) height = Math.max(height, body[at]);
  const depths: number[] = new Array(Math.ceil(height / BACK.row) + 1).fill(0);
  for (let at = 0; at < body.length; at += 3) {
    const row = Math.floor(body[at + 1] / BACK.row);
    if (row >= 0 && Math.abs(body[at]) < BACK.wide) depths[row] = Math.max(depths[row], RING.axisZ - body[at + 2]);
  }
  const findRowAt = (share: number) => Math.floor((height * share) / BACK.row);
  const pickRow = (from: number, to: number, isBetter: (a: number, b: number) => boolean) => {
    let best = from;
    for (let row = from + 1; row <= to; row += 1) if (isBetter(depths[row], depths[best])) best = row;
    return best;
  };
  const widest = pickRow(findRowAt(0.3), findRowAt(0.6), (a, b) => a > b);
  const waist = pickRow(widest, findRowAt(0.68), (a, b) => a < b);
  const allowed = [...depths];
  for (let row = waist - 1; row >= widest; row -= 1) allowed[row] = Math.max(depths[row], allowed[row + 1]);
  allowed.fill(allowed[widest], 0, widest);
  const findDepth = (y: number) => {
    /// На схилі найдальша точка ряду лежить на його нижньому краю.
    const at = Math.max(0, Math.min(allowed.length - 2, y / BACK.row));
    const row = Math.floor(at);
    return MathUtils.lerp(allowed[row], allowed[row + 1], at - row);
  };
  return { findDepth, waist: waist * BACK.row };
}
