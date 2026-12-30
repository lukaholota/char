import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { listClosedDoors, listCrossedDoors, openDoors } from "@/rules/world3d/movement/doors";
import { isNearLine } from "@/rules/world3d/movement/line";
import { findLadderEnd } from "@/rules/world3d/movement/walk-graph";
import { EMPTY_RUNTIME, type LadderNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const HERO = findActorBody("MEDIUM");
const wall: WorldNode = { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [6000, 3000, 300], material: "fieldstone", openings: [{ id: "d", kind: "door", at: 0, width: 1200, height: 2200, sill: 0 }] };
const floor = (id: string, at: Vec3Mm, size: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes: [] });
const ladder: LadderNode = { id: "ladder", kind: "ladder", at: [0, 0, 0], yaw: 0, size: [600, 3000, 200], material: "timber" };

describe("двері дорогою", () => {
  const through: Vec3Mm[] = [[0, 0, -2000], [0, 0, 2000]];

  it("відчиняються лише ті зачинені, крізь які веде шлях", () => {
    const doors = listClosedDoors([wall], EMPTY_RUNTIME);
    expect(listCrossedDoors(doors, through)).toEqual(doors);
    expect(listCrossedDoors(doors, [[-2500, 0, -2000], [2500, 0, -2000]])).toEqual([]);
    expect(listClosedDoors([wall], openDoors(EMPTY_RUNTIME, doors))).toEqual([]);
  });

  it("засув і таємні двері лишаються зачиненими", () => {
    expect(listClosedDoors([wall], { ...EMPTY_RUNTIME, openings: { "wall:d": "barred" } })).toEqual([]);
    expect(listClosedDoors([{ ...wall, openings: [{ ...wall.openings[0], isSecret: true }] }], EMPTY_RUNTIME)).toEqual([]);
  });
});

describe("клік по драбині", () => {
  const space = buildWorldSpace([floor("floor", [0, 0, 0], [8000, 300, 8000]), floor("loft", [0, 3000, 2000], [4000, 200, 3600]), ladder]);

  it("знизу веде нагору, згори — вниз", () => {
    expect(findLadderEnd(space, HERO, ladder, 0)?.[1]).toBe(3000);
    expect(findLadderEnd(space, HERO, ladder, 3000)?.[1]).toBe(0);
  });
});

it("точка поруч із лінією шляху — лише в межах досяжності", () => {
  const line: Vec3Mm[] = [[0, 0, 0], [4000, 0, 0]];
  expect(isNearLine(line, [2000, 0, 400], 500)).toBe(true);
  expect(isNearLine(line, [2000, 0, 900], 500)).toBe(false);
});
