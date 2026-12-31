import { describe, expect, it } from "vitest";
import type { SceneDrawingView } from "@/rules/game-drawings";
import type { LastingEffect } from "@/rules/lasting-effects";
import { prepareEffect } from "@/components/games/lasting-effects/effect-look";
import { buildFireField, burnFireField } from "@/components/games/lasting-effects/fire-field";
import { splitRoute } from "@/components/games/lasting-effects/paint-lightning";

const circle = { id: 7, shape: "circle", isFilled: true, fillOpacity: 1, color: "orange", width: "bold", points: [{ x: 0.5, y: 0.5 }, { x: 0.56, y: 0.5 }], label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1 } as unknown as SceneDrawingView;
const lightField = (effect: Partial<LastingEffect> = {}, mostTexels = 60_000) => buildFireField(prepareEffect(circle, { kind: "fire", power: 3, speed: 3, heading: null, ...effect }, 1), mostTexels);
const burn = (field: ReturnType<typeof lightField>, ms: number) => {
  const pixels = new Uint32Array(field.columns * field.rows);
  burnFireField(field, ms, pixels);
  return pixels;
};

describe("площа, що горить", () => {
  it("має світлі серцевини, темні кінчики й прогалини, крізь які видно мапу", () => {
    for (const power of [1, 3, 5]) {
      const field = lightField({ power });
      const mostlyBurning = Math.min(...field.threshold) + 100;
      const frames = Array.from({ length: 5 }, (_, step) => burn(field, step * 1900));
      const inside = frames.flatMap((pixels) => [...pixels].filter((_, index) => field.threshold[index] < mostlyBurning));
      const openShare = inside.filter((pixel) => pixel >>> 24 < 90).length / inside.length;
      expect(openShare).toBeGreaterThan(0.12);
      expect(openShare).toBeLessThan(0.45);
      const greens = inside.filter((pixel) => pixel >>> 24 > 200).map((pixel) => (pixel >>> 8) & 255);
      expect(greens.filter((green) => green > 200).length / greens.length).toBeGreaterThan(0.05);
      expect(greens.filter((green) => green < 90).length / greens.length).toBeGreaterThan(0.15);
    }
  });

  it("рухається й ніколи не впирається в край свого полотна", () => {
    for (const heading of [null, 0, 135]) {
      const field = lightField({ power: 5, heading });
      expect(burn(field, 1000)).not.toEqual(burn(field, 1100));
      const pixels = burn(field, 1000);
      const isOnEdge = (index: number) => index < field.columns || index >= pixels.length - field.columns || index % field.columns === 0 || (index + 1) % field.columns === 0;
      expect(pixels.some((pixel, index) => pixel && isOnEdge(index))).toBe(false);
    }
  });

  it("не виходить за виділену памʼять", () => {
    const { columns, rows } = lightField({ power: 5 }, 10_000);
    expect(columns * rows).toBeLessThan(10_400);
  });
});

describe("розряд уздовж контуру", () => {
  const [a, b, c, d] = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }];

  it("замкнений контур стає двома дугами зі спільними кінцями", () => {
    expect(splitRoute([a, b, c, d, a])).toEqual([[a, b, c], [c, d, a]]);
  });

  it("незамкнена лінія лишається однією дугою", () => {
    expect(splitRoute([a, b, c, d])).toEqual([[a, b, c, d]]);
  });
});
