import { expect, it } from "vitest";
import { dropCovered, markCovered, readCover } from "@/components/games/world3d/hero/cover";
import type { WearPack } from "@/components/games/world3d/hero/tailored-parts";

/// Дві комірки по метру вздовж x; прикрита лише друга.
const buildCape = (bits: number) => ({ cover: { low: [0, 0, 0], counts: [2, 1, 1], step: 1 }, read: () => Uint8Array.of(bits) }) as unknown as WearPack;
const plain = { read: () => new Uint8Array() } as unknown as WearPack;

it("без речей із прикриттям тіло лишається цілим", () => {
  expect(readCover([plain])).toBeNull();
});

it("ховає лише трикутники, усі точки яких під річчю", () => {
  const isCovered = readCover([plain, buildCape(0b10)])!;
  const rests = [1.2, 0.5, 0.5, 1.5, 0.5, 0.5, 1.8, 0.5, 0.5, 0.5, 0.5, 0.5, 5, 0.5, 0.5];
  const covered = markCovered(rests, 1, isCovered);
  expect([...covered]).toEqual([1, 1, 1, 0, 0]);
  expect(dropCovered([0, 1, 2, 1, 2, 3, 2, 3, 4], covered)).toEqual([1, 2, 3, 2, 3, 4]);
});
