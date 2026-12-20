import { describe, expect, it } from "vitest";
import { buildDrawingView, buildDrawingViews, buildTextPoints, canEditDrawing, DRAWING_LIMITS, findDrawingBounds, findDrawingCentre, findDrawingHex, findDrawingPointGap, findEditableDrawingAt, findShapeOutline, findTextFontSize, findDrawingSize, moveDrawingPoints, parseDrawingEdits, parseDrawingStroke, parseDrawingStrokes, resizeDrawing, stretchDrawing, toDrawingColumns, turnDrawingWithGroup, type SceneDrawingView } from "@/rules/game-drawings";

const line = { color: "red", width: "thin", points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }] };

describe("parseDrawingStroke", () => {
  it("keeps a valid line with rounded points", () => {
    expect(parseDrawingStroke({ ...line, points: [{ x: 0.123456, y: 0.2 }] })).toEqual({ shape: "line", isFilled: false, fillOpacity: 1, color: "red", width: "thin", points: [{ x: 0.1235, y: 0.2 }], label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1 });
  });

  it("keeps a GM note hidden, a stretch only where it means something, and a point in the black field", () => {
    expect(parseDrawingStroke({ ...line, isHidden: true, points: [{ x: 1.3, y: -0.2 }] })).toMatchObject({ isHidden: true, points: [{ x: 1.3, y: -0.2 }] });
    expect(parseDrawingStroke({ ...line, points: [{ x: 2, y: -1 }] })?.points).toEqual([{ x: 1.5, y: -0.5 }]);
    expect(parseDrawingStroke({ ...line, widthScale: 3 })?.widthScale).toBe(1);
    expect(parseDrawingStroke({ ...line, shape: "circle", widthScale: 2.555, points: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }] })?.widthScale).toBe(2.56);
    expect(parseDrawingStroke({ ...line, isHidden: "yes" })).toBeNull();
  });

  it("keeps a filled shape and never fills a line", () => {
    expect(parseDrawingStroke({ ...line, shape: "rect", isFilled: true, color: "pink", points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.3 }] })).toMatchObject({ shape: "rect", isFilled: true, color: "pink" });
    expect(parseDrawingStroke({ ...line, isFilled: true })).toMatchObject({ shape: "line", isFilled: false });
  });

  it("keeps a spectrum colour in lower case and a see-through fill", () => {
    expect(parseDrawingStroke({ ...line, shape: "rect", isFilled: true, fillOpacity: 0.4, color: "#A1B2C3", points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.3 }] })).toMatchObject({ color: "#a1b2c3", fillOpacity: 0.4, isFilled: true });
    expect(findDrawingHex("#a1b2c3")).toBe("#a1b2c3");
    expect(findDrawingHex("sky")).toBe("#38bdf8");
  });

  it("keeps text with its label and never fills it", () => {
    const text = { ...line, shape: "text", isFilled: true, points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.14 }], label: { text: "  Тут\r\nдракон ", font: "ornate", effect: "glow" } };
    expect(parseDrawingStroke(text)).toMatchObject({ shape: "text", isFilled: false, label: { text: "Тут\nдракон", font: "ornate", effect: "glow" } });
  });

  it.each([
    ["text without a label", { ...line, shape: "text", points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.14 }] }],
    ["a label on a line", { ...line, label: { text: "А", font: "plain", effect: "none" } }],
    ["text upside down", { ...line, shape: "text", points: [{ x: 0.1, y: 0.14 }, { x: 0.1, y: 0.1 }], label: { text: "А", font: "plain", effect: "none" } }],
    ["blank text", { ...line, shape: "text", points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.14 }], label: { text: "  ", font: "plain", effect: "none" } }],
    ["too long text", { ...line, shape: "text", points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.14 }], label: { text: "а".repeat(DRAWING_LIMITS.textLength + 1), font: "plain", effect: "none" } }],
    ["too many text lines", { ...line, shape: "text", points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.14 }], label: { text: "а\n".repeat(DRAWING_LIMITS.textLines) + "а", font: "plain", effect: "none" } }],
    ["an unknown font", { ...line, shape: "text", points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.14 }], label: { text: "А", font: "comic", effect: "none" } }],
    ["a fill too faint", { ...line, shape: "rect", isFilled: true, fillOpacity: 0.05, points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.3 }] }],
    ["a short hex colour", { ...line, color: "#fff" }],
  ])("rejects %s", (_name, raw) => {
    expect(parseDrawingStroke(raw)).toBeNull();
  });

  it.each([
    ["a rectangle with one point", { ...line, shape: "rect", points: [{ x: 0.1, y: 0.1 }] }],
    ["a flat rectangle", { ...line, shape: "rect", points: [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.1 }] }],
    ["a circle with no radius", { ...line, shape: "circle", points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.1 }] }],
    ["a polygon with two corners", { ...line, shape: "polygon" }],
    ["a polygon with too many corners", { ...line, shape: "polygon", points: Array.from({ length: DRAWING_LIMITS.polygonPoints + 1 }, (_, index) => ({ x: index / 100, y: (index % 2) / 10 })) }],
    ["an unknown shape", { ...line, shape: "star" }],
    ["a fill that is not a flag", { ...line, shape: "rect", isFilled: "yes" }],
  ])("rejects %s", (_name, raw) => {
    expect(parseDrawingStroke(raw)).toBeNull();
  });

  it.each([
    ["null", null],
    ["an unknown colour", { ...line, color: "gold" }],
    ["an unknown width", { ...line, width: "huge" }],
    ["an inherited width name", { ...line, width: "toString" }],
    ["no points", { ...line, points: [] }],
  ])("rejects %s", (_name, raw) => {
    expect(parseDrawingStroke(raw)).toBeNull();
  });
});

describe("parseDrawingStrokes", () => {
  it("keeps a list of valid lines", () => {
    expect(parseDrawingStrokes([line, { ...line, color: "white", width: "bold" }])).toHaveLength(2);
  });

  it("keeps black and every width", () => {
    expect(parseDrawingStrokes(["fine", "thin", "medium", "bold", "heavy"].map((width) => ({ ...line, color: "black", width })))).toHaveLength(5);
  });

  it.each([
    ["not a list", line],
    ["an empty list", []],
    ["a list with a broken line", [line, { ...line, color: "gold" }]],
    ["too many lines", Array.from({ length: DRAWING_LIMITS.perSave + 1 }, () => line)],
  ])("rejects %s", (_name, raw) => {
    expect(parseDrawingStrokes(raw)).toBeNull();
  });
});

describe("buildDrawingView", () => {
  const noText = { text: null, font: null, textEffect: null, rotation: 90, sortOrder: -2, isHidden: false, widthScale: 1 };
  it("reads stored point pairs", () => {
    expect(buildDrawingView({ ...noText, id: 4, userId: 9, shape: "circle", isFilled: true, fillOpacity: 0.35, color: "sky", width: "bold", points: [[0.2, 0.3], [0.4, 0.5]] })).toEqual([
      { id: 4, userId: 9, shape: "circle", isFilled: true, fillOpacity: 0.35, color: "sky", width: "bold", points: [{ x: 0.2, y: 0.3 }, { x: 0.4, y: 0.5 }], label: null, rotation: 90, sortOrder: -2, isHidden: false, widthScale: 1 },
    ]);
  });

  it("gives players neither GM notes nor drawings that lie wholly in the black field", () => {
    const row = { ...noText, userId: 9, shape: "line", isFilled: false, fillOpacity: 1, color: "sky", width: "bold" };
    const rows = [{ ...row, id: 1, points: [[0.2, 0.3], [0.4, 0.5]] }, { ...row, id: 2, isHidden: true, points: [[0.2, 0.3], [0.4, 0.5]] }, { ...row, id: 3, points: [[1.2, 0.3], [1.4, 0.5]] }, { ...row, id: 4, points: [[0.9, 0.3], [1.4, 0.5]] }];
    expect(buildDrawingViews(rows, false).map((drawing) => drawing.id)).toEqual([1, 4]);
    expect(buildDrawingViews(rows, true).map((drawing) => drawing.id)).toEqual([1, 2, 3, 4]);
  });

  it("reads text back from its columns", () => {
    const stroke = parseDrawingStroke({ ...line, shape: "text", points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.14 }], label: { text: "Брама", font: "hand", effect: "shadow" } })!;
    const columns = toDrawingColumns(stroke);
    expect(columns).toMatchObject({ text: "Брама", font: "hand", textEffect: "shadow", points: [[0.1, 0.1], [0.1, 0.14]] });
    expect(buildDrawingView({ ...columns, id: 1, userId: 2 })).toEqual([{ ...stroke, id: 1, userId: 2 }]);
    expect(columns).toMatchObject({ isHidden: false, widthScale: 1 });
  });

  it("drops a row the rules no longer accept", () => {
    const row = { ...noText, id: 4, userId: 9, shape: "line", isFilled: false, fillOpacity: 1, color: "sky", width: "bold" };
    expect(buildDrawingView({ ...row, color: "gold", points: [[0.2, 0.3]] })).toEqual([]);
    expect(buildDrawingView({ ...row, points: "broken" })).toEqual([]);
    expect(buildDrawingView({ ...row, shape: "rect", points: [[0.2, 0.3]] })).toEqual([]);
  });
});

describe("parseDrawingEdits", () => {
  const stroke = parseDrawingStroke(line)!;

  it("keeps edits with their ids", () => {
    expect(parseDrawingEdits([{ id: 4, stroke }, { id: 5, stroke: { ...stroke, rotation: 45 } }])).toEqual([{ id: 4, stroke }, { id: 5, stroke: { ...stroke, rotation: 45 } }]);
  });

  it.each([
    ["not a list", { id: 4, stroke }],
    ["an empty list", []],
    ["an empty entry", [null]],
    ["a missing id", [{ stroke }]],
    ["the same drawing twice", [{ id: 4, stroke }, { id: 4, stroke }]],
    ["a full turn", [{ id: 4, stroke: { ...stroke, rotation: 360 } }]],
    ["a broken layer", [{ id: 4, stroke: { ...stroke, sortOrder: 0.5 } }]],
  ])("rejects %s", (_name, raw) => {
    expect(parseDrawingEdits(raw)).toBeNull();
  });
});

describe("findShapeOutline", () => {
  it("closes a rectangle and a polygon and keeps a line as drawn", () => {
    const [a, b, c] = [{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.3 }, { x: 0.2, y: 0.6 }];
    expect(findShapeOutline({ shape: "rect", points: [a, b] }, 1)).toEqual([a, { x: 0.5, y: 0.1 }, b, { x: 0.1, y: 0.3 }, a]);
    expect(findShapeOutline({ shape: "polygon", points: [a, b, c] }, 1)).toEqual([a, b, c, a]);
    expect(findShapeOutline({ shape: "line", points: [a, b] }, 1)).toEqual([a, b]);
  });

  it("keeps a circle round on a wide map", () => {
    const aspect = 2;
    const outline = findShapeOutline({ shape: "circle", points: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }] }, aspect);
    expect(outline[0].x).toBeCloseTo(0.6);
    expect(Math.max(...outline.map((point) => point.y)) - 0.5).toBeCloseTo(0.2);
  });
});

describe("findDrawingPointGap", () => {
  it("keeps the point step between the thin and the bold width", () => {
    expect(findDrawingPointGap("fine")).toBe(0.004);
    expect(findDrawingPointGap("medium")).toBe(0.007);
    expect(findDrawingPointGap("heavy")).toBe(0.011);
  });
});

describe("moving and resizing", () => {
  const square: SceneDrawingView = { id: 1, userId: 7, shape: "rect", isFilled: true, fillOpacity: 1, color: "#ef4444", width: "thin", points: [{ x: 0.2, y: 0.2 }, { x: 0.4, y: 0.4 }], label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1 };
  const sign: SceneDrawingView = { ...square, id: 2, shape: "text", isFilled: false, points: buildTextPoints({ x: 0.5, y: 0.5 }, 40, 1), label: { text: "Тут\nдракон", font: "plain", effect: "outline" } };

  it("picks the top drawing the user may change", () => {
    const other = { ...square, id: 3, userId: 8 };
    expect(findEditableDrawingAt({ x: 0.3, y: 0.3 }, [square, other], 1, 7, false)?.id).toBe(1);
    expect(findEditableDrawingAt({ x: 0.3, y: 0.3 }, [square, other], 1, 7, true)?.id).toBe(3);
    expect(findEditableDrawingAt({ x: 0.52, y: 0.52 }, [square, sign], 1, 7, false)?.id).toBe(2);
    expect(findEditableDrawingAt({ x: 0.9, y: 0.9 }, [square, sign], 1, 7, false)).toBeNull();
  });

  it("frames text by its letters and lines", () => {
    expect(findTextFontSize(sign.points, 1)).toBeCloseTo(4);
    const bounds = findDrawingBounds(sign, 1);
    expect(bounds.from).toEqual({ x: 0.5, y: 0.5 });
    expect(bounds.to.x).toBeCloseTo(0.5 + 6 * 0.6 * 0.04);
    expect(bounds.to.y).toBeCloseTo(0.5 + 2 * 1.2 * 0.04);
  });

  it("moves a shape but stops it at the map edge", () => {
    expect(moveDrawingPoints(square.points, { x: 0.3, y: 0.3 }, { x: 0.4, y: 0.35 })).toEqual([{ x: 0.3, y: 0.25 }, { x: 0.5, y: 0.45 }]);
    expect(moveDrawingPoints(square.points, { x: 0.3, y: 0.3 }, { x: 1.5, y: -1 })).toEqual([{ x: 0.8, y: 0 }, { x: 1, y: 0.2 }]);
  });

  it("picks an outline only by its edge and a turned shape where it is seen", () => {
    const outline = { ...square, isFilled: false };
    expect(findEditableDrawingAt({ x: 0.3, y: 0.3 }, [outline], 1, 7, false)).toBeNull();
    expect(findEditableDrawingAt({ x: 0.4, y: 0.3 }, [outline], 1, 7, false)?.id).toBe(1);
    const plank = { ...square, points: [{ x: 0.2, y: 0.5 }, { x: 0.8, y: 0.54 }] };
    expect(findEditableDrawingAt({ x: 0.5, y: 0.75 }, [plank], 1, 7, false)).toBeNull();
    expect(findEditableDrawingAt({ x: 0.5, y: 0.75 }, [{ ...plank, rotation: 90 }], 1, 7, false)?.id).toBe(1);
  });

  it("lets a player change only their own drawings and the GM any", () => {
    expect([canEditDrawing(square, 7, false), canEditDrawing(square, 8, false), canEditDrawing(square, 8, true)]).toEqual([true, false, true]);
  });

  it("scales a shape and text around the middle and refuses a dot or one bigger than the map", () => {
    expect(findDrawingSize(square, 1)).toBe(200);
    expect(resizeDrawing(square, 400, 1)?.points).toEqual([{ x: 0.1, y: 0.1 }, { x: 0.5, y: 0.5 }]);
    expect(findDrawingSize(resizeDrawing(sign, 70, 1)!, 1)).toBe(70);
    expect(resizeDrawing(square, 1001, 1)).toBeNull();
    expect(resizeDrawing({ ...square, shape: "line", points: [{ x: 0.2, y: 0.2 }] }, 100, 1)).toBeNull();
  });

  it("places text inside the map near the bottom edge, or in the black field for the GM", () => {
    expect(buildTextPoints({ x: 0.3, y: 0.99 }, 70, 1)).toEqual([{ x: 0.3, y: 0.93 }, { x: 0.3, y: 1 }]);
    expect(buildTextPoints({ x: 1.2, y: 0.99 }, 70, 1, 0.5)).toEqual([{ x: 1.2, y: 0.99 }, { x: 1.2, y: 1.06 }]);
  });

  it("moves a shape into the black field only within reach", () => {
    expect(moveDrawingPoints(square.points, { x: 0.3, y: 0.3 }, { x: 1.3, y: 0.3 }, 0.5)).toEqual([{ x: 1.2, y: 0.2 }, { x: 1.4, y: 0.4 }]);
    expect(moveDrawingPoints(square.points, { x: 0.3, y: 0.3 }, { x: 9, y: 0.3 }, 0.5)).toEqual([{ x: 1.3, y: 0.2 }, { x: 1.5, y: 0.4 }]);
  });
});

describe("stretchDrawing", () => {
  const rug: SceneDrawingView = { id: 1, userId: 7, shape: "rect", isFilled: true, fillOpacity: 1, color: "#ef4444", width: "thin", points: [{ x: 0.4, y: 0.4 }, { x: 0.6, y: 0.5 }], label: null, rotation: 30, sortOrder: 0, isHidden: false, widthScale: 1 };
  const ring: SceneDrawingView = { ...rug, shape: "circle", points: [{ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }] };
  const sign: SceneDrawingView = { ...rug, shape: "text", isFilled: false, points: buildTextPoints({ x: 0.5, y: 0.5 }, 40, 1), label: { text: "Трон", font: "plain", effect: "none" } };

  it("makes a rug a runner along one side and keeps its middle and turn", () => {
    const runner = stretchDrawing(rug, "height", 3, 1)!;
    expect(runner.points).toEqual([{ x: 0.4, y: 0.3 }, { x: 0.6, y: 0.6 }]);
    expect(runner.rotation).toBe(30);
    expect(findDrawingCentre(runner, 1).y).toBeCloseTo(findDrawingCentre(rug, 1).y);
    expect(stretchDrawing(rug, "width", 0.5, 1)?.points).toEqual([{ x: 0.45, y: 0.4 }, { x: 0.55, y: 0.5 }]);
  });

  it("turns a circle into an oval of the wanted width and height", () => {
    const wide = stretchDrawing(ring, "width", 2, 1)!;
    expect(wide.widthScale).toBe(2);
    expect(wide.points).toEqual(ring.points);
    const tall = stretchDrawing(ring, "height", 2, 1)!;
    expect(tall.widthScale).toBe(0.5);
    const bounds = findDrawingBounds(tall, 1);
    expect(bounds.to.x - bounds.from.x).toBeCloseTo(0.2);
    expect(bounds.to.y - bounds.from.y).toBeCloseTo(0.4);
  });

  it("widens text letters without growing the font, and grows the font without widening it", () => {
    const wide = stretchDrawing(sign, "width", 2, 1)!;
    expect(findTextFontSize(wide.points, 1)).toBeCloseTo(findTextFontSize(sign.points, 1));
    expect(wide.widthScale).toBe(2);
    const tall = stretchDrawing(sign, "height", 2, 1)!;
    const [before, after] = [findDrawingBounds(sign, 1), findDrawingBounds(tall, 1)];
    expect(after.to.x - after.from.x).toBeCloseTo(before.to.x - before.from.x);
    expect(findTextFontSize(tall.points, 1)).toBeCloseTo(2 * findTextFontSize(sign.points, 1));
  });

  it("refuses a stretch bigger than the map", () => {
    expect(stretchDrawing(rug, "width", 10, 1)).toBeNull();
  });
});

describe("turnDrawingWithGroup", () => {
  const plank: SceneDrawingView = { id: 1, userId: 7, shape: "rect", isFilled: true, fillOpacity: 1, color: "#ef4444", width: "thin", points: [{ x: 0.55, y: 0.45 }, { x: 0.65, y: 0.55 }], label: null, rotation: 350, sortOrder: 0, isHidden: false, widthScale: 1 };
  const pivot = { x: 0.5, y: 0.5 };

  it("swings around the group middle and turns by the same angle", () => {
    const turned = turnDrawingWithGroup(plank, pivot, { degrees: 90, factor: 1 }, 1);
    const centre = findDrawingCentre(turned, 1);
    expect(centre.x).toBeCloseTo(0.5);
    expect(centre.y).toBeCloseTo(0.6);
    expect(turned.rotation).toBe(80);
    expect(findDrawingSize(turned, 1)).toBeCloseTo(findDrawingSize(plank, 1));
  });

  it("grows with the group away from its middle", () => {
    const grown = turnDrawingWithGroup(plank, pivot, { degrees: 0, factor: 2 }, 1);
    expect(findDrawingCentre(grown, 1).x).toBeCloseTo(0.7);
    expect(findDrawingSize(grown, 1)).toBeCloseTo(2 * findDrawingSize(plank, 1));
  });
});
