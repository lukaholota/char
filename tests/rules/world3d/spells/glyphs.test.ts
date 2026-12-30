import { describe, expect, it } from "vitest";
import { drawGlyph, GLYPH_NAMES, isGlyphName, type GlyphMotion, type Line } from "@/rules/world3d/spells/glyphs";
import { figure } from "@/rules/world3d/spells/presentation-parts";

const MOTIONS: GlyphMotion[] = ["rise", "drop", "turn", "swing", "close", "shatter"];
const MOMENTS = [0, 0.2, 0.45, 1.2, 1.6, 4];
const SETTLED = 1.2;
const QUARTER_TURN = Math.PI / 2;

const listCoordinates = (lines: Line[]) => lines.flatMap(({ points }) => points.flat());
const sampleCurves = (lines: Line[]) => lines.flatMap(({ points: [a, b, c, d] }) => Array.from({ length: 21 }, (_, step) => {
  const [u, v] = [step / 20, 1 - step / 20];
  return [0, 1].map((axis) => a[axis] * v ** 3 + 3 * b[axis] * v * v * u + 3 * c[axis] * v * u * u + d[axis] * u ** 3);
}).flat());

describe("знаки зі штрихів світла", () => {
  it.each(GLYPH_NAMES)("%s: 1–14 штрихів у межах постаті за кожного руху", (name) => {
    for (const motion of MOTIONS) {
      for (const seconds of MOMENTS) {
        for (const lean of [0, 0.7, QUARTER_TURN]) {
          const lines = drawGlyph(name, motion, seconds, lean);
          expect(lines.length).toBeGreaterThan(0);
          expect(lines.length).toBeLessThanOrEqual(14);
          expect(lines.every(({ width }) => width > 0)).toBe(true);
          expect(listCoordinates(lines).every((value) => Number.isFinite(value) && Math.abs(value) < 4.5), `${motion} ${seconds}`).toBe(true);
        }
      }
    }
    expect(Math.max(...sampleCurves(drawGlyph(name, "rise", SETTLED)).map(Math.abs))).toBeLessThanOrEqual(1.3);
  });

  it("кожен рух виглядає по-своєму", () => {
    const films = MOTIONS.map((motion) => JSON.stringify(MOMENTS.map((seconds) => drawGlyph("scales", motion, seconds))));
    expect(new Set(films).size).toBe(MOTIONS.length);
  });

  it("підйом, падіння й змикання кінчаються тією самою позою", () => {
    const still = listCoordinates(drawGlyph("key", "rise", 3));
    for (const motion of ["drop", "close"] as const) {
      listCoordinates(drawGlyph("key", motion, 3)).forEach((value, index) => expect(value).toBeCloseTo(still[index], 2));
    }
  });

  it("горілиць знак лежить на підлозі, а падає й обертається вже по-своєму", () => {
    const heights = (motion: GlyphMotion, seconds: number) => drawGlyph("shield", motion, seconds, QUARTER_TURN).flatMap(({ points }) => points.map(([, up]) => up));
    expect(heights("turn", 1).every((up) => Math.abs(up) < 1e-9)).toBe(true);
    expect(Math.min(...heights("drop", 0))).toBeCloseTo(1.7);
  });

  it("відрізняє знак від інших постатей і передає рух та місце в крок", () => {
    expect([isGlyphName("scales"), isGlyphName("cage"), isGlyphName("toString")]).toEqual([true, false, false]);
    expect(figure("scales", "targets", 1.1, 2200, { motion: "drop", stands: "chest" })).toMatchObject({ form: "scales", motion: "drop", stands: "chest", size: 1.1, lasts: 2200 });
  });
});
