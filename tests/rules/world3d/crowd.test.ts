import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findCrowdFactor, indexCrowd, rateObstacles, type MoveZone, type RatedObstacle } from "@/rules/world3d/movement/crowd";
import { finishSteps } from "@/rules/world3d/movement/steps";
import type { WorldNode } from "@/rules/world3d/nodes";
import { stepWorldRoute, type Occupant } from "@/rules/world3d/path";
import { buildWorldSpace, type Body } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const SIZES = ["TINY", "MEDIUM", "LARGE", "GARGANTUAN"];
const PASS_OVERLAP_MM = 150;
const swamp: MoveZone = { factor: 2, isSolid: false, isIn: ([x]) => x > 4500 };
const crowd: Occupant[] = SIZES.flatMap((size, index) => [
  { at: [index * 1700 - 3000, 0, -1000], body: findActorBody(size), isHostile: true },
  { at: [index * 1700 - 3000, 2000, 1500], body: findActorBody(size), isHostile: false },
]);

function listPoints(): Vec3Mm[] {
  const points: Vec3Mm[] = [];
  for (let x = -7000; x <= 7000; x += 250) for (let z = -5000; z <= 5000; z += 250) for (const y of [0, 1900]) points.push([x, y, z]);
  return points;
}

/// Правило словами: найдорожчий з тих, чиї кола перекрились більш як на 150 мм, а висоти перетнулись.
function countFactor([x, y, z]: Vec3Mm, body: Body, obstacles: readonly RatedObstacle[]): number {
  const isIn = (other: RatedObstacle) => {
    if ("isIn" in other) return other.isIn([x, y, z], body);
    const [left, floor, back] = other.at;
    return Math.hypot(x - left, z - back) < body.radius + other.body.radius - PASS_OVERLAP_MM && y < floor + other.body.height && floor < y + body.height;
  };
  return Math.max(1, ...obstacles.filter(isIn).map((other) => other.factor));
}

const slab = (size: Vec3Mm): WorldNode => ({ id: "yard", kind: "slab", at: [0, 0, 0], yaw: 0, size, material: "planks", holes: [] });
const wall = (at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id: `wall${at}`, kind: "wall", at, yaw: 0, size, material: "planks", openings: [] });

describe("ціна чужого простору", () => {
  it.each(SIZES)("тіло %s: перебір і покажчик відповідають за правилом у кожній точці", (size) => {
    const body = findActorBody(size);
    const obstacles = rateObstacles([-9000, 0, 0], body, crowd, [swamp], "RULES_2014");
    const findNear = indexCrowd(body, obstacles);
    const points = listPoints();
    const expected = points.map((point) => countFactor(point, body, obstacles));
    expect(new Set(expected)).toEqual(new Set([1, 2, Infinity]));
    expect(points.map((point) => findCrowdFactor(point, body, obstacles))).toEqual(expected);
    expect(points.map(findNear)).toEqual(expected);
  });

  it("порожній світ руху не дорожчить", () => expect(indexCrowd(findActorBody("MEDIUM"), [])([0, 0, 0])).toBe(1));

  it("той самий світ і те саме тіло: хто прийшов чи пішов, видно вже наступному пошуку", () => {
    const space = buildWorldSpace([slab([12_000, 300, 8000]), wall([-3500, 0, -1000], [6000, 4000, 200]), wall([3500, 0, -1000], [6000, 4000, 200])]);
    const body = findActorBody("MEDIUM");
    const inDoor: Occupant = { at: [0, 0, -1000], body, isHostile: true };
    const ask = (mode: "walk" | "fly", occupants: Occupant[]) => finishSteps(stepWorldRoute(space, { from: [0, 0, 2500], goal: [0, 0, -3000], body, mode, occupants }, []));
    for (const mode of ["walk", "fly"] as const) {
      const [free, shut, shared, shutAgain, freeAgain] = [[], [inDoor], [{ ...inDoor, isHostile: false }], [inDoor], []].map((occupants) => ask(mode, occupants));
      expect([free?.ok, shut?.ok, shared?.ok], mode).toEqual([true, mode === "fly", true]);
      expect(shut, mode).not.toEqual(free);
      expect(shared, mode).not.toEqual(free);
      expect([shutAgain, freeAgain], mode).toEqual([shut, free]);
    }
  });

  it("ворог відійшов від дверей далекої комірчини, і дорогу до неї знову видно", () => {
    const space = buildWorldSpace([slab([24_000, 300, 24_000]), wall([-8000, 0, -4000], [4200, 4000, 200]), wall([-10_000, 0, -6000], [200, 4000, 4200]), wall([-6000, 0, -6000], [200, 4000, 4200]), wall([-9300, 0, -8000], [1600, 4000, 200]), wall([-6700, 0, -8000], [1600, 4000, 200])]);
    const body = findActorBody("MEDIUM");
    const inDoor: Occupant = { at: [-8000, 0, -8000], body, isHostile: true };
    const ask = (occupants: Occupant[]) => finishSteps(stepWorldRoute(space, { from: [9000, 0, 9000], goal: [-8000, 0, -6000], body, mode: "walk", occupants }, []))?.ok;
    expect([[inDoor], [], [inDoor]].map(ask)).toEqual([false, true, false]);
  });
});
