import type { WearPack } from "./tailored-parts";

export type CoverFacts = { low: number[]; counts: number[]; step: number };
type IsCovered = (x: number, y: number, z: number) => boolean;

/// Чи лежить точка зразкового тіла під котроюсь із цих речей. Комірки пише scripts/world3d/figures/heroes/cover.py.
export function readCover(packs: readonly WearPack[]): IsCovered | null {
  const covers = packs.flatMap(({ cover, read }) => (cover ? [{ ...cover, bits: read("cover") }] : []));
  if (!covers.length) return null;
  return (...spot) => covers.some(({ low, counts, step, bits }) => {
    const cell = spot.map((value, axis) => Math.floor((value - low[axis]) / step));
    if (cell.some((value, axis) => value < 0 || value >= counts[axis])) return false;
    const at = (cell[0] * counts[1] + cell[1]) * counts[2] + cell[2];
    return Boolean((bits[at >> 3] >> (at & 7)) & 1);
  });
}

/// Прибирає трикутники, що сховані повністю: край прикритого лишається під річчю.
export function dropCovered(index: ArrayLike<number>, covered: ArrayLike<number>): number[] {
  const kept: number[] = [];
  for (let at = 0; at < index.length; at += 3) if (!(covered[index[at]] && covered[index[at + 1]] && covered[index[at + 2]])) kept.push(index[at], index[at + 1], index[at + 2]);
  return kept;
}

export function markCovered(rests: ArrayLike<number>, step: number, isCovered: IsCovered, size = 1, move: readonly number[] = [0, 0, 0]): Uint8Array {
  const place = (at: number) => rests[at] * step * size + move[at % 3];
  return Uint8Array.from({ length: rests.length / 3 }, (_, spot) => Number(isCovered(place(spot * 3), place(spot * 3 + 1), place(spot * 3 + 2))));
}
