import type { WorldDocument, WorldNode } from "../nodes";
import { EMPTY_RUNTIME } from "../nodes";
import type { PropModel } from "../props";
import type { WorldSpace } from "../space";
import { buildWorldSpace } from "../space";
import type { Vec3Mm } from "../units";
import { findNodeBox, isPointInBox } from "./node-box";

const STANDING = new Set<WorldNode["kind"]>(["prop", "stairs", "ladder", "wall", "block", "asset"]);
const TOUCH_MM = 150;

export type Dependents = { nodes: WorldNode[]; creatures: string[] };

/// Перед видаленням перекриття чи землі показуємо, що й хто на них стоїть.
export function listDependents(document: WorldDocument, ids: readonly string[], actors: readonly { name: string; at: Vec3Mm }[] = []): Dependents {
  const removed = new Set(ids);
  const supports = document.nodes.filter((node) => removed.has(node.id) && ["slab", "terrain", "bridge", "block", "stairs"].includes(node.kind));
  if (!supports.length) return { nodes: [], creatures: [] };
  const space = buildWorldSpace(supports, EMPTY_RUNTIME);
  const nodes = document.nodes.filter((node) => !removed.has(node.id) && ((STANDING.has(node.kind) && doesRest(space, node.at)) || isStairTo(supports, node)));
  return { nodes, creatures: actors.filter(({ at }) => doesRest(space, at)).map(({ name }) => name) };
}

const doesRest = (space: WorldSpace, [x, y, z]: Vec3Mm) => space.listSurfaces(x, z).some((surface) => Math.abs(surface.y - y) <= TOUCH_MM);

const isStairTo = (supports: readonly WorldNode[], node: WorldNode) =>
  (node.kind === "stairs" || node.kind === "ladder") && supports.some((slab) => slab.kind === "slab" && Math.abs(node.at[1] + node.size[1] - slab.at[1]) <= TOUCH_MM && isPointInBox(findNodeBox(slab), node.at[0], node.at[2], 1000));

const ROOF_THINGS: ReadonlySet<string> = new Set<PropModel>(["village-chimney"]);
const slidesOffRoof = (node: WorldNode) => node.kind === "light" || (node.kind === "prop" && !ROOF_THINGS.has(node.model));

/// На схилі даху річ не втримається: її місце під дахом, на підлозі чи землі.
export const listPassedRoofs = (nodes: readonly WorldNode[], things: readonly WorldNode[]): string[] =>
  things.every(slidesOffRoof) ? nodes.flatMap(({ kind, id }) => (kind === "roof" ? [id] : [])) : [];

/// Опускає вибране на найближчу поверхню під ним, не рахуючи самого себе.
export function dropToSurface(document: WorldDocument, nodes: readonly WorldNode[]): WorldNode[] {
  const moving = new Set(nodes.map(({ id }) => id));
  const space = buildWorldSpace(document.nodes.filter(({ id }) => !moving.has(id)), EMPTY_RUNTIME);
  return nodes.flatMap((node): WorldNode[] => {
    if (node.kind === "terrain") return [];
    const passed = new Set(listPassedRoofs(document.nodes, [node]));
    const heights = space.listSurfaces(node.at[0], node.at[2]).flatMap(({ y, supportId }) => (passed.has(supportId) ? [] : [y])).sort((a, b) => a - b);
    const y = heights.findLast((height) => height <= node.at[1] + 450) ?? heights[0];
    return y === undefined || Math.round(y) === node.at[1] ? [] : [{ ...node, at: [node.at[0], Math.round(y), node.at[2]] }];
  });
}
