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

describe("вогонь однією масою", () => {
  it("у площі, що горить, ніколи немає дірок", () => {
    const field = lightField();
    const alphaAt = (pixels: Uint32Array, x: number, y: number) => pixels[Math.floor(((y - field.top) / field.height) * field.rows) * field.columns + Math.floor(((x - field.left) / field.width) * field.columns)] >>> 24;
    for (const ms of [0, 700, 1900, 60_000]) {
      const pixels = burn(field, ms);
      for (let step = 0; step < 40; step += 1) {
        const [angle, reach] = [step * 2.4, (step / 40) * 4];
        expect(alphaAt(pixels, 50 + Math.cos(angle) * reach, 50 + Math.sin(angle) * reach)).toBeGreaterThan(120);
      }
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
