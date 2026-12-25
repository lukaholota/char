import { describe, expect, it } from "vitest";
import { listLeftReactors } from "@/rules/world3d/combat/reactors";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";

const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const foe = (x: number, y = 0, z = 0, size = "MEDIUM") => ({ key: "creature:1", at: feet(x, y, z), size });
const isLeft = (points: Vec3Mm[], target: ReturnType<typeof foe>) => listLeftReactors(points, "MEDIUM", [target]).length > 0;

describe("чия досяжність лишається позаду", () => {
  it("відхід від сусіда і пробіг повз нього", () => {
    expect(isLeft([feet(0, 0, 0), feet(20, 0, 0)], foe(-5))).toBe(true);
    expect(isLeft([feet(-20, 0, 0), feet(20, 0, 0)], foe(0, 0, 5))).toBe(true);
  });

  it("підійти, обійти впритул чи пройти далеко — без атаки", () => {
    expect(isLeft([feet(-20, 0, 0), feet(-5, 0, 0)], foe(0))).toBe(false);
    expect(isLeft([feet(-5, 0, 0), feet(-5, 0, 5), feet(0, 0, 5)], foe(0))).toBe(false);
    expect(isLeft([feet(-20, 0, 0), feet(20, 0, 0)], foe(0, 0, 15))).toBe(false);
    expect(isLeft([feet(-20, 0, 0), feet(20, 0, 0)], foe(0, 15))).toBe(false);
  });

  it("стояти на місці нікого не провокує", () => {
    expect(isLeft([feet(0, 0, 0), feet(0, 0, 0)], foe(5))).toBe(false);
  });
});
