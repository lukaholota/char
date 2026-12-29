import type { BridgeNode, TerrainNode, WaterNode, WorldNode } from "../nodes";
import { smooth } from "../templates/terrain";
import { placeLocal, rotateFlat, type Vec3Mm } from "../units";
import { BRIDGE_OVERLAP_MM, buildBridge } from "./bridge";
import { findNodeBox, isPointInBox } from "./node-box";
import type { FlatPoint } from "./outline";
import type { RiverCourse } from "./river-course";
import { listOwnSource } from "./river-source";
import { findRiverDepth } from "./riverbed";
import { changeHeights, findGroundHeight, followTerrain } from "./terrain-brush";
import { dressCells, findArea, readCell } from "./trim";

/// Старе русло, вже засипане: rest — решта води світу, filled — земля без нього, moved — те, що стояло в руслі й піднялось разом із дном.
export type Redig = { nodes: readonly WorldNode[]; river: WaterNode[]; rest: WaterNode[]; land: TerrainNode[]; filled: TerrainNode[]; moved: WorldNode[] };

/// Плеса одного мазка лежать на одній лінії з проміжком на поріг.
const REACH_GAP_MM = 1500;
/// Косогір відновлюємо схилом, а поруч з урвищем рівняємо за нижчим берегом: інакше русло стало б насипом.
const SLOPE = { gentle: 0.3, cliff: 0.6 };
const FILLED_MM = 30;
const BED_PAINTS = ["gravel", "sand"];
const LAID_MM = 150;
/// Точка мосту прилипає до сітки лише в плані, а висоту бере там, де торкнулись: шукаємо її поруч.
/// shortcut: пів кроку сітки 5 футів; міст, кладений кроком 10 біля крутого берега, лишиться з попередженням, доки вузол не знатиме свого кроку.
const SNAP_AWAY_MM = 762;
const STEP_MM = 100;
const BRIDGE_REACH_MM = 40_000;
const MARGIN = { least: 300, most: 3000 };
const MOST_STRETCH = 3;

type Span = { from: number; to: number };

export function fillRiver(nodes: readonly WorldNode[], chosen: WaterNode): Redig {
  const river = listCourse(nodes, chosen);
  const land = nodes.filter((node) => node.kind === "terrain");
  const rest = nodes.filter((node): node is WaterNode => node.kind === "water" && !river.includes(node));
  const filled = fillBed(land, river, rest);
  const raised = filled.filter((tile, index) => tile !== land[index]);
  return { nodes, river, rest, land, filled, moved: followTerrain(nodes, land, raised) };
}

/// Нова вода — та сама річка: схована від гравців лишається схованою.
export function findRiverMarks(river: readonly WaterNode[]): Partial<WaterNode> {
  const { name, group, level } = river[0];
  return { ...(name && { name }), ...(group && { group }), ...(level && { level }), ...(river.some(({ isSecret }) => isSecret) && { isSecret: true }) };
}

/// left — мости над старим руслом, які лишилися на місці.
export function finishRedig({ nodes, river, land, filled, moved }: Redig, course: RiverCourse, dug: readonly TerrainNode[] | null): { put: WorldNode[]; remove: string[]; left: BridgeNode[] } {
  const after = filled.map((tile) => dug?.find(({ id }) => id === tile.id) ?? tile);
  const own = river.map(({ id }) => id);
  const gone = [...own, ...listOwnSource(nodes, own).map(({ id }) => id)];
  const crossing = nodes.filter((node): node is BridgeNode => node.kind === "bridge" && findCrossing(node, (x, z) => isWet(land, river, x, z)) !== null);
  const bridges = crossing.map((bridge) => ({ bridge, next: moveBridge(bridge, land, river, after, course) }));
  return {
    put: [...(dug ? [...after.filter((tile, index) => tile !== land[index]), ...moved.filter(({ id }) => !gone.includes(id))] : []), ...bridges.flatMap(({ next }) => next ?? [])],
    remove: gone,
    left: bridges.flatMap(({ bridge, next }) => (next ? [] : [bridge])),
  };
}

/// Довга річка — це кілька плес і водоспади між ними. Інша річка, що перетинає цю, лежить на своїй лінії.
function listCourse(nodes: readonly WorldNode[], chosen: WaterNode): WaterNode[] {
  const course = [chosen];
  const isNext = (node: WorldNode): node is WaterNode => {
    if (node.kind !== "water" || node.yaw !== chosen.yaw || course.includes(node)) return false;
    const aside = Math.abs(rotateFlat(node.at[0] - chosen.at[0], node.at[2] - chosen.at[2], -node.yaw).x);
    if (node.style === "fall" ? aside > chosen.size[0] / 2 : node.style !== "river" || node.size[0] !== chosen.size[0] || aside > 2) return false;
    return course.some(({ at, size }) => Math.abs(rotateFlat(node.at[0] - at[0], node.at[2] - at[2], -node.yaw).z) - (node.size[2] + size[2]) / 2 <= REACH_GAP_MM);
  };
  for (let next = nodes.find(isNext); next; next = nodes.find(isNext)) course.push(next);
  return course;
}

/// Піднімаємо лише те, що нижче за береги обабіч: решту рельєфу могли правити після річки.
function fillBed(tiles: readonly TerrainNode[], [first, ...others]: readonly WaterNode[], rest: readonly WaterNode[]): TerrainNode[] {
  const { at, yaw } = first;
  const toLocal = (x: number, z: number) => rotateFlat(x - at[0], z - at[2], -yaw);
  const ends = [first, ...others].flatMap((water) => [-1, 1].map((side) => toLocal(water.at[0], water.at[2]).z + (side * water.size[2]) / 2));
  const [half, start, end] = [first.size[0] / 2, Math.min(...ends), Math.max(...ends)];
  const isInBed = ({ x, z }: { x: number; z: number }) => Math.abs(x) <= half + 1 && z >= start - 1 && z <= end + 1;
  /// Вершини за один крок сітки від русла воно ще не зачепило.
  const cell = Math.max(1, ...tiles.map(({ cell }) => cell));
  const beside = half + cell + STEP_MM;
  const findSide = (side: number, along: number, away = beside): FlatPoint => {
    const [x, , z] = placeLocal(at, yaw, [side * away, 0, along]);
    return [x, z];
  };
  const wetBoxes = rest.map((water) => ({ surface: water.at[1], box: findNodeBox(water) }));
  const isInRest = (x: number, z: number, height: number) => wetBoxes.some(({ surface, box }) => surface > height && isPointInBox(box, x, z));
  const findBank = (side: number, along: number) => {
    const [x, z] = findSide(side, along);
    const height = findGroundHeight(tiles, x, z);
    return height === null || isInRest(x, z, height) ? null : height;
  };
  /// Підніжжя урвища просто за смугою ще низьке, тож дивимося й на крок далі.
  const findRise = (side: number, along: number, bank: number) => Math.abs((findGroundHeight(tiles, ...findSide(side, along, beside + cell)) ?? bank) - bank) / cell;
  const findLevel = (aside: number, along: number): number | null => {
    const [left, right] = [findBank(-1, along), findBank(1, along)];
    if (left === null || right === null) return left ?? right;
    const [lower, rise] = [Math.min(left, right), Math.max(Math.abs(right - left) / (beside * 2), findRise(-1, along, left), findRise(1, along, right))];
    const straight = left + ((right - left) * (aside + beside)) / (beside * 2);
    return lower + (straight - lower) * (1 - smooth(SLOPE.gentle, SLOPE.cliff, rise));
  };
  const corners = [[-half, start], [half, start], [half, end], [-half, end]].map(([x, z]): FlatPoint => {
    const [px, , pz] = placeLocal(at, yaw, [x, 0, z]);
    return [px, pz];
  });
  const [middleX, , middleZ] = placeLocal(at, yaw, [0, 0, (start + end) / 2]);
  const raised = changeHeights(tiles, [middleX, at[1], middleZ], Math.hypot(half, (end - start) / 2) + 1, (height, x, z) => {
    const local = toLocal(x, z);
    if (!isInBed(local) || isInRest(x, z, height)) return height;
    return Math.max(height, findLevel(local.x, local.z) ?? height);
  });
  const filled = tiles.map((tile) => raised.find(({ id }) => id === tile.id) ?? tile);
  return dressCells(filled, findArea(corners, 0), ({ x, z, paint }) => {
    const local = toLocal(x, z);
    if (!BED_PAINTS.includes(paint) || !isInBed(local) || (findGroundHeight(filled, x, z) ?? 0) - (findGroundHeight(tiles, x, z) ?? 0) < FILLED_MM) return null;
    const near = local.x < 0 ? -1 : 1;
    const side = [near, -near].find((way) => findBank(way, local.z) !== null);
    const cell = side ? readCell(tiles, ...findSide(side, local.z)) : null;
    return cell && { paint: cell.paint };
  });
}

const isWet = (land: readonly TerrainNode[], waters: readonly WaterNode[], x: number, z: number) => {
  const ground = findGroundHeight(land, x, z);
  return ground !== null && waters.some((water) => water.style === "river" && water.at[1] > ground && isPointInBox(findNodeBox(water), x, z));
};

/// Відстані від середини мосту вздовж нього самого, між якими вода.
function listSpans(bridge: BridgeNode, isWaterAt: (x: number, z: number) => boolean, reach: number): Span[] {
  const spans: Span[] = [];
  for (let at = -reach; at <= reach; at += STEP_MM) {
    const [x, , z] = placeLocal(bridge.at, bridge.yaw, [0, 0, at]);
    if (!isWaterAt(x, z)) continue;
    const last = spans.at(-1);
    if (last && at - last.to <= STEP_MM) last.to = at;
    else spans.push({ from: at, to: at });
  }
  return spans;
}

/// Вода під мостом, коли обидва його кінці на суші.
function findCrossing(bridge: BridgeNode, isWaterAt: (x: number, z: number) => boolean): Span | null {
  const half = bridge.size[2] / 2 - BRIDGE_OVERLAP_MM;
  const spans = listSpans(bridge, isWaterAt, half);
  const [first, last] = [spans[0], spans.at(-1)];
  return first && last && first.from > -half && last.to < half - STEP_MM ? { from: first.from, to: last.to } : null;
}

/// Міст іде за руслом уздовж власної лінії; null — чіпати його не можна або нового русла на ній немає.
function moveBridge(bridge: BridgeNode, land: readonly TerrainNode[], river: readonly WaterNode[], after: readonly TerrainNode[], { reaches }: RiverCourse): BridgeNode | null {
  const { at, yaw, size, style, rise, drop = 0 } = bridge;
  const half = size[2] / 2 - BRIDGE_OVERLAP_MM;
  const old = findCrossing(bridge, (x, z) => isWet(land, river, x, z));
  const isLaid = [[-half, at[1]], [half, at[1] + drop]].every(([along, y]) => {
    const [x, , z] = placeLocal(at, yaw, [0, 0, along]);
    const away = [-SNAP_AWAY_MM, 0, SNAP_AWAY_MM];
    const near = away.flatMap((dx) => away.flatMap((dz) => findGroundHeight(land, x + dx, z + dz) ?? []));
    return Math.min(...near) - LAID_MM <= y && y <= Math.max(...near) + LAID_MM;
  });
  if (!old || !isLaid || bridge.isLocked) return null;
  const [before, behind] = [old.from + half, half - old.to].map((margin) => Math.min(MARGIN.most, Math.max(MARGIN.least, margin)));
  const spans = joinNear(listSpans(bridge, (x, z) => reaches.some((reach) => findRiverDepth(reach, x, z) !== null), BRIDGE_REACH_MM), before + behind);
  const findShift = (span: Span) => Math.abs(span.from + span.to - old.from - old.to);
  const [next] = spans.sort((a, b) => findShift(a) - findShift(b));
  if (!next || next.to - next.from + before + behind > half * 2 * MOST_STRETCH) return null;
  const [from, to] = [next.from - before, next.to + behind].map((along): Vec3Mm | null => {
    const [x, , z] = placeLocal(at, yaw, [0, 0, along]);
    const y = findGroundHeight(after, x, z);
    return y === null ? null : [x, Math.round(y), z];
  });
  const built = from && to && buildBridge({ from, to, width: size[0], style, rise }, bridge.id);
  if (!built) return null;
  const { drop: _, ...kept } = bridge;
  return { ...kept, at: built.at, size: [size[0], size[1], built.size[2]], ...(built.drop && { drop: built.drop }) };
}

function joinNear(spans: readonly Span[], gap: number): Span[] {
  return spans.reduce((joined: Span[], span) => {
    const last = joined.at(-1);
    return last && span.from - last.to < gap ? [...joined.slice(0, -1), { from: last.from, to: span.to }] : [...joined, span];
  }, []);
}
