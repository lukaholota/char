import type { PropNode, WorldNode } from "../nodes";
import { findPropSpec, WORLD_PROPS, type PropModel } from "../props";
import type { Vec3Mm } from "../units";
import type { MakeId } from "./document";
import { findNodeBox, isPointInBox, type NodeBox } from "./node-box";

const CAVE_GROWTH: readonly PropModel[] = ["stalagmite", "ruin-stalagmites", "crystalCluster", "saltGrowth", "rockHeap"];
export const PLANTS: readonly PropModel[] = [...(Object.keys(WORLD_PROPS) as PropModel[]).filter((model) => WORLD_PROPS[model].category === "nature"), ...CAVE_GROWTH];
export const PLANT_GROUP = "Рослини";

/// Те, що стоїть однаково на сервері й у вкладці: однакове зерно дає однаковий ліс.
export function createDice(seed: number): Dice {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/// density — скільки предметів на 100 м²; buildings — коробки будівель, до яких каміння й дерева впритул не ставимо.
export type ScatterPlan = { center: Vec3Mm; radius: number; density: number; models: readonly PropModel[]; seed: number; group: string; findGround: (x: number, z: number) => number | null; standing: readonly WorldNode[]; buildings?: readonly NodeBox[] };

const TRIES = 6;
const LEAST_GAP_MM = 350;
const SLOPE_REACH_MM = 600;
const STEEP_MM = 700;
const TREES: ReadonlySet<string> = new Set<PropModel>(["oak", "birch", "pine", "deadTree"]);
const ROCKS: ReadonlySet<string> = new Set<PropModel>(["boulder", "stones", "rockHeap"]);
export const isTree = (model: string) => TREES.has(model);
const BUILT = new Set<WorldNode["kind"]>(["wall", "block", "stairs", "bridge"]);
const ROCK_GAP_MM = 900;
const CROWN_GAP_MM = 2400;
/// Відстань між стовбурами в гурті: крони змикаються, а пройти можна.
const GROVE_MM = { from: 1600, spread: 1200 };

type Dice = () => number;
type Taken = { at: Vec3Mm; reach: number; isTree: boolean };

export function scatterProps({ center, radius, density, models, seed, group, findGround, standing, buildings = [] }: ScatterPlan, makeId: MakeId): PropNode[] {
  const roll = createDice(seed);
  const wanted = models.length ? Math.max(1, Math.round((Math.PI * (radius / 1000) ** 2 * density) / 100)) : 0;
  const taken = standing.filter((node): node is PropNode => node.kind === "prop").map(({ at, model, scale }): Taken => ({ at, reach: findReach(model, scale), isTree: TREES.has(model) }));
  const trees = models.filter((model) => TREES.has(model));
  const undergrowth = models.filter((model) => !TREES.has(model));
  /// Дерева йдуть першими, щоб підліску було до чого тулитися.
  const treeCount = trees.length ? Math.floor((wanted * trees.length) / models.length + roll()) : 0;
  const planted: PropNode[] = [];
  for (let index = 0; index < wanted; index += 1) {
    const isTree = index < treeCount;
    const pool = isTree ? trees : undergrowth;
    const model = pool[Math.floor(roll() * pool.length)];
    const scale = Math.round((0.8 + roll() * 0.4) * 100) / 100;
    const yaw = Math.round(roll() * 360) % 360;
    const reach = findReach(model, scale);
    const isFree = (at: Vec3Mm) => findAway(at, center) <= radius && !taken.some((other) => findAway(at, other.at) < (isTree && other.isTree ? GROVE_MM.from : (other.reach + reach) * 0.8)) && isGentle(at, findGround) && !isBesideBuilding(buildings, at, findWallGap(model, scale));
    const host = pickHost(taken.filter((other) => other.isTree && findAway(other.at, center) <= radius), isTree, roll);
    const at = (host && findFreeSpot(host.at, () => findGroveGap(host, reach, isTree, roll), isFree, findGround, roll)) ?? findFreeSpot(center, () => Math.sqrt(roll()) * radius, isFree, findGround, roll);
    if (!at) continue;
    taken.push({ at, reach, isTree });
    planted.push({ id: makeId("prop"), kind: "prop", model, at, yaw, scale, group });
  }
  return planted;
}

/// Крони можуть торкатися, стовбури — ні.
export const findReach = (model: string, scale: number) => Math.max(LEAST_GAP_MM, (Math.max(...(findPropSpec(model)?.size ?? [0, 0, 0]).filter((_, axis) => axis !== 1)) * scale) / 2);

export const listBuildings = (nodes: readonly WorldNode[]) => nodes.filter(({ kind }) => BUILT.has(kind)).map(findNodeBox);
/// Кущ може тулитися до стіни, а валун і крона дерева — ні.
export const findWallGap = (model: string, scale: number) => (TREES.has(model) ? CROWN_GAP_MM * scale : ROCKS.has(model) ? findReach(model, scale) + ROCK_GAP_MM : findReach(model, scale) / 2);
export const isBesideBuilding = (buildings: readonly NodeBox[], [x, y, z]: Vec3Mm, gap: number) => buildings.some((box) => box.center[1] + box.size[1] / 2 > y && isPointInBox(box, x, z, gap));

const findAway = (at: Vec3Mm, other: Vec3Mm) => Math.hypot(at[0] - other[0], at[2] - other[2]);

/// Дерево, біля якого росте наступна рослина; решта сіється вільно, тож між гуртами лишаються галявини.
const pickHost = (trees: readonly Taken[], isTree: boolean, roll: Dice) => (trees.length && roll() < (isTree ? 0.7 : 0.8) ? trees[Math.floor(roll() * trees.length)] : null);
const findGroveGap = (host: Taken, reach: number, isTree: boolean, roll: Dice) => (isTree ? GROVE_MM.from + roll() * GROVE_MM.spread : host.reach + reach * (0.8 + roll() * 0.9));

function findFreeSpot(from: Vec3Mm, findDistance: () => number, isFree: (at: Vec3Mm) => boolean, findGround: ScatterPlan["findGround"], roll: Dice): Vec3Mm | null {
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const away = findDistance();
    const angle = roll() * Math.PI * 2;
    const [x, z] = [Math.round(from[0] + Math.cos(angle) * away), Math.round(from[2] + Math.sin(angle) * away)];
    const y = findGround(x, z);
    if (y !== null && isFree([x, Math.round(y), z])) return [x, Math.round(y), z];
  }
  return null;
}

export const isGentle = ([x, y, z]: Vec3Mm, findGround: ScatterPlan["findGround"]) =>
  [findGround(x + SLOPE_REACH_MM, z), findGround(x, z + SLOPE_REACH_MM)].every((height) => height !== null && Math.abs(height - y) < STEEP_MM);

/// Гумка знімає лише насаджене, а не бочку, що трапилася під пензлем.
export function listPlantsWithin(nodes: readonly WorldNode[], center: Vec3Mm, radius: number): string[] {
  const plants = new Set<string>(PLANTS);
  return nodes.filter((node) => node.kind === "prop" && !node.isLocked && plants.has(node.model) && Math.hypot(node.at[0] - center[0], node.at[2] - center[2]) <= radius).map(({ id }) => id);
}
