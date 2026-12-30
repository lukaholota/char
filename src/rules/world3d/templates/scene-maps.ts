import { applyEdits, type MakeId } from "../edit/document";
import { findNodeBox, findPivot } from "../edit/node-box";
import { placeAssembly } from "../edit/presets";
import { scatterProps } from "../edit/scatter";
import { VIGNETTES } from "../edit/vignette-sets";
import { buildVignette } from "../edit/vignettes";
import { DEFAULT_WORLD_SETTINGS, type TerrainPaint, type WorldDocument, type WorldNode, type WorldSettings } from "../nodes";
import type { PropModel } from "../props";
import type { FlatPoint } from "../edit/outline";
import type { Vec3Mm } from "../units";
import { buildCathedral } from "./cathedral";
import { buildDruidTree } from "./druid";
import { createBlockMaker, createNumbers, furnish } from "./parts";
import { buildTerrainTiles, findNoise, smooth } from "./terrain";
import type { Thing } from "./library-things";

export type Ground = { findHeight: (x: number, z: number) => number; findPaint: (x: number, z: number, height: number, slope: number) => TerrainPaint };
type Forest = { models: readonly PropModel[]; density: number; seed: number; isOpen: (x: number, z: number) => boolean };

const REACH_MM = 46_000;
const FOREST = "Ліс";

export function buildCathedralWorld(): WorldDocument {
  const makeId = createNumbers();
  const isYard = (x: number, z: number) => Math.abs(x) < 20_000 && z > -23_000 && z < 27_000;
  const ground: Ground = {
    findHeight: (x, z) => (isYard(x, z) ? 0 : Math.round(findNoise(x, z, 7000) * 500 * smooth(24_000, 34_000, Math.hypot(x, z)))),
    findPaint: (x, z) => {
      if (Math.abs(x) < 2600 && z > 14_000) return "cobble";
      if (!isYard(x, z)) return findNoise(x, z, 3000) > 0.2 ? "meadow" : "grass";
      return findNoise(x, z, 2100) > 0.25 ? "moss" : findNoise(z, x, 2600) > 0.3 ? "earth" : "grass";
    },
  };
  const world = standAssembly(buildGround(ground, { hour: 17.2 }, [0, 26_000]), buildCathedral(), makeId);
  const yard = [...buildYardWall(makeId), ...buildGraves(makeId)];
  return growForest(applyEdits(world, { put: yard }), ground, { models: ["oak", "birch", "pine", "bush", "fern"], density: 2.2, seed: 7, isOpen: (x, z) => Math.abs(x) < 24_000 && z > -27_000 && z < 31_000 || Math.abs(x) < 4000 && z > 0 }, makeId);
}

function buildYardWall(makeId: MakeId): WorldNode[] {
  const block = createBlockMaker("Цвинтар", makeId);
  const length = 4200;
  const run = (from: FlatPoint, count: number, step: FlatPoint, yaw: number) => Array.from({ length: count }, (_, index) =>
    block([from[0] + step[0] * index, 0, from[1] + step[1] * index], [length - 300, 1100 - (index % 3) * 180, 500], "fieldstone", { yaw }));
  return [
    ...run([-17_900, 25_000], 4, [length, 0], 0), ...run([5300, 25_000], 4, [length, 0], 0),
    ...run([-20_000, -20_500], 11, [0, length], 90), ...run([20_000, -20_500], 6, [0, length], 90), ...run([20_000, 12_900], 3, [0, length], 90),
    ...run([-17_900, -22_600], 10, [length - 100, 0], 0),
  ];
}

function buildGraves(makeId: MakeId): WorldNode[] {
  const block = createBlockMaker("Цвинтар", makeId);
  const stones = [-17_200, -14_700].flatMap((x, column) => [-15_000, -11_500, -8000, -4500, -1000, 2500].map((z, row) =>
    block([x + ((row + column) % 3) * 260, 0, z], [700, 800 + ((row * 3 + column) % 4) * 130, 180], row % 2 ? "fieldstone" : "ashlar", { yaw: 90 + ((row * 7 + column * 5) % 9) - 4 })));
  const things: Thing[] = [
    ["sarcophagus", 16_000, -8000, 90, 0], ["sarcophagus", 16_000, -3000, 84, 0], ["statue", 16_800, 2500, 270, 0],
    ["deadTree", -17_800, 8500, 0, 0], ["deadTree", 17_000, -15_500, 120, 0], ["ruin-column", 15_500, 17_000, 40, 0], ["bush", -18_300, 17_500, 0, 0], ["fern", -13_000, 5500, 0, 0],
    ["brazier", -3600, 23_600, 0, 0], ["brazier", 3600, 23_600, 0, 0],
  ];
  return [...stones, ...furnish("Цвинтар", things, makeId)];
}

const POND = { x: 17_000, z: -17_000, radius: 7000 };
const TREE_PATHS: readonly (readonly FlatPoint[])[] = [
  [[0, 34_000], [-2500, 22_000], [-4000, 13_000]],
  [[-4000, 13_000], [-9000, 9000]], [[-4000, 13_000], [6500, 11_500]], [[-9000, 9000], [-9200, -2700]], [[6500, 11_500], [11_000, -2000], [9800, -8800]], [[-9200, -2700], [-2000, -10_000]],
];

export function buildDruidWorld(): WorldDocument {
  const makeId = createNumbers();
  const fromPond = (x: number, z: number) => Math.hypot(x - POND.x, z - POND.z) + findNoise(x, z, 2400) * 900;
  const ground: Ground = {
    findHeight: (x, z) => {
      const roll = findNoise(x, z, 8000) * 900 * smooth(20_000, 34_000, Math.hypot(x, z));
      return Math.round(roll * smooth(POND.radius, POND.radius + 4000, fromPond(x, z)) - 1100 * smooth(POND.radius, POND.radius - 3500, fromPond(x, z)));
    },
    findPaint: (x, z, height) => {
      if (height < -150) return "gravel";
      if (isNear(x, z, TREE_PATHS, 1000 + findNoise(x, z, 1500) * 350)) return "earth";
      if (Math.hypot(x, z) < 9000 + findNoise(x, z, 2300) * 2500) return "moss";
      return findNoise(x, z, 3100) > 0.15 ? "meadow" : "grass";
    },
  };
  const world = standAssembly(buildGround(ground, { hour: 17 }, [0, 30_000]), buildDruidTree(), makeId);
  const pond: WorldNode[] = [
    { id: makeId("water"), kind: "water", at: [POND.x, -450, POND.z], yaw: 0, size: [15_000, 650, 15_000], style: "still", name: "Ставок" },
    ...furnish("Ставок", [["reeds", 11_800, -19_500, 0, -350], ["reeds", 12_600, -13_000, 90, -350], ["reeds", 21_000, -12_500, 40, -350], ["boulder", 23_500, -20_000, 30, 0], ["stones", 10_500, -16_000, 0, 0], ["mushrooms", 9800, -20_500, 0, 0]], makeId),
  ];
  const isOpen = (x: number, z: number) => Math.hypot(x, z) < 21_000 + findNoise(x, z, 4000) * 3000 || Math.hypot(x - POND.x, z - POND.z) < POND.radius + 1500 || isNear(x, z, TREE_PATHS, 2500);
  return growForest(applyEdits(world, { put: pond }), ground, { models: ["oak", "birch", "pine", "bush", "fern"], density: 3, seed: 11, isOpen }, makeId);
}

const RAVINE_DEPTH_MM = 3600;
const BRIDGE_REACH_MM = 6000;
const LEDGE: Vec3Mm = [17_000, 2600, -13_000];
const findGorgeCentre = (z: number) => 1800 * Math.sin(z / 11_000);

export function buildBridgeWorld(): WorldDocument {
  const makeId = createNumbers();
  const isRoad = (x: number, z: number) => Math.abs(z - smooth(8000, 30_000, Math.abs(x)) * 5000 * Math.sign(x)) < 1900 + findNoise(x, z, 1500) * 400;
  const ground: Ground = {
    findHeight: (x, z) => {
      const across = Math.abs(x - findGorgeCentre(z));
      const bank = smooth(3000, 4800, across);
      const ledge = smooth(9500, 4500, Math.hypot(x - LEDGE[0], z - LEDGE[2])) * LEDGE[1];
      const roll = findNoise(x, z, 6500) * 650 * smooth(9000, 18_000, Math.hypot(x, z));
      return Math.round(bank * (ledge + roll * (1 - ledge / LEDGE[1])) - (1 - bank) * RAVINE_DEPTH_MM);
    },
    findPaint: (x, z, height, slope) => {
      if (height < -2600) return "gravel";
      if (slope > 0.8) return "rock";
      if (isRoad(x, z)) return "earth";
      return findNoise(x, z, 2800) > 0.2 ? "autumn" : findNoise(z, x, 3400) > 0 ? "meadow" : "grass";
    },
  };
  const base = buildGround(ground, { hour: 9.5, windPercent: 45 }, [-27_000, -4000]);
  const block = createBlockMaker("Засідка", makeId);
  const crossing: WorldNode[] = [
    { id: makeId("water"), kind: "water", at: [0, -2900, 0], yaw: 0, size: [9500, 700, 96_000], style: "river", name: "Річка" },
    { id: makeId("bridge"), kind: "bridge", at: [0, 0, 0], yaw: 90, size: [3400, 500, BRIDGE_REACH_MM * 2 + 600], style: "stone", rise: 500, name: "Міст", group: "Міст" },
    block([7600, 0, -3900], [3200, 1100, 600], "fieldstone", { yaw: 12 }), block([-7800, 0, 3700], [2600, 900, 600], "fieldstone", { yaw: -8 }),
  ];
  const cover: Thing[] = [
    ["boulder", 9500, 4200, 20, 0], ["boulder", 14_500, 4600, 130, 0], ["boulder", 13_000, -4300, 70, 0], ["boulder", -10_000, -4200, 200, 0], ["boulder", -15_500, 4300, 0, 0],
    ["log", 12_000, 5900, 84, 0], ["log", -13_000, -5000, 100, 0], ["bush", 7600, 6000, 0, 0], ["bush", 16_800, -4200, 40, 0], ["bush", -7600, -6200, 90, 0], ["bush", 10_600, -6200, 10, 0],
    ["stump", -18_000, -3600, 0, 0], ["deadTree", 7200, 7600, 0, 0], ["rockHeap", 5600, -9800, 30, 0], ["stones", -5800, 8200, 0, 0],
    ["arrowBarrel", 17_800, -13_800, 0, LEDGE[1]], ["bedroll", 19_300, -11_200, 40, LEDGE[1]], ["campfire", 17_200, -12_200, 0, LEDGE[1]], ["boulder", 14_200, -10_800, 60, LEDGE[1] - 300],
  ];
  const dressed = applyEdits(base, { put: [...crossing, ...furnish("Засідка", cover, makeId)] });
  const cart = buildVignette({ vignette: VIGNETTES.lostCart, seed: 3, at: [19_000, 0, 2600], yaw: 75, nodes: dressed.nodes, marks: { group: "Покинутий віз" } }, makeId);
  const isOpen = (x: number, z: number) => Math.abs(x - findGorgeCentre(z)) < 6500 || isRoad(x, z / 2) || Math.hypot(x - LEDGE[0], z - LEDGE[2]) < 6500 || Math.hypot(x / 2, z) < 8000;
  return growForest(applyEdits(dressed, { put: cart }), ground, { models: ["pine", "birch", "oak", "bush", "fern", "stones"], density: 3.2, seed: 5, isOpen }, makeId);
}

export function buildGround({ findHeight, findPaint }: Ground, settings: Partial<WorldSettings>, [x, z]: FlatPoint): WorldDocument {
  const terrain = buildTerrainTiles({ corner: [-48_000, 0, -48_000], tiles: [3, 3], side: 32, cell: 1000, findHeight, findPaint });
  return {
    settings: { ...DEFAULT_WORLD_SETTINGS, ...settings },
    nodes: [...terrain, { id: "zone-entrance", kind: "zone", at: [x, -500, z], yaw: 0, size: [6000, 3000, 6000], use: "entrance", name: "Вхід" }],
  };
}

/// Бібліотечна споруда стає там, де намальована: координати мапи й заготовки збігаються.
function standAssembly(world: WorldDocument, nodes: WorldNode[], makeId: MakeId): WorldDocument {
  const [x, , z] = findPivot(nodes);
  return applyEdits(world, placeAssembly(world, nodes, [x, 0, z], makeId));
}

export function growForest(world: WorldDocument, { findHeight }: Ground, { models, density, seed, isOpen }: Forest, makeId: MakeId): WorldDocument {
  const trees = scatterProps({
    center: [0, 0, 0], radius: REACH_MM, density, models, seed, group: FOREST,
    findGround: (x, z) => (isOpen(x, z) ? null : findHeight(x, z) + 0),
    standing: world.nodes, buildings: world.nodes.filter(({ kind }) => kind === "wall" || kind === "bridge").map(findNodeBox),
  }, makeId);
  return applyEdits(world, { put: trees });
}

const isNear = (x: number, z: number, paths: readonly (readonly FlatPoint[])[], reach: number) => paths.some((points) => points.slice(1).some(([toX, toZ], index) => {
  const [fromX, fromZ] = points[index];
  const share = Math.min(1, Math.max(0, ((x - fromX) * (toX - fromX) + (z - fromZ) * (toZ - fromZ)) / ((toX - fromX) ** 2 + (toZ - fromZ) ** 2)));
  return Math.hypot(x - fromX - (toX - fromX) * share, z - fromZ - (toZ - fromZ) * share) < reach;
}));
