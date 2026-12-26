import { describe, expect, it } from "vitest";
import { growTerrain } from "@/rules/world3d/edit/growth";
import { paintTerrain } from "@/rules/world3d/edit/terrain-brush";
import { findArea, readCell, trampleDoorstep, trimBuilding, trimPath } from "@/rules/world3d/edit/trim";
import { findGrowth, type TerrainNode, type TerrainPaint, type WallOpening } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { buildTestWall } from "./helpers";

const buildLand = (paint: TerrainPaint = "grass", height = 0) => buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [2, 2], side: 16, cell: 1000, findHeight: () => height, findPaint: () => paint });
const grass = buildLand();
const merge = (tiles: readonly TerrainNode[], changed: readonly TerrainNode[]) => tiles.map((tile) => changed.find(({ id }) => id === tile.id) ?? tile);
const readShare = (tiles: readonly TerrainNode[], x: number, z: number) => {
  const tile = tiles.find(({ at }) => x >= at[0] && x < at[0] + 16000 && z >= at[2] && z < at[2] + 16000)!;
  return findGrowth(tile, Math.floor((z - tile.at[2]) / 1000) * 16 + Math.floor((x - tile.at[0]) / 1000)).share;
};
const listSpots = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => from * 1000 + index * 1000 + 500);
const layPath = (tiles: readonly TerrainNode[], paint: TerrainPaint) => listSpots(-14, 14).reduce((land, x) => merge(land, paintTerrain(land, [x, 0, -4000], 1600, paint)), [...tiles]);

describe("облямівка стежки", () => {
  const painted = layPath(grass, "earth");
  const path = trimPath(grass, painted, "earth");
  const readRow = (z: number) => listSpots(-14, 14).map((x) => ({ paint: readCell(path, x, z)!.paint, share: readShare(path, x, z) }));
  it("сама стежка гола, узбіччя буйніше за луг, край подекуди зарослий", () => {
    for (const { paint, share } of readRow(-4500)) expect([paint, share]).toEqual(["earth", 0]);
    expect(readRow(-6500).filter(({ share }) => share > 1).length).toBeGreaterThan(8);
    const edges = [...readRow(-5500), ...readRow(-2500)].filter(({ paint }) => paint === "grass");
    expect(edges.length).toBeGreaterThan(2);
  });
  it("далі від стежки земля та сама", () => {
    for (const x of listSpots(-14, 14)) expect(readShare(path, x, -8500)).toBe(1);
    expect(path[2]).toBe(grass[2]);
  });
  it("інше покриття облямівки не дістає", () => expect(trimPath(grass, layPath(grass, "sand"), "sand")).toEqual(layPath(grass, "sand")));
  it("продовження стежки не чіпає готової частини", () => {
    const longer = merge(path, paintTerrain(path, [-8000, 0, 8000], 1600, "earth"));
    const next = trimPath(path, longer, "earth");
    expect([next[0], next[1], next[3]]).toEqual([path[0], path[1], path[3]]);
  });
});

describe("облямівка будівлі", () => {
  const outline = [[-12000, -12000], [-4000, -12000], [-4000, -6000], [-12000, -6000]] as const;
  const trimmed = trimBuilding(grass, outline);
  it("під стінами росте бурʼян, трапляються камінці й вибита земля; усередині й далі все як було", () => {
    const ring = listSpots(-13, -3).map((x) => [x, -5500] as const).concat(listSpots(-13, -3).map((x) => [x, -12500] as const), listSpots(-12, -6).map((z) => [-3500, z] as const));
    expect(ring.filter(([x, z]) => readShare(trimmed, x, z) > 1).length).toBeGreaterThan(10);
    expect(ring.some(([x, z]) => readCell(trimmed, x, z)!.paint !== "grass")).toBe(true);
    for (const [x, z] of [[-8500, -8500], [-1500, -8500], [-8500, -3500]]) expect([readCell(trimmed, x, z)!.paint, readShare(trimmed, x, z)]).toEqual(["grass", 1]);
  });
  it("бруківка під стіною й замкнена земля лишаються", () => {
    const paved = buildLand("cobble");
    expect(trimBuilding(paved, outline)).toEqual(paved);
    const locked = grass.map((tile) => ({ ...tile, isLocked: true }));
    expect(trimBuilding(locked, outline)).toEqual(locked);
  });
  it("зерно вже засіяної землі не міняється", () => {
    const seeded = merge(grass, growTerrain(grass, { biome: "forest", density: 4, mask: "all", waters: [] }));
    expect(trimBuilding(seeded, outline)[0].growth?.seed).toBe(seeded[0].growth?.seed);
  });
});

describe("поріг", () => {
  const door: WallOpening = { id: "d", kind: "door", at: 1000, width: 1100, height: 2100, sill: 0 };
  const wall = buildTestWall("w", { at: [-8000, 0, -8000], openings: [door] });
  it("перед дверима витоптано з обох боків, а збоку росте трава", () => {
    const next = merge(grass, trampleDoorstep(grass, wall, door));
    for (const z of [-6500, -9500]) expect([readCell(next, -7000, z)!.paint, readShare(next, -7000, z)]).toEqual(["earth", 0]);
    expect(readCell(next, -11500, -6500)!.paint).toBe("grass");
  });
  it("вікно, високий отвір і двері над землею сліду не лишають", () => {
    expect(trampleDoorstep(grass, wall, { ...door, kind: "window", sill: 900 })).toEqual([]);
    expect(trampleDoorstep(grass, wall, { ...door, sill: 2000 })).toEqual([]);
    expect(trampleDoorstep(grass, { ...wall, at: [-8000, 3200, -8000] }, door)).toEqual([]);
    expect(trampleDoorstep([], wall, door)).toEqual([]);
  });
});

it("комірки поза землею немає", () => {
  expect(readCell(grass, 90_000, 0)).toBeNull();
  expect(findArea([[0, 0], [4, 2]], 1)).toEqual({ from: [-1, -1], to: [5, 3] });
});
