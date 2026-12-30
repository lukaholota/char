import { cutCave, type CaveCut } from "../edit/cave";
import { applyEdits, type MakeId } from "../edit/document";
import { layHillStairs } from "../edit/hill-stairs";
import type { FlatPoint } from "../edit/outline";
import { findGroundHeight } from "../edit/terrain-brush";
import { isHollow } from "../hollow";
import type { HollowNode, TerrainNode, WorldDocument, WorldNode } from "../nodes";
import type { Vec3Mm } from "../units";
import type { Thing } from "./library-things";
import { createNumbers, furnish } from "./parts";
import { buildGround, growForest, type Ground } from "./scene-maps";
import { findNoise, smooth } from "./terrain";

const PEAK_MM = 13_000;
const [CENTER_X, CENTER_Z]: FlatPoint = [0, -10_000];
const [FOOT_MM, SHOULDER_MM] = [23_000, 8000];
const SPURS = [[-15_000, 1000, 6800, 12_000], [-13_000, -21_000, 8500, 13_000], [13_000, -23_000, 4500, 9000]] as const;
const ENTRANCE: FlatPoint = [0, 30_000];
export const DRAGON_DEPTH_MM = -4000;
const LAVA = { x: 3600, z: -12_400, width: 5200, depth: 4200, deep: 900, level: -250 };

const CUTS: readonly CaveCut[] = [
  { shape: { points: [[0, 14_000], [500, 3000], [0, -7000]], width: 4200 }, floor: 0, paint: "gravel", light: { glow: "torch", group: "Хід у гору" } },
  { shape: { x: 0, z: -11_000, rx: 8500, rz: 6500 }, floor: 0, paint: "ash", light: { glow: "torch", group: "Лігво дракона" } },
  { shape: { x: -12_500, z: -19_000, rx: 4000, rz: 3800 }, floor: DRAGON_DEPTH_MM, paint: "gravel", light: { glow: "crystals", group: "Скарбниця" } },
  /// Після обох зал: кінці ходу беруть їхню підлогу, а схил лягає між ними.
  { shape: { points: [[-3000, -15_000], [-3500, -22_000], [-10_500, -20_000]], width: 3000 }, floor: DRAGON_DEPTH_MM, paint: "gravel", light: { glow: "mushrooms", group: "Спуск у скарбницю" } },
];

const STAIRS: readonly FlatPoint[] = [[9000, 15_000], [17_500, 2000], [14_000, -13_000], [2000, -13_000]];

const CAMP: Thing[] = [
  ["tent", -6500, 24_500, 110], ["tent", -7800, 28_500, 80], ["campfire", -3400, 27_200], ["bedroll", -3900, 23_200, 40], ["log", -2600, 28_200, 140],
  ["barrel", 4600, 25_500], ["crate", 5500, 26_300, 15], ["sackPile", 5200, 24_300, 40],
  ["bones", 2500, 17_000, 70], ["brazier", -3000, 14_500], ["brazier", 3400, 14_500], ["ruin-column", -6800, 13_000, 25], ["deadTree", 7600, 11_500, 40],
];

const LAIR: Thing[] = [
  ["bones", -3000, -13_200, 30], ["bones", -1000, -15_000, 200], ["bones", 1500, -8200, 110], ["rockHeap", -4500, -14_500, 60],
  ["ruin-stalagmites", -6500, -8200, 0], ["ruin-stalagmites", 6800, -8500, 150], ["treasureChest", -2400, -15_600, 20], ["ironChest", -800, -15_900, 340],
  ["brazier", -2600, -6600], ["brazier", 2600, -6600],
];

const TREASURY: Thing[] = ([
  ["treasureChest", -14700, -20200, 60], ["treasureChest", -12800, -21700, 0], ["stoneChest", -10500, -21000, 320], ["ironChest", -15800, -18000, 90],
  ["sarcophagus", -13000, -16300, 90], ["urn", -15200, -16500], ["urn", -9700, -20200], ["offerings", -13500, -19600], ["bones", -11100, -17400, 45],
] as const).map(([model, x, z, yaw = 0]): Thing => [model, x, z, yaw, DRAGON_DEPTH_MM]);

/// Ребра й відроги ламають круглий обрис; вершина лишається рівною, бо на ній стоять і б’ються.
const findMountain = (x: number, z: number) => {
  const [across, along] = [x - CENTER_X, z - CENTER_Z];
  const flat = Math.hypot(across, along);
  const ribs = Math.sin(Math.atan2(along, across) * 5 + 1.3) * 1700 + findNoise(x, z, 5200) * 3400 + findNoise(z, x, 2100) * 1100;
  const away = flat + ribs * smooth(SHOULDER_MM, SHOULDER_MM + 5000, flat);
  const peak = PEAK_MM * smooth(FOOT_MM, SHOULDER_MM, away) * (1 + findNoise(x, z, 3400) * 0.07);
  const spurs = SPURS.map(([spurX, spurZ, height, foot]) => height * smooth(foot, foot / 4, Math.hypot(x - spurX, z - spurZ) + findNoise(x, z, 3100) * 2200));
  return Math.round(Math.max(peak, ...spurs));
};

const GROUND: Ground = {
  findHeight: findMountain,
  findPaint: (x, z, height, slope) => {
    if (slope > 0.8 || height > 9000) return "rock";
    if (Math.abs(x) < 2400 && z > 13_000 && z < 31_000) return "earth";
    if (height > 1500) return findNoise(x, z, 2800) > -0.1 ? "meadow" : "gravel";
    return findNoise(x, z, 3000) > 0.2 ? "meadow" : findNoise(z, x, 2600) > 0.3 ? "autumn" : "grass";
  },
};

/// Гора зі сходами на вершину, хід у лігво дракона з лавою і спуск у скарбницю під ним: те саме, що майстер зробив би інструментами.
export function buildDragonWorld(): WorldDocument {
  const makeId = createNumbers();
  const base = buildGround(GROUND, { hour: 17.6 }, ENTRANCE);
  const carved = CUTS.reduce((world, cut) => cutInto(world, cut, makeId), layStairs(base, makeId));
  const furnished = applyEdits(carved, { put: [...pourLava(carved.nodes), ...furnish("Табір", CAMP, makeId), ...furnish("Лігво дракона", LAIR, makeId), ...furnish("Скарбниця", TREASURY, makeId), ...buildSummit(carved.nodes, makeId)] });
  const isOnSpur = (x: number, z: number) => SPURS.some(([spurX, spurZ, , foot]) => Math.hypot(x - spurX, z - spurZ) < foot * 0.4);
  const isOpen = (x: number, z: number) => (Math.hypot(x - CENTER_X, z - CENTER_Z) < FOOT_MM + 2500 && !isOnSpur(x, z)) || (Math.abs(x) < 10_000 && z > 0) || Math.hypot(x - 9000, z - 15_000) < 4000;
  return growForest(furnished, GROUND, { models: ["pine", "pine", "oak", "bush", "fern"], density: 2.4, seed: 5, isOpen }, makeId);
}

function layStairs(world: WorldDocument, makeId: MakeId): WorldDocument {
  const land = world.nodes.filter((node): node is TerrainNode => node.kind === "terrain");
  const points = STAIRS.map(([x, z]): Vec3Mm => [x, findGroundHeight(land, x, z) ?? 0, z]);
  const laid = layHillStairs(world.nodes, { points, width: 1800, material: "fieldstone", hasRail: false }, makeId);
  if (!("edits" in laid)) throw new Error(laid.trouble.advice);
  return applyEdits(world, laid.edits);
}

function cutInto(world: WorldDocument, cut: CaveCut, makeId: MakeId): WorldDocument {
  const edits = cutCave(world.nodes, { ...cut, hasSky: true }, makeId);
  if (typeof edits === "string") throw new Error(edits);
  return applyEdits(world, edits);
}

/// Чашу копаємо в самій порожнині: гора над нею лишається цілою.
function pourLava(nodes: readonly WorldNode[]): WorldNode[] {
  const isPool = (x: number, z: number) => Math.hypot((x - LAVA.x) / (LAVA.width / 2), (z - LAVA.z) / (LAVA.depth / 2)) < 1;
  const dug = nodes.filter(isHollow).flatMap((hollow): HollowNode[] => {
    const stride = hollow.columns + 1;
    let isChanged = false;
    const heights = hollow.heights.map((height, corner) => {
      if (!isPool(hollow.at[0] + (corner % stride) * hollow.cell, hollow.at[2] + Math.floor(corner / stride) * hollow.cell)) return height;
      isChanged = true;
      return -LAVA.deep - hollow.at[1];
    });
    return isChanged ? [{ ...hollow, heights }] : [];
  });
  return [...dug, { id: "dragon-lava", kind: "water", at: [LAVA.x, LAVA.level, LAVA.z], yaw: 0, size: [LAVA.width + 800, LAVA.deep, LAVA.depth + 800], style: "lava", name: "Озеро лави" }];
}

function buildSummit(nodes: readonly WorldNode[], makeId: MakeId): WorldNode[] {
  const land = nodes.filter((node): node is TerrainNode => node.kind === "terrain");
  const things: Thing[] = ([["ruin-column", -3500, -8000, 30], ["statue", 0, -6500, 0], ["brazier", -2000, -10_500, 0], ["ruin-pile", 3500, -9000, 80], ["campfire", -3600, -12_000, 0]] as const)
    .map(([model, x, z, yaw]): Thing => [model, x, z, yaw, Math.round(findGroundHeight(land, x, z) ?? 0)]);
  return furnish("Вершина", things, makeId);
}
