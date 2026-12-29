import type { BlockNode, RoofNode, SlabNode, StairsNode, WallNode, WorldDocument, WorldLevel, WorldMaterial, WorldNode, WorldSettings, ZoneNode } from "../nodes";
import { rotateFlat, roundVec, type Vec3Mm } from "../units";
import { groupBuildingZones } from "../building-zones";
import { listChimneyRoofs, listOwnChimneys } from "./chimney";
import { applyEdits, joinEdits, type MakeId, type NodeEdits } from "./document";
import { findBounds, findNodeBox, isPointInBox } from "./node-box";
import { isDoorway } from "./openings";
import { findOutlineFrame, isSlanted, splitOutline, type FlatPoint, type OutlineFrame } from "./outline";
import { isEnclosing } from "./roof-plan";
import { addLadder, openSlabForStairs } from "./stairs";
import { buildWallChain, type WallStyle } from "./walls";

const LEVEL_MARGIN_MM = 300;
const FLOOR_LIFT_MM = 60;
const FLOOR_THICKNESS_MM = 240;
const STOREY_GAP_MM = 600;
export const ZONE_BELOW_MM = 300;
const LEVEL_NAMES = ["Перший поверх", "Другий поверх", "Третій поверх", "Четвертий поверх", "Пʼятий поверх"];

export type RoomPlan = { outline: readonly FlatPoint[]; y: number; walls: WallStyle; floor: WorldMaterial | null; name: string; group: string };

/// Кімната — це стіни, підлога й зона «всередині»: саме за зоною розріз ховає верхні поверхи.
export function buildRoom(document: WorldDocument, plan: RoomPlan, makeId: MakeId): NodeEdits {
  const frame = findOutlineFrame(plan.outline);
  const { settings, levelId } = ensureLevel(document.settings, plan.y, plan.walls.height, makeId);
  const wings = listWings(frame);
  const home = findHome(document.nodes, wings, plan.y);
  const buildWalls = (group: string) => buildWallChain(plan.outline, true, plan.y, plan.walls, makeId, { group, level: levelId });
  const below = home?.group && isOverWholeTop(buildWalls(""), findTopWalls(document.nodes, home.group)) ? home.group : null;
  const group = below ?? plan.group;
  const walls = buildWalls(group);
  const floors = plan.floor ? buildFloor(frame, plan.y + FLOOR_LIFT_MM, plan.floor, makeId, { group, level: levelId, name: "Підлога" }) : [];
  if (below) return { settings, put: [...walls, ...openForStairs(floors, listGroup(document.nodes, below), makeId), ...raiseTop(document.nodes, below, plan.y, plan.walls.height)] };
  const zones = home ? findWholeBuilding(document.nodes, home).map((zone) => growZone(zone, plan.y, plan.y + plan.walls.height)) : wings.map((wing) => buildZone(wing, frame.yaw, plan, makeId));
  return { settings, put: [...walls, ...floors, ...zones] };
}

type Wing = { center: FlatPoint; width: number; depth: number };

/// Кожне прямокутне крило має свою зону: одна спільна накрила б і двір у куті Г-подібного дому. Косий план лишається з однією.
function listWings(frame: OutlineFrame): Wing[] {
  if (isSlanted(frame)) return [frame];
  return splitOutline(frame).map(({ x, z, w, d }) => {
    const flat = rotateFlat(x, z, frame.yaw);
    return { center: [frame.center[0] + flat.x, frame.center[1] + flat.z], width: w, depth: d };
  });
}

const buildZone = ({ center: [x, z], width, depth }: Wing, yaw: number, { y, walls, name, group }: RoomPlan, makeId: MakeId): ZoneNode =>
  ({ id: makeId("zone"), kind: "zone", at: roundVec([x, y - ZONE_BELOW_MM, z]), yaw, size: roundVec([width, walls.height + ZONE_BELOW_MM, depth]), use: "interior", name, group });

/// План стоїть у будівлі, коли в ній усі його крила: центр Г-подібного плану може лежати надворі.
function findHome(nodes: readonly WorldNode[], wings: readonly Wing[], y: number): ZoneNode | null {
  const [home, ...rest] = wings.map(({ center: [x, z] }) => findBuildingZone(nodes, [x, y, z]));
  return home && rest.every((zone) => zone?.group === home.group) ? home : null;
}

const findWholeBuilding = (nodes: readonly WorldNode[], home: ZoneNode) => groupBuildingZones(nodes.filter(isBuildingZone)).find((zones) => zones.includes(home)) ?? [home];

/// Стіни над усією верхівкою будівлі — її наступний поверх. Менша вежа лишається окремою будівлею й накривається своїм дахом.
function isOverWholeTop(upper: readonly WallNode[], top: readonly WallNode[]): boolean {
  if (!upper.length || !top.length) return false;
  const [{ yaw, at: [, y] }] = upper;
  const toLocal = ({ at }: WallNode) => rotateFlat(at[0], at[2], -yaw);
  const [xs, zs] = [upper.map((wall) => toLocal(wall).x), upper.map((wall) => toLocal(wall).z)];
  const isWithin = (value: number, all: readonly number[]) => value > Math.min(...all) - STOREY_GAP_MM && value < Math.max(...all) + STOREY_GAP_MM;
  return top.every((wall) => Math.abs(topOf(wall) - y) < STOREY_GAP_MM && y - wall.at[1] > STOREY_GAP_MM && isWithin(toLocal(wall).x, xs) && isWithin(toLocal(wall).z, zs));
}

/// Поверхи, що колись стали окремими будівлями, знову одна будівля: інакше дах нижньої проходив би крізь стіни верхньої.
export function joinStoreys(document: WorldDocument, group: string): { group: string; edits: NodeEdits } {
  const { nodes } = document;
  const names = listBuildings(nodes).map((building) => building.group);
  const isOn = (upper: string, lower: string) => upper !== lower && isOverWholeTop(findBaseWalls(nodes, upper), findTopWalls(nodes, lower));
  const below = names.find((name) => isOn(group, name));
  if (below) return joinStoreys(document, below);
  const above = names.find((name) => isOn(name, group));
  if (!above) return { group, edits: {} };
  const upper = listGroup(nodes, above);
  const y = topOf(findTopWalls(nodes, group)[0]);
  const spare = upper.some(({ kind }) => kind === "roof") ? listTopRoofs(listGroup(nodes, group), y) : [];
  const edits = joinEdits({ put: [...upper.map((node) => ({ ...node, group })), ...raiseTop(nodes, group, y, topOf(findTopWalls(nodes, above)[0]) - y)] }, { remove: spare.map(({ id }) => id) });
  const rest = joinStoreys(applyEdits(document, edits), group);
  return { group: rest.group, edits: joinEdits(edits, rest.edits) };
}

function findBaseWalls(nodes: readonly WorldNode[], group: string): WallNode[] {
  const walls = listGroup(nodes, group).filter(isWall);
  const base = Math.min(...walls.map(({ at }) => at[1]));
  return walls.filter(({ at }) => at[1] - base < 100);
}

export function buildFloor(frame: OutlineFrame, y: number, material: WorldMaterial, makeId: MakeId, marks: { group?: string; level?: string; name?: string }): SlabNode[] {
  return splitOutline(frame).map((rect) => {
    const flat = rotateFlat(rect.x, rect.z, frame.yaw);
    return { id: makeId("slab"), kind: "slab", at: roundVec([frame.center[0] + flat.x, y, frame.center[1] + flat.z]), yaw: frame.yaw, size: [Math.round(rect.w), FLOOR_THICKNESS_MM, Math.round(rect.d)], material, holes: [], ...marks };
  });
}

/// Рівень додається сам, щойно на новій висоті зʼявляється підлога. Зайвий понад межу не відкидаємо: редактор відмовить і пояснить.
export function ensureLevel(settings: WorldSettings, floorMm: number, height: number, makeId: MakeId): { settings: WorldSettings; levelId: string } {
  const known = settings.levels.find((level) => Math.abs(level.fromMm + LEVEL_MARGIN_MM - floorMm) < 900);
  if (known) return { settings, levelId: known.id };
  const level: WorldLevel = { id: makeId("level"), name: nameLevel(settings.levels, floorMm), fromMm: Math.round(floorMm - LEVEL_MARGIN_MM), toMm: Math.round(floorMm + height - LEVEL_MARGIN_MM) };
  return { settings: { ...settings, levels: [...settings.levels, level].sort((a, b) => a.fromMm - b.fromMm) }, levelId: level.id };
}

function nameLevel(levels: readonly WorldLevel[], floorMm: number): string {
  const taken = new Set(levels.map(({ name }) => name));
  const below = levels.filter(({ fromMm }) => fromMm + LEVEL_MARGIN_MM < floorMm && fromMm > -1500).length;
  const wanted = floorMm < -1500 ? ["Погріб", "Підземелля", "Глибоке підземелля"] : LEVEL_NAMES.slice(below);
  return wanted.find((name) => !taken.has(name)) ?? `Рівень ${levels.length + 1}`;
}

export const isInterior = (node: WorldNode): node is ZoneNode => node.kind === "zone" && node.use === "interior";

/// Печерна зала теж «усередині», але вона не будівля: групи не має, і сходи в ній не шукають поверху над собою.
export const isBuildingZone = (node: WorldNode): node is ZoneNode => isInterior(node) && !!node.group;

export function findBuildingZone(nodes: readonly WorldNode[], [x, y, z]: Vec3Mm): ZoneNode | null {
  return nodes.filter(isBuildingZone).find((zone) => y >= zone.at[1] - 500 && y <= zone.at[1] + zone.size[1] + 500 && isPointInBox(findNodeBox(zone), x, z)) ?? null;
}

export function growZone(zone: ZoneNode, from: number, to: number): ZoneNode {
  const bottom = Math.min(zone.at[1], from - ZONE_BELOW_MM);
  const top = Math.max(zone.at[1] + zone.size[1], to);
  return bottom === zone.at[1] && top === zone.at[1] + zone.size[1] ? zone : { ...zone, at: [zone.at[0], bottom, zone.at[2]], size: [zone.size[0], top - bottom, zone.size[2]] };
}

export const isWall = (node: WorldNode): node is WallNode => node.kind === "wall" && node.top !== "rail";
export const topOf = (wall: WallNode) => wall.at[1] + wall.size[1];
export const listGroup = (nodes: readonly WorldNode[], group: string) => nodes.filter((node) => node.group === group);

/// Коли самі найвищі стіни контуру не замикають (одну підняли), решта стін того ж поверху дотягується до них.
export function findTopWalls(nodes: readonly WorldNode[], group: string): WallNode[] {
  const walls = listGroup(nodes, group).filter(isWall);
  const top = Math.max(...walls.map(topOf));
  const highest = walls.filter((wall) => top - topOf(wall) < 100);
  if (highest.length === walls.length || isEnclosing(highest)) return highest;
  const [{ at: [, base] }] = highest;
  const storey = walls.filter((wall) => highest.includes(wall) || (Math.abs(wall.at[1] - base) < 100 && wall.size[1] > (top - base) / 2));
  return isEnclosing(storey) ? storey.map((wall) => (highest.includes(wall) ? wall : { ...wall, size: [wall.size[0], top - wall.at[1], wall.size[2]] })) : highest;
}

/// Верхні стіни повторюються вище, дах піднімається, а наявні сходи одразу отримують проріз.
export function addStorey(document: WorldDocument, group: string, floor: WorldMaterial, makeId: MakeId): NodeEdits | null {
  const walls = findTopWalls(document.nodes, group);
  if (!walls.length) return null;
  const y = topOf(walls[0]);
  const height = walls[0].size[1];
  const { settings, levelId } = ensureLevel(document.settings, y, height, makeId);
  const upper = walls.map((wall): WallNode => ({ ...wall, id: makeId("wall"), at: [wall.at[0], y, wall.at[2]], level: levelId, openings: wall.openings.filter((opening) => opening.kind !== "door" && !isDoorway(opening)).map((opening) => ({ ...opening, id: makeId("opening") })) }));
  const members = listGroup(document.nodes, group);
  const floors = openForStairs(copyFloors(members, walls[0].at[1], y, levelId, floor, makeId), members, makeId);
  return { settings, put: [...upper, ...floors, ...raiseTop(document.nodes, group, y, height)] };
}

/// Під новий поверх: нижні стіни стають рівними, дах і зона піднімаються на його висоту.
function raiseTop(nodes: readonly WorldNode[], group: string, y: number, height: number): WorldNode[] {
  const lower = findTopWalls(nodes, group).filter((wall) => wall.gable || !nodes.includes(wall)).map(({ gable: _, ...wall }) => wall);
  const members = listGroup(nodes, group);
  const roofs = listTopRoofs(members, y).map((roof) => ({ ...roof, at: [roof.at[0], roof.at[1] + height, roof.at[2]] as Vec3Mm }));
  const zones = members.filter(isInterior).map((zone) => growZone(zone, y, y + height + (roofs.length ? zone.at[1] + zone.size[1] - y : 0)));
  const chimneys = listOwnChimneys(nodes, listChimneyRoofs(listTopRoofs(members, y))).map((node) => ({ ...node, at: [node.at[0], node.at[1] + height, node.at[2]] as Vec3Mm }));
  return [...lower, ...roofs, ...zones, ...chimneys];
}

/// Навіс при стіні живе сам: поверх його не піднімає, а новий дах не знімає.
export const LEAN_TO = "Навіс";
export const isLeanTo = (node: WorldNode) => node.kind === "roof" && node.name === LEAN_TO;

const listTopRoofs = (members: readonly WorldNode[], y: number) => members.filter((node): node is RoofNode | BlockNode => (node.kind === "roof" || isRoofEnd(node)) && !isLeanTo(node) && node.at[1] > y - 2000);

function openForStairs(floors: readonly SlabNode[], members: readonly WorldNode[], makeId: MakeId): WorldNode[] {
  const stairs = members.filter((node): node is StairsNode => node.kind === "stairs");
  return floors.map((slab) => openForAll(slab, stairs, makeId)).flatMap(({ slab, rails }) => [slab, ...rails]);
}

function openForAll(slab: SlabNode, stairs: readonly StairsNode[], makeId: MakeId): { slab: SlabNode; rails: WallNode[] } {
  return stairs.reduce((done, flight) => {
    const opened = openSlabForStairs(done.slab, flight, makeId);
    return opened ? { slab: opened.slab, rails: [...done.rails, ...opened.rails] } : done;
  }, { slab, rails: [] as WallNode[] });
}

function copyFloors(members: readonly WorldNode[], fromMm: number, toMm: number, level: string, material: WorldMaterial, makeId: MakeId): SlabNode[] {
  return members
    .filter((node): node is SlabNode => node.kind === "slab" && Math.abs(node.at[1] - fromMm) < 500)
    .map((slab) => ({ ...slab, id: makeId("slab"), at: [slab.at[0], toMm, slab.at[2]], size: [slab.size[0], FLOOR_THICKNESS_MM, slab.size[2]], holes: [], level, material, name: "Перекриття" }));
}

export const ROOF_END = "Торець даху";
export const isRoofEnd = (node: WorldNode): node is BlockNode => node.kind === "block" && node.name === ROOF_END;

const CELLAR_WALL_MM = 400;
/// Край виїмки сховано в товщі стіни: ширша лишала б рів довкола погреба.
const CUT_INSIDE_WALL_MM = 20;

export type CellarPlan = { depth: number; walls: WorldMaterial; floor: WorldMaterial };

/// Погріб під найнижчою підлогою: виймає ґрунт, ставить стіни й спуск із люком.
export function buildCellar(document: WorldDocument, group: string, plan: CellarPlan, makeId: MakeId): NodeEdits | null {
  const ground = listGroup(document.nodes, group).filter((node): node is SlabNode => node.kind === "slab").sort((a, b) => a.at[1] - b.at[1] || b.size[0] * b.size[2] - a.size[0] * a.size[2])[0];
  if (!ground || Math.min(ground.size[0], ground.size[2]) < 2600) return null;
  const y = ground.at[1] - plan.depth;
  const { settings, levelId } = ensureLevel(document.settings, y, plan.depth, makeId);
  const marks = { group, level: levelId };
  const [halfX, halfZ] = [ground.size[0] / 2 - 700, ground.size[2] / 2 - 700];
  const outline = [[-halfX, -halfZ], [halfX, -halfZ], [halfX, halfZ], [-halfX, halfZ]].map(([x, z]): FlatPoint => {
    const flat = rotateFlat(x, z, ground.yaw);
    return [Math.round(ground.at[0] + flat.x), Math.round(ground.at[2] + flat.z)];
  });
  const beyondAxis = CELLAR_WALL_MM / 2 - CUT_INSIDE_WALL_MM;
  const cut: WorldNode = { id: makeId("cut"), kind: "cut", at: [ground.at[0], y - 200, ground.at[2]], yaw: ground.yaw, size: [(halfX + beyondAxis) * 2, plan.depth + 900, (halfZ + beyondAxis) * 2], name: "Виїмка під погріб", group };
  const walls = buildWallChain(outline, true, y, { height: plan.depth - ground.size[1], thickness: CELLAR_WALL_MM, material: plan.walls }, makeId, marks);
  const floor = buildFloor(findOutlineFrame(outline), y, plan.floor, makeId, { ...marks, name: "Підлога погреба" });
  const foot = rotateFlat(-halfX + 1000, -halfZ + 400, ground.yaw);
  const ladder = addLadder(document.nodes.filter(({ id }) => id === ground.id), [ground.at[0] + foot.x, y, ground.at[2] + foot.z], ground.yaw + 180, makeId, { group });
  const zones = listGroup(document.nodes, group).filter(isInterior).map((zone) => growZone(zone, y, y));
  return { settings, put: [cut, ...walls, ...floor, ...ladder.put, ...zones] };
}

/// Будівлі сцени: усе, що має спільну групу й хоча б одну стіну.
export type Building = { group: string; floorMm: number; topMm: number };

export function listBuildings(nodes: readonly WorldNode[]): Building[] {
  const groups = new Set(nodes.filter(isWall).flatMap(({ group }) => (group ? [group] : [])));
  return [...groups].map((group) => {
    const bounds = findBounds(listGroup(nodes, group).filter(isWall))!;
    return { group, floorMm: bounds.min[1], topMm: bounds.max[1] };
  });
}
