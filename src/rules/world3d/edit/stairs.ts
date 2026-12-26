import { findActorBody } from "../actor-body";
import type { LadderNode, RectHole, SlabNode, StairsNode, WallNode, WorldMaterial, WorldNode } from "../nodes";
import { buildStairParts } from "../solids";
import { buildSpiral, isSpiral } from "../spiral";
import { placeLocal, rotateFlat, roundVec, type Vec3Mm } from "../units";
import type { MakeId, NodeEdits } from "./document";
import { findNodeBox, isPointInBox, listBoxCorners, type NodeBox } from "./node-box";
import { cutSlab, findSlabHole } from "./openings";
import { cleanYaw } from "./transform";
import type { NodeMarks } from "./walls";

/// Комфортний нахил: крутіше за одиницю персонаж уже не піде пішки.
const COMFORT_SLOPE = 0.8;
const HERO = findActorBody("MEDIUM");
const HEAD_GAP_MM = 50;
const DEFAULT_RISE_MM = 3000;
const LEAST_RISE_MM = 1500;
const RAIL = { height: 1000, thickness: 100 };
/// Найвужчий гвинт, яким ще проходить людина.
export const LEAST_SPIRAL_MM = 1500;

export type StairsPlan = { at: Vec3Mm; yaw: number; width: number; rise: number; turn: StairsNode["turn"]; material: WorldMaterial; hasRail: boolean };

export const findRun = (rise: number, turn: StairsNode["turn"]) => Math.round((turn === "none" ? rise : rise / 2) / COMFORT_SLOPE);

function findStairsSize(width: number, rise: number, turn: StairsNode["turn"]): Vec3Mm {
  if (!isSpiral({ turn })) return [width, rise, findRun(rise, turn)];
  const diameter = Math.max(LEAST_SPIRAL_MM, 2 * width);
  return [diameter, rise, diameter];
}

/// Гвинт міряють діаметром, а марш — шириною й довжиною, тож між ними розмір рахується наново.
export function turnStairs(stairs: StairsNode, turn: StairsNode["turn"]): StairsNode {
  if (isSpiral(stairs) === isSpiral({ turn })) return { ...stairs, turn };
  return { ...stairs, turn, size: findStairsSize(isSpiral(stairs) ? Math.round(stairs.size[0] / 2) : stairs.size[0], stairs.size[1], turn) };
}

export function buildStairs({ at, yaw, width, rise, turn, material, hasRail }: StairsPlan, id: string, marks: NodeMarks = {}): StairsNode {
  return { id, kind: "stairs", at: roundVec(at), yaw, size: findStairsSize(width, rise, turn), material, turn, ...(hasRail && { rail: true }), ...marks };
}

/// Найближче перекриття над точкою: до нього й рахується підйом.
export function findFloorAbove(nodes: readonly WorldNode[], [x, y, z]: Vec3Mm): SlabNode | null {
  const above = nodes.filter((node): node is SlabNode => node.kind === "slab" && node.at[1] - y >= LEAST_RISE_MM && isPointInBox(findNodeBox(node), x, z));
  return above.sort((a, b) => a.at[1] - b.at[1])[0] ?? null;
}

export const findRise = (nodes: readonly WorldNode[], at: Vec3Mm) => (findFloorAbove(nodes, at)?.at[1] ?? at[1] + DEFAULT_RISE_MM) - at[1];

const WALL_GAP_MM = 160;
const NUDGE_MM = 1500;
const STEP_OFF_MM = 800;

/// Проріз ріжеться вздовж країв перекриття: навскіс між верхньою сходинкою й підлогою лишилася б діра.
export function alignStairs(nodes: readonly WorldNode[], stairs: StairsNode): StairsNode {
  const slab = findFloorAbove(nodes, stairs.at);
  return slab ? { ...stairs, yaw: cleanYaw(slab.yaw + Math.round((stairs.yaw - slab.yaw) / 90) * 90) } : stairs;
}

/// Сходи лишаються під перекриттям, до якого ведуть: трохи відступають від стіни, а як марш не вміщається — обертаються.
export function fitStairs(nodes: readonly WorldNode[], stairs: StairsNode): StairsNode {
  const slab = findFloorAbove(nodes, stairs.at);
  if (!slab) return stairs;
  for (const turn of [0, 90, 180, 270]) {
    const turned = { ...stairs, yaw: cleanYaw(stairs.yaw + turn) };
    const shift = findInnerShift(turned, slab);
    if (shift) return { ...turned, at: roundVec([stairs.at[0] + shift.x, stairs.at[1], stairs.at[2] + shift.z]) };
  }
  return stairs;
}

/// Кути сходів разом із місцем, де на них ступають і де з них сходять.
function listStairsReach(stairs: StairsNode): Vec3Mm[] {
  const last = buildStairParts(stairs).flights.at(-1)!;
  /// До гвинта заходять під його ж останньою чвертю: спереду місця не треба.
  const ends = [[0, 0, isSpiral(stairs) ? 0 : -STEP_OFF_MM] as const, placeLocal(last.from, last.yaw, [0, last.rise, last.run + STEP_OFF_MM])];
  return [...listBoxCorners(isSpiral(stairs) ? findShaftBox(stairs) : findNodeBox(stairs)), ...ends.map((end) => placeLocal(stairs.at, stairs.yaw, end))];
}

const isOver = (slab: SlabNode, x: number, z: number) => isPointInBox(findNodeBox(slab), x, z);

export type StairsTrouble = { short: string; advice: string };

/// З-поміж точок уздовж погляду — перша підлога, над якою вже є наступний поверх.
export const findStairsFoot = (nodes: readonly WorldNode[], points: readonly Vec3Mm[]) => points.find((point) => findFloorAbove(nodes, point)) ?? null;

/// Чому сходи в домі тут не стануть: причина біля курсора й порада, що зробити.
export function findStairsTrouble(nodes: readonly WorldNode[], stairs: StairsNode): StairsTrouble | null {
  const above = findFloorAbove(nodes, stairs.at);
  if (!above) return NO_FLOOR_ABOVE;
  const floors = nodes.filter((node): node is SlabNode => node.kind === "slab" && Math.abs(node.at[1] - above.at[1]) <= TOP_MM);
  const isInside = listStairsReach(stairs).every(([x, , z]) => floors.some((slab) => isOver(slab, x, z)));
  return isInside ? null : { short: "Сходи тут не вміщуються", advice: "Натисніть далі від стіни, оберіть сходи з поворотом або вужчі." };
}

export const NO_FLOOR_ABOVE: StairsTrouble = { short: "Над цим поверхом немає наступного", advice: "Спершу додайте поверх інструментом «Будівля»." };

function findInnerShift(stairs: StairsNode, slab: SlabNode): { x: number; z: number } | null {
  const corners = listStairsReach(stairs).map(([x, , z]) => rotateFlat(x - slab.at[0], z - slab.at[2], -slab.yaw));
  const x = findAxisShift(corners.map((corner) => corner.x), slab.size[0]);
  const z = findAxisShift(corners.map((corner) => corner.z), slab.size[2]);
  return x === null || z === null || Math.hypot(x, z) > NUDGE_MM ? null : rotateFlat(x, z, slab.yaw);
}

function findAxisShift(values: readonly number[], size: number): number | null {
  const half = size / 2 - WALL_GAP_MM;
  const [low, high] = [-half - Math.min(...values), half - Math.max(...values)];
  return low > high ? null : Math.min(high, Math.max(low, 0));
}

/// Поки спина ще під краєм перекриття, ноги вже вищі за нього на радіус × нахил.
const findHeadroom = ({ rise, run }: { rise: number; run: number }) => HERO.height + (HERO.radius * rise) / run + HEAD_GAP_MM;

/// Стовп повітря над гвинтом: ширший за нього на плечі того, хто йде краєм, і врівень із колом там, де сходять.
function findShaftBox({ at, yaw, size, turn }: StairsNode): NodeBox {
  const { radius, margin, exitYaw } = buildSpiral({ size, turn });
  return { center: placeLocal(at, yaw + exitYaw, [0, 0, -margin / 2]), size: [2 * (radius + margin), size[1], 2 * radius + margin], yaw: yaw + exitYaw };
}

/// Частини сходів, над якими перекриття зачепило б голову.
function listTightBoxes(stairs: StairsNode, slab: SlabNode): NodeBox[] {
  if (isSpiral(stairs)) return [findShaftBox(stairs)];
  const { flights, landing } = buildStairParts(stairs);
  const free = slab.at[1] - slab.size[1] - findHeadroom(flights[0]) - stairs.at[1];
  const place = (local: Vec3Mm, yaw: number, width: number, depth: number): NodeBox => ({ center: placeLocal(stairs.at, stairs.yaw, local), size: [width, stairs.size[1], depth], yaw: stairs.yaw + yaw });
  const tight = flights.flatMap((flight) => {
    const from = Math.min(flight.run, Math.max(0, ((free - flight.from[1]) / flight.rise) * flight.run));
    return flight.run - from < 1 ? [] : [place(placeLocal(flight.from, flight.yaw, [0, 0, (from + flight.run) / 2]), flight.yaw, flight.width, flight.run - from)];
  });
  return landing && landing.center[1] > free ? [...tight, place(landing.center, 0, landing.side, landing.side)] : tight;
}

const TOP_MM = 200;
const doesReach = (stairs: StairsNode, slab: SlabNode) => Math.abs(stairs.at[1] + stairs.size[1] - slab.at[1]) <= TOP_MM;

/// Проріз одразу з поруччям на трьох боках: четвертий лишається виходом.
export function openSlabForStairs(slab: SlabNode, stairs: StairsNode, makeId: MakeId): { slab: SlabNode; rails: WallNode[] } | null {
  if (!doesReach(stairs, slab)) return null;
  const holes = listTightBoxes(stairs, slab).map((box) => findSlabHole(slab, box)).filter((hole) => hole !== null);
  if (!holes.length) return null;
  const hole = joinHoles(holes);
  return { slab: { ...slab, holes: [...slab.holes, hole].slice(0, 12) }, rails: stairs.rail ? [...buildHoleRails(slab, hole, findExitSide(slab, stairs), makeId), ...(isSpiral(stairs) ? [buildLandingRail(slab, stairs, makeId)] : [])] : [] };
}

function joinHoles(holes: readonly RectHole[]): RectHole {
  const [left, right] = [Math.min(...holes.map(({ x, w }) => x - w / 2)), Math.max(...holes.map(({ x, w }) => x + w / 2))];
  const [back, front] = [Math.min(...holes.map(({ z, d }) => z - d / 2)), Math.max(...holes.map(({ z, d }) => z + d / 2))];
  return { x: Math.round((left + right) / 2), z: Math.round((back + front) / 2), w: Math.round(right - left), d: Math.round(front - back) };
}

type Side = readonly [x: -1 | 0 | 1, z: -1 | 0 | 1];
const SIDES: readonly Side[] = [[-1, 0], [1, 0], [0, -1], [0, 1]];

function findExitSide(slab: SlabNode, stairs: StairsNode): Side {
  const last = buildStairParts(stairs).flights.at(-1)!;
  const way = rotateFlat(0, 1, stairs.yaw + last.yaw - slab.yaw);
  return Math.abs(way.x) > Math.abs(way.z) ? [way.x > 0 ? 1 : -1, 0] : [0, way.z > 0 ? 1 : -1];
}

const NEAR_WALL_MM = 700;
/// Плече того, хто сходить із гвинта, і пів клітинки пошуку.
const LANDING_EXIT_MM = 520;
/// Бічне поруччя не доходить до верхньої сходинки: між ним і стіною людина (800 мм) повертає вбік на сітці шляху з кроком 250.
const EXIT_GAP_MM = 300;

/// Поруччя не ставимо там, де проріз і так упирається в стіну.
function buildHoleRails(slab: SlabNode, hole: RectHole, exit: Side, makeId: MakeId): WallNode[] {
  const gap = RAIL.thickness / 2;
  return SIDES.filter(([x, z]) => !(exit[0] === x && exit[1] === z)).flatMap(([x, z]): WallNode[] => {
    const edge = x ? slab.size[0] / 2 - Math.abs(hole.x + (x * hole.w) / 2) : slab.size[2] / 2 - Math.abs(hole.z + (z * hole.d) / 2);
    const isOuter = x ? Math.sign(hole.x + (x * hole.w) / 2) === x : Math.sign(hole.z + (z * hole.d) / 2) === z;
    if (isOuter && edge < NEAR_WALL_MM) return [];
    const toExit = x ? exit[1] : exit[0];
    const [free, shift] = [Math.abs(toExit) * EXIT_GAP_MM, (toExit * EXIT_GAP_MM) / 2];
    const local: Vec3Mm = x ? [hole.x + x * (hole.w / 2 + gap), 0, hole.z - shift] : [hole.x - shift, 0, hole.z + z * (hole.d / 2 + gap)];
    return [buildRail(slab, placeLocal(slab.at, slab.yaw, local), slab.yaw + (x ? 90 : 0), Math.max(200, (x ? hole.d : hole.w) - free), makeId)];
  });
}

const buildRail = (slab: SlabNode, at: Vec3Mm, yaw: number, length: number, makeId: MakeId): WallNode => ({
  id: makeId("wall"), kind: "wall", at: roundVec(at), yaw, size: [Math.round(length), RAIL.height, RAIL.thickness],
  material: "timber", openings: [], top: "rail", trim: "none", name: "Поруччя", ...(slab.group && { group: slab.group }), ...(slab.level && { level: slab.level }),
});

/// Від площадки до кута прорізу за гвинтом порожньо: без поруччя тут край діри.
function buildLandingRail(slab: SlabNode, { at, yaw, size, turn }: StairsNode, makeId: MakeId): WallNode {
  const { side, radius, margin, exitYaw, landing } = buildSpiral({ size, turn });
  const [from, to] = [Math.max(landing.width, LANDING_EXIT_MM), radius + margin];
  return buildRail(slab, placeLocal([at[0], slab.at[1], at[2]], yaw + exitYaw, [(-side * (from + to)) / 2, 0, radius + RAIL.thickness / 2]), cleanYaw(yaw + exitYaw), to - from, makeId);
}

export function addStairs(nodes: readonly WorldNode[], stairs: StairsNode, makeId: MakeId): NodeEdits {
  const opened = nodes.filter((node): node is SlabNode => node.kind === "slab").flatMap((slab) => openSlabForStairs(slab, stairs, makeId) ?? []);
  return { put: [stairs, ...opened.flatMap(({ slab, rails }) => [slab, ...rails])] };
}

const LADDER = { width: 620, depth: 160, hatch: 1300 };

/// Драбина з прорізом і люком над нею: шлях у погріб чи на горище.
export function addLadder(nodes: readonly WorldNode[], at: Vec3Mm, yaw: number, makeId: MakeId, marks: NodeMarks = {}): { put: WorldNode[] } {
  const slab = findFloorAbove(nodes, at);
  const rise = (slab?.at[1] ?? at[1] + DEFAULT_RISE_MM) - at[1];
  const ladder: LadderNode = { id: makeId("ladder"), kind: "ladder", at: roundVec(at), yaw, size: [LADDER.width, rise, LADDER.depth], material: "timber", name: "Драбина", ...marks };
  if (!slab) return { put: [ladder] };
  const center = placeLocal([at[0], slab.at[1], at[2]], yaw, [0, 0, -LADDER.hatch / 2 + LADDER.depth]);
  const opened = cutSlab(slab, { center, size: [LADDER.hatch, slab.size[1], LADDER.hatch], yaw });
  if (!opened) return { put: [ladder] };
  const hole = opened.holes.at(-1)!;
  const hatch: WorldNode = {
    id: makeId("hatch"), kind: "hatch", at: roundVec(placeLocal(slab.at, slab.yaw, [hole.x, 0, hole.z])), yaw: slab.yaw, size: [hole.w, 90, hole.d], material: "darkwood", isOpen: true, name: "Люк", ...marks,
  };
  return { put: [ladder, opened, hatch] };
}

/// Поверх підняли або опустили — сходи до нього рахуються наново з тим самим нахилом.
export function refitStairs(nodes: readonly WorldNode[], before: SlabNode, after: SlabNode): WorldNode[] {
  if (before.at[1] === after.at[1]) return [];
  return nodes.flatMap((node): WorldNode[] => {
    if (node.kind !== "stairs" && node.kind !== "ladder") return [];
    const isLinked = Math.abs(node.at[1] + node.size[1] - before.at[1]) <= TOP_MM && isPointInBox(findNodeBox(before), node.at[0], node.at[2], 1000);
    const rise = after.at[1] - node.at[1];
    if (!isLinked || rise < 100) return [];
    const run = node.kind === "ladder" || isSpiral(node) ? node.size[2] : Math.round((node.size[2] * rise) / node.size[1]);
    return [{ ...node, size: [node.size[0], rise, run] }];
  });
}
