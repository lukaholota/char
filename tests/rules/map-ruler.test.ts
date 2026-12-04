import { describe, expect, it } from "vitest";
import { formatGridDistance, parseSceneGrid, type MapFrame } from "@/rules/game-grid";
import { MAX_RULER_POINTS, measureRulerCells, parseMapRuler } from "@/rules/map-ruler";

const grid = { columns: 20, offsetX: 0, offsetY: 0, isVisible: true, opacity: 0.35 };
const frame: MapFrame = { aspect: 2, grid };
const path = [{ x: 0.025, y: 0.05 }, { x: 0.175, y: 0.05 }, { x: 0.375, y: 0.35 }];

describe("лінійка мапи", () => {
  it("рахує шлях від початку до кожного вузла: по прямій або клітинками", () => {
    const [first, total] = measureRulerCells({ points: path, isSnapped: false }, frame);
    expect(first).toBeCloseTo(3);
    expect(total).toBeCloseTo(8);
    expect(measureRulerCells({ points: path, isSnapped: true }, frame)).toEqual([3, 7]);
  });

  it("приймає лише ламану з точок на мапі й не довшу за межу", () => {
    expect(parseMapRuler({ points: path, isSnapped: true })).toEqual({ points: path, isSnapped: true });
    expect(parseMapRuler({ points: path })?.isSnapped).toBe(false);
    for (const points of [undefined, [path[0]], [path[0], { x: "1" }], Array(MAX_RULER_POINTS + 1).fill(path[0])]) expect(parseMapRuler({ points })).toBeNull();
    expect(parseMapRuler(null)).toBeNull();
  });
});

describe("масштаб клітинки", () => {
  it("зберігає власний масштаб, а звичайні 5 футів і сміття — ні", () => {
    expect(parseSceneGrid({ ...grid, scale: { distance: 3.5, unit: "km" } })?.scale).toEqual({ distance: 3.5, unit: "km" });
    for (const scale of [undefined, null, { distance: 5, unit: "ft" }, { distance: 0, unit: "km" }, { distance: 2, unit: "toString" }, { distance: 1e9, unit: "m" }]) expect(parseSceneGrid({ ...grid, scale })).not.toHaveProperty("scale");
  });

  it("пише відстань у вибраних одиницях", () => {
    expect(formatGridDistance(3, grid)).toBe("15 фт");
    expect(formatGridDistance(1.5, { ...grid, scale: { distance: 3.5, unit: "km" } })).toBe("5,3 км");
  });
});
