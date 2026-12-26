// @vitest-environment node
import { Mesh, type Object3D } from "three";
import { describe, expect, it, vi } from "vitest";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { Waters } from "@/components/games/world3d/water";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { digCourse, planRiver } from "@/rules/world3d/edit/river-course";
import { sculptTerrain } from "@/rules/world3d/edit/terrain-brush";
import { EMPTY_RUNTIME, type TerrainNode, type WaterNode, type WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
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
    expect(added).toHaveLength(1);
    expect(freed).toHaveLength(1);
    expect(world.ground.map).toBe(map);
    expect(world.ground.findHeight(16, 16)).toBeCloseTo(6.5, 1);
  });

  it.each([["далеко від краю", 16_000], ["біля краю", 4500]])("кінець мазка %s (x = %i) додає лише кручі своєї плитки, землю не чіпає", (_, x) => {
    const world = openWorld();
    const stroke = raise(TILES, x, 16_000);
    world.show(TILES, EMPTY_RUNTIME);
    world.show(stroke, EMPTY_RUNTIME, true);
    const before = new Set(listMeshes(world.root).map(({ geometry }) => geometry));
    world.show(stroke, EMPTY_RUNTIME);
    expect(listMeshes(world.root).filter(({ geometry }) => !before.has(geometry))).toHaveLength(1);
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
  }, 40_000);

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

  it.each([["поставлений", 1], ["прибраний", 0]])("%s ставок на краю світу лишає ту саму далину, що й світ із нуля", (_, kept) => {
    const pond: WorldNode = { id: "pond", kind: "water", at: [28_000, 5500, 0], yaw: 0, size: [8000, 0, 12_000], style: "still" };
    const steps = kept ? [TILES, [...TILES, pond]] : [[...TILES, pond], TILES];
    const world = openWorld();
    steps.forEach((nodes) => world.show(nodes, EMPTY_RUNTIME));
    const fresh = openWorld();
    fresh.show(steps[1], EMPTY_RUNTIME);
    expect(readShape(world)).toEqual(readShape(fresh));
  });
});

describe("збережена вода", () => {
  const isWater = (node: WorldNode): node is WaterNode => node.kind === "water";
  const build = (nodes: readonly WorldNode[], passBy: readonly WorldNode[] = nodes) => {
    vi.stubGlobal("requestAnimationFrame", () => 0);
    const [world, waters] = [openWorld(), new Waters(createSharedUniforms(), { solid: createWorldMaterial(createSharedUniforms(), "solid") })];
    for (const shown of [passBy, nodes]) { world.show(shown, EMPTY_RUNTIME); waters.show(shown.filter(isWater), world.ground); }
    waters.finish();
    return [...readShape(world), ...listMeshes(waters.root).map(({ geometry }) => Object.entries(geometry.attributes).map(([name, { array }]) => name + Array.from(array).join()).sort().join("|"))];
  };
  const dig = () => {
    const course = planRiver(TILES, [], { from: [20_000, -20_000], to: [-20_000, 14_000], y: 5000, above: 600, deep: 1500 });
    const dug = digCourse(TILES, course);
    const waters = course.reaches.map(({ center, surface, size }, index): WaterNode => ({ id: `reach-${index}`, kind: "water", at: [center[0], surface - 1500, center[1]], yaw: 0, size: [size[0], 1500, size[1]], style: "river" }));
    return [...TILES.map((tile) => dug.find(({ id }) => id === tile.id) ?? tile), ...waters];
  };
  const straight: WorldNode[] = [
    ...buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [2, 2], side: 32, cell: 1000, findHeight: (x) => (Math.abs(x) < 3500 ? -1500 : 0), findPaint: () => "grass" }),
    { id: "river", kind: "water", at: [0, -1500, 0], yaw: 0, size: [7000, 1100, 60_000], style: "river" },
  ];

  /// Стрімкий круглий берег і рівне дно: так ставки копали раніше.
  const pit: WorldNode[] = [
    ...buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [2, 2], side: 32, cell: 1000, findHeight: (x, z) => (Math.hypot(x, z) < 8000 ? -4000 : 0), findPaint: () => "grass" }),
    { id: "pond", kind: "water", at: [0, -4000, 0], yaw: 0, size: [16_000, 1500, 16_000], style: "still" },
  ];

  it.each([["річка — рівний жолоб зі старої сцени", straight], ["річка звивиста через урвище", dig()], ["ставок зі стрімким берегом зі старої сцени", pit]])("%s: після читання й перебудови геометрія та сама", (_, saved) => {
    const read = saved.map((node) => parseWorldNode(JSON.parse(JSON.stringify(node)))).filter((node) => node !== null);
    expect(read).toEqual(saved);
    const tiles = read.filter((node): node is TerrainNode => node.kind === "terrain");
    const edited = [...raise(tiles, 0, 0), ...read.filter(isWater)];
    const shape = build(saved);
    expect(build(read, edited)).toEqual(shape);
    expect(build(edited)).not.toEqual(shape);
  }, 40_000);
});
