import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { changeOpening } from "@/rules/world3d/edit/openings";
import { addStairs, alignStairs, buildStairs, turnStairs } from "@/rules/world3d/edit/stairs";
import { resizeNode } from "@/rules/world3d/edit/transform";
import type { WallNode, WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildStairParts } from "@/rules/world3d/solids";
import { buildSpiral } from "@/rules/world3d/spiral";
import { placeLocal, roundVec, type Vec3Mm } from "@/rules/world3d/units";

const TURNS = ["spiralLeft", "spiralRight"] as const;
const YAWS = [0, 30, 90, 225];
const SHIFTS = [0, 60, 125, 190].flatMap((dx) => [0, 60, 125].map((dz): Vec3Mm => [dx, 0, dz]));
const PLACES = SHIFTS.map((at, index) => ({ at, yaw: YAWS[index % YAWS.length] }));
const RISES = [2100, 2400, 2700, 2900, 3048, 3600, 4200, 6000];
const SIDE_MM = 9000;
type Plan = { turn: (typeof TURNS)[number]; at?: Vec3Mm; yaw?: number; rise?: number; width?: number };
/// На скільки градусів перекриття повернене відносно сходів у руці майстра.
const SKEWS = [5, 15, 30, 45, 60, 75, 200];

const buildSlab = (id: string, at: Vec3Mm, yaw: number, side = SIDE_MM): WorldNode => ({ id, kind: "slab", at, yaw, size: [side, 300, side], material: "planks", holes: [] });
function buildTower({ turn, at = [0, 0, 0], yaw = 0, rise = 3000, width = 750 }: Plan) {
  const stairs = buildStairs({ at, yaw, width, rise, turn, material: "timber", hasRail: true }, "stairs");
  const upper = buildSlab("upper", placeLocal(at, yaw, [0, rise, 0]), yaw);
  let number = 0;
  const { put } = addStairs([upper], stairs, () => `rail-${(number += 1)}`);
  const { side, exitYaw } = buildSpiral(stairs);
  const nodes = [buildSlab("floor", at, yaw), ...(put as WorldNode[])];
  return { nodes, stairs, foot: roundVec(placeLocal(at, yaw, [side * 3000, 0, -2500])), head: roundVec(placeLocal(at, yaw + exitYaw, [0, rise, 3000])) };
}

function climb(plan: Plan, size: "SMALL" | "MEDIUM" | "LARGE", isDown = false) {
  const { nodes, foot, head } = buildTower(plan);
  const [from, goal] = isDown ? [head, foot] : [foot, head];
  const result = findWorldPath(buildWorldSpace(nodes), { from, goal, body: findActorBody(size), mode: "walk" });
  return result.ok ? "пройшов" : result.reason;
}

function climbUnderTurnedFloor(turn: Plan["turn"] | "none", skew: number) {
  const upper = buildSlab("upper", [0, 3000, 0], skew, 14_000);
  const stairs = alignStairs([upper], buildStairs({ at: [0, 0, 0], yaw: 0, width: 1200, rise: 3000, turn, material: "timber", hasRail: true }, "stairs"));
  let number = 0;
  const { put } = addStairs([upper], stairs, () => `rail-${(number += 1)}`);
  const last = buildStairParts(stairs).flights.at(-1);
  if (!last) throw new Error("сходи без маршу");
  const foot = turn === "none" ? [0, 0, -1000] as const : [buildSpiral({ size: stairs.size, turn }).side * 3500, 0, -2500] as const;
  const [from, goal] = [foot, placeLocal(last.from, last.yaw, [0, last.rise, last.run + 1200])].map((spot) => roundVec(placeLocal(stairs.at, stairs.yaw, [...spot])));
  const result = findWorldPath(buildWorldSpace([buildSlab("floor", [0, 0, 0], skew, 14_000), ...(put as WorldNode[])]), { from, goal, body: findActorBody("MEDIUM"), mode: "walk" });
  return result.ok ? "пройшов" : `${skew}: ${result.reason}`;
}

it.each([...TURNS, "none"] as const)("під поверненим домом сходи %s стають уздовж нього, і нагорі є вихід", (turn) => {
  expect(SKEWS.map((skew) => climbUnderTurnedFloor(turn, skew)).filter((path) => path !== "пройшов")).toEqual([]);
});

it("без поверху над ними сходи лишаються під своїм кутом", () => {
  const stairs = buildStairs({ at: [0, 0, 0], yaw: 37, width: 1200, rise: 3000, turn: "none", material: "timber", hasRail: false }, "stairs");
  expect(alignStairs([], stairs)).toEqual(stairs);
});

describe.each(TURNS)("гвинтові сходи %s", (turn) => {
  it.each(RISES)("найвужчими проходить людина й малий, угору й униз, підйом %i", (rise) => {
    const seen = PLACES.flatMap((place) => (["SMALL", "MEDIUM"] as const).flatMap((size) => [false, true].map((isDown) => climb({ turn, ...place, rise }, size, isDown))));
    expect(seen.filter((path) => path !== "пройшов")).toEqual([]);
  });

  it.each([950, 1219, 1600])("ширшими теж, половина діаметра %i", (width) => {
    const seen = PLACES.map((place) => climb({ turn, ...place, width }, "MEDIUM"));
    expect(seen.filter((path) => path !== "пройшов")).toEqual([]);
  });

  it("вузькими великий не проходить", () => {
    expect(climb({ turn }, "LARGE")).not.toBe("пройшов");
  });

  it("на лінії ходи голова ні в що не впирається від низу до верху", () => {
    for (const rise of RISES) {
      const { nodes, stairs } = buildTower({ turn, rise });
      const space = buildWorldSpace(nodes);
      const { steps, lane } = buildSpiral(stairs);
      const stuck = steps.filter(({ yaw, top }) => !space.isBodyClear(placeLocal(stairs.at, stairs.yaw + yaw, [0, top, lane]), findActorBody("MEDIUM")));
      expect(stuck).toEqual([]);
    }
  });
});

it("марш стає гвинтом і назад із прохідним розміром, а гвинт лишається круглим", () => {
  const straight = buildStairs({ at: [0, 0, 0], yaw: 0, width: 1219, rise: 3000, turn: "none", material: "timber", hasRail: false }, "stairs");
  const spiral = turnStairs(straight, "spiralLeft");
  expect(spiral.size).toEqual([2438, 3000, 2438]);
  expect(turnStairs(spiral, "spiralRight").size).toEqual(spiral.size);
  expect(turnStairs(spiral, "none")).toEqual(straight);
  expect(resizeNode(spiral, 0, 3000)).toMatchObject({ size: [3000, 3000, 3000] });
  expect(resizeNode(spiral, 2, 1800)).toMatchObject({ size: [1800, 3000, 1800] });
});

it("коли вікно стає дверима, штора зникає", () => {
  const wall: WallNode = { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [6000, 3000, 300], material: "plaster", openings: [{ id: "window", kind: "window", at: 0, width: 1200, height: 1200, sill: 900, hasCurtain: true, isCurtained: true }] };
  expect(changeOpening(wall, "window", { width: 1000 })?.openings[0]).toMatchObject({ hasCurtain: true, isCurtained: true });
  expect(changeOpening(wall, "window", { kind: "door" })?.openings[0]).not.toHaveProperty("hasCurtain");
});
