import { isLand, type PropNode, type WorldDocument, type WorldLevel, type WorldNode } from "../nodes";
import { EMPTY_RUNTIME } from "../nodes";
import type { PropModel } from "../props";
import type { WorldSpace } from "../space";
import { buildWorldSpace } from "../space";
import type { Vec3Mm } from "../units";
import { addOwnLights } from "./lights";
import { findNodeBox, isPointInBox, type NodeBox } from "./node-box";
import { floatOnWater, standOnSurface } from "./slope";
import { moveNodes } from "./transform";
import { listWallLoads } from "./wall-load";

const STANDING = new Set<WorldNode["kind"]>(["prop", "stairs", "ladder", "wall", "block", "asset"]);
const WALKABLE = new Set<WorldNode["kind"]>(["slab", "terrain", "bridge", "block", "stairs"]);
const TOUCH_MM = 150;
const SLAB_MM = 400;
const UNDER_EAVE_MM = 450;

/// `standing` стоїть на тому, що прибирають, `carried` — на ньому самому, `stairs` лише вели туди.
export type Dependents = { standing: WorldNode[]; carried: Map<string, WorldNode[]>; stairs: WorldNode[]; creatures: string[] };

/// Перед видаленням опори показуємо, що й хто на ній стоїть; `hung` — те, що зникне без опори, хоч на ній і не стоїть.
export function listDependents({ nodes }: WorldDocument, ids: readonly string[], actors: readonly { name: string; at: Vec3Mm }[] = [], hung: readonly WorldNode[] = []): Dependents {
  const taken = new Set(ids);
  const supports = nodes.filter(({ id }) => taken.has(id));
  const claim = (found: readonly WorldNode[]) => { found.forEach(({ id }) => taken.add(id)); return found; };
  const below = claim(listStanding(nodes, supports, taken));
  const stairs = nodes.filter((node) => !taken.has(node.id) && isStairTo(supports, node));
  claim(stairs);
  const carried = new Map(below.map((base) => {
    const load: WorldNode[] = [];
    for (let front: readonly WorldNode[] = [base]; front.length; load.push(...front)) front = claim(listStanding(nodes, front, taken));
    return [base.id, load.concat(claim(addOwnLights(nodes, [base, ...load]).filter(({ id }) => !taken.has(id))))] as const;
  }));
  const standing = [...below, ...claim(hung.filter(({ id }) => !taken.has(id)))];
  const isSupported = findSupportTest(nodes.filter(({ id }) => taken.has(id)));
  return { standing, carried, stairs, creatures: actors.filter(({ at }) => isSupported(at)).map(({ name }) => name) };
}

export const listAllDependents = ({ standing, carried, stairs }: Dependents): WorldNode[] => [...standing, ...[...carried.values()].flat(), ...stairs];

/// Стоїть ще на чомусь — лишається, де було; під чим порожньо — іде в `left`, а не падає в безвість.
export function moveToSupport(document: WorldDocument, ids: readonly string[], { standing, carried }: Dependents): { put: WorldNode[]; left: WorldNode[] } {
  const gone = new Set([...ids, ...[...carried.values()].flat().map(({ id }) => id)]);
  const rest = { ...document, nodes: document.nodes.filter(({ id }) => !gone.has(id)) };
  const dropped = new Map(dropToSurface(rest, standing).map((node) => [node.id, node]));
  const own = new Set(standing.map(({ id }) => id));
  const isSupported = findSupportTest(rest.nodes.filter(({ id }) => !own.has(id)));
  const put = standing.flatMap((base) => {
    const after = dropped.get(base.id);
    return after ? [after, ...moveNodes(carried.get(base.id) ?? [], [0, after.at[1] - base.at[1], 0])].map((node) => matchLevel(document.settings.levels, node)) : [];
  });
  return { put, left: standing.filter((node) => !dropped.has(node.id) && !isSupported(node.at)) };
}

const matchLevel = (levels: readonly WorldLevel[], node: WorldNode): WorldNode => {
  if (!node.level) return node;
  const { level: _, ...rest } = node;
  const found = levels.find(({ fromMm, toMm }) => node.at[1] >= fromMm && node.at[1] < toMm);
  return found ? { ...node, level: found.id } : rest as WorldNode;
};

function listStanding(nodes: readonly WorldNode[], supports: readonly WorldNode[], taken: ReadonlySet<string>): WorldNode[] {
  const isSupported = findSupportTest(supports);
  /// Стіна верхнього поверху тримається й на стіні під нею, а не лише на перекритті.
  const isOnWall = (node: WorldNode) => node.kind === "wall" && nodes.some((wall) => {
    if (wall.kind !== "wall" || wall === node || taken.has(wall.id)) return false;
    const box = findNodeBox(wall);
    return Math.abs(findTop(box) - node.at[1]) <= SLAB_MM && isPointInBox(box, node.at[0], node.at[2]);
  });
  return nodes.filter((node) => !taken.has(node.id) && STANDING.has(node.kind) && isSupported(node.at) && !isOnWall(node));
}

/// На столі й возі теж стоять речі, хоча ходити ними не можна.
function findSupportTest(supports: readonly WorldNode[]): (at: Vec3Mm) => boolean {
  const walkable = supports.filter(({ kind }) => WALKABLE.has(kind));
  const space = walkable.length ? buildWorldSpace(walkable, EMPTY_RUNTIME) : null;
  const tops = supports.filter(({ kind }) => kind === "prop" || kind === "asset").map(findNodeBox);
  return (at) => (!!space && doesRest(space, at)) || tops.some((box) => Math.abs(findTop(box) - at[1]) <= TOUCH_MM && isPointInBox(box, at[0], at[2]));
}

const findTop = ({ center, size }: NodeBox) => center[1] + size[1] / 2;

/// Земля спільна для всіх поверхів. Поставлене поза будівлею мітки поверху не має, тож його видає висота.
export function listLevelNodes({ nodes, settings }: WorldDocument, { id, fromMm, toMm }: WorldLevel): WorldNode[] {
  const known = new Set(settings.levels.map((level) => level.id));
  return nodes.filter((node) => !isLand(node) && (node.level && known.has(node.level) ? node.level === id : node.at[1] >= fromMm && node.at[1] < toMm));
}

const doesRest = (space: WorldSpace, [x, y, z]: Vec3Mm) => space.listSurfaces(x, z).some((surface) => Math.abs(surface.y - y) <= TOUCH_MM);

const isStairTo = (supports: readonly WorldNode[], node: WorldNode) =>
  (node.kind === "stairs" || node.kind === "ladder") && supports.some((slab) => slab.kind === "slab" && Math.abs(node.at[1] + node.size[1] - slab.at[1]) <= TOUCH_MM && isPointInBox(findNodeBox(slab), node.at[0], node.at[2], 1000));

const ROOF_THINGS: ReadonlySet<string> = new Set<PropModel>(["village-chimney"]);
export const isRoofThing = (model: string) => ROOF_THINGS.has(model);
const slidesOffRoof = (node: WorldNode) => node.kind === "light" || (node.kind === "prop" && !isRoofThing(node.model));

/// Дахи, під якими не лишиться жодної стіни, з балками, торцями й димарями на них.
/// shortcut: стовпи опорою не лічимо; потрібно, коли з'явиться дах, що одним боком лежить на стіні, а другим на стовпах.
export function listBareRoofs(nodes: readonly WorldNode[], ids: readonly string[]): WorldNode[] {
  const gone = new Set(ids);
  const listLoads = (isGone: boolean) => nodes.flatMap((node) => (node.kind === "wall" && gone.has(node.id) === isGone ? listWallLoads(node, nodes) : []));
  const held = new Set(listLoads(false));
  const roofs = [...new Set(listLoads(true))].filter((node) => node.kind === "roof" && !gone.has(node.id) && !held.has(node));
  const isPartOf = (roof: WorldNode, node: WorldNode) => (node.kind === "block" || (node.kind === "prop" && ROOF_THINGS.has(node.model)))
    && node.group === roof.group && node.at[1] >= roof.at[1] - UNDER_EAVE_MM && isPointInBox(findNodeBox(roof), node.at[0], node.at[2]);
  return [...roofs, ...nodes.filter((node) => !gone.has(node.id) && roofs.some((roof) => isPartOf(roof, node)))];
}

/// На схилі даху річ не втримається: її місце під дахом, на підлозі чи землі.
export const listPassedRoofs = (nodes: readonly WorldNode[], things: readonly WorldNode[]): string[] =>
  things.every(slidesOffRoof) ? nodes.flatMap(({ kind, id }) => (kind === "roof" ? [id] : [])) : [];

function settle(space: WorldSpace, node: PropNode): PropNode {
  const afloat = floatOnWater(space, node);
  return afloat === node ? standOnSurface(space, node) : afloat;
}

/// Опускає вибране на найближчу поверхню під ним, не рахуючи самого себе.
export function dropToSurface(document: WorldDocument, nodes: readonly WorldNode[]): WorldNode[] {
  const moving = new Set(nodes.map(({ id }) => id));
  const space = buildWorldSpace(document.nodes.filter(({ id }) => !moving.has(id)), EMPTY_RUNTIME);
  return nodes.flatMap((node): WorldNode[] => {
    if (isLand(node)) return [];
    const passed = new Set(listPassedRoofs(document.nodes, [node]));
    const heights = space.listSurfaces(node.at[0], node.at[2]).flatMap(({ y, supportId }) => (passed.has(supportId) ? [] : [y])).sort((a, b) => a - b);
    const y = heights.findLast((height) => height <= node.at[1] + 450) ?? heights[0];
    if (y === undefined) return [];
    const dropped: WorldNode = { ...node, at: [node.at[0], Math.round(y), node.at[2]] };
    const settled = dropped.kind === "prop" ? settle(space, dropped) : dropped;
    return settled.at[1] === node.at[1] ? [] : [settled];
  });
}
