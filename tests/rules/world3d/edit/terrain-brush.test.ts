import { describe, expect, it } from "vitest";
import { extendTerrain, findBrushWeight, findGroundHeight, followTerrain, keepOnGround, levelTerrain, paintTerrain, sculptTerrain, slopeTerrain, type SculptMode } from "@/rules/world3d/edit/terrain-brush";
import { findPaintCode, type TerrainNode, type WorldNode } from "@/rules/world3d/nodes";
import { findTerrainHeight } from "@/rules/world3d/solids";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { buildCrate, buildTestWall } from "./helpers";

const flat = buildTerrainTiles({ corner: [-8000, 0, -8000], tiles: [2, 2], side: 8, cell: 1000, findHeight: () => 0, findPaint: () => "grass" });
const hilly = buildTerrainTiles({ corner: [-8000, 0, -8000], tiles: [2, 2], side: 8, cell: 1000, findHeight: (x, z) => ((x + z) % 3000) / 3, findPaint: () => "grass" });
const merge = (tiles: TerrainNode[], changed: TerrainNode[]) => tiles.map((tile) => changed.find(({ id }) => id === tile.id) ?? tile);
const readAll = (tiles: TerrainNode[], x: number, z: number) => tiles.map((tile) => findTerrainHeight(tile, x, z)).filter((height) => height !== null);

describe("ліплення рельєфу", () => {
  it.each<SculptMode>(["raise", "lower", "smooth", "flatten", "terrace"])("%s не рве спільний край плиток", (mode) => {
    const next = merge(hilly, sculptTerrain(hilly, mode, { center: [300, 900, -200], radius: 4000, hardness: 0.4, strength: 500 }));
    for (let at = -8000; at <= 8000; at += 500) {
      expect(new Set(readAll(next, 0, at)).size).toBe(1);
      expect(new Set(readAll(next, at, 0)).size).toBe(1);
    }
    expect(next).not.toEqual(hilly);
  });
  it("гора росте одним дотиком на всю висоту, а повтор її не нагромаджує", () => {
    const brush = { center: [0, 0, 0] as const, radius: 7000, hardness: 0.3, strength: 6000 };
    const once = merge(flat, sculptTerrain(flat, "mountain", { ...brush, center: [0, 0, 0] }));
    expect(findGroundHeight(once, 0, 0)).toBeGreaterThan(5000);
    expect(findGroundHeight(once, 7000, 7000)).toBe(0);
    expect(sculptTerrain(once, "mountain", { ...brush, center: [0, 0, 0] })).toEqual([]);
  });
  it("піднімає під пензлем і не чіпає решти", () => {
    const next = merge(flat, sculptTerrain(flat, "raise", { center: [-4000, 0, -4000], radius: 2500, hardness: 1, strength: 600 }));
    expect(readAll(next, -4000, -4000)).toEqual([600]);
    expect(next[3]).toBe(flat[3]);
  });
  it("повна сила вирівнює до вказаної висоти, згладжування зменшує перепад", () => {
    const next = merge(hilly, sculptTerrain(hilly, "flatten", { center: [-4000, 0, -4000], radius: 3000, hardness: 1, strength: 1000 }, 700));
    expect(readAll(next, -4000, -4000)).toEqual([700]);
    const range = (tiles: TerrainNode[]) => Math.max(...tiles[0].heights) - Math.min(...tiles[0].heights);
    expect(range(merge(hilly, sculptTerrain(hilly, "smooth", { center: [-4000, 0, -4000], radius: 9000, hardness: 1, strength: 1000 })))).toBeLessThan(range(hilly));
    expect(sculptTerrain(flat, "smooth", { center: [0, 0, 0], radius: 3000, hardness: 1, strength: 1000 })).toEqual([]);
  });
  it("край пензля сходить нанівець", () => {
    expect(findBrushWeight(0, 100, 0)).toBe(1);
    expect(findBrushWeight(100, 100, 1)).toBe(0);
    expect(findBrushWeight(75, 100, 0.5)).toBe(0.5);
  });
  it("схил веде рівно від точки до точки", () => {
    const next = merge(flat, slopeTerrain(flat, [-6000, 0, -4000], [-2000, 2000, -4000], 3000, 1));
    expect(readAll(next, -4000, -4000)).toEqual([1000]);
    expect(slopeTerrain(flat, [0, 0, 0], [0, 9, 0], 1000, 1)).toEqual([]);
  });
  it("майданчик під хатою рівний, а далеко земля та сама", () => {
    const next = merge(hilly, levelTerrain(hilly, [[-6000, -6000], [-3000, -6000], [-3000, -3000], [-6000, -3000]], 400, 500, 1500));
    expect(readAll(next, -5000, -4000)).toEqual([400]);
    expect(readAll(next, 7000, 7000)).toEqual(readAll(hilly, 7000, 7000));
  });
  it("фарба лягає в клітинки під пензлем", () => {
    const [tile] = paintTerrain(flat, [-4500, 0, -4500], 400, "mud");
    expect([...tile.paint].filter((code) => code === findPaintCode("mud"))).toHaveLength(1);
    expect(paintTerrain(flat, [-4500, 0, -4500], 400, "grass")).toEqual([]);
  });
});

describe("нова земля", () => {
  it.each([["north", [-8000, -16_000], [-8000, -8000]], ["south", [-8000, 8000], [-8000, 8000]], ["west", [-16_000, -8000], [-8000, -8000]], ["east", [8000, -8000], [8000, -8000]]] as const)("%s продовжує край без сходинки", (side, corner, seam) => {
    let next = 0;
    const added = extendTerrain(hilly, side, () => `new-${(next += 1)}`);
    expect(added).toHaveLength(2);
    expect([added[0].at[0], added[0].at[2]]).toEqual(corner);
    const all = [...hilly, ...added];
    expect(new Set(readAll(all, seam[0] + (side === "north" || side === "south" ? 3000 : 0), seam[1] + (side === "north" || side === "south" ? 0 : 3000))).size).toBe(1);
  });
  it("без землі продовжувати нічого", () => expect(extendTerrain([], "east", () => "x")).toEqual([]));
});

describe("речі їдуть за землею", () => {
  const changed = sculptTerrain(flat, "raise", { center: [-4000, 0, -4000], radius: 3000, hardness: 0.9, strength: 800 });
  const zone = (id: string, use: "danger" | "interior"): WorldNode => ({ id, kind: "zone", at: [-4000, -300, -4000], yaw: 0, size: [2000, 3000, 2000], use });
  it("ящик і зона небезпеки піднялися, решта на місці", () => {
    const nodes = [
      buildCrate("on-ground", [-4000, 0, -4000]), zone("danger", "danger"), zone("home", "interior"), buildCrate("upstairs", [-4000, 3000, -4000]), buildCrate("far", [4000, 0, 4000]),
      { ...buildCrate("locked", [-4000, 0, -4000]), isLocked: true as const }, buildTestWall("wall", { at: [-4000, 0, -4000] }), buildCrate("untouched", [-7500, 0, -7500]),
    ];
    expect(followTerrain(nodes, flat, changed).map(({ id, at }) => [id, at[1]])).toEqual([["on-ground", 800], ["danger", 500]]);
  });
  it("точка на землі після зсуву стоїть на землі, а на підлозі, в печері й за краєм мапи тримає свою висоту", () => {
    const land = [...changed, ...flat];
    expect(keepOnGround(land, [-7500, 0, -4000], [-4000, 0, -4000])).toEqual([-4000, 800, -4000]);
    expect(keepOnGround(land, [-4000, 800, -4000], [4000, 800, 4000])).toEqual([4000, 0, 4000]);
    expect(keepOnGround(land, [4000, 3000, 4000], [-4000, 3000, -4000])).toEqual([-4000, 3000, -4000]);
    expect(keepOnGround(land, [4000, -2000, 4000], [-4000, -2000, -4000])).toEqual([-4000, -2000, -4000]);
    expect(keepOnGround(land, [4000, 0, 4000], [90_000, 0, 0])).toEqual([90_000, 0, 0]);
  });
  it("поза землею висоти немає", () => {
    expect(findGroundHeight(flat, 90_000, 0)).toBeNull();
    expect(findGroundHeight(flat, 4000, 4000)).toBe(0);
  });
});
