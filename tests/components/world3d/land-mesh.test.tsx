import { Raycaster, Vector3, type Mesh, type Object3D } from "three";
import { describe, expect, it, vi } from "vitest";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { paintTerrain, sculptTerrain } from "@/rules/world3d/edit/terrain-brush";
import { runSlice, type Steps } from "@/rules/world3d/movement/steps";
import { EMPTY_RUNTIME, type BridgeNode, type CutNode, type PropNode, type RoofNode, type TerrainNode, type WaterNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

/// Дві плитки по 16 м: дно, урвище на п'ять метрів і берег; шов проходить по x = 0.
const tiles = buildTerrainTiles({ corner: [-16_000, 0, -8000], tiles: [2, 1], side: 16, cell: 1000, findHeight: (x, z) => (z > 1500 ? 5000 : 0) + (x > 9000 ? 300 : 0), findPaint: (x) => (x > 6000 ? "gravel" : "grass") });
const water: WaterNode = { id: "pond", kind: "water", at: [-9000, 300, -4000], yaw: 0, size: [6000, 4000], style: "lake" } as WaterNode;
const rock = { id: "rock", kind: "prop", model: "boulder", at: [8000, 0, -4000], yaw: 20, scale: 1 } as PropNode;
const world: WorldNode[] = [...tiles, water, rock];
const bridge: BridgeNode = { id: "bridge", kind: "bridge", at: [-4000, 4600, 1500], yaw: 0, size: [3000, 300, 6000], style: "planks", rise: 0 };
const cut: CutNode = { id: "cellar", kind: "cut", at: [5000, -2500, -4000], yaw: 30, size: [4000, 2500, 3000] };
const vault: RoofNode = { id: "hall", kind: "roof", shape: "vault", at: [-6000, 0, 1000], yaw: 0, size: [8000, 7000, 8000], pitch: 0, material: "stone" };
const gable: RoofNode = { ...vault, id: "barn", shape: "gable", at: [-12000, 3000, -6000], size: [3000, 1500, 3000] };

/// Гребінь в одну точку завширшки.
const ridge: WorldNode[] = buildTerrainTiles({ corner: [-8000, 0, -8000], tiles: [1, 1], side: 16, cell: 1000, findHeight: (x, z) => (z !== 0 ? 0 : Math.round(x / 1000) % 2 ? 7500 : 9500), findPaint: () => "rock" });

const createWorld = (isLight = false) => {
  const shared = createSharedUniforms();
  return new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) }, isLight);
};
const openWorld = (nodes: readonly WorldNode[], isLight = false) => {
  const mesh = createWorld(isLight);
  mesh.show(nodes, EMPTY_RUNTIME);
  mesh.land.isLate = true;
  return mesh;
};
const readMesh = ({ geometry }: Mesh) => [...Object.keys(geometry.attributes).sort().map((name) => `${name}:${Array.from(geometry.getAttribute(name).array).join()}`), Array.from(geometry.index?.array ?? []).join()].join("|");
const listMeshes = (root: Object3D) => { const found: Mesh[] = []; root.traverse((part) => { if ((part as Mesh).isMesh) found.push(part as Mesh); }); return found; };
const readLand = ({ land }: WorldMesh) => [...listMeshes(land.root).map(readMesh).sort(), Array.from(land.ground.map!.texture.image.data as Uint8Array).join()];
const finishLand = ({ land }: WorldMesh) => { while (land.isBusy) land.advance(1000); };
const expectAsFresh = (mesh: WorldMesh, nodes: readonly WorldNode[], isLight = false) => {
  const [late, fresh] = [readLand(mesh), readLand(openWorld(nodes, isLight))];
  expect(late.length).toBe(fresh.length);
  expect(late.every((part, at) => part === fresh[at])).toBe(true);
};
const swapTiles = (nodes: readonly WorldNode[], work: (terrains: TerrainNode[]) => TerrainNode[]) => {
  const changed = new Map(work(nodes.filter((node): node is TerrainNode => node.kind === "terrain")).map((node) => [node.id, node]));
  return nodes.map((node) => changed.get(node.id) ?? node);
};
const raise = (nodes: readonly WorldNode[], x: number, z: number, strength = 900) => swapTiles(nodes, (terrains) => sculptTerrain(terrains, "raise", { center: [x, 0, z], radius: 2500, hardness: 0.5, strength }));

it("гребінь малює там само, де його тримає правило", () => {
  const { land } = openWorld(ridge);
  const [hit] = new Raycaster(new Vector3(2, 50, 0.001), new Vector3(0, -1, 0)).intersectObject(land.root);
  expect(land.ground.findHeight(2, 0)).toBe(9.5);
  expect(Math.abs(hit.point.y - 9.5)).toBeLessThan(0.05);
});

describe("земля після правки така сама, як складена наново", () => {
  const edits: [string, readonly WorldNode[], (nodes: readonly WorldNode[]) => WorldNode[]][] = [
    ["горб посеред плитки", world, (nodes) => raise(nodes, -8000, -3000)],
    ["горб на шві плиток", world, (nodes) => raise(nodes, 0, 1000)],
    ["фарба під урвищем", world, (nodes) => swapTiles(nodes, (terrains) => paintTerrain(terrains, [-3000, 0, 1500], 3000, "rock"))],
    ["новий міст над урвищем", world, (nodes) => [...nodes, bridge]],
    ["зсунутий міст", [...world, bridge], (nodes) => nodes.map((node) => (node === bridge ? { ...bridge, at: [3000, 4600, 1500] } : node))],
    ["новий погріб", world, (nodes) => [...nodes, cut]],
    ["зсунутий погріб", [...world, cut], (nodes) => nodes.map((node) => (node === cut ? { ...cut, at: [6000, -2500, -3000] } : node))],
    ["прибраний погріб", [...world, cut], (nodes) => nodes.filter((node) => node !== cut)],
    ["нове склепіння печери", world, (nodes) => [...nodes, vault]],
    ["горб під склепінням", [...world, vault], (nodes) => raise(nodes, -6000, 1500)],
    ["прибране склепіння", [...world, vault], (nodes) => nodes.filter((node) => node !== vault)],
    ["горб на гребені", ridge, (nodes) => raise(nodes, 2000, 0, 1500)],
    ["склепіння біля гребеня", ridge, (nodes) => [...nodes, vault]],
    ["перший дах: за краєм карти з'являються поля", world, (nodes) => [...nodes, gable]],
    ["прибраний останній дах", [...world, gable], (nodes) => nodes.filter((node) => node !== gable)],
    ["зсунута вода", world, (nodes) => nodes.map((node) => (node === water ? { ...water, at: [-6000, 300, -1500] } : node))],
    ["прибрана плитка", world, (nodes) => nodes.filter((node) => node !== tiles[1])],
    ["нова плитка", world.filter((node) => node !== tiles[1]), () => world],
    ["піднята плитка", world, (nodes) => nodes.map((node) => (node === tiles[1] ? { ...tiles[1], at: [tiles[1].at[0], 700, tiles[1].at[2]] } : node))],
  ];
  describe.each([["повний вигляд", false], ["спрощений", true]])("%s", (_, isLight) => {
    it.each(edits)("%s", (_name, before, edit) => {
      const mesh = openWorld(before, isLight);
      const after = edit(before);
      mesh.show(after, EMPTY_RUNTIME, true);
      mesh.show(after, EMPTY_RUNTIME);
      finishLand(mesh);
      expectAsFresh(mesh, after, isLight);
    });
  });
  it("кілька мазків, кинутий посеред доробки й повернення назад", () => {
    const mesh = openWorld(world);
    const [first, second] = [raise(world, -4000, 1500), raise(raise(world, -4000, 1500), 5000, 1500)];
    mesh.show(first, EMPTY_RUNTIME, true);
    mesh.show(first, EMPTY_RUNTIME);
    mesh.land.advance(0);
    expect(mesh.land.isBusy).toBe(true);
    mesh.show(second, EMPTY_RUNTIME, true);
    expect(mesh.land.isBusy).toBe(false);
    mesh.show(second, EMPTY_RUNTIME);
    finishLand(mesh);
    expectAsFresh(mesh, second);
    mesh.show(world, EMPTY_RUNTIME, true);
    mesh.show(world, EMPTY_RUNTIME);
    finishLand(mesh);
    expectAsFresh(mesh, world);
  });
});

describe("земля без печер для лук", () => {
  it("лишається тим самим обʼєктом, доки землю не змінено", () => {
    const mesh = openWorld([...world, vault]);
    const { open } = mesh.land;
    expect(mesh.land.open).toBe(open);
    mesh.show(raise([...world, vault], -9000, 5000), EMPTY_RUNTIME);
    expect(mesh.land.open).not.toBe(open);
  });
});

describe("посеред мазка", () => {
  it("рельєф уже новий, скель над ним нема, а далекі скелі й мапа ґрунту старі", () => {
    const mesh = openWorld(world);
    const before = { ground: mesh.ground, map: mesh.ground.map, skins: listMeshes(mesh.land.root).length };
    const after = raise(world, -4000, 1500, 2000);
    mesh.show(after, EMPTY_RUNTIME, true);
    expect(mesh.ground).not.toBe(before.ground);
    expect(mesh.ground.map).toBe(before.map);
    expect(mesh.ground.findHeight(-4, 0.5)).toBeGreaterThan(1);
    expect(listMeshes(mesh.land.root)).toHaveLength(before.skins);
    const spots = listMeshes(mesh.land.root).filter(({ geometry }) => geometry.getAttribute("shade")).flatMap(({ geometry }) => Array.from(geometry.index!.array, (corner) => new Vector3().fromBufferAttribute(geometry.getAttribute("position") as never, corner)));
    const isShown = (from: number, to: number) => spots.some(({ x, z }) => x > from && x < to && z > 0 && z < 3);
    expect([isShown(-5, -3), isShown(10, 14)]).toEqual([false, true]);
  });
  it("фарбу видно одразу, а стара мапа ґрунту лишається як була", () => {
    const mesh = openWorld(world);
    const { map } = mesh.ground;
    const old = Array.from(map!.texture.image.data as Uint8Array);
    const after = swapTiles(world, (terrains) => paintTerrain(terrains, [-9000, 0, 5000], 2500, "rock"));
    mesh.show(after, EMPTY_RUNTIME, true);
    expect(mesh.ground.map).not.toBe(map);
    expect(Array.from(mesh.ground.map!.texture.image.data as Uint8Array)).not.toEqual(old);
    expect(Array.from(map!.texture.image.data as Uint8Array)).toEqual(old);
  });
});

describe("показ порціями", () => {
  const runSome = (steps: Steps<void>, count: number) => { for (let step = 0; step < count; step += 1) if (steps.next().done) return; };
  it("дає те саме, що й за один раз, а доробка йде між кадрами й каже, коли скінчила", () => {
    const mesh = createWorld();
    const steps = mesh.showSteps(world, EMPTY_RUNTIME);
    while (!runSlice(steps, 1));
    expectAsFresh(mesh, world);
    mesh.land.isLate = true;
    mesh.show(raise(world, 0, 0), EMPTY_RUNTIME);
    const turns: boolean[] = [];
    while (mesh.land.isBusy) turns.push(mesh.land.advance(1));
    expect(turns.at(-1)).toBe(true);
    expect(turns.slice(0, -1)).not.toContain(true);
    expect(turns.length).toBeGreaterThan(1);
  });
  it.each([1, 3, 40, 400])("кинутий на кроці %i, наступний показ складає все", (count) => {
    const mesh = createWorld();
    runSome(mesh.showSteps(world, EMPTY_RUNTIME), count);
    mesh.show(world, EMPTY_RUNTIME);
    finishLand(mesh);
    expectAsFresh(mesh, world);
    expect(readBuilt(mesh)).toEqual(readBuilt(openWorld(world)));
  });
  it("файли моделей, що приїхали посеред показу, чекають його кінця", () => {
    const mesh = createWorld();
    const redraw = vi.spyOn(mesh as unknown as { redrawModels: () => Steps<void> }, "redrawModels");
    const steps = mesh.showSteps(world, EMPTY_RUNTIME);
    runSome(steps, 5);
    mesh.refresh();
    mesh.refresh();
    expect(redraw).not.toHaveBeenCalled();
    while (!runSlice(steps, 1000));
    expect(redraw).toHaveBeenCalledTimes(1);
    mesh.refresh();
    expect(redraw).toHaveBeenCalledTimes(2);
  });
  it.each(["посеред показу", "після того, як показ кинули"])("файли моделей, що приїхали %s, не губляться в наступному показі", (moment) => {
    const mesh = createWorld();
    const redraw = vi.spyOn(mesh as unknown as { redrawModels: () => Steps<void> }, "redrawModels");
    const steps = mesh.showSteps(world, EMPTY_RUNTIME);
    runSome(steps, 5);
    if (moment === "посеред показу") { mesh.refresh(); runSome(steps, 5); }
    else mesh.refresh();
    const other = world.slice(0, -1);
    mesh.show(other, EMPTY_RUNTIME);
    expect(redraw).toHaveBeenCalledTimes(1);
    finishLand(mesh);
    expectAsFresh(mesh, other);
  });
});

const readBuilt = (mesh: WorldMesh) => mesh.root.children.filter((part) => part !== mesh.land.root).flatMap(listMeshes).map(readMesh).sort();

describe("викопана яма", () => {
  it.each([[0, false], [30, false], [0, true], [30, true]])("на кутах довкола неї немає дірок у небо (поворот %i, легкий профіль %s)", (yaw, isLight) => {
    /// Краї не лягають на сітку землі, тож вирізані клітинки заходять за яму на 20 см.
    const pit: CutNode = { ...cut, yaw, size: [3600, 2500, 2600] };
    const { land } = openWorld([...tiles, pit], isLight);
    land.root.updateMatrixWorld(true);
    const holes: string[] = [];
    for (const [sideX, sideZ] of [[-1, -1], [1, -1], [1, 1], [-1, 1]])
      for (let outX = 0.03; outX < 0.6; outX += 0.08)
        for (let outZ = 0.03; outZ < 0.6; outZ += 0.08) {
          const from = new Vector3(sideX * (pit.size[0] / 2000 + outX), 20, sideZ * (pit.size[2] / 2000 + outZ)).applyAxisAngle(new Vector3(0, 1, 0), (yaw * Math.PI) / 180);
          from.x += pit.at[0] / 1000;
          from.z += pit.at[2] / 1000;
          if (!new Raycaster(from, new Vector3(0, -1, 0)).intersectObject(land.root).length) holes.push(`${sideX * outX} ${sideZ * outZ}`);
        }
    expect(holes).toEqual([]);
  }, 20_000);
});
