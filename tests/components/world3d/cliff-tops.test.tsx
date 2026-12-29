import { describe, expect, it } from "vitest";
import { MeshBasicMaterial, Vector3 } from "three";
import { readGround } from "@/components/games/world3d/build-terrain";
import { carveCliffs, hideCliffs, type CliffDetail, type Cliffs } from "@/components/games/world3d/draw-cliffs";
import { LandMesh, type WorldMaterials } from "@/components/games/world3d/land-mesh";
import { finishSteps } from "@/rules/world3d/movement/steps";
import { sculptTerrain } from "@/rules/world3d/edit/terrain-brush";
import type { TerrainNode, WorldNode } from "@/rules/world3d/nodes";
import { isSteep } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { buildTerrainTiles, smooth } from "@/rules/world3d/templates/terrain";

/// Гострий скельний ріг: за його краєм немає землі, на яку брила могла б спертися.
const buildSpur = (): WorldNode[] => buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [2, 2], side: 32, cell: 500, findPaint: () => "rock",
  findHeight: (x, z) => 7000 * smooth(1800, 600, Math.max(Math.abs(x + z) / 1.4 - z / 6, z - 9000)) });
const [REACH, STEP] = [1.6, 0.4];
/// Метри: настільки може висіти чи тонути річ, поставлена на землю.
const SAME = 0.05;

const SPIRES = { "похилий горб": [4000, 1000, 2], "шпиль": [1500, 3200, 1], "шпиль у кілька дотиків": [2600, 900, 5], "голка": [900, 12_000, 1] } as const;
type Spire = keyof typeof SPIRES;
/// Шпиль, піднятий пензлем редактора посеред рівного поля; вершина не збігається з кутом клітинки.
function raiseSpire(spire: Spire, cell: number): TerrainNode[] {
  const [radius, strength, touches] = SPIRES[spire];
  let tiles = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [2, 2], side: 16_000 / cell, cell, findPaint: () => "rock", findHeight: () => 0 });
  for (let touch = 0; touch < touches; touch += 1) tiles = sculptTerrain(tiles, "raise", { center: [5300, 0, 4800], radius, hardness: 0, strength });
  return tiles;
}

/// Середини всіх намальованих трикутників і їхні кути.
function listDrawnPoints(nodes: WorldNode[], isLight: boolean): Vector3[] {
  const material = new MeshBasicMaterial();
  const land = new LandMesh({ solid: material, terrain: material, shadows: {} } as unknown as WorldMaterials, isLight, "high");
  finishSteps(land.show(nodes, true));
  return land.lands.flatMap(({ geometry }) => {
    const [position, index] = [geometry.getAttribute("position"), geometry.getIndex()!];
    return Array.from({ length: index.count / 3 }, (_, triangle) => [0, 1, 2].map((side) => new Vector3().fromBufferAttribute(position, index.getX(triangle * 3 + side))))
      .flatMap((corners) => [...corners, corners.reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(3)]);
  });
}

/// На скільки найвища точка кожної брили вища за найвищу землю поруч із нею.
function listOverhangs(nodes: WorldNode[], detail: CliffDetail): number[] {
  const ground = readGround(nodes);
  const { geometry, blocks } = finishSteps(carveCliffs(ground, ground.terrains, detail));
  const position = geometry!.getAttribute("position");
  return [...blocks.values()].map(({ corners: [from, to] }) => {
    let most = -Infinity;
    for (let corner = from; corner < to; corner += 1) most = Math.max(most, position.getY(corner) - findHighestNear(ground, position.getX(corner), position.getZ(corner)));
    return most;
  });
}

function findHighestNear(ground: ReturnType<typeof readGround>, x: number, z: number): number {
  let highest = -Infinity;
  for (let dx = -REACH; dx <= REACH; dx += STEP) for (let dz = -REACH; dz <= REACH; dz += STEP) if (Math.hypot(dx, dz) <= REACH) highest = Math.max(highest, ground.findHeight(x + dx, z + dz) ?? Infinity);
  return highest;
}

describe("верх урвища", () => {
  it.each([["ріг", "light"], ["ріг", "high"], ["ріг", "ultra"], ["соляна печера", "light"]] as const)("жодна брила не стирчить пластиною в небо: %s, %s", (place, detail) => {
    const overhangs = listOverhangs(place === "ріг" ? buildSpur() : buildWorldFromTemplate("salt").nodes, detail);
    expect(overhangs.length).toBeGreaterThan(100);
    expect(overhangs.filter((over) => over > 0.8)).toEqual([]);
  });
});

/// Кути й середини граней, які облягають самі верхівки.
function listCrownPoints({ geometry, blocks }: ReturnType<typeof carve>): Vector3[] {
  const [position, index] = [geometry!.getAttribute("position"), geometry!.getIndex()!];
  return [...blocks].filter(([key]) => key.startsWith("crown")).flatMap(([, { triangles: [from, to] }]) => Array.from({ length: (to - from) / 3 }, (_, triangle) => {
    const corners = [0, 1, 2].map((side) => new Vector3().fromBufferAttribute(position, index.getX(from + triangle * 3 + side)));
    return [...corners, corners.reduce((sum, corner) => sum.add(corner), new Vector3()).divideScalar(3)];
  }).flat());
}

const carve = (nodes: WorldNode[], detail: CliffDetail, before?: Cliffs) => {
  const ground = readGround(nodes);
  return finishSteps(carveCliffs(ground, ground.terrains, detail, before));
};

describe("камінь на гострій верхівці", () => {
  const cases = ([["шпиль", 1000], ["голка", 500], ["голка", 1000]] as const).flatMap(([spire, cell]) => (["light", "high", "ultra"] as const).map((detail) => [spire, cell, detail] as const));
  it.each(cases)("дістає до самої вершини й не підіймає місць, де можна стати: %s, клітинка %i мм, %s", (spire, cell, detail) => {
    const nodes = raiseSpire(spire, cell);
    const { findHeight } = readGround(nodes);
    const points = listCrownPoints(carve(nodes, detail));
    const top = Math.max(...nodes.flatMap(({ heights }) => heights)) / 1000;
    const highest = Math.max(...points.map(({ y }) => y));
    expect(top - highest).toBeLessThan(0.2);
    expect(highest - top).toBeLessThanOrEqual(SAME);
    const slope = (x: number, z: number) => Math.hypot(findHeight(x + 0.01, z)! - findHeight(x, z)!, findHeight(x, z + 0.01)! - findHeight(x, z)!) / 0.01;
    expect(points.filter(({ x, y, z }) => !isSteep({ slope: slope(x, z) }) && y - findHeight(x, z)! > SAME)).toEqual([]);
  });

  it.each(["mill", "salt"] as const)("на схилах без гострих вершин нічого не додає: %s", (place) => {
    expect([...carve(buildWorldFromTemplate(place).nodes, "light").blocks.keys()].filter((key) => key.startsWith("crown"))).toEqual([]);
  }, 20_000);

  it.each([["під вершиною", 0], ["збоку", 1700]])("над близькою печерою шапки немає, її низ стирчав би зі стелі: %s", (_, aside) => {
    const nodes = raiseSpire("шпиль", 1000);
    const top = Math.max(...nodes.flatMap(({ heights }) => heights));
    const cut = (depth: number): WorldNode => ({ id: "cave", kind: "cut", at: [5000 + aside, top - depth - 1000, 5000], yaw: 0, size: [1600, 1000, 1600] });
    expect(listCrownPoints(carve([...nodes, cut(5000)], "high")).length).toBeGreaterThan(20);
    for (const depth of [2000, 2700]) expect(listCrownPoints(carve([...nodes, cut(depth)], "high"))).toEqual([]);
  });

  it("після правки землі поруч часткове перерізання дає те саме, що повне", () => {
    const nodes = raiseSpire("шпиль", 1000);
    const edited = sculptTerrain(nodes, "raise", { center: [6600, 0, 4800], radius: 900, hardness: 0, strength: 700 });
    const [before, full] = [carve(nodes, "high"), carve(edited, "high")];
    hideCliffs(before, ({ minX, maxX }) => maxX > 5 && minX < 9);
    const partial = carve(edited, "high", before);
    expect(before.blocks.size).toBeGreaterThan(0);
    expect([...partial.blocks.keys()].sort()).toEqual([...full.blocks.keys()].sort());
    const sort = (points: Vector3[]) => points.map((point) => point.toArray().map((part) => part.toFixed(4)).join(" ")).sort();
    expect(listCrownPoints(full).length).toBeGreaterThan(20);
    expect(sort(listCrownPoints(partial))).toEqual(sort(listCrownPoints(full)));
  });
});

describe("намальована земля", () => {
  const cases = (Object.keys(SPIRES) as Spire[]).flatMap((spire) => [500, 1000].flatMap((cell) => [true, false].map((isLight) => [spire, cell, isLight] as const)));
  it.each(cases)("лежить там само, де в правилах, аж до верхівки: %s, клітинка %i мм, легкий профіль %s", (spire, cell, isLight) => {
    const nodes = raiseSpire(spire, cell);
    const { findHeight } = readGround(nodes);
    const points = listDrawnPoints(nodes, isLight);
    const top = Math.max(...nodes.flatMap(({ heights }) => heights)) / 1000;
    expect(top).toBeGreaterThan(1);
    expect(Math.abs(Math.max(...points.map(({ y }) => y)) - top)).toBeLessThanOrEqual(SAME);
    expect(points.filter(({ x, y, z }) => Math.abs(y - findHeight(x, z)!) > SAME)).toEqual([]);
  });
});
