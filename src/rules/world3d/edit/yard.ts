import type { PropNode, TerrainNode, WallNode, WallOpening, WorldNode } from "../nodes";
import { findPropSpec } from "../props";
import { placeLocal, rotateFlat, type Vec3Mm } from "../units";
import { listGroup } from "./building";
import type { MakeId } from "./document";
import { layDoorTrails, listDoors } from "./door-trails";
import { findGap, findNodeBox, isPointInBox, listBoxCorners, type NodeBox } from "./node-box";
import type { FlatPoint } from "./outline";
import { createDice } from "./scatter";
import { findAwayFromOutline } from "./terrain-brush";
import { cleanYaw } from "./transform";
import { readCell } from "./trim";

export const YARD_NAME = "Двір";
/// Стіна дому зсередини назовні: +z місцевих осей дивиться надвір, turn переводить місце вздовж стіни в ці осі.
export type OuterWall = { wall: WallNode; yaw: number; turn: 1 | -1 };
type Side = 1 | -1;
/// Загорожа в осях дверей: out росте від порога надвір, side показує, з якого боку дому двір ширший.
type Lot = { side: Side; gate: number; front: number; back: number; wide: number; narrow: number };
type Yard = {
  walls: OuterWall[]; roll: () => number; side: Side; marks: Pick<PropNode, "group" | "level" | "name">; makeId: MakeId;
  toWorld: (along: number, out: number) => Vec3Mm; toYard: (x: number, z: number) => FlatPoint; yaw: number;
  house: { left: number; right: number; back: number; front: number };
  land: readonly TerrainNode[]; waters: NodeBox[]; covers: NodeBox[]; put: PropNode[]; lot: Lot | null;
};
type YardSet = { fence: string; bedRows: number; atDoor: readonly string[]; atWall: readonly string[] };

const REACH_MM = 24_000;
const [STEP_MM, HEAD_MM, SAMPLE_MM] = [200, 2000, 500];
const [STEEP, UNEVEN_MM] = [0.5, 450];
const [WALL_GAP_MM, DOOR_CLEAR_MM, WALL_STEP_MM] = [120, 700, 250];
const [FENCE_MM, STRETCH, TRUNK_MM] = [2000, [0.78, 1.25], 600];
/// Двір, який не вміщується, вужчає крок за кроком.
const STRIPS_MM = [5000, 4400, 3800, 3200, 2400];
/// Коли дорога під самими вікнами, спереду лишається вузький палісадник.
const DEPTHS_MM = [...STRIPS_MM, 1600];
const GATE_SHIFTS_MM = [0, 400, 800, 1200, 1600, 2000, 2400];
const [STREET_MM, PLINTH_MM] = [3500, 240];
const [TRAIL_HALF_MM, WALK_HALF_MM, CLUSTER_MM] = [2200, 800, 2900];
const [LEAST_THINGS, MOST_THINGS] = [5, 9];
/// Дрібне стає й перед великим.
const ROWS_MM = [0, 750, 1300];
const LOOSE_THINGS: readonly string[] = ["barrel", "crate", "sack", "bucket", "basket"];

/// Три різні двори: сусідні seed не повторюються.
const SETS: readonly YardSet[] = [
  { fence: "fence", bedRows: 2, atDoor: ["bench", "bucket", "barrel", "basket"], atWall: ["woodshed", "firewood", "crate", "sack", "barrel"] },
  { fence: "poleFence", bedRows: 0, atDoor: ["bench", "crate", "barrel", "bucket"], atWall: ["hayLean", "firewood", "trough", "crate", "dungHeap"] },
  { fence: "fence", bedRows: 1, atDoor: ["bench", "barrel", "basket", "crate"], atWall: ["firewood", "hayLean", "barrel", "crate", "trough"] },
];

/// Замкнений двір: загорожа від стіни до стіни, хвіртка, стежка крізь неї, грядки й речі купками. Без дверей двору немає, а стежки від решти дверей лягають.
export function dressYard(nodes: readonly WorldNode[], group: string, seed: number, makeId: MakeId): { trails: TerrainNode[]; yard: PropNode[] } {
  const land = nodes.filter(isTerrain);
  const yard = openYard(nodes, group, seed, makeId);
  const set = SETS[seed % SETS.length];
  if (yard) layFence(yard, set.fence);
  const trails = layDoorTrails(land, [...nodes, ...(yard?.put ?? [])], listDoors(listGroup(nodes, group)));
  if (!yard) return { trails, yard: [] };
  yard.land = land.map((tile) => trails.find(({ id }) => id === tile.id) ?? tile);
  layThings(yard, set);
  layBeds(yard, set.bedRows);
  return { trails, yard: yard.put };
}

const isTerrain = (node: WorldNode): node is TerrainNode => node.kind === "terrain";

export function listOuterWalls(nodes: readonly WorldNode[], group: string): OuterWall[] {
  const members = listGroup(nodes, group);
  const walls = members.filter((node): node is WallNode => node.kind === "wall" && node.top !== "rail");
  const base = Math.min(...walls.map(({ at }) => at[1]));
  const floors = members.filter((node) => node.kind === "slab" && Math.abs(node.at[1] - base) < UNEVEN_MM);
  const rooms = (floors.length ? floors : members.filter((node) => node.kind === "zone" && node.use === "interior")).map(findNodeBox);
  return walls.filter(({ at }) => at[1] - base < 100).flatMap((wall): OuterWall[] => {
    const [isAhead, isBehind] = [1, -1].map((side) => {
      const [x, , z] = placeLocal(wall.at, wall.yaw, [0, 0, side * (wall.size[2] / 2 + 300)]);
      return rooms.some((box) => isPointInBox(box, x, z));
    });
    return isAhead === isBehind ? [] : [isAhead ? { wall, yaw: cleanYaw(wall.yaw + 180), turn: -1 } : { wall, yaw: wall.yaw, turn: 1 }];
  });
}

const isDoorway = ({ kind, sill }: WallOpening) => kind !== "window" && sill <= STEP_MM;

function openYard(nodes: readonly WorldNode[], group: string, seed: number, makeId: MakeId): Yard | null {
  const walls = listOuterWalls(nodes, group);
  const [door] = walls.flatMap(({ wall, yaw }) => wall.openings.filter(isDoorway).map((opening) => ({ at: placeLocal(wall.at, wall.yaw, [opening.at, 0, 0]), yaw, width: opening.width, length: wall.size[0], level: wall.level }))).sort((a, b) => b.width - a.width || b.length - a.length);
  if (!door) return null;
  const { at, yaw, level } = door;
  const corners = listGroup(nodes, group).filter(({ kind }) => kind === "wall" || kind === "block").flatMap((node) => listBoxCorners(findNodeBox(node))).map(([x, , z]) => rotateFlat(x - at[0], z - at[2], -yaw));
  const [alongs, outs] = [corners.map(({ x }) => x), corners.map(({ z }) => z)];
  return {
    walls, yaw, makeId, roll: createDice(seed * 7919), side: createDice(seed * 31 + 7)() < 0.5 ? -1 : 1, lot: null, marks: { group, name: YARD_NAME, ...(level && { level }) },
    toWorld: (along, out) => placeLocal(at, yaw, [along, 0, out]),
    toYard: (x, z) => { const spot = rotateFlat(x - at[0], z - at[2], -yaw); return [spot.x, spot.z]; },
    house: { left: Math.min(...alongs), right: Math.max(...alongs), back: Math.min(...outs), front: Math.max(...outs) },
    land: nodes.filter(isTerrain),
    waters: nodes.filter(({ kind }) => kind === "water").map(findNodeBox),
    covers: nodes.flatMap((node) => listCovers(node)).filter(({ center }) => Math.hypot(center[0] - at[0], center[2] - at[2]) < REACH_MM), put: [],
  };
}

/// Під кроною двір можливий, а стовбура не обійти; трава й кущі не заважають.
function listCovers(node: WorldNode): NodeBox[] {
  if (["terrain", "hollow", "water", "light", "cut", "roof", "ladder", "hatch"].includes(node.kind) || (node.kind === "zone" && node.use !== "interior")) return [];
  const box = findNodeBox(node);
  const spec = node.kind === "prop" ? findPropSpec(node.model) : null;
  if (spec?.category !== "nature") return [box];
  return spec.body === "solid" ? [{ ...box, size: [Math.min(TRUNK_MM, box.size[0]), box.size[1], Math.min(TRUNK_MM, box.size[2])] }] : [];
}

/// Найбільша загорожа, яка вся стає на вільну землю: рваної не буває.
function layFence(yard: Yard, model: string) {
  const most = Math.floor(yard.roll() * 3);
  const sizes = DEPTHS_MM.flatMap((depth, row) => STRIPS_MM.map((strip, column) => ({ depth, strip, order: Math.max(0, most - row) * 9 + row + column })));
  for (const { depth, strip } of sizes.sort((a, b) => a.order - b.order)) for (const side of [yard.side, -yard.side as Side]) for (const shift of GATE_SHIFTS_MM) for (const gate of shift ? [side * shift, -side * shift] : [0]) {
    const lot = planLot(yard, { side, depth, strip, gate });
    const fence = lot && buildFence(yard, model, lot);
    if (!fence) continue;
    yard.lot = lot;
    yard.put.push(...fence);
    return;
  }
}

function planLot({ house }: Yard, { side, depth, strip, gate }: { side: Side; depth: number; strip: number; gate: number }): Lot {
  const [wide, narrow] = side > 0 ? [house.right, house.left] : [house.left, house.right];
  return { side, gate, front: house.front + depth, back: house.back + STEP_MM, wide: wide + side * strip, narrow: narrow + side * STEP_MM };
}

/// Загорожа виходить від одного рогу дому, огинає двір і вертається до стіни; розрив у ній лише там, де хвіртка.
function buildFence(yard: Yard, model: string, lot: Lot): PropNode[] | null {
  const { side, gate, front, back, wide, narrow } = lot;
  const [near, far] = [findHouse(yard, [narrow, front], [0, -1]), findHouse(yard, [wide, back], [-side, 0])];
  const [gateX, , gateZ] = yard.toWorld(gate, front);
  const isOnTrail = !!readCell(yard.land, gateX, gateZ)?.isTrodden;
  const isAllowed: IsAllowed = (ground, x, z) => !(ground.isTrodden && isStreet(yard, x, z)) || (isOnTrail && Math.hypot(x - gateX, z - gateZ) < TRAIL_HALF_MM);
  const wicket = findFreeAt(yard, "wicketGate", gateX, gateZ, cleanYaw(yard.yaw + 180), isAnyGround);
  if (!near || !far || !wicket || (gate - side * (FENCE_MM / 2) - narrow) * side < 0) return null;
  const runs: [FlatPoint, FlatPoint][] = [[[gate + (side * FENCE_MM) / 2, front], [wide, front]], [[wide, front], [wide, back]], [[wide, back], far], [[gate - (side * FENCE_MM) / 2, front], [narrow, front]], [[narrow, front], near]];
  const fence: PropNode[] = [wicket];
  for (const run of runs) {
    const pieces = listPieces(run);
    if (!pieces) return null;
    for (const { along, out, turn, scale } of pieces) {
      const [x, , z] = yard.toWorld(along, out);
      const piece = findFreeAt(yard, model, x, z, cleanYaw(yard.yaw + turn), isAllowed, scale);
      if (!piece) return null;
      fence.push(piece);
    }
  }
  return fence;
}

/// Вулиця тягнеться в обидва боки, а витоптаний поріг чи латка землі — ні.
const isStreet = ({ land, yaw }: Yard, x: number, z: number) =>
  [0, 45, 90, 135].some((turn) => [STREET_MM, -STREET_MM].every((away) => { const [farX, , farZ] = placeLocal([x, 0, z], yaw + turn, [away, 0, 0]); return !!readCell(land, farX, farZ)?.isTrodden; }));

/// Ланки трохи тягнуться, щоб кути зійшлися; закороткий чи незручний проліт — інший розмір двору.
function listPieces([[along, out], [toAlong, toOut]]: [FlatPoint, FlatPoint]): { along: number; out: number; turn: number; scale: number }[] | null {
  const length = Math.hypot(toAlong - along, toOut - out);
  if (length < WALL_GAP_MM) return [];
  const count = Math.max(1, Math.round(length / FENCE_MM));
  const scale = length / count / FENCE_MM;
  if (scale < STRETCH[0] || scale > STRETCH[1]) return null;
  return Array.from({ length: count }, (_, index) => {
    const share = (index + 0.5) / count;
    return { along: along + (toAlong - along) * share, out: out + (toOut - out) * share, turn: Math.abs(toAlong - along) > Math.abs(toOut - out) ? 0 : 90, scale: Math.round(scale * 1000) / 1000 };
  });
}

/// Де промінь із двору вперше доходить до цоколя дому.
function findHouse(yard: Yard, [along, out]: FlatPoint, [stepAlong, stepOut]: FlatPoint): FlatPoint | null {
  const walls = yard.walls.map(({ wall }) => findNodeBox(wall));
  for (let away = 0; away < REACH_MM; away += WALL_GAP_MM / 2) {
    const spot: FlatPoint = [along + stepAlong * away, out + stepOut * away];
    const [x, , z] = yard.toWorld(...spot);
    if (walls.some((box) => isPointInBox(box, x, z, PLINTH_MM))) return spot;
  }
  return null;
}

/// Грядки лежать рядами вздовж бічного тину, а під стіною лишається прохід.
function layBeds(yard: Yard, rows: number) {
  const { lot } = yard;
  if (!lot) return;
  const length = findPropSpec("gardenBed")?.size[0] ?? FENCE_MM;
  const start = lot.front - 1600 - Math.round(yard.roll() * 800);
  for (let row = 0; row < rows; row += 1) for (let index = 0; index < 2; index += 1) {
    const [x, , z] = yard.toWorld(lot.wide - lot.side * (850 + row * 1500), start - index * (length + STEP_MM));
    const bed = findFreeAt(yard, "gardenBed", x, z, cleanYaw(yard.yaw + 90), isUntrodden);
    if (bed && isClearOfWalk(yard, bed)) yard.put.push(bed);
  }
}

/// Дві купки: біля дверей і під іншою стіною.
function layThings(yard: Yard, { atDoor, atWall }: YardSet) {
  const most = LEAST_THINGS + Math.floor(yard.roll() * (MOST_THINGS - LEAST_THINGS + 1));
  const [doorX, , doorZ] = yard.toWorld(yard.roll() < 0.5 ? -1800 : 1800, 0);
  const door: FlatPoint = [doorX, doorZ];
  let pile: FlatPoint | null = null;
  let count = 0;
  const put = (model: string, near: FlatPoint | null) => {
    const thing = leanToWall(yard, model, near);
    if (thing) count += 1;
    return thing;
  };
  for (const [index, model] of atWall.entries()) {
    const thing: PropNode | null = count < most ? put(model, pile) : null;
    if (thing) pile ??= [thing.at[0], thing.at[2]];
    if (index < atDoor.length && count < most) put(atDoor[index], door);
  }
  for (const model of LOOSE_THINGS) if (count < LEAST_THINGS) put(model, pile ?? door);
}

/// Річ стає спиною до стіни в межах двору: near — біля своєї купки, без неї — де випаде. Вікна вищим за підвіконня не затуляє.
function leanToWall(yard: Yard, model: string, near: FlatPoint | null): PropNode | null {
  const size = findPropSpec(model)?.size;
  if (!size) return null;
  const [wide, tall, deep] = size;
  const sway = LOOSE_THINGS.includes(model) ? Math.round(yard.roll() * 24 - 12) : 0;
  const rows = LOOSE_THINGS.includes(model) && near ? ROWS_MM : [0];
  const spots = yard.walls.flatMap(({ wall, yaw, turn }) => {
    const reach = wall.size[0] / 2 - wide / 2 - WALL_GAP_MM * 2;
    return Array.from({ length: Math.max(0, Math.floor((reach * 2) / WALL_STEP_MM) + 1) }, (_, index) => index * WALL_STEP_MM - reach).flatMap((along) => {
      const isOpen = wall.openings.some((opening) => (isDoorway(opening) || opening.sill < tall) && Math.abs(opening.at * turn - along) < opening.width / 2 + wide / 2 + (isDoorway(opening) ? DOOR_CLEAR_MM : 0));
      return isOpen ? [] : rows.map((row) => {
        const [x, , z] = placeLocal(wall.at, yaw, [along, 0, wall.size[2] / 2 + WALL_GAP_MM * 1.5 + deep / 2 + row]);
        return { x, z, yaw, order: near ? Math.hypot(x - near[0], z - near[1]) : yard.roll() * CLUSTER_MM };
      });
    });
  });
  for (const { x, z, yaw } of spots.filter(({ order }) => order <= CLUSTER_MM).sort((a, b) => a.order - b.order)) {
    const node = isInYard(yard, x, z) ? findFreeAt(yard, model, x, z, cleanYaw(yaw + 180 + sway), isUntrodden) : null;
    const box = node && findNodeBox(node);
    if (!node || !box || !isClearOfWalk(yard, node) || yard.put.some((other) => findGap(box, findNodeBox(other)) < 0)) continue;
    yard.put.push(node);
    return node;
  }
  return null;
}

function isInYard({ lot, toYard }: Yard, x: number, z: number) {
  if (!lot) return true;
  const [along, out] = toYard(x, z);
  return (along - lot.narrow) * lot.side > 0 && (lot.wide - along) * lot.side > 0 && out > lot.back && out < lot.front;
}

/// Від порога до хвіртки ніщо не заважає йти.
function isClearOfWalk({ lot, toYard }: Yard, node: PropNode) {
  const walk: FlatPoint[] = [[0, 0], [lot?.gate ?? 0, lot?.front ?? 3500]];
  return listFootprint(findNodeBox(node)).every(([x, z]) => findAwayFromOutline(walk, ...toYard(x, z)) > WALK_HALF_MM);
}

type Ground = NonNullable<ReturnType<typeof readCell>>;
type IsAllowed = (ground: Ground, x: number, z: number) => boolean;
const isAnyGround = () => true;
const isWet = ({ waters }: Yard, { height }: Ground, x: number, z: number) => waters.some((box) => height < box.center[1] + box.size[1] / 2 && isPointInBox(box, x, z));
/// Біля стіни облямівка сама сипле латки землі, тож стежкою там є лише витоптане.
const isUntrodden = ({ isTrodden }: Ground) => !isTrodden;

function findFreeAt(yard: Yard, model: string, x: number, z: number, yaw: number, isAllowed: IsAllowed, scale = 1): PropNode | null {
  const ground = readCell(yard.land, x, z);
  if (!ground) return null;
  const node: PropNode = { id: yard.makeId("prop"), kind: "prop", model, at: [Math.round(x), Math.round(ground.height), Math.round(z)], yaw, scale, ...yard.marks };
  const box = findNodeBox(node);
  const top = node.at[1] + Math.min(HEAD_MM, box.size[1]);
  const covers = [...yard.covers, ...yard.put.map(findNodeBox)].filter(({ center, size }) => center[1] + size[1] / 2 > node.at[1] + 50 && center[1] - size[1] / 2 < top);
  const isFree = listFootprint(box).every(([spotX, spotZ]) => {
    const cell = readCell(yard.land, spotX, spotZ);
    if (!cell || cell.slope > STEEP || Math.abs(cell.height - ground.height) > UNEVEN_MM || isWet(yard, cell, spotX, spotZ)) return false;
    return isAllowed(cell, spotX, spotZ) && !covers.some((cover) => isPointInBox(cover, spotX, spotZ));
  });
  return isFree ? node : null;
}

export function listFootprint({ center, size: [wide, , deep], yaw }: NodeBox): (readonly [number, number])[] {
  const cut = (length: number) => { const count = Math.max(1, Math.ceil(length / SAMPLE_MM)); return Array.from({ length: count + 1 }, (_, index) => (index / count - 0.5) * (length - 40)); };
  return cut(wide).flatMap((along) => cut(deep).map((out) => { const [x, , z] = placeLocal(center, yaw, [along, 0, out]); return [x, z] as const; }));
}
