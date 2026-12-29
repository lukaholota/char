import { describe, expect, it } from "vitest";
import { findWallEnds } from "@/rules/world3d/edit/snap";
import { buildWallChain, listJoints, moveCorner, moveJoint, moveWallEnd, moveWallWithNeighbours } from "@/rules/world3d/edit/walls";
import type { WallNode } from "@/rules/world3d/nodes";
import { buildCrate, buildTestWall, createIds } from "./helpers";

const STYLE = { height: 3000, thickness: 400, material: "brick" as const, trim: "timber" as const, top: "crenels" as const };
const room = () => buildWallChain([[0, 0], [6000, 0], [6000, 4000], [0, 4000]], true, 0, STYLE, createIds(), { group: "Хата" });

describe("ланцюг стін", () => {
  it("на прямих кутах не лишає щілини й не накладається", () => {
    const walls = room();
    expect(walls.map(({ size }) => size[0])).toEqual([6000, 4000, 6000, 4000]);
    expect(walls[0].at).toEqual([3200, 0, 0]);
    expect(walls[0]).toMatchObject({ trim: "timber", top: "crenels", group: "Хата" });
  });
  it("відкритий ланцюг має вільні кінці, тупий кут стикується внапуск", () => {
    const walls = buildWallChain([[0, 0], [4000, 0], [8000, 1000]], false, 0, STYLE, createIds());
    expect(walls).toHaveLength(2);
    expect(walls[0].size[0]).toBeGreaterThan(4000);
    expect(walls[0].size[0]).toBeLessThan(4100);
  });
});

describe("рух стиків", () => {
  it("кут тягне обидві стіни", () => {
    const walls = room();
    const { walls: moved, blocked } = moveJoint(walls, [6000, 0, 0], 400, [1000, 0, 0]);
    expect(blocked).toEqual([]);
    expect(moved).toHaveLength(2);
    expect(listJoints(walls, [6000, 0, 0], 400)).toHaveLength(2);
    expect(findWallEnds(moved.find(({ id }) => id === walls[0].id)!)[1][0]).toBeCloseTo(7200, 0);
  });
  it("кут їде цілим лише в межах групи й поверху; Alt лишає свою стіну саму", () => {
    const walls = room();
    const others = [{ ...walls[1], id: "чужа", group: "Комора" }, { ...walls[1], id: "горішня", level: "2" }];
    const pull = (isAlone: boolean) => moveCorner([...walls, ...others], walls[0], 1, [7200, 0, 0], isAlone).walls.map(({ id }) => id);
    expect(pull(false)).toEqual([walls[0].id, walls[1].id]);
    expect(pull(true)).toEqual([walls[0].id]);
  });
  it("зсув цілої стіни подовжує сусідів, замкнена лишається", () => {
    const walls = room();
    const shifted = moveWallWithNeighbours(walls, walls[0], [0, 0, -1000]);
    expect(shifted.walls).toHaveLength(3);
    expect(shifted.walls.slice(1).every((wall) => wall.size[0] === 5000)).toBe(true);
    const locked = walls.map((wall, index): WallNode => (index === 1 ? { ...wall, isLocked: true } : wall));
    expect(moveWallWithNeighbours([...locked, buildCrate("c")], locked[0], [0, 0, -1000]).blocked).toEqual([walls[1].id]);
  });
  it("двері тримають відстань від кінця, що стоїть; без місця рух заборонено", () => {
    const wall = buildTestWall("w", { openings: [{ id: "d", kind: "door", at: -1000, width: 1200, height: 2200, sill: 0 }] });
    expect(moveWallEnd(wall, 1, [5000, 0, 0])?.openings[0].at).toBe(-2000);
    expect(moveWallEnd(wall, 0, [-5000, 0, 0])?.openings[0].at).toBe(0);
    expect(moveWallEnd(wall, 1, [-2700, 0, 0])).toBeNull();
  });
});
