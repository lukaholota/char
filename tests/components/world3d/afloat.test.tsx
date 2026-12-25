import { describe, expect, it } from "vitest";
import { findAfloat } from "@/components/games/world3d/actors/afloat";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";

const { nodes } = buildSaltWorld();
const space = buildWorldSpace(nodes);
const [POOL_X, POOL_Z] = [-8.7, 2.7];
const HEIGHTS = { людина: 1.8, дворф: 1.34, "велика істота": 2.7 };

/// Іде бродом до середини виру з кроком у сантиметр.
const wade = (height: number) => Array.from({ length: 351 }, (_, step) => {
  const x = POOL_X + 3.5 - step / 100;
  const surface = space.listSurfaces(x * 1000, POOL_Z * 1000).reduce((low, next) => (next.y < low.y ? next : low));
  const floor = space.findLowestFloor(x * 1000, POOL_Z * 1000) / 1000;
  const top = space.findWaterTop([x * 1000, surface.y, POOL_Z * 1000])! / 1000;
  return { ...findAfloat(space, { x, y: surface.y / 1000, z: POOL_Z }, height, "walk"), floor, depth: top - floor, top };
});

describe("вир соляної зали", () => {
  it.each(Object.entries(HEIGHTS))("%s: до грудей іде дном, глибше пливе, і тіло не стрибає по висоті", (_, height) => {
    const chest = (1300 / 1800) * height;
    const walked = wade(height);
    for (const [at, { y, way, floor, depth, top }] of walked.entries()) {
      expect(way, `глибина ${depth}`).toBe(depth > chest ? "swim" : "walk");
      expect(y).toBeCloseTo(Math.max(floor, top - chest), 2);
      if (at) expect(Math.abs(y - walked[at - 1].y)).toBeLessThan(0.03);
    }
    expect(walked[0].way).toBe("walk");
    expect(walked.at(-1)!.way).toBe(height > 2 ? "walk" : "swim");
  });

  it("пірнальник лишається там, де його веде шлях, а на березі плавець іде", () => {
    expect(findAfloat({ ...space, findWaterTop: () => 5000 }, { x: POOL_X, y: 1, z: POOL_Z }, 1.06, "swim")).toEqual({ y: 1, way: "swim", top: 5 });
    expect(findAfloat(space, { x: 0, y: 40, z: 0 }, 1.8, "swim")).toEqual({ y: 40, way: "walk" });
    expect(findAfloat(space, { x: POOL_X, y: -1.3, z: POOL_Z }, 1.8, "fly")).toEqual({ y: -1.3, way: "fly" });
  });
});
