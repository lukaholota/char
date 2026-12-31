import { describe, expect, it } from "vitest";
import { buildDrawingView, parseDrawingStroke, toDrawingColumns } from "@/rules/game-drawings";
import { buildEffectGround, buildJaggedPath, createRandom, walkPolyline } from "@/rules/map-effects";

const fire = { shape: "line", color: "#f97316", width: "medium", points: [{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }], effect: "fire" };
const fog = { ...fire, shape: "rect", color: "#cbd5e1", points: [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.5 }], effect: "fog" };

describe("a lasting effect on the map", () => {
  it("is a drawing with a kind, stored in the text column of a shape", () => {
    const stroke = parseDrawingStroke(fire)!;
    expect(stroke.effect).toBe("fire");
    const columns = toDrawingColumns(stroke);
    expect(columns).toMatchObject({ text: "fire", font: null, textEffect: null });
    expect(columns).not.toHaveProperty("effect");
    expect(buildDrawingView({ ...columns, id: 1, userId: 2 })[0]).toMatchObject({ effect: "fire", label: null });
  });

  it("fills an area and leaves a plain drawing without the key", () => {
    expect(parseDrawingStroke(fog)?.isFilled).toBe(true);
    const plain = parseDrawingStroke({ ...fire, effect: null })!;
    expect(plain).not.toHaveProperty("effect");
    expect(toDrawingColumns(plain).text).toBeNull();
  });

  it("refuses unknown kinds and effects on a text", () => {
    expect(parseDrawingStroke({ ...fire, effect: "tornado" })).toBeNull();
    expect(parseDrawingStroke({ ...fire, shape: "text", points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.2 }], label: { text: "Брама", font: "plain", effect: "none" } })).toBeNull();
  });

  it("keeps a row with an unknown kind as a plain drawing", () => {
    const [view] = buildDrawingView({ ...toDrawingColumns(parseDrawingStroke(fire)!), text: "tornado", id: 1, userId: 2 });
    expect(view.effect).toBeUndefined();
  });
});

describe("where an effect puts its marks", () => {
  it("runs them along a line in a band wider than the line", () => {
    const ground = buildEffectGround(parseDrawingStroke(fire)!, 1.5, 7);
    expect(ground.isStrip).toBe(true);
    expect(ground.marks.length).toBeGreaterThan(10);
    expect(ground.marks.every((mark) => Math.abs(mark.y - 0.5 * (100 / 1.5)) <= ground.band)).toBe(true);
  });

  it("scatters them inside an area and never more than a phone can draw", () => {
    const ground = buildEffectGround(parseDrawingStroke({ ...fog, points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] })!, 1, 7);
    expect(ground.marks.length).toBeGreaterThan(30);
    expect(ground.marks.length).toBeLessThanOrEqual(100);
  });

  it("still marks an area smaller than the spacing", () => {
    const ground = buildEffectGround(parseDrawingStroke({ ...fog, points: [{ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.505 }] })!, 1, 7);
    expect(ground.marks).toHaveLength(1);
  });

  it("looks the same every time for the same drawing", () => {
    const stroke = parseDrawingStroke(fire)!;
    expect(buildEffectGround(stroke, 1, 3)).toEqual(buildEffectGround(stroke, 1, 3));
    expect(createRandom(1)()).not.toBe(createRandom(2)());
  });

  it("walks a bent line at an even step and keeps a jagged path on its ends", () => {
    const bent = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }];
    expect(walkPolyline(bent, 2).map(({ x, y }) => [x, y])).toEqual([[0, 0], [2, 0], [4, 0], [5, 1], [5, 3], [5, 5]]);
    const path = buildJaggedPath(bent, 2, 1, 4);
    expect(path.startsWith("M0.00 0.00L")).toBe(true);
    expect(path.endsWith("L5.00 5.00")).toBe(true);
    expect(walkPolyline([], 2)).toEqual([]);
  });
});
