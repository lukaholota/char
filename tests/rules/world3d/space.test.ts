import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import type { TerrainNode, WallNode, WorldNode, WorldRuntime } from "@/rules/world3d/nodes";
import { EMPTY_RUNTIME, findPaintCode } from "@/rules/world3d/nodes";
import { findWorldPath, type Occupant, type PathRequest } from "@/rules/world3d/path";
import { BLOCKS_EFFECT, BLOCKS_SIGHT, splitRectByHoles } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { findDistanceMm, formatFeet, placeLocal, toFeet, toMm, type Vec3Mm } from "@/rules/world3d/units";

const HERO = findActorBody("MEDIUM");
const OGRE = findActorBody("LARGE");
const slab = (id: string, at: Vec3Mm, size: Vec3Mm, holes: { x: number; z: number; w: number; d: number }[] = []): WorldNode => ({ id, kind: "slab", at, yaw: 0, size, material: "planks", holes });
const wall = (openings: WallNode["openings"], yaw = 0): WallNode => ({ id: "wall", kind: "wall", at: [0, 0, 0], yaw, size: [8000, 3000, 300], material: "fieldstone", openings });
const door = { id: "d", kind: "door" as const, at: 0, width: 1200, height: 2200, sill: 0 };
const walk = (nodes: WorldNode[], from: Vec3Mm, goal: Vec3Mm, extra: Partial<PathRequest> = {}, runtime: WorldRuntime = EMPTY_RUNTIME) =>
  findWorldPath(buildWorldSpace(nodes, runtime), { from, goal, body: HERO, mode: "walk", ...extra });
const costFeet = (result: ReturnType<typeof walk>) => (result.ok ? toFeet(result.path.costMm) : result.reason);
const FLOOR = slab("floor", [0, 0, 0], [20_000, 300, 20_000]);

describe("простір світу", () => {
  it("рахує фути в міліметрах без накопичення похибки", () => {
    expect(toMm(5)).toBe(1524);
    expect(findDistanceMm([0, 0, 0], [0, 4572, 0])).toBe(toMm(15));
    expect(formatFeet(4572)).toBe("15 фт");
    expect(formatFeet(5250)).toBe("17 фт");
  });

  it("10 футів рівного й 5 важкої місцевості коштують 20", () => {
    const mud: WorldNode = { id: "mud", kind: "zone", use: "difficult", at: [0, 0, toMm(20)], yaw: 0, size: [8000, 1000, toMm(20)] };
    const floor = slab("floor", [0, 0, toMm(10)], [6000, 300, toMm(30)]);
    expect(costFeet(walk([floor, mud], [0, 0, 0], [0, 0, toMm(15)]))).toBeCloseTo(20, 0);
  });

  it("дві опори на одній вертикалі лишаються різними", () => {
    const space = buildWorldSpace([FLOOR, slab("gallery", [0, 4572, 0], [4000, 200, 4000])]);
    expect(space.listSurfaces(0, 0).map((surface) => surface.supportId).sort()).toEqual(["floor", "gallery"]);
    expect(space.findSurfaceNear([0, 4500, 0])?.supportId).toBe("gallery");
    expect(walk([FLOOR, slab("gallery", [0, 4572, 0], [4000, 200, 4000])], [3000, 0, 0], [0, 4572, 0])).toEqual({ ok: false, reason: "blocked" });
  });

  it("у викопаній ямі стоять на дні, спускаються сходами не дивом, а крізь стінку не видно", () => {
    const land: TerrainNode = { id: "land", kind: "terrain", at: [-5000, 0, -5000], yaw: 0, cell: 1000, columns: 10, rows: 10, heights: new Array(121).fill(0), paint: new Array(121).fill(0) };
    const pit: WorldNode = { id: "pit", kind: "cut", at: [0, -3048, 0], yaw: 0, size: [3000, 3348, 3000] };
    const space = buildWorldSpace([land, pit]);
    expect(space.listSurfaces(0, 0)).toEqual([{ y: -3048, supportId: "land", isDifficult: false, slope: 0 }]);
    expect(space.findRayHit([0, 5000, 0], [0, -5000, 0])?.point[1]).toBeCloseTo(-3048, -1);
    expect(walk([land, pit], [-1000, -3048, 0], [1000, -3048, 0]).ok).toBe(true);
    expect(walk([land, pit], [3000, 0, 0], [0, -3048, 0]).ok).toBe(false);
    expect(space.isRayClear([0, -1500, 0], [4000, -1500, 0], BLOCKS_SIGHT)).toBe(false);
  });

  it("здалеку й згори промінь влучає в ту саму землю, а над горою й повз мапу пролітає", () => {
    const space = buildWorldSpace([{ id: "land", kind: "terrain", at: [0, 0, 0], cell: 2000, columns: 5, rows: 5, heights: Array.from({ length: 36 }, (_, corner) => (corner === 14 ? 4000 : 0)), paint: Array(36).fill(0) } as never]);
    const hit = space.findRayHit([-45_000, 30_000, 3000], [15_000, -6000, 3000]);
    expect(hit?.supportId).toBe("land");
    expect(hit!.point[0]).toBeGreaterThan(1000);
    expect(hit!.point[0]).toBeLessThan(5000);
    expect(space.findRayHit([-80_000, 4500, 4000], [20_000, 4500, 4000])).toBeNull();
    expect(space.findRayHit([-80_000, 1000, 50_000], [20_000, -1000, 50_000])).toBeNull();
    expect(space.isRayClear([-20_000, 2000, 4000], [30_000, 2000, 4000])).toBe(false);
  });

  it("під тонкою плитою немає другої підлоги: герой стає на верх, а не в бруківку", () => {
    const space = buildWorldSpace([FLOOR, slab("paving", [0, 50, 0], [4000, 500, 4000])]);
    expect(space.listSurfaces(0, 0).map((surface) => surface.supportId)).toEqual(["paving"]);
    const inside = walk([FLOOR, slab("paving", [0, 50, 0], [4000, 500, 4000])], [4000, 0, 0], [0, 0, 0]);
    expect(inside.ok && inside.path.points.at(-1)).toEqual([0, 50, 0]);
  });

  it("у проріз 1,2 м проходить Ø0,8 м і не проходить Ø1,4 м — і під кутом теж", () => {
    for (const yaw of [0, 37]) {
      const nodes = [slab("hall", [0, 0, 0], [8000, 300, 8000]), { ...wall([{ ...door, kind: "arch" }], yaw), size: [14_000, 3000, 300] as Vec3Mm }];
      expect(walk(nodes, [0, 0, -2500], [0, 0, 2500]).ok).toBe(true);
      expect(walk(nodes, [0, 0, -2500], [0, 0, 2500], { body: OGRE })).toEqual({ ok: false, reason: "blocked" });
    }
  });

  it("промінь вибору влучає в найближчу опору, а сховане зверху пропускає", () => {
    const space = buildWorldSpace([FLOOR, slab("gallery", [0, 4572, 0], [4000, 200, 4000])]);
    const [from, to]: [Vec3Mm, Vec3Mm] = [[0, 9000, 0], [0, -1000, 0]];
    const [top, under] = [space.findRayHit(from, to), space.findRayHit(from, to, (id) => (id === "gallery" ? -Infinity : Infinity))];
    expect([top?.supportId, under?.supportId]).toEqual(["gallery", "floor"]);
    expect(Math.abs(top!.point[1] - 4572)).toBeLessThanOrEqual(2);
    expect(Math.abs(under!.point[1])).toBeLessThanOrEqual(2);
    expect(space.findRayHit([9000, 9000, 0], [9000, 5000, 0])).toBeNull();
  });

  const shuttered = { ...door, sill: 900, height: 1200, kind: "window" as const };
  const yawed = [0, 30, 90] as const;
  it.each<[string, (yaw: number) => WorldNode[], [Vec3Mm, Vec3Mm][]]>([
    ["смуги плити обабіч отвору", (yaw) => [{ ...slab("a", [0, 0, 0], [9000, 300, 9000], [{ x: 0, z: 0, w: 2000, d: 2000 }]), yaw }], [-1000, 1000].map((z) => [[-3000, 900, z], [-3000, -900, z]])],
    ["плита й зачинений люк", (yaw) => [{ ...slab("a", [0, 0, 0], [9000, 300, 9000], [{ x: 0, z: 0, w: 2000, d: 2000 }]), yaw }, { id: "h", kind: "hatch", at: [0, 0, 0], yaw, size: [2000, 100, 2000], material: "planks" }], [[-1000, 0], [1000, 0], [0, -1000], [0, 1000]].map(([x, z]) => [[x, 900, z], [x, -900, z]])],
    ["стулка, підвіконня й перемичка", (yaw) => [wall([shuttered], yaw)], [[-600, 1500], [600, 1500], [0, 900], [0, 2100], [-600, 400], [600, 2600]].map(([x, y]) => [[x, y, -900], [x, y, 900]])],
    ["фронтон", (yaw) => [{ ...wall([], yaw), gable: 2000 }], [[0, 4000], [1500, 3000], [-1500, 3000]].map(([x, y]) => [[x, y, -900], [x, y, 900]])],
    ["гребінь даху", (yaw) => [{ id: "r", kind: "roof", at: [0, 3000, 0], yaw, size: [6000, 2000, 8000], material: "shingle", shape: "gable" }], [[0, 2000], [0, 0]].map(([x, z]) => [[x, 9000, z], [x, 3000, z]])],
    ["хребет і ребра вальми", (yaw) => [{ id: "r", kind: "roof", at: [0, 3000, 0], yaw, size: [10_000, 2000, 6000], material: "shingle", shape: "hip" }], [[0, 0], [1500, 0], [2000, 0], [2700, 700], [-3500, 1500], [4500, -2500]].map(([x, z]) => [[x, 9000, z], [x, 2000, z]])],
    ["вершина шатра", (yaw) => [{ id: "r", kind: "roof", at: [0, 3000, 0], yaw, size: [6000, 2000, 6000], material: "shingle", shape: "hip" }], [[0, 0], [1000, 1000]].map(([x, z]) => [[x, 9000, z], [x, 2000, z]])],
    ["відрізки мосту", (yaw) => [{ id: "b", kind: "bridge", at: [0, 0, 0], yaw, size: [3000, 300, 10_000], style: "stone", rise: 800 }], [-4000, -1000, 0, 3000].map((z) => [[0, 3000, z], [0, -3000, z]])],
    ["марш і площадка", (yaw) => [{ id: "s", kind: "stairs", at: [0, 0, 0], yaw, size: [1500, 3000, 3000], material: "planks", turn: "left" }], [[[0, 3000, 3000], [0, 0, 3000]], [[750, 3500, 3750], [750, 0, 3750]]]],
  ])("шов між шматками не пропускає променя: %s", (_, build, rays) => {
    const leaks = yawed.flatMap((yaw) => {
      const space = buildWorldSpace(build(yaw));
      return rays.filter((ray) => { const [from, to] = ray.map((at) => placeLocal([0, 0, 0], yaw, at)); return space.isRayClear(from, to, BLOCKS_EFFECT); }).map((ray) => ({ yaw, ray }));
    });
    expect(leaks).toEqual([]);
  });

  it("промінь вибору влучає в стіну під зрізом, а над зрізом пролітає", () => {
    const space = buildWorldSpace([FLOOR, wall([])]);
    const cutAt = (top: number) => space.findRayHit([0, 1500, -4000], [0, 1500, 4000], (id) => (id === "wall" ? top : Infinity));
    expect(cutAt(Infinity)?.supportId).toBe("wall");
    expect(Math.abs(cutAt(Infinity)!.point[2] + 150)).toBeLessThanOrEqual(2);
    expect(cutAt(1000)).toBeNull();
  });

  it("зачинені двері не пускають, відчинені — пускають", () => {
    const nodes = [slab("hall", [0, 0, 0], [7900, 300, 8000]), wall([door])];
    expect(walk(nodes, [0, 0, -2000], [0, 0, 2000])).toEqual({ ok: false, reason: "blocked" });
    expect(walk(nodes, [0, 0, -2000], [0, 0, 2000], {}, { ...EMPTY_RUNTIME, openings: { "wall:d": "open" } }).ok).toBe(true);
  });

  it("сходи з поворотом ведуть на галерею", () => {
    for (const turn of ["none", "left", "right"] as const) {
      const side = turn === "right" ? -1 : 1;
      const top: Vec3Mm = turn === "none" ? [0, 3000, 4800] : [side * 4600, 3000, 3600];
      const nodes: WorldNode[] = [FLOOR, { id: "stairs", kind: "stairs", at: [0, 0, 0], yaw: 0, size: [1200, 3000, turn === "none" ? 3600 : 3000], material: "timber", turn }, slab("gallery", top, turn === "none" ? [3000, 200, 2400] : [2000, 200, 3000])];
      const result = walk(nodes, [0, 0, -1500], top);
      expect(result.ok && result.path.supportId, turn).toBe("gallery");
    }
  });

  it("драбина коштує вдвічі дорожче за висоту", () => {
    const nodes: WorldNode[] = [FLOOR, slab("loft", [0, 3000, 2000], [4000, 200, 3600]), { id: "ladder", kind: "ladder", at: [0, 0, 0], yaw: 0, size: [600, 3000, 200], material: "timber" }];
    const result = walk(nodes, [0, 0, -750], [0, 3000, 1000]);
    expect(result.ok && result.path.costMm).toBeGreaterThan(6000);
  });

  it("політ огинає перекриття крізь отвір", () => {
    const holed = slab("ceiling", [0, 4000, 0], [20_000, 300, 20_000], [{ x: 5000, z: 0, w: 3000, d: 3000 }]);
    const result = walk([FLOOR, holed], [0, 0, 0], [0, 6000, 0], { mode: "fly" });
    expect(result.ok && result.path.points.length).toBeGreaterThan(2);
    expect(walk([FLOOR, slab("ceiling", [0, 4000, 0], [20_000, 300, 20_000])], [0, 0, 0], [0, 6000, 0], { mode: "fly", maxCostMm: 18_000 }).ok).toBe(false);
  });

  it("ворога не перетнути, союзник — важка місцевість, стати в чужий простір не можна", () => {
    const corridor = [slab("corridor", [0, 0, 0], [1200, 300, 12_000]), { ...wall([], 90), at: [-750, 0, 0] as Vec3Mm, size: [12_000, 3000, 300] as Vec3Mm }, { ...wall([], 90), id: "wall2", at: [750, 0, 0] as Vec3Mm, size: [12_000, 3000, 300] as Vec3Mm }];
    const blocker = (isHostile: boolean): Occupant => ({ at: [0, 0, 0], body: HERO, isHostile });
    expect(walk(corridor, [0, 0, -3000], [0, 0, 3000], { occupants: [blocker(true)] }).ok).toBe(false);
    expect(costFeet(walk(corridor, [0, 0, -3000], [0, 0, 3000], { occupants: [blocker(false)] }))).toBeGreaterThan(20);
    expect(walk(corridor, [0, 0, -3000], [0, 0, 0], { occupants: [blocker(false)] })).toEqual({ ok: false, reason: "blocked" });
  });

  it("задалеке місце — поза досяжністю", () => {
    expect(walk([FLOOR], [0, 0, 0], [0, 0, 9000], { maxCostMm: 3000 })).toEqual({ ok: false, reason: "out_of_range" });
  });

  it("рельєф: схил прохідний, урвище — ні, а під мостом інша опора", () => {
    const side = 16;
    const heights = Array.from({ length: (side + 1) ** 2 }, (_, index) => {
      const column = index % (side + 1);
      return column < 6 ? 0 : column < 10 ? -4000 : (column - 10) * 300 - 4000;
    });
    const ground: TerrainNode = { id: "ground", kind: "terrain", at: [-8000, 0, -8000], yaw: 0, cell: 1000, columns: side, rows: side, heights, paint: findPaintCode("grass").repeat(side * side) };
    const bridge: WorldNode = { id: "bridge", kind: "bridge", at: [0, 0, 0], yaw: 90, size: [2000, 300, 6000], style: "stone", rise: 300 };
    expect(walk([ground], [-6000, 0, 0], [0, -4000, 0])).toEqual({ ok: false, reason: "blocked" });
    expect(walk([ground], [0, -4000, 0], [6000, -2800, 0]).ok).toBe(true);
    const space = buildWorldSpace([ground, bridge]);
    expect(space.listSurfaces(0, 0).map((surface) => surface.supportId).sort()).toEqual(["bridge", "ground"]);
    expect(space.isRayClear([-6000, 1700, 0], [0, -3000, 0], BLOCKS_SIGHT)).toBe(false);
    expect(space.isRayClear([0, -1000, 0], [0, -3500, 0], BLOCKS_SIGHT)).toBe(true);
  });

  it("вікно видно наскрізь, але заклинання крізь шибку не пройде", () => {
    const space = buildWorldSpace([wall([{ ...door, kind: "window", sill: 900, height: 1200 }])]);
    expect(space.isRayClear([0, 1500, -2000], [0, 1500, 2000], BLOCKS_SIGHT)).toBe(true);
    expect(space.isRayClear([0, 1500, -2000], [0, 1500, 2000], BLOCKS_EFFECT)).toBe(false);
    expect(space.isRayClear([0, 500, -2000], [0, 500, 2000], BLOCKS_SIGHT)).toBe(false);
  });

  it("прямокутник з отвором ділиться без втрати площі", () => {
    const area = splitRectByHoles(10, 10, [{ x: 0, z: 0, w: 2, d: 4 }]).reduce((sum, rect) => sum + rect.w * rect.d, 0);
    expect(area).toBe(92);
  });
});
