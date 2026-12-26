import type { WallNode } from "./nodes";
import type { WallEnd } from "./wall-ends";

/// at — від середини стіни вздовж неї; scale — у скільки разів камінь ширший за модель.
export type Merlon = { at: number; scale: number };

const STEP_MM = 1500;
const END_INSET_MM = 450;
/// Тіло каменю; шапка ширша за нього на 60 мм із кожного боку — її не рахуємо.
export const MERLON_WIDTH_MM = 900;
export const MERLON_HEIGHT_MM = 970;
/// Дрібніший за пів моделі — вже не зубець, а тріска.
const SMALLEST_SCALE = 0.5;

/// Зубці стіни — одне джерело для картинки, огляду й укриття. Зубець на розі спільний: його ставить та стіна, чий камінь лежить у нижньому ряду.
export function listMerlons({ size: [length] }: Pick<WallNode, "size">, ends: readonly [WallEnd, WallEnd]): Merlon[] {
  const [left, right] = ends.map((end, index) => (index ? 1 : -1) * (length / 2 - (typeof end === "object" ? 0 : END_INSET_MM)));
  const count = Math.round((right - left) / STEP_MM);
  if (count < 1) return listLoneMerlon(length, ends);
  return Array.from({ length: count + 1 }, (_, index) => ({ index, at: left + ((right - left) * index) / count, scale: (right - left) / count / STEP_MM }))
    .filter(({ index }) => { const end = index === 0 ? ends[0] : index === count ? ends[1] : null; return !(typeof end === "object" && end?.turn === 1); })
    .map(({ at, scale }) => ({ at, scale }));
}

/// На двох місця нема: один посередині, а з рогом — на самому розі, бо сусідня стіна свого там не ставить.
function listLoneMerlon(length: number, ends: readonly [WallEnd, WallEnd]): Merlon[] {
  const [corner, second] = ends.flatMap((end, index) => (typeof end === "object" ? [{ turn: end.turn, at: ((index ? 1 : -1) * length) / 2 }] : []));
  if (second || corner?.turn === 1) return [];
  const scale = Math.min(1, ((corner ? 2 : 1) * length) / MERLON_WIDTH_MM);
  return scale < SMALLEST_SCALE ? [] : [{ at: corner?.at ?? 0, scale }];
}
