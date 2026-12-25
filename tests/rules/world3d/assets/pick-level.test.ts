import { describe, expect, it } from "vitest";
import { pickLevel } from "@/rules/world3d/assets/pick-level";

describe("рівень моделі за відстанню", () => {
  it("зблизька повний, далі простіший", () => {
    expect([2, 10, 40].map((distance) => pickLevel(distance, 1, null, false))).toEqual([0, 1, 2]);
  });
  it("велика модель лишається докладною далі за малу, а дрібна не менша за пів метра", () => {
    expect(pickLevel(20, 8, null, false)).toBe(0);
    expect(pickLevel(20, 1, null, false)).toBe(2);
    expect(pickLevel(1.9, 0.05, null, false)).toBe(0);
  });
  it("на межі не миготить: рівень міняється лише за запасом", () => {
    expect(pickLevel(4.2, 1, 0, false)).toBe(0);
    expect(pickLevel(3.8, 1, 1, false)).toBe(1);
    expect(pickLevel(4.7, 1, 0, false)).toBe(1);
    expect(pickLevel(3.4, 1, 1, false)).toBe(0);
    expect(pickLevel(3.8, 1, 2, false)).toBe(0);
  });
  it("у легкій якості найвищий рівень — перший", () => {
    expect([1, 6, 40].map((distance) => pickLevel(distance, 1, null, true))).toEqual([1, 1, 2]);
  });
});
