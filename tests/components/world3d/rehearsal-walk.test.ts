import { describe, expect, it, vi } from "vitest";
import { MeasureTool } from "@/components/games/world3d/editor/tools/measure-tool";
import { findPaintCode, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const SIDE = 24;
const meadow: WorldNode = {
  id: "ground", kind: "terrain", at: [0, 0, 0], yaw: 0, cell: 1000, columns: SIDE, rows: SIDE,
  paint: findPaintCode("grass").repeat(SIDE * SIDE), heights: Array.from({ length: (SIDE + 1) ** 2 }, () => 0),
};
const space = buildWorldSpace([meadow]);
const grip = { isShift: false } as never;
const spot = { x: 0, y: 0 };

function openRehearsal(heroes: Vec3Mm[]) {
  let tapped: Vec3Mm = [0, 0, 0];
  const actors = heroes.map((at, index) => ({ key: `hero:${index}`, view: { at, size: "MEDIUM" } }));
  const takeBack = vi.fn();
  const walkAhead = vi.fn((..._walk: [string, { points: Vec3Mm[] }, string]) => takeBack);
  const crew = { list: () => [...actors], find: (key: string) => actors.find((actor) => actor.key === key) ?? null, findStride: () => null, walkAhead };
  const store = { setState: vi.fn() };
  const tool = new MeasureTool({
    store, wake: () => {}, findPlace: () => tapped, eye: { findSurface: () => tapped },
    state: { isRehearsing: true, options: { measure: { mode: "route", body: "MEDIUM" } } },
    session: { crew, stage: { space, walkSpace: space } },
  } as never);
  const tap = (at: Vec3Mm) => { tapped = at; tool.tap(spot, grip); };
  return { tool, tap, walkAhead, takeBack, store };
}

describe("прохід сценою на репетиції", () => {
  it("найближчий герой іде маршрутом, далі — звідти, де зупинився, а вихід вертає його", () => {
    const { tool, tap, walkAhead, takeBack } = openRehearsal([[20_000, 0, 20_000], [3000, 0, 3000]]);
    tap([4000, 0, 4000]);
    expect(walkAhead).not.toHaveBeenCalled();
    tap([8000, 0, 4000]);
    tap([8000, 0, 9000]);
    expect(walkAhead.mock.calls.map(([key, path]) => [key, path.points[0], path.points.at(-1)])).toEqual([
      ["hero:1", [4000, 0, 4000], [8000, 0, 4000]],
      ["hero:1", [8000, 0, 4000], [8000, 0, 9000]],
    ]);
    tool.cancel();
    expect(takeBack).toHaveBeenCalledOnce();
  });

  it("без фігур на сцені лише каже, чи дійде, а поза землею — чому ні", () => {
    const { tap, walkAhead, store } = openRehearsal([]);
    tap([4000, 0, 4000]);
    tap([8000, 0, 4000]);
    expect(store.setState).toHaveBeenLastCalledWith({ reading: expect.stringContaining("Дійде") });
    tap([4000, 0, 4000]);
    tap([90_000, 0, 4000]);
    expect(store.setState).toHaveBeenLastCalledWith({ reading: expect.stringContaining("лише тло") });
    expect(walkAhead).not.toHaveBeenCalled();
  });
});
