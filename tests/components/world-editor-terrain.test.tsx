// @vitest-environment node
import { Mesh, type Object3D } from "three";
import { describe, expect, it, vi } from "vitest";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { sculptTerrain } from "@/rules/world3d/edit/terrain-brush";
import { EMPTY_RUNTIME, type TerrainNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const PIT: WorldNode = { id: "cellar", kind: "cut", at: [-8000, -4000, -8000], yaw: 0, size: [4000, 9000, 4000] };
const TILES = buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [2, 2], side: 32, cell: 1000, findHeight: (x) => (x > 6000 ? 5000 : 0), findPaint: () => "grass" });

function openWorld() {
  const shared = createSharedUniforms();
  return new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
}

const listMeshes = (root: Object3D) => { const meshes: Mesh[] = []; root.traverse((item) => { if (item instanceof Mesh) meshes.push(item); }); return meshes; };
const readShape = (world: WorldMesh) => listMeshes(world.root).map(({ geometry, castShadow }) => [castShadow, ...["position", "normal"].map((name) => Array.from(geometry.getAttribute(name).array).join())].join("|")).sort();
const raise = (tiles: readonly TerrainNode[], x: number, z: number) => {
  const changed = sculptTerrain(tiles, "raise", { center: [x, 0, z], radius: 4000, hardness: 0.5, strength: 1500 });
  return tiles.map((tile) => changed.find(({ id }) => id === tile.id) ?? tile);
};

describe("правка рельєфу", () => {
  it("мазок перебудовує лише свою плитку й звільняє стару геометрію", () => {
    const world = openWorld();
    world.show([...TILES, PIT], EMPTY_RUNTIME);
    const before = new Map(listMeshes(world.root).map((mesh) => [mesh.geometry, vi.spyOn(mesh.geometry, "dispose")]));
    const map = world.ground.map;
    world.show([...raise(TILES, 16_000, 16_000), PIT], EMPTY_RUNTIME, true);
    const added = listMeshes(world.root).filter(({ geometry }) => !before.has(geometry));
    const freed = [...before.values()].filter((dispose) => dispose.mock.calls.length);
    expect(added).toHaveLength(2);
    expect(freed).toHaveLength(2);
    expect(world.ground.map).toBe(map);
    expect(world.ground.findHeight(16, 16)).toBeCloseTo(6.5, 1);
  });

  it.each([["далеко від краю", 16_000, 0], ["біля краю", 4500, 1]])("кінець мазка %s (x = %i) перебудовує сусідніх плиток: %i", (_, x, rebuilt) => {
    const world = openWorld();
    const stroke = raise(TILES, x, 16_000);
    world.show(TILES, EMPTY_RUNTIME);
    world.show(stroke, EMPTY_RUNTIME, true);
    const before = new Set(listMeshes(world.root).map(({ geometry }) => geometry));
    world.show(stroke, EMPTY_RUNTIME);
    expect(listMeshes(world.root).filter(({ geometry }) => !before.has(geometry))).toHaveLength(rebuilt);
  });

  it.each([["посеред плитки", 16_000, 16_000], ["біля сусіда", 4500, 16_000], ["на стику чотирьох", 0, 0], ["на краю світу", 31_000, 10_000], ["над погребом", -8000, -8000]])("після жесту %s світ такий самий, як зібраний з нуля", (_, x, z) => {
    const world = openWorld();
    world.show([...TILES, PIT], EMPTY_RUNTIME);
    const once = raise(TILES, x, z);
    world.show([...once, PIT], EMPTY_RUNTIME, true);
    const done = [...raise(once, x, z), PIT];
    world.show(done, EMPTY_RUNTIME, true);
    world.show(done, EMPTY_RUNTIME);
    const fresh = openWorld();
    fresh.show(done, EMPTY_RUNTIME);
    expect(readShape(world)).toEqual(readShape(fresh));
    expect(world.ground.map!.texture.image.data).toEqual(fresh.ground.map!.texture.image.data);
  });

  it("скасований жест повертає землю, а прибрана плитка зникає", () => {
    const world = openWorld();
    world.show([...TILES, PIT], EMPTY_RUNTIME);
    const shape = readShape(world);
    world.show([...raise(TILES, 0, 0), PIT], EMPTY_RUNTIME, true);
    world.show([...TILES, PIT], EMPTY_RUNTIME);
    expect(readShape(world)).toEqual(shape);
    const fresh = openWorld();
    fresh.show(TILES.slice(1), EMPTY_RUNTIME);
    world.show(TILES.slice(1), EMPTY_RUNTIME);
    expect(readShape(world)).toEqual(readShape(fresh));
  });
});
