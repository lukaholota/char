import { describe, expect, it } from "vitest";
import { bendArc, countArcs, findLastStrike } from "@/components/games/lasting-effects/paint-lightning";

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

describe("зламаний розряд", () => {
  it("на лінії з поворотом кінці стоять на місці, а середина щомиті інша", () => {
    const route = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }];
    const arc = bendArc({ route, band: 3, seed: 4, ms: 0, speed: 3, strike: 1, swing: 0.62 });
    expect(arc.length).toBeGreaterThan(10);
    expect(arc[0]).toEqual(route[0]);
    expect(arc.at(-1)!.x).toBeCloseTo(5);
    expect(arc.at(-1)!.y).toBeCloseTo(5);
    expect(arc).not.toEqual(bendArc({ route, band: 3, seed: 4, ms: 400, speed: 3, strike: 1, swing: 0.62 }));
  });
});

describe("буря над площею", () => {
  it("за найбільшої сили не засипає підлогу розрядами", () => {
    for (const power of [1, 2, 3, 4, 5]) for (const marks of [1, 16, 64, 400]) {
      expect(countArcs(marks, power, 1)).toBeGreaterThanOrEqual(2);
      expect(countArcs(marks, power, 1)).toBeLessThanOrEqual(5);
    }
  });
});
