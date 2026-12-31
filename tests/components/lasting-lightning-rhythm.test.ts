import { describe, expect, it } from "vitest";
import { findLastStrike } from "@/components/games/lasting-effects/paint-lightning";

const listStrikeTimes = (seed: number, speed: number) => {
  const times = new Map<number, number>();
  for (let ms = 0; ms < 60_000; ms += 10) {
    const { index, age } = findLastStrike(ms, seed, speed);
    times.set(index, ms - age);
  }
  return [...times.values()];
};

describe("ритм блискавки", () => {
  it.each([1, 2, 3, 4, 5])("за швидкості %i спалахує нерівно й не частіше трьох разів на секунду", (speed) => {
    for (const seed of [1, 7, 4242]) {
      const times = listStrikeTimes(seed, speed);
      expect(times.length).toBeGreaterThan(15);
      const gaps = times.slice(1).map((time, index) => time - times[index]);
      expect(Math.min(...times.slice(3).map((time, index) => time - times[index]))).toBeGreaterThan(1000);
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(300);
    }
  });
});
