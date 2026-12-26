import type { PropNode, TerrainNode } from "../nodes";
import type { PropModel } from "../props";
import { findNoise } from "../templates/terrain";
import { findFlatDistanceMm, type Vec3Mm } from "../units";
import type { MakeId } from "./document";
import { createDice, findReach, findWallGap, isBesideBuilding, isGentle, isTree, type ScatterPlan } from "./scatter";
import { findAwayFromOutline } from "./terrain-brush";
import { readCell } from "./trim";

/// dabs — увесь мазок: де його край, видно лише з цілого.
export type ThicketPlan = Omit<ScatterPlan, "center"> & { dabs: readonly Vec3Mm[] };

/// Крони змикаються, а між стовбурами лишається щонайменше 1,6 м.
const TREE_GRID = { step: 2200, shift: 300, layer: 1 };
const BUSH_GRID = { step: 1400, shift: 250, layer: 2 };
/// Крони нависають над краєм, тож між стовбурами на 2–3 м ширше за видиме небо 6–10 м.
const CLEARING = { step: 24_000, least: 4300, spread: 1900, chance: 0.8, span: 25_000 };
const EDGE_MM = 2200;
const TRUNK_GAP_MM = 1600;
const TRUNK_ROOM_MM = 1300;
const TRAIL_REACH_MM = 3500;
const TRAIL_PAINTS: readonly string[] = ["earth", "cobble"];

type Grid = typeof TREE_GRID;
type Spot = { x: number; z: number; away: number; roll: () => number };
type Taken = { x: number; z: number; reach: number; isTree: boolean };

/// Кожне місце землі має власний жереб із зерна, тож довший мазок доростає, а не тасує вже посаджене. У малому гаї галявин немає.
export function plantThicket(plan: ThicketPlan, makeId: MakeId): PropNode[] {
  const { dabs, models, density, seed, radius, group, findGround, standing, buildings = [] } = plan;
  const [trees, undergrowth] = [models.filter(isTree), models.filter((model) => !isTree(model))];
  const taken = standing.flatMap((node): Taken[] => (node.kind === "prop" ? [{ x: node.at[0], z: node.at[2], reach: findReach(node.model, node.scale), isTree: isTree(node.model) }] : []));
  const edge = Math.min(EDGE_MM, radius * 0.4);
  const span = dabs.slice(1).reduce((walked, dab, index) => walked + findFlatDistanceMm(dabs[index], dab), 2 * radius);
  const plant = (grid: Grid, pool: readonly PropModel[]) => {
    const share = (density * pool.length * grid.step ** 2) / (models.length * 1e8);
    return (pool.length ? listSpots(plan, grid) : []).flatMap(({ x, z, away, roll }): PropNode[] => {
      const isOfTrees = grid === TREE_GRID;
      const clearing = span >= CLEARING.span ? findClearingDepth(x, z, seed) : -Infinity;
      const depth = Math.min(radius - away + findNoise(x, z, 1900) * edge * 0.3, -clearing);
      const isRim = depth < edge;
      if (roll() >= share * findCrowd(isOfTrees, isRim, clearing > 0) * (1 + 0.5 * findNoise(x + seed * 137, z, 3700))) return [];
      const model = pool[Math.floor(roll() * pool.length)];
      const scale = Math.round((isOfTrees && isRim ? 0.35 + roll() * 0.3 : 0.8 + roll() * 0.4) * 100) / 100;
      const yaw = Math.round(roll() * 360) % 360;
      const [y, reach] = [findGround(x, z), findReach(model, scale)];
      if (y === null) return [];
      const at: Vec3Mm = [x, Math.round(y), z];
      if (taken.some((other) => Math.hypot(other.x - x, other.z - z) < (isOfTrees && other.isTree ? TRUNK_GAP_MM : (other.reach + reach) * 0.8))) return [];
      if (!isGentle(at, findGround) || (isOfTrees && !hasRoom(x, z, findGround)) || isBesideBuilding(buildings, at, findWallGap(model, scale))) return [];
      taken.push({ x, z, reach, isTree: isOfTrees });
      return [{ id: makeId("prop"), kind: "prop", model, at, yaw, scale, group }];
    });
  };
  return [...plant(TREE_GRID, trees), ...plant(BUSH_GRID, undergrowth)];
}

/// Скільки рослин супроти заданої густоти: дерева в гущі, кущі на краю, на галявині майже пусто.
const findCrowd = (isOfTrees: boolean, isRim: boolean, isClearing: boolean) => (isClearing ? (isOfTrees ? 0 : 0.15) : isOfTrees ? (isRim ? 0.6 : 1.5) : isRim ? 2 : 0.6);

function listSpots({ dabs, radius, seed }: ThicketPlan, { step, shift, layer }: Grid): Spot[] {
  const spots = new Map<string, Spot>();
  dabs.forEach((dab, index) => {
    const from = dabs[Math.max(0, index - 1)];
    const findRange = (axis: 0 | 2) => [Math.floor((Math.min(from[axis], dab[axis]) - radius) / step), Math.ceil((Math.max(from[axis], dab[axis]) + radius) / step)];
    const [[west, east], [north, south]] = [findRange(0), findRange(2)];
    for (let row = north; row <= south; row += 1) for (let column = west; column <= east; column += 1) {
      const roll = createDice(mixSeed(seed, layer, column, row));
      const [x, z] = [column, row].map((cell) => Math.round(cell * step + (roll() * 2 - 1) * shift));
      const away = findAwayFromOutline([[from[0], from[2]], [dab[0], dab[2]]], x, z);
      const key = `${row}:${column}`;
      if (away <= radius && away < (spots.get(key)?.away ?? Infinity)) spots.set(key, { x, z, away, roll });
    }
  });
  return [...spots.values()].sort((left, right) => left.z - right.z || left.x - right.x);
}

const mixSeed = (seed: number, layer: number, column: number, row: number) => Math.imul(seed + layer * 101, 7919) ^ Math.imul(column, 73_856_093) ^ Math.imul(row, 19_349_663);

/// Додатне — всередині галявини, відʼємне — скільки до її краю.
export function findClearingDepth(x: number, z: number, seed: number): number {
  let depth = -Infinity;
  const [column, row] = [Math.floor(x / CLEARING.step), Math.floor(z / CLEARING.step)];
  for (const dx of [-1, 0, 1]) for (const dz of [-1, 0, 1]) {
    const roll = createDice(mixSeed(seed, 3, column + dx, row + dz));
    if (roll() > CLEARING.chance) continue;
    const [centerX, centerZ] = [column + dx, row + dz].map((cell) => (cell + 0.25 + roll() * 0.5) * CLEARING.step);
    depth = Math.max(depth, CLEARING.least + roll() * CLEARING.spread - Math.hypot(x - centerX, z - centerZ));
  }
  return depth;
}

/// Стовбур не стоїть край стежки, води й підлоги: там лишається місце кущам.
const hasRoom = (x: number, z: number, findGround: ScatterPlan["findGround"]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => findGround(x + dx * TRUNK_ROOM_MM, z + dz * TRUNK_ROOM_MM) !== null);

/// Стежка — вузька смуга землі чи бруківки. Широке поле з того самого покриття засаджувати можна.
export function isTrail(tiles: readonly TerrainNode[], x: number, z: number): boolean {
  const isWorn = (dx: number, dz: number) => TRAIL_PAINTS.includes(readCell(tiles, x + dx, z + dz)?.paint ?? "");
  if (!isWorn(0, 0)) return false;
  const endsWithin = (dx: number, dz: number) => [1000, 2000, 3000, TRAIL_REACH_MM].some((away) => !isWorn(dx * away, dz * away));
  return [[1, 0], [0, 1], [0.7, 0.7], [0.7, -0.7]].some(([dx, dz]) => endsWithin(dx, dz) && endsWithin(-dx, -dz));
}
