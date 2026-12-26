import type { TerrainNode, WallNode, WallOpening, WorldNode } from "../nodes";
import { findPropSpec } from "../props";
import { findNoise } from "../templates/terrain";
import { placeLocal } from "../units";
import { isBuildingZone } from "./building";
import { findNodeBox, isPointInBox, type NodeBox } from "./node-box";
import type { FlatPoint } from "./outline";
import { findAwayFromOutline } from "./terrain-brush";
import { dressCells, findArea, PATH_PAINTS, readCell, SOFT_PAINTS, trampleDoorstep, WILD_DENSITY } from "./trim";

export type Door = { wall: WallNode; opening: WallOpening };
type Trail = { line: FlatPoint[]; covers: Covers };
type Covers = { stops: (x: number, z: number, height: number, gap: number) => boolean; hides: (x: number, z: number, height: number) => boolean };
type Spot = { column: number; row: number };
type Visit = Spot & { cost: number; from: Visit | null; isDone: boolean };

const REACH_MM = 24_000;
/// Менша латка землі — поріг сусіда чи слід воза, а не вулиця. Вузьку вулицю видно з голої землі: слід воза напівзарослий.
const [LEAST_STREET_CELLS, LEAST_TRODDEN_CELLS] = [40, 28];
const STEEP = 0.55;
const START_MM = 1700;
/// Крізь ворота протискуються, а повз криницю чи тин ідуть просторіше.
const [TIGHT_MM, CLEAR_MM, SQUEEZE_COST] = [300, 800, 4];
const [CORE_MM, RIM_MM, VERGE_MM] = [750, 1250, 2100];
const [STEP_MM, HEAD_MM, PORCH_MM] = [200, 1900, 500];
const BLOCKING = new Set<WorldNode["kind"]>(["wall", "block", "stairs", "bridge", "slab", "water"]);
const STEPS = [-1, 0, 1].flatMap((column) => [-1, 0, 1].map((row) => ({ column, row, length: Math.hypot(column, row) }))).filter(({ length }) => length > 0);

export const listDoors = (nodes: readonly WorldNode[]): Door[] => nodes.flatMap((wall) => (wall.kind === "wall" ? wall.openings.map((opening) => ({ wall, opening })) : []));

/// Поріг витоптано, а від нього до вулиці веде стежка. Повертає лише змінену землю.
export function layDoorTrails(tiles: readonly TerrainNode[], nodes: readonly WorldNode[], doors: readonly Door[]): TerrainNode[] {
  const dressed = doors.reduce<readonly TerrainNode[]>((land, door) => {
    const doorstep = trampleDoorstep(land, door.wall, door.opening);
    if (!doorstep.length) return land;
    const trail = findTrail(land, nodes, door);
    const trampled = land.map((tile) => doorstep.find(({ id }) => id === tile.id) ?? tile);
    return trail ? drawTrail(trampled, trail) : trampled;
  }, tiles);
  return dressed.filter((tile, index) => tile !== tiles[index]);
}

/// Найлегший шлях просто неба: в обхід хат, криниць, тину й води, не вгору по кручі.
function findTrail(tiles: readonly TerrainNode[], nodes: readonly WorldNode[], { wall, opening }: Door): Trail | null {
  const [{ at: corner, cell }] = tiles;
  const [doorX, , doorZ] = placeLocal(wall.at, wall.yaw, [opening.at, 0, 0]);
  const covers = readCovers(nodes, [doorX, doorZ], wall.group);
  const toPoint = ({ column, row }: Spot): FlatPoint => [corner[0] + (column + 0.5) * cell, corner[2] + (row + 0.5) * cell];
  const isStreet = readStreets((spot) => readCell(tiles, ...toPoint(spot)));
  const findCost = (spot: Spot): number | null => {
    const [x, z] = toPoint(spot);
    const land = Math.hypot(x - doorX, z - doorZ) < REACH_MM ? readCell(tiles, x, z) : null;
    if (!land || land.slope >= STEEP || covers.stops(x, z, land.height, TIGHT_MM)) return null;
    return 1 + land.slope * 4 + findNoise(x, z, 4000) * 0.35 + (covers.stops(x, z, land.height, CLEAR_MM) ? SQUEEZE_COST : 0);
  };
  const starts = listSpotsAround({ column: Math.floor((doorX - corner[0]) / cell), row: Math.floor((doorZ - corner[2]) / cell) }, Math.ceil(START_MM / cell))
    .map((spot) => ({ ...spot, cost: Math.hypot(toPoint(spot)[0] - doorX, toPoint(spot)[1] - doorZ) / cell }))
    .filter((spot) => spot.cost * cell <= START_MM && findCost(spot) !== null);
  const way = findWay(starts, findCost, isStreet);
  return way && { line: smoothLine([...way.map(toPoint), [doorX, doorZ]]), covers };
}

function findWay(starts: readonly (Spot & { cost: number })[], findCost: (spot: Spot) => number | null, isGoal: (spot: Spot) => boolean): Spot[] | null {
  const visits = new Map<string, Visit>();
  const open = new Set<Visit>();
  const costs = new Map<string, number | null>();
  const readCost = (spot: Spot) => {
    const name = nameSpot(spot);
    if (!costs.has(name)) costs.set(name, findCost(spot));
    return costs.get(name) ?? null;
  };
  const visit = (spot: Spot, cost: number, from: Visit | null) => {
    const known = visits.get(nameSpot(spot));
    if (known && (known.isDone || known.cost <= cost)) return;
    if (known) open.delete(known);
    const next = { column: spot.column, row: spot.row, cost, from, isDone: false };
    visits.set(nameSpot(spot), next);
    open.add(next);
  };
  for (const start of starts) visit(start, start.cost, null);
  while (open.size) {
    const here = [...open].reduce((best, next) => (next.cost < best.cost ? next : best));
    open.delete(here);
    here.isDone = true;
    if (isGoal(here)) return listWay(here);
    for (const { column, row, length } of STEPS) {
      const spot = { column: here.column + column, row: here.row + row };
      if (visits.get(nameSpot(spot))?.isDone) continue;
      const cost = readCost({ column: here.column + column / 2, row: here.row + row / 2 }) === null ? null : readCost(spot);
      if (cost !== null) visit(spot, here.cost + cost * length, here);
    }
  }
  return null;
}

const nameSpot = ({ column, row }: Spot) => `${column}:${row}`;
const listWay = (end: Visit): Spot[] => (end.from ? [end, ...listWay(end.from)] : [end]);
const listSpotsAround = ({ column, row }: Spot, reach: number): Spot[] => {
  const shifts = Array.from({ length: reach * 2 + 1 }, (_, index) => index - reach);
  return shifts.flatMap((dx) => shifts.map((dz) => ({ column: column + dx, row: row + dz })));
};
const smoothLine = (line: readonly FlatPoint[]): FlatPoint[] =>
  line.map(([x, z], index) => {
    const [before, after] = [line[index - 1], line[index + 1]];
    return before && after ? [(before[0] + x * 2 + after[0]) / 4, (before[1] + z * 2 + after[1]) / 4] : [x, z];
  });

function readStreets(readGround: (spot: Spot) => ReturnType<typeof readCell>): (spot: Spot) => boolean {
  const isPath = (spot: Spot) => PATH_PAINTS.some((paint) => paint === readGround(spot)?.paint);
  return (spot) => {
    if (!isPath(spot)) return false;
    const [found, queue] = [new Set([nameSpot(spot)]), [spot]];
    let trodden = 0;
    for (const here of queue) {
      if (readGround(here)?.isTrodden) trodden++;
      if (found.size >= LEAST_STREET_CELLS || trodden >= LEAST_TRODDEN_CELLS) return true;
      for (const next of STEPS.map((step) => ({ column: here.column + step.column, row: here.row + step.row }))) {
        if (found.has(nameSpot(next)) || !isPath(next)) continue;
        found.add(nameSpot(next));
        queue.push(next);
      }
    }
    return false;
  };
}

/// Крізь ворота у дворі стежка йде, крізь двері хати — ні: за ними кімната. Низьким ґанком і цоколем своєї хати ідуть, але землі під ним не видно.
function readCovers(nodes: readonly WorldNode[], [doorX, doorZ]: FlatPoint, home?: string): Covers {
  const solids = nodes
    .flatMap((node): { box: NodeBox; isFloor: boolean }[] => {
      if (node.kind === "wall") return listSolidParts(node).map((part) => ({ box: findNodeBox(part), isFloor: false }));
      const isSolid = node.kind === "prop" ? findPropSpec(node.model)?.body === "solid" : BLOCKING.has(node.kind) || isBuildingZone(node);
      return isSolid ? [{ box: findNodeBox(node), isFloor: node.kind === "slab" || (node.kind === "block" && !!home && node.group === home) }] : [];
    })
    .filter(({ box: { center, size } }) => Math.hypot(center[0] - doorX, center[2] - doorZ) < REACH_MM + Math.hypot(size[0], size[2]) / 2);
  const isBeside = ({ center, size }: NodeBox, height: number) => center[1] + size[1] / 2 > height - STEP_MM && center[1] - size[1] / 2 < height + HEAD_MM;
  return {
    stops: (x, z, height, gap) => solids.some(({ box, isFloor }) => isBeside(box, height) && !(isFloor && box.center[1] + box.size[1] / 2 < height + PORCH_MM) && isPointInBox(box, x, z, gap)),
    hides: (x, z, height) => solids.some(({ box }) => isBeside(box, height) && isPointInBox(box, x, z)),
  };
}

function listSolidParts(wall: WallNode): WallNode[] {
  const [length, height, thick] = wall.size;
  const passages = wall.openings.filter(({ kind, sill }) => kind !== "window" && sill <= STEP_MM).sort((a, b) => a.at - b.at);
  const edges = [-length / 2, ...passages.flatMap(({ at, width }) => [at - width / 2, at + width / 2]), length / 2];
  return edges.flatMap((from, index) => {
    const to = edges[index + 1];
    return index % 2 === 0 && to > from ? [{ ...wall, at: placeLocal(wall.at, wall.yaw, [(from + to) / 2, 0, 0]), size: [to - from, height, thick] }] : [];
  });
}

/// Посередині земля гола, край рваний, а вздовж нього стоїть вища трава. Покладене навмисно покриття лишається.
function drawTrail(tiles: readonly TerrainNode[], { line, covers }: Trail): TerrainNode[] {
  return dressCells(tiles, findArea(line, VERGE_MM), ({ x, z, paint }) => {
    if (!SOFT_PAINTS.includes(paint)) return null;
    const away = Math.min(...line.slice(1).map((point, index) => findAwayFromOutline([line[index], point], x, z)));
    if (away > VERGE_MM || covers.hides(x, z, readCell(tiles, x, z)?.height ?? 0)) return null;
    const chance = findNoise(x, z, 900);
    if (away < CORE_MM || (away < RIM_MM && chance > 0)) return { paint: "earth", density: 0 };
    return chance > -0.35 ? { density: WILD_DENSITY - 2 } : null;
  });
}
