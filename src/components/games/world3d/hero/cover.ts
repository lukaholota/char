import type { WearPack } from "./tailored-parts";

export type CoverFacts = { low: number[]; counts: number[]; step: number };
type IsCovered = (x: number, y: number, z: number) => boolean;

/// Чи лежить точка зразкового тіла під котроюсь із цих речей. Комірки пише scripts/world3d/figures/heroes/cover.py.
export function readCover(packs: readonly WearPack[]): IsCovered | null {
  const covers = packs.flatMap(({ cover, read }) => (cover ? [{ ...cover, bits: read("cover") }] : []));
  if (!covers.length) return null;
  return (x, y, z) => {
    for (const { low, counts, step, bits } of covers) {
      const i = Math.floor((x - low[0]!) / step), j = Math.floor((y - low[1]!) / step), k = Math.floor((z - low[2]!) / step);
      if (i < 0 || j < 0 || k < 0 || i >= counts[0]! || j >= counts[1]! || k >= counts[2]!) continue;
      const at = (i * counts[1]! + j) * counts[2]! + k;
      if ((bits[at >> 3]! >> (at & 7)) & 1) return true;
    }
    return false;
  };
}

/// Прибирає трикутники, що сховані повністю: край прикритого лишається під річчю.
export function dropCovered(index: ArrayLike<number>, covered: ArrayLike<number>): number[] {
  const kept: number[] = [];
  for (let at = 0; at < index.length; at += 3) if (!(covered[index[at]] && covered[index[at + 1]] && covered[index[at + 2]])) kept.push(index[at], index[at + 1], index[at + 2]);
  return kept;
}

export function markCovered(rests: ArrayLike<number>, step: number, isCovered: IsCovered, size = 1, move: readonly number[] = [0, 0, 0]): Uint8Array {
  const covered = new Uint8Array(rests.length / 3);
  const [scale, x, y, z] = [step * size, move[0]!, move[1]!, move[2]!];
  for (let spot = 0; spot < covered.length; spot += 1) covered[spot] = Number(isCovered(rests[spot * 3]! * scale + x, rests[spot * 3 + 1]! * scale + y, rests[spot * 3 + 2]! * scale + z));
  return covered;
}
