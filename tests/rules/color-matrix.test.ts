import { describe, expect, it } from "vitest";
import { buildColorMatrix } from "@/rules/color-matrix";

const paint = (matrix: number[], color: number[]) => [0, 3, 6].map((row) => color.reduce((sum, part, index) => sum + matrix[row + index] * part, 0));

describe("матриця кольору", () => {
  it("без зсуву й з повною насиченістю колір той самий", () => {
    paint(buildColorMatrix(0, 1), [0.8, 0.3, 0.1]).forEach((part, index) => expect(part).toBeCloseTo([0.8, 0.3, 0.1][index], 5));
  });

  it("на 180° рудий синішає, сірий лишається сірим", () => {
    const [red, , blue] = paint(buildColorMatrix(Math.PI, 1), [0.8, 0.4, 0.1]);
    expect(blue).toBeGreaterThan(red + 0.3);
    paint(buildColorMatrix(Math.PI, 1), [0.5, 0.5, 0.5]).forEach((part) => expect(part).toBeCloseTo(0.5, 5));
  });

  it("без насиченості лишається сама яскравість, як у CSS-фільтрі", () => {
    paint(buildColorMatrix(0, 0), [1, 0, 0]).forEach((part) => expect(part).toBeCloseTo(0.213, 5));
  });
});
