import { buildOpeningKey, type RectHole, type WallOpening, type WorldNode } from "../nodes";
import { isSpiral } from "../spiral";
import { rotateFlat, roundVec, type Vec3Mm } from "../units";
import type { MakeId } from "./document";
import { findBounds } from "./node-box";
import { refitOpenings } from "./openings";
import { clampScale, clampSize, isSizedNode } from "./sizes";

export const cleanYaw = (yaw: number) => {
  const turned = ((yaw % 360) + 360) % 360;
  return Math.round(turned * 100) / 100 % 360;
};

export const moveNodes = (nodes: readonly WorldNode[], [x, y, z]: Vec3Mm): WorldNode[] =>
  nodes.map((node) => ({ ...node, at: roundVec([node.at[0] + x, node.at[1] + y, node.at[2] + z]) }));

/// Рельєф тримається світових осей, тож у повороті й масштабі він участі не бере.
const isTurnable = (node: WorldNode) => node.kind !== "terrain";

export function turnNodes(nodes: readonly WorldNode[], pivot: Vec3Mm, degrees: number): WorldNode[] {
  return nodes.filter(isTurnable).map((node) => {
    const flat = rotateFlat(node.at[0] - pivot[0], node.at[2] - pivot[2], degrees);
    return { ...node, at: roundVec([pivot[0] + flat.x, node.at[1], pivot[2] + flat.z]), yaw: cleanYaw(node.yaw + degrees) };
  });
}

export function scaleNodes(nodes: readonly WorldNode[], pivot: Vec3Mm, factor: number): WorldNode[] {
  return nodes.filter(isTurnable).map((node) => {
    const at = roundVec([pivot[0] + (node.at[0] - pivot[0]) * factor, pivot[1] + (node.at[1] - pivot[1]) * factor, pivot[2] + (node.at[2] - pivot[2]) * factor]);
    return scaleParts({ ...node, at }, factor);
  });
}

function scaleParts(node: WorldNode, factor: number): WorldNode {
  if (node.kind === "prop" || node.kind === "asset") return { ...node, scale: clampScale(node.scale * factor) };
  if (!isSizedNode(node)) return node;
  const size = clampSize(node.kind, [node.size[0] * factor, node.size[1] * factor, node.size[2] * factor]);
  const by = (value: number) => Math.round(value * factor);
  if (node.kind === "wall") {
    const openings = node.openings.map((opening): WallOpening => ({ ...opening, at: by(opening.at), width: Math.max(100, by(opening.width)), height: Math.max(100, by(opening.height)), sill: by(opening.sill) }));
    return refitOpenings({ ...node, size, openings, ...(node.gable && { gable: Math.max(20, by(node.gable)) }) });
  }
  if (node.kind === "slab") return { ...node, size, holes: node.holes.map((hole): RectHole => ({ x: by(hole.x), z: by(hole.z), w: Math.max(20, by(hole.w)), d: Math.max(20, by(hole.d)) })) };
  if (node.kind === "bridge") return { ...node, size, rise: by(node.rise), ...(node.drop !== undefined && { drop: by(node.drop) }) };
  return { ...node, size };
}

/// Протилежний край лишається на місці: ручку тягнуть за один бік.
export function resizeNode(node: WorldNode, axis: 0 | 1 | 2, value: number, side: -1 | 0 | 1 = 0): WorldNode {
  if (!isSizedNode(node) || node.kind === "asset") return node;
  const wanted: [number, number, number] = [...node.size];
  wanted[axis] = value;
  if (node.kind === "stairs" && isSpiral(node) && axis !== 1) wanted[2 - axis] = value;
  const size = clampSize(node.kind, wanted);
  const shift = axis === 1 || node.kind === "stairs" ? 0 : (side * (size[axis] - node.size[axis])) / 2;
  const flat = rotateFlat(axis === 0 ? shift : 0, axis === 2 ? shift : 0, node.yaw);
  const at = roundVec([node.at[0] + flat.x, node.at[1], node.at[2] + flat.z]);
  if (node.kind === "wall") return refitOpenings({ ...node, at, size, openings: node.openings.map((opening) => ({ ...opening, at: Math.round(opening.at - (axis === 0 ? shift : 0)) })) });
  if (node.kind === "slab" && axis !== 1) return { ...node, at, size, holes: node.holes.map((hole) => (axis === 0 ? { ...hole, x: Math.round(hole.x - shift) } : { ...hole, z: Math.round(hole.z - shift) })) };
  return { ...node, at, size };
}

/// Скопійований портал веде до скопійованої зони, важіль перемикає скопійовані двері; чого серед копій немає, лишається спільним.
function followCopies(node: WorldNode, findId: (id: string) => string): WorldNode {
  if (node.kind === "zone" && node.target && "zone" in node.target) return { ...node, target: { zone: findId(node.target.zone) } };
  if (node.kind !== "prop" || !node.pulls) return node;
  return { ...node, pulls: node.pulls.map((key) => {
    const [id, opening] = key.split(":");
    return opening ? buildOpeningKey(findId(id), opening) : findId(id);
  }) };
}

export function duplicateNodes(nodes: readonly WorldNode[], shift: Vec3Mm, makeId: MakeId, nameGroup: (group: string) => string = (group) => group): WorldNode[] {
  const groups = new Map<string, string>();
  const findGroup = (group: string) => groups.get(group) ?? groups.set(group, nameGroup(group)).get(group)!;
  const ids = new Map(nodes.map(({ id, kind }) => [id, makeId(kind)]));
  const findId = (id: string) => ids.get(id) ?? id;
  return moveNodes(nodes, shift).map((node) => ({ ...followCopies(node, findId), id: findId(node.id), ...(node.group && { group: findGroup(node.group) }) }));
}

/// «Хата» → «Хата 2», «Хата 2» → «Хата 3».
export function nameNextGroup(group: string, taken: ReadonlySet<string>): string {
  const stem = group.replace(/ \d+$/, "").slice(0, 35);
  for (let number = 2; ; number += 1) {
    const name = `${stem} ${number}`;
    if (!taken.has(name)) return name;
  }
}

export type AlignPlace = "min" | "center" | "max";

export function alignNodes(nodes: readonly WorldNode[], axis: 0 | 1 | 2, place: AlignPlace): WorldNode[] {
  const all = findBounds(nodes);
  if (!all) return [];
  const read = ({ min, max }: { min: Vec3Mm; max: Vec3Mm }) => (place === "min" ? min[axis] : place === "max" ? max[axis] : (min[axis] + max[axis]) / 2);
  return nodes.map((node) => {
    const shift: [number, number, number] = [0, 0, 0];
    shift[axis] = read(all) - read(findBounds([node])!);
    return moveNodes([node], shift)[0];
  });
}

export function spreadNodes(nodes: readonly WorldNode[], axis: 0 | 2): WorldNode[] {
  if (nodes.length < 3) return [...nodes];
  const sorted = [...nodes].sort((a, b) => a.at[axis] - b.at[axis]);
  const [first, last] = [sorted[0].at[axis], sorted.at(-1)!.at[axis]];
  return sorted.map((node, index) => {
    const at: [number, number, number] = [...node.at];
    at[axis] = Math.round(first + ((last - first) * index) / (sorted.length - 1));
    return { ...node, at };
  });
}

export const groupNodes = (nodes: readonly WorldNode[], group: string | null): WorldNode[] =>
  nodes.map((node) => {
    const { group: _, ...rest } = node;
    return (group ? { ...rest, group } : rest) as WorldNode;
  });

/// Порожнє значення прибирає поле: сервер приймає лише true або відсутність.
export function setNodeField<Field extends "name" | "group" | "level" | "isSecret" | "isLocked">(node: WorldNode, field: Field, value: WorldNode[Field] | false | ""): WorldNode {
  const next = { ...node };
  if (value) Object.assign(next, { [field]: value });
  else delete next[field];
  return next;
}
