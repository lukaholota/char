import type { PropNode, WorldDocument } from "@/rules/world3d/nodes";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";

/// Пласти, які шаблон колись ставив предметами. Вони лишилися в збережених сценах, а майстер може поставити такі сам.
const LINING: readonly [id: string, model: PropNode["model"], x: number, y: number, z: number, yaw: number, scale: number][] = [
  ["salt-lake-brow-1", "rockLedge", 11434, 2921, 10231, 27, 1.3],
  ["salt-lake-brow-10", "rockLedge", -11652, 3217, 10431, 327, 1.37],
  ["salt-lake-brow-4", "rockLedge", 12405, 3181, -5992, 141, 1.52],
  ["salt-lake-brow-7", "rockLedge", -12008, 3374, -5961, 209, 1.45],
  ["salt-lake-brow-8", "rockLedge", -16845, 2914, -421, 244, 1.69],
  ["salt-lake-brow-9", "rockLedge", -16370, 3478, 4986, 286, 1.45],
  ["salt-lake-heap-1", "rockHeap", 8348, 200, 10619, 16, 0.99],
  ["salt-lake-heap-10", "rockHeap", -12253, 167, 8446, 330, 1.06],
  ["salt-lake-heap-11", "rockHeap", -5630, 0, 11541, 346, 1.3],
  ["salt-lake-heap-2", "rockHeap", 14985, 2540, 5173, 68, 1],
  ["salt-lake-heap-4", "rockHeap", 13563, 169, -3338, 127, 1.08],
  ["salt-lake-heap-5", "rockHeap", 5249, 653, -7789, 173, 0.95],
  ["salt-lake-heap-7", "rockHeap", -9696, 90, -6074, 207, 1.27],
  ["salt-lake-heap-8", "rockHeap", -14197, 163, -2313, 234, 0.92],
  ["salt-lake-heap-9", "rockHeap", -15712, 227, 3434, 290, 0.89],
  ["salt-lake-ledge-1", "rockLedge", 11296, 200, 9517, 33, 1.07],
  ["salt-lake-ledge-10", "rockLedge", -11058, 200, 9596, 327, 1.16],
  ["salt-lake-ledge-11", "rockLedge", -4311, 200, 12065, 348, 1.12],
  ["salt-lake-ledge-4", "rockLedge", 11850, 200, -4925, 143, 1.37],
  ["salt-lake-ledge-7", "rockLedge", -11417, 200, -5363, 215, 1.27],
  ["salt-lake-ledge-8", "rockLedge", -15757, 200, -582, 245, 1.09],
  ["salt-lake-ledge-9", "rockLedge", -15462, 200, 4756, 285, 1.24],
  ["salt-lake-scree-10", "rockHeap", 6751, 118, -7271, 161, 1.41],
  ["salt-lake-scree-11", "rockHeap", 4789, 163, -7745, 164, 1.34],
  ["salt-lake-scree-14", "rockHeap", -7467, 307, -7094, 206, 1.17],
  ["salt-lake-scree-15", "rockHeap", -11557, 155, -4941, 215, 1.11],
  ["salt-lake-scree-16", "rockHeap", -13928, 54, -2878, 227, 1.24],
  ["salt-lake-scree-17", "rockHeap", -15532, 54, 111, 252, 1.55],
  ["salt-lake-scree-18", "rockHeap", -15634, 14, 2195, 279, 1.08],
  ["salt-lake-scree-19", "rockHeap", -15142, 70, 4813, 292, 1.35],
  ["salt-lake-scree-2", "rockHeap", 7967, 229, 10901, 22, 1.01],
  ["salt-lake-scree-20", "rockHeap", -13056, 512, 7741, 323, 1.02],
  ["salt-lake-scree-21", "rockHeap", -10918, -51, 9367, 335, 1.4],
  ["salt-lake-scree-22", "rockHeap", -6838, 237, 11172, 350, 1.33],
  ["salt-lake-scree-23", "rockHeap", -5162, 201, 11626, 342, 1.11],
  ["salt-lake-scree-3", "rockHeap", 11101, -23, 9204, 35, 1.35],
  ["salt-lake-scree-4", "rockHeap", 13111, 616, 7642, 37, 1.12],
  ["salt-lake-scree-8", "rockHeap", 13359, 256, -3466, 128, 1.26],
  ["salt-lake-scree-9", "rockHeap", 11865, 165, -4717, 140, 1.42],
  ["salt-lake-strata-1", "rockStrata", 7585, -422, 11168, 15, 1.59],
  ["salt-lake-strata-10", "rockStrata", -13738, -204, 7115, 308, 1.73],
  ["salt-lake-strata-11", "rockStrata", -8199, -453, 10969, 342, 1.77],
  ["salt-lake-strata-2", "rockStrata", 14339, -101, 6771, 51, 1.58],
  ["salt-lake-strata-5", "rockStrata", 7121, -139, -7250, 162, 1.5],
  ["salt-lake-strata-7", "rockStrata", -8563, -259, -6920, 199, 1.71],
  ["salt-lake-strata-8", "rockStrata", -14009, -1, -3014, 225, 1.52],
  ["salt-lake-strata-9", "rockStrata", -16029, -158, 2406, 268, 1.6],
];

export const buildLinedSaltWorld = (): WorldDocument => {
  const world = buildSaltWorld();
  return { ...world, nodes: [...world.nodes, ...LINING.map(([id, model, x, y, z, yaw, scale]): PropNode => ({ id, kind: "prop", model, at: [x, y, z], yaw, scale, group: "Стіни печери" }))] };
};
