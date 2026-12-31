import { describe, expect, it } from "vitest";
import { listSignStrokes, SIGN_FORMS } from "@/rules/world3d/spells/sign-forms";

describe("signs drawn on the ground", () => {
  it.each(SIGN_FORMS)("%s stays inside its circle and has no empty strokes", (form) => {
    const strokes = listSignStrokes(form);
    expect(strokes.length).toBeGreaterThan(1);
    strokes.forEach(({ points, width }) => {
      expect(points.length).toBeGreaterThan(1);
      expect(width).toBeGreaterThan(0);
      points.forEach(([x, z]) => expect(Math.hypot(x, z)).toBeLessThanOrEqual(1));
    });
  });

  it("closes the travel circle with its middle ring", () => {
    const last = listSignStrokes("circle").at(-1)!.points;
    expect(Math.hypot(last[0][0] - last.at(-1)![0], last[0][1] - last.at(-1)![1])).toBeLessThan(1e-9);
  });
});
