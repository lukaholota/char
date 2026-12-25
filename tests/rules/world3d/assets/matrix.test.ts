import { describe, expect, it } from "vitest";
import { composeMatrix, findTurnBetween, invertMatrix, movePoint, turnVector, type Vector } from "@/rules/world3d/assets/matrix";

const near = (one: readonly number[], other: readonly number[]) => one.forEach((value, axis) => expect(value).toBeCloseTo(other[axis], 9));

describe("поворот від напрямку до напрямку", () => {
  /// Кістка, що дивиться рівно назад: осі повороту немає з чого взяти, а поворот має лишитися поворотом.
  it.each<[from: Vector, to: Vector]>([[[1, 0, 0], [-1, 0, 0]], [[0, 1, 0], [0, -1, 0]], [[0, 0, 2], [0, 0, -5]], [[0, 1, 0], [1, 0, 0]], [[0, 3, 0], [0, 1, 0]]])("%j → %j", (from, to) => {
    const turn = findTurnBetween(from, to);
    const length = Math.hypot(...to);
    near(turnVector(turn, from).map((value) => value / Math.hypot(...from)), to.map((value) => value / length));
    expect(Math.hypot(...turn)).toBeCloseTo(1, 9);
  });
});

it("обернена матриця повертає точку на місце, і в дзеркально відбитої теж, а сплющена не має оберненої", () => {
  for (const scale of [[2, 3, 0.5], [-2, 3, 0.5]] as Vector[]) {
    const matrix = composeMatrix([4, -2, 7], findTurnBetween([1, 0, 0], [0, 1, 1]), scale);
    near(movePoint(invertMatrix(matrix)!, movePoint(matrix, [1, 2, 3])), [1, 2, 3]);
  }
  expect(invertMatrix(composeMatrix([0, 0, 0], [0, 0, 0, 1], [1, 0, 1]))).toBeNull();
});
