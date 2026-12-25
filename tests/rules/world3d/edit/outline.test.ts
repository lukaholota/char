import { describe, expect, it } from "vitest";
import { buildArc, findArea, findOutlineFrame, findOutlineProblem, splitOutline, type FlatPoint } from "@/rules/world3d/edit/outline";
import { rotateFlat } from "@/rules/world3d/units";

const square: FlatPoint[] = [[0, 0], [6000, 0], [6000, 4000], [0, 4000]];
const corner: FlatPoint[] = [[0, 0], [8000, 0], [8000, 3000], [4000, 3000], [4000, 6000], [0, 6000]];
const areaOf = (points: FlatPoint[]) => splitOutline(findOutlineFrame(points)).reduce((sum, { w, d }) => sum + w * d, 0);

describe("контур", () => {
  it("пояснює, що не так", () => {
    expect(findOutlineProblem(square, true)).toBeNull();
    expect(findOutlineProblem([[0, 0], [100, 0]], false)?.text).toContain("коротший");
    expect(findOutlineProblem([[0, 0], [5000, 5000], [5000, 0], [0, 5000]], true)).toMatchObject({ edge: 2 });
    expect(findOutlineProblem([[0, 0], [5000, 0], [5000, 3000], [2500, 3000]], false)).toBeNull();
    expect(findOutlineProblem([[0, 0], [5000, 0], [5000, 3000], [2500, 0]], false)?.text).toContain("перетинає");
    expect(findOutlineProblem([[0, 0], [5000, 0], [5000, 100.5], [0, 400]], true)?.edge).toBe(1);
    expect(findOutlineProblem([[0, 0], [2000, 0], [1000, 400]], true)?.text).toContain("площі");
  });
  it("бачить, коли край лягає вздовж уже накресленого, а не лише перетинає його", () => {
    const draw = (...stops: number[]) => findOutlineProblem(stops.map((x): FlatPoint => [x, 0]), false);
    for (const stops of [[0, 5000, 3000, 8000], [2000, 5000, 8000, 3000], [2000, 5000, 8000, 0]]) expect(draw(...stops), stops.join(" → ")).toMatchObject({ edge: 2 });
    expect(draw(2000, 5000, 8000, 6000)).toBeNull();
  });
  it("підлога точно вкриває прямокутні форми", () => {
    expect(areaOf(square)).toBe(24_000_000);
    expect(areaOf(corner)).toBe(36_000_000);
    expect(splitOutline(findOutlineFrame(corner))).toHaveLength(2);
  });
  it("повернута хата лишається одним прямокутником", () => {
    const turned = square.map(([x, z]): FlatPoint => { const flat = rotateFlat(x, z, 30); return [flat.x, flat.z]; });
    const frame = findOutlineFrame(turned);
    expect(frame.yaw).toBeCloseTo(30, 1);
    expect(splitOutline(frame)).toHaveLength(1);
    expect([frame.width, frame.depth]).toEqual([6000, 4000]);
  });
  it("косий край вкривається з похибкою до пʼятої частини", () => {
    const triangle: FlatPoint[] = [[0, 0], [6000, 0], [0, 6000]];
    expect(Math.abs(areaOf(triangle) / Math.abs(findArea(triangle)) - 1)).toBeLessThan(0.2);
  });
});

describe("дуга", () => {
  it("тримає кінці й відходить рівно на вказане", () => {
    for (const bulge of [1500, -1500, 3000, 4500]) {
      const arc = buildArc([0, 0], [6000, 0], bulge, 8);
      expect([arc[0], arc.at(-1)]).toEqual([[0, 0], [6000, 0]]);
      expect(Math.abs(arc[4][0] - 3000)).toBeLessThan(2);
      expect(Math.abs(arc[4][1] - bulge)).toBeLessThan(2);
    }
  });
  it("майже пряма лишається відрізком", () => expect(buildArc([0, 0], [6000, 0], 10)).toHaveLength(2));
});
