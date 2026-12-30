import { applyEdits, type MakeId } from "../edit/document";
import { addLadder, buildStairs } from "../edit/stairs";
import { buildWall } from "../edit/walls";
import { DEFAULT_WORLD_SETTINGS, type SlabNode, type WallNode, type WorldMaterial, type WorldNode } from "../nodes";
import type { FlatPoint } from "../edit/outline";
import type { Thing } from "./library-things";
import { createBlockMaker, createNumbers, cutOpening, furnish, hangLantern } from "./parts";

const TOWER = "Зруйнована вежа";
const LAIR = "Лігво розбійників";
const FLOOR_MM = 60;
export const RUIN_FLOOR_MM = 3000;
export const LOOKOUT_MM = 3000;

const TOWER_THINGS: Thing[] = [
  ["campfire", 1300, 900, 0, FLOOR_MM], ["bedroll", 2200, -2500, 70, FLOOR_MM], ["barrel", -700, -3000, 0, FLOOR_MM], ["mushrooms", 2900, 2900, 0, FLOOR_MM],
  ["chest", 2800, -3000, 0, RUIN_FLOOR_MM], ["bookStack", 1500, -3100, 20, RUIN_FLOOR_MM],
  ["ruin-pile", 7000, -2500, 30], ["ruin-pile", -6800, 6900, 110], ["ruin-column", -7000, 1500, 70], ["stones", -5600, -4500], ["boulder", 6500, -5600, 40], ["stones", 6200, 2200, 90],
  ["deadTree", -7500, -5800], ["bush", -5000, 4400], ["fern", 4800, -4200], ["fern", -4700, -1500, 80],
];

const LAIR_THINGS: Thing[] = [
  ["campfire", 0, 0], ["log", 0, 2100, 90], ["log", 2400, 0], ["stump", -2000, -600], ["cauldron", 1500, -1500],
  ["tent", -5400, 700, 90], ["tent", -1100, -5000], ["bedroll", -6600, -3000, 80], ["bedroll", -6500, 3500, 100],
  ["cage", 6600, -5600], ["chest", 5000, -6400], ["sackPile", 1700, -6300], ["table", 4200, -3600], ["stool", 4200, -2600], ["stool", 3000, -3600], ["crate", 7300, -2400, 6], ["crate", 7200, -1400, 350], ["barrel", 7300, 500],
  ["cart", -4600, 4800, 110], ["barrel", -7200, 5900], ["barrel", -6300, 6200], ["firewood", -6600, -6300],
  ["brazier", -2600, 6100], ["brazier", 2600, 6100], ["arrowBarrel", 7000, 5900, 0, LOOKOUT_MM], ["stool", 4700, 5900, 0, LOOKOUT_MM],
  ["boulder", -4800, 10_200, 20], ["stones", 5200, 9400], ["deadTree", -10_500, -3000], ["bush", 10_200, 2500], ["bush", -9800, 6500], ["boulder", 10_200, -6000, 120],
];

export function buildRuinedTower(): WorldNode[] {
  const makeId = createNumbers();
  const marks = { group: TOWER };
  const floor = (at: number, y: number, depth: number, material: WorldMaterial): SlabNode => ({ id: makeId("slab"), kind: "slab", at: [0, y, at], yaw: 0, size: [7000, 240, depth], material, holes: [], name: "Перекриття", ...marks });
  const stairsRun = (RUIN_FLOOR_MM - FLOOR_MM) / 0.8;
  return [
    floor(0, FLOOR_MM, 7000, "cobble"),
    floor(-2200, RUIN_FLOOR_MM, 2600, "planks"),
    ...buildBrokenShell(makeId),
    buildStairs({ at: [-2750, FLOOR_MM, -900 + stairsRun], yaw: 180, width: 1200, rise: RUIN_FLOOR_MM - FLOOR_MM, turn: "none", material: "timber", hasRail: true }, makeId("stairs"), marks),
    buildWall(makeId("wall"), RUIN_FLOOR_MM, [700, -950], [3500, -950], { height: 900, thickness: 100, material: "timber", top: "rail", trim: "none" }, marks),
    ...furnish(TOWER, TOWER_THINGS, makeId),
    hangLantern([0, 5200, -3200], TOWER, makeId),
  ];
}

/// Мури різної висоти з рваним верхом: пролом на сході, арка на півдні й уламок куртини осторонь.
function buildBrokenShell(makeId: MakeId): WallNode[] {
  const wall = (from: FlatPoint, to: FlatPoint, height: number, overlap = 0) =>
    buildWall(makeId("wall"), 0, from, to, { height, thickness: 600, material: "fieldstone", top: "broken" }, { group: TOWER }, overlap, overlap);
  return [
    wall([-3800, -3800], [3800, -3800], 6800, 300),
    wall([-3800, 3800], [-3800, -3800], 5600),
    cutOpening(wall([3800, -3800], [3800, 3800], 3600), "arch", 300, { width: 2400, height: 2600 }, makeId),
    cutOpening(wall([-3800, 3800], [3800, 3800], 3200, 300), "arch", 0, { width: 1600, height: 2400 }, makeId),
    wall([5000, 5200], [8600, 6200], 1300),
  ];
}

export function buildBanditLair(): WorldNode[] {
  const makeId = createNumbers();
  const nodes = [...buildPalisade(makeId), ...buildLookout(makeId), ...furnish(LAIR, LAIR_THINGS, makeId)];
  const ladder = addLadder(nodes, [5400, 0, 4300], 0, makeId, { group: LAIR });
  return [
    ...applyEdits({ settings: DEFAULT_WORLD_SETTINGS, nodes }, ladder).nodes,
    hangLantern([4300, 2400, 3300], LAIR, makeId),
    hangLantern([-5400, 2200, -1600], LAIR, makeId),
  ];
}

/// Частокіл із брамою на півдні та лазом у північній стіні.
function buildPalisade(makeId: MakeId): WorldNode[] {
  const run = (from: FlatPoint, to: FlatPoint) => buildWall(makeId("wall"), 0, from, to, { height: 2600, thickness: 250, material: "darkwood", top: "broken", trim: "none" }, { group: LAIR });
  const block = createBlockMaker(LAIR, makeId);
  return [
    run([-8000, 7000], [-1600, 7000]), run([1600, 7000], [8000, 7000]), run([8000, 7000], [8000, -7000]),
    run([8000, -7000], [-2900, -7000]), run([-4500, -7000], [-8000, -7000]), run([-8000, -7000], [-8000, 7000]),
    ...[-1750, 1750].map((x) => block([x, 0, 7000], [450, 3700, 450], "darkwood", { shape: "round" })),
    block([0, 3300, 7000], [3900, 260, 260], "darkwood"),
  ];
}

function buildLookout(makeId: MakeId): WorldNode[] {
  const marks = { group: LAIR };
  const block = createBlockMaker(LAIR, makeId);
  const rail = (from: FlatPoint, to: FlatPoint) => buildWall(makeId("wall"), LOOKOUT_MM, from, to, { height: 950, thickness: 100, material: "timber", top: "rail", trim: "none" }, marks);
  const deck: SlabNode = { id: makeId("slab"), kind: "slab", at: [5800, LOOKOUT_MM, 4800], yaw: 0, size: [3600, 240, 3600], material: "planks", holes: [], name: "Дозорний поміст", ...marks };
  return [
    deck,
    ...[[4200, 3200], [7400, 3200], [4200, 6400], [7400, 6400]].map(([x, z]) => block([x, 0, z], [260, LOOKOUT_MM - 240, 260], "timber", { shape: "round" })),
    rail([4050, 3050], [7550, 3050]), rail([4050, 3050], [4050, 6550]), rail([4050, 6550], [7550, 6550]), rail([7550, 3050], [7550, 6550]),
  ];
}
