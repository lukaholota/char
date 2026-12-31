import { describe, expect, it } from "vitest";
import { buildDrawingView, parseDrawingStroke, toDrawingColumns, type DrawingStroke } from "@/rules/game-drawings";
import type { SceneFog } from "@/rules/game-fog";
import { createLastingEffect, readStoredEffect, writeStoredEffect } from "@/rules/lasting-effects";
import { buildEffectGround, createRandom, dropFoggedEffects, walkPolyline } from "@/rules/map-effects";

const fire = { shape: "line", color: "#f97316", width: "medium", points: [{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }], effect: { kind: "fire", power: 4, speed: 2, heading: 45 } };
const patch = { ...fire, shape: "rect", isFilled: true, points: [{ x: 0.2, y: 0.2 }, { x: 0.6, y: 0.5 }] };
const parse = (raw: unknown) => parseDrawingStroke(raw) as DrawingStroke;

describe("a lasting effect on the map", () => {
  it("is a drawing with a kind and movement, stored in the text column of a shape", () => {
    const stroke = parse(fire);
    expect(stroke.effect).toEqual(fire.effect);
    const columns = toDrawingColumns(stroke);
    expect(columns).toMatchObject({ text: "fire:4:2:45", font: null, textEffect: null });
    expect(columns).not.toHaveProperty("effect");
    expect(buildDrawingView({ ...columns, id: 1, userId: 2 })[0]).toMatchObject({ effect: fire.effect, label: null });
  });

  it("leaves a plain drawing without the key", () => {
    const plain = parse({ ...fire, effect: null });
    expect(plain).not.toHaveProperty("effect");
    expect(toDrawingColumns(plain).text).toBeNull();
  });

  it("refuses unknown kinds, movement out of range and effects on a text", () => {
    for (const wrong of [{ kind: "tornado" }, { power: 0 }, { power: 2.5 }, { speed: 6 }, { heading: 360 }, { heading: "45" }]) expect(parseDrawingStroke({ ...fire, effect: { ...fire.effect, ...wrong } })).toBeNull();
    expect(parseDrawingStroke({ ...fire, effect: "fire" })).toBeNull();
    expect(parseDrawingStroke({ ...fire, shape: "text", points: [{ x: 0.1, y: 0.1 }, { x: 0.1, y: 0.2 }], label: { text: "Брама", font: "plain", effect: "none" } })).toBeNull();
  });

  it("keeps a row with an unknown kind as a plain drawing", () => {
    const [view] = buildDrawingView({ ...toDrawingColumns(parse(fire)), text: "tornado:3:3", id: 1, userId: 2 });
    expect(view.effect).toBeUndefined();
    expect(readStoredEffect("fire")).toBeNull();
  });

  it("gives a wind only to fire", () => {
    expect(parse({ ...fire, effect: { ...fire.effect, kind: "lightning" } }).effect?.heading).toBeNull();
    expect(readStoredEffect(writeStoredEffect(createLastingEffect("lightning")))).toEqual({ kind: "lightning", power: 3, speed: 3, heading: null });
  });
});

describe("where an effect puts its marks", () => {
  it("runs them along a line in a band wider than the line", () => {
    const ground = buildEffectGround(parse(fire), 1.5, 7);
    expect(ground.isStrip).toBe(true);
    expect(ground.marks.length).toBeGreaterThan(10);
    expect(ground.marks.every((mark) => Math.abs(mark.y - 0.5 * (100 / 1.5)) <= ground.band)).toBe(true);
  });

  it("scatters them inside an area and never more than a phone can draw", () => {
    const ground = buildEffectGround(parse({ ...patch, points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }), 1, 7);
    expect(ground.marks.length).toBeGreaterThan(30);
    expect(ground.marks.length).toBeLessThanOrEqual(100);
  });

  it("puts fewer, larger marks when the line is thicker", () => {
    const small = buildEffectGround(parse({ ...patch, width: "medium" }), 1, 7);
    const large = buildEffectGround(parse({ ...patch, width: "heavy" }), 1, 7);
    expect(large.marks.length).toBeLessThan(small.marks.length);
    expect(large.marks[0].size).toBeGreaterThan(small.marks[0].size);
  });

  it("runs along the edge of a shape that is not filled", () => {
    const ring = buildEffectGround(parse({ ...patch, isFilled: false }), 1, 7);
    expect(ring.isStrip).toBe(true);
    expect(ring.marks.some(({ x, y }) => x > 30 && x < 50 && y > 30 && y < 40)).toBe(false);
  });

  it("still marks an area smaller than the spacing", () => {
    expect(buildEffectGround(parse({ ...patch, points: [{ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.505 }] }), 1, 7).marks).toHaveLength(1);
  });

  it("turns with the drawing around its middle", () => {
    const { outline } = buildEffectGround(parse({ ...fire, rotation: 90 }), 1, 7);
    expect(outline.map(({ x, y }) => [Math.round(x), Math.round(y)])).toEqual([[50, 10], [50, 90]]);
  });

  it("looks the same every time for the same drawing", () => {
    expect(buildEffectGround(parse(fire), 1, 3)).toEqual(buildEffectGround(parse(fire), 1, 3));
    expect(createRandom(1)()).not.toBe(createRandom(2)());
  });

  it("walks a bent line at an even step", () => {
    const bent = [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 5 }];
    expect(walkPolyline(bent, 2).map(({ x, y }) => [x, y])).toEqual([[0, 0], [2, 0], [4, 0], [5, 1], [5, 3], [5, 5]]);
    expect(walkPolyline([], 2)).toEqual([]);
  });
});

describe("effects under the fog", () => {
  const plain = parse({ ...patch, effect: null });
  const burning = parse(patch);
  const reveal = (x: number, y: number, side: number): SceneFog => ({ areas: [{ x, y, width: side, height: side, isRevealed: true }] });

  it("leave the player's data only when nothing of them is open", () => {
    expect(dropFoggedEffects([burning], null)).toEqual([burning]);
    expect(dropFoggedEffects([plain, burning], { areas: [] })).toEqual([plain]);
    expect(dropFoggedEffects([burning], reveal(0.7, 0.7, 0.2))).toEqual([]);
    expect(dropFoggedEffects([burning], reveal(0.55, 0.45, 0.3))).toEqual([burning]);
  });

  it("stay when only a small spot in the middle is open", () => {
    const whole = parse({ ...patch, points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] });
    expect(dropFoggedEffects([whole], reveal(0.5, 0.5, 0.01))).toEqual([whole]);
    expect(dropFoggedEffects([whole], { areas: [{ points: [{ x: 0.41, y: 0.42 }], radius: 0.005, isRevealed: true }] })).toEqual([whole]);
  });

  it("are judged where the drawing stands after its turn", () => {
    const turned = parse({ ...fire, rotation: 90 });
    expect(dropFoggedEffects([turned], reveal(0.1, 0.45, 0.1))).toEqual([]);
    expect(dropFoggedEffects([turned], reveal(0.45, 0.1, 0.1))).toEqual([turned]);
  });
});
