import { describe, expect, it } from "vitest";
import type { SightSegment } from "@/rules/map-visibility";
import { findClosedOutlines, isInsideOutlines } from "@/rules/wall-outlines";

const at = (x: number, y: number) => ({ x, y });
const join = (...points: Array<{ x: number; y: number }>): SightSegment[] => points.slice(1).map((to, index) => ({ from: points[index], to }));
const buildRoom = (left: number, top: number, size: number) => join(at(left, top), at(left + size, top), at(left + size, top + size), at(left, top + size), at(left, top));

describe("findClosedOutlines", () => {
  it("finds nothing in no walls, a lone wall or an open chain", () => {
    expect(findClosedOutlines([])).toEqual([]);
    expect(findClosedOutlines(join(at(0, 0), at(10, 0)))).toEqual([]);
    expect(findClosedOutlines(join(at(0, 0), at(10, 0), at(10, 10), at(0, 10)))).toEqual([]);
    expect(findClosedOutlines([{ from: at(5, 5), to: at(5, 5) }])).toEqual([]);
  });

  it("closes corners that miss each other slightly and drops walls sticking out", () => {
    const outlines = findClosedOutlines([...join(at(10, 10), at(30, 10), at(30, 30), at(10, 30), at(10.1, 10.1)), ...join(at(30, 20), at(45, 20))]);
    expect(outlines).toHaveLength(1);
    expect(isInsideOutlines(at(20, 20), outlines)).toBe(true);
    expect(isInsideOutlines(at(37, 20), outlines)).toBe(false);
  });

  it("joins rooms that share a wall into one building and keeps separate buildings apart", () => {
    const outlines = findClosedOutlines([...buildRoom(10, 10, 20), ...join(at(30, 10), at(50, 10), at(50, 30), at(30, 30)), ...buildRoom(70, 70, 10)]);
    expect(outlines).toHaveLength(2);
    expect([at(20, 20), at(40, 20), at(75, 75)].map((point) => isInsideOutlines(point, outlines))).toEqual([true, true, true]);
    expect(isInsideOutlines(at(60, 20), outlines)).toBe(false);
  });

  it("ignores inner partitions and a closet inside a house", () => {
    const outlines = findClosedOutlines([...buildRoom(10, 10, 40), ...join(at(30, 10), at(30, 50)), ...buildRoom(15, 15, 5)]);
    expect(outlines).toHaveLength(1);
    expect(isInsideOutlines(at(17, 17), outlines)).toBe(true);
  });

  it("closes a building out of walls that cross instead of meeting", () => {
    const outlines = findClosedOutlines([...join(at(5, 10), at(35, 10)), ...join(at(5, 30), at(35, 30)), ...join(at(10, 5), at(10, 35)), ...join(at(30, 5), at(30, 35))]);
    expect(outlines).toHaveLength(1);
    expect(isInsideOutlines(at(20, 20), outlines)).toBe(true);
    expect(isInsideOutlines(at(7, 20), outlines)).toBe(false);
  });
});
