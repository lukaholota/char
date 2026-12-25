import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { warmWalkGraphs } from "@/rules/world3d/movement/warm-up";
import { EMPTY_RUNTIME, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { listAxisPoints, listPassages } from "@/rules/world3d/passages";
import { findWorldPath, type PathResult } from "@/rules/world3d/path";
import { buildWorldSpace, type Body } from "@/rules/world3d/space";
import { findDistanceMm, placeLocal, roundVec, type Vec3Mm } from "@/rules/world3d/units";

const SIZES = ["TINY", "SMALL", "MEDIUM", "LARGE", "HUGE"] as const;
const YAWS = [0, 30, 45, 90];
/// Сітка ходи — 250 мм: стіна, зсунута щодо неї на частку клітинки, не міняє того, хто крізь двері проходить.
const SHIFTS = [0, 60, 125, 190].flatMap((dx) => [0, 60, 125].map((dz): Vec3Mm => [dx, 0, dz]));
const SPARE_MM = 10;

const slab = (id: string, at: Vec3Mm, yaw: number, size: Vec3Mm, holes: { x: number; z: number; w: number; d: number }[] = []): WorldNode => ({ id, kind: "slab", at, yaw, size, material: "planks", holes });
const buildDoorway = (at: Vec3Mm, yaw: number, width: number, { height }: Body, opening: Partial<WallNode["openings"][number]> = {}): WorldNode[] => [
  slab("floor", at, yaw, [9000, 300, 14_000]),
  { id: "wall", kind: "wall", at, yaw, size: [9000, height + 1000, 300], material: "fieldstone", openings: [{ id: "way", kind: "arch", at: 0, width, height: height + 200, sill: 0, ...opening }] },
];
/// Діра в перекритті завширшки з самі сходи: тіло піднімається рівно її серединою. Марш настільки пологий, щоб край перекриття не був для тіла вищий за крок.
const buildStairwell = (at: Vec3Mm, yaw: number, width: number, { radius, height }: Body): { nodes: WorldNode[]; top: Vec3Mm } => {
  const rise = height + 600;
  const run = rise * Math.max(1.5, radius / 400);
  const [from, to] = [-radius - 300, run];
  return {
    nodes: [
      slab("floor", at, yaw, [9000, 300, 2 * run + 8000]),
      slab("upper", placeLocal(at, yaw, [0, rise, 0]), yaw, [9000, 300, 2 * run + 8000], [{ x: 0, z: (from + to) / 2, w: width, d: to - from }]),
      { id: "stairs", kind: "stairs", at, yaw, size: [width, rise, run], material: "timber", turn: "none" },
    ],
    top: placeLocal(at, yaw, [0, rise, run + radius + 700]),
  };
};
const walk = (nodes: WorldNode[], from: Vec3Mm, goal: Vec3Mm, body: Body) => findWorldPath(buildWorldSpace(nodes), { from: roundVec(from), goal: roundVec(goal), body, mode: "walk" });
const describePath = (result: PathResult) => (result.ok ? "пройшов" : result.reason);

describe.each(SIZES)("вузький прохід, тіло %s", (size) => {
  const body = findActorBody(size);
  const tight = body.radius * 2 + SPARE_MM;
  it.each(YAWS)("двері, ширші за тіло на сантиметр, поворот %i", (yaw) => {
    const seen = SHIFTS.map((at) => {
      const [from, goal] = [-4000, 4000].map((z) => placeLocal(at, yaw, [0, 0, z]));
      const result = walk(buildDoorway(at, yaw, tight, body), from, goal, body);
      const extra = result.ok ? result.path.lengthMm - findDistanceMm(from, goal) : 0;
      return result.ok && extra <= 100 ? "прямо" : describePath(result) + extra;
    });
    expect(seen).toEqual(SHIFTS.map(() => "прямо"));
  });

  it.each(YAWS)("двері, вужчі за тіло, поворот %i", (yaw) => {
    const seen = SHIFTS.map((at) => describePath(walk(buildDoorway(at, yaw, tight - 2 * SPARE_MM, body), placeLocal(at, yaw, [0, 0, -4000]), placeLocal(at, yaw, [0, 0, 4000]), body)));
    expect(seen).toEqual(SHIFTS.map(() => "blocked"));
  });

  it.each(YAWS)("діра в перекритті над сходами, поворот %i", (yaw) => {
    const seen = SHIFTS.map((at) => {
      const { nodes, top } = buildStairwell(at, yaw, tight, body);
      return describePath(walk(nodes, placeLocal(at, yaw, [0, 0, -body.radius - 1500]), top, body));
    });
    expect(seen).toEqual(SHIFTS.map(() => "пройшов"));
  });
});

it("підхід навскоси до вузьких дверей: прогрітий граф екрана дає той самий шлях, що й сервер", () => {
  const body = findActorBody("MEDIUM");
  for (const at of SHIFTS)
    for (const yaw of YAWS) {
      const nodes = buildDoorway(at, yaw, 810, body);
      const [from, goal] = [[-3000, 0, -3000], [2500, 0, 3500]].map((point) => roundVec(placeLocal(at, yaw, point as unknown as Vec3Mm)));
      const warm = buildWorldSpace(nodes);
      for (const done = warmWalkGraphs(warm, [{ at: goal, body }]); !done.next().done; );
      findWorldPath(warm, { from: goal, goal: from, body, mode: "walk" });
      const [screen, server] = [warm, buildWorldSpace(nodes)].map((space) => findWorldPath(space, { from, goal, body, mode: "walk" }));
      expect(server.ok).toBe(true);
      expect(screen).toEqual(server);
    }
});

describe("де в стіні прохід", () => {
  const door = (opening: Partial<WallNode["openings"][number]>) => buildDoorway([0, 0, 0], 0, 900, findActorBody("MEDIUM"), { kind: "door", ...opening })[1];
  it("зачинені двері проходом стають, щойно їх відчинять", () => {
    expect(listPassages(door({}), EMPTY_RUNTIME)).toEqual([]);
    expect(listPassages(door({}), { ...EMPTY_RUNTIME, openings: { "wall:way": "open" } })).toHaveLength(1);
  });

  it("діра плити й виріз землі прохідні вздовж і впоперек", () => {
    expect(listPassages(slab("s", [0, 0, 0], 0, [8000, 300, 8000], [{ x: 500, z: 0, w: 900, d: 3000 }]), EMPTY_RUNTIME)).toEqual([
      { at: [500, 0, 0], yaw: 0, halfDepth: 1500 },
      { at: [500, 0, 0], yaw: 90, halfDepth: 450 },
    ]);
    expect(listPassages({ id: "c", kind: "cut", at: [0, 0, 0], yaw: 0, size: [900, 2000, 3000] }, EMPTY_RUNTIME)).toHaveLength(2);
  });

  it("точки осі сягають вільного місця обабіч і не рідші за крок", () => {
    const points = listAxisPoints({ at: [0, 0, 0], yaw: 30, halfDepth: 150 }, 400, 250);
    expect(findDistanceMm(points[0], points[points.length - 1])).toBeCloseTo(1600);
    for (const [index, point] of points.slice(1).entries()) expect(findDistanceMm(points[index], point)).toBeLessThanOrEqual(250.001);
  });
});
