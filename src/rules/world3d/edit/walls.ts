import type { TerrainNode, WallNode, WorldMaterial, WorldNode } from "../nodes";
import { roundVec, type Vec3Mm } from "../units";
import type { MakeId } from "./document";
import { fitOpening } from "./openings";
import type { FlatPoint } from "./outline";
import { findWallEnds } from "./snap";
import { findGroundHeight } from "./terrain-brush";

export type WallStyle = { height: number; thickness: number; material: WorldMaterial; trim?: WallNode["trim"]; top?: WallNode["top"] };
export type NodeMarks = { group?: string; level?: string; name?: string };

export const findLineYaw = (dx: number, dz: number) => Math.round(((Math.atan2(-dz, dx) * 180) / Math.PI) * 100) / 100 + 0;

/// Стіна між двома точками; start і end додають чи віднімають довжину на стиках.
export function buildWall(id: string, y: number, from: FlatPoint, to: FlatPoint, style: WallStyle, marks: NodeMarks = {}, start = 0, end = 0): WallNode {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dz);
  const middle = (length + end - start) / 2 / (length || 1);
  return {
    id, kind: "wall", at: roundVec([from[0] + dx * middle, y, from[1] + dz * middle]), yaw: findLineYaw(dx, dz),
    size: [Math.max(20, Math.round(length + start + end)), style.height, style.thickness], material: style.material, openings: [],
    ...(style.trim && { trim: style.trim }), ...(style.top && { top: style.top }), ...marks,
  };
}

/// На прямому куті одна стіна заходить за ріг, друга впирається в неї: без щілини зовні й без накладених граней.
export function buildWallChain(points: readonly FlatPoint[], isClosed: boolean, y: number, style: WallStyle, makeId: MakeId, marks: NodeMarks = {}): WallNode[] {
  const count = isClosed ? points.length : points.length - 1;
  const half = style.thickness / 2;
  const findJoint = (index: number) => {
    if (!isClosed && (index === 0 || index === points.length - 1)) return null;
    const [before, corner, after] = [points[(index - 1 + points.length) % points.length], points[index % points.length], points[(index + 1) % points.length]];
    const turn = Math.atan2(corner[1] - before[1], corner[0] - before[0]) - Math.atan2(after[1] - corner[1], after[0] - corner[0]);
    const bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    if (Math.abs(bend - Math.PI / 2) < 0.1) return { arriving: half, leaving: -half };
    const reach = half * Math.min(1, Math.tan(Math.min(bend, 2.6) / 2));
    return { arriving: reach, leaving: reach };
  };
  return Array.from({ length: count }, (_, index) =>
    buildWall(makeId("wall"), y, points[index], points[(index + 1) % points.length], style, marks, findJoint(index)?.leaving ?? 0, findJoint(isClosed ? (index + 1) % points.length : index + 1)?.arriving ?? 0));
}

const STEP_MM = 3048;
const SAMPLE_MM = 500;
const LEVEL_MM = 300;

/// Стіна на схилі йде уступами: кожен кусень стоїть на найнижчій землі під собою й тримає свою висоту над найвищою.
export function layWallsOnGround(tiles: readonly TerrainNode[], walls: readonly WallNode[], makeId: MakeId): WallNode[] {
  const heights = walls.flatMap((wall) => listGroundUnder(tiles, wall, 0, 1));
  if (!heights.length) return [...walls];
  const low = Math.min(...heights);
  /// На рівному весь ланцюг стоїть на одній висоті: інакше кути розійшлися б.
  if (Math.max(...heights) - low < LEVEL_MM) return walls.map((wall) => ({ ...wall, at: roundVec([wall.at[0], low, wall.at[2]]) }));
  return walls.flatMap((wall) => stepWall(tiles, wall, makeId));
}

function stepWall(tiles: readonly TerrainNode[], wall: WallNode, makeId: MakeId): WallNode[] {
  const [from, until] = findWallEnds(wall);
  const count = Math.max(1, Math.ceil(wall.size[0] / STEP_MM));
  return Array.from({ length: count }, (_, index) => {
    const under = listGroundUnder(tiles, wall, index / count, (index + 1) / count);
    const [low, high] = under.length ? [Math.min(...under), Math.max(...under)] : [wall.at[1], wall.at[1]];
    const middle = (index + 0.5) / count;
    return {
      ...wall, id: index ? makeId("wall") : wall.id,
      at: roundVec([from[0] + (until[0] - from[0]) * middle, low, from[2] + (until[2] - from[2]) * middle]),
      size: [Math.round(wall.size[0] / count), Math.round(wall.size[1] + high - low), wall.size[2]],
    };
  });
}

function listGroundUnder(tiles: readonly TerrainNode[], wall: WallNode, start: number, end: number): number[] {
  const [from, until] = findWallEnds(wall);
  const samples = Math.max(1, Math.ceil((wall.size[0] * (end - start)) / SAMPLE_MM));
  return Array.from({ length: samples + 1 }, (_, index) => start + ((end - start) * index) / samples)
    .flatMap((share) => findGroundHeight(tiles, from[0] + (until[0] - from[0]) * share, from[2] + (until[2] - from[2]) * share) ?? []);
}

/// Новий кінець стіни. Отвори тримають відстань від кінця, що стоїть; null — отвір більше не вміщується.
export function moveWallEnd(wall: WallNode, end: 0 | 1, to: Vec3Mm): WallNode | null {
  const ends = findWallEnds(wall);
  const [from, until] = end === 0 ? [to, ends[1]] : [ends[0], to];
  const moved = buildWall(wall.id, wall.at[1], [from[0], from[2]], [until[0], until[2]], { height: wall.size[1], thickness: wall.size[2], material: wall.material });
  const shift = ((moved.size[0] - wall.size[0]) / 2) * (end === 0 ? 1 : -1);
  const openings = wall.openings.map((opening) => fitOpening({ size: moved.size, openings: [] }, { ...opening, at: opening.at + shift }));
  if (openings.some((opening) => !opening)) return null;
  return { ...wall, at: moved.at, yaw: moved.yaw, size: moved.size, openings: openings.flatMap((opening) => (opening ? [opening] : [])) };
}

const JOINT_MM = 80;
const isJoined = (a: Vec3Mm, b: Vec3Mm, reach: number) => Math.abs(a[1] - b[1]) < 50 && Math.hypot(a[0] - b[0], a[2] - b[2]) <= reach;

export type WallJoint = { wallId: string; end: 0 | 1 };

/// Усі стіни, що сходяться в точці: ріг рухають як одне ціле.
export function listJoints(nodes: readonly WorldNode[], point: Vec3Mm, thickness: number): WallJoint[] {
  return nodes.flatMap((node): WallJoint[] => {
    if (node.kind !== "wall") return [];
    const reach = (thickness + node.size[2]) / 2 + JOINT_MM;
    return findWallEnds(node).flatMap((end, index) => (isJoined(end, point, reach) ? [{ wallId: node.id, end: index as 0 | 1 }] : []));
  });
}

export type JointMove = { walls: WallNode[]; blocked: string[] };

export function moveJoint(nodes: readonly WorldNode[], point: Vec3Mm, thickness: number, shift: Vec3Mm): JointMove {
  return stretchWalls(nodes, listJoints(nodes, point, thickness), shift);
}

/// Кут кімнати тягнуть цілим: кінці стін тієї самої групи й поверху. isAlone лишає сусідів на місці.
export function moveCorner(nodes: readonly WorldNode[], wall: WallNode, end: 0 | 1, to: Vec3Mm, isAlone: boolean): JointMove {
  const from = findWallEnds(wall)[end];
  const shift: Vec3Mm = [to[0] - from[0], 0, to[2] - from[2]];
  if (isAlone) return stretchWalls(nodes, [{ wallId: wall.id, end }], shift);
  return moveJoint(nodes.filter((node) => node.kind === "wall" && node.group === wall.group && node.level === wall.level), from, wall.size[2], shift);
}

function stretchWalls(nodes: readonly WorldNode[], joints: readonly WallJoint[], shift: Vec3Mm): JointMove {
  const walls: WallNode[] = [];
  const blocked: string[] = [];
  for (const { wallId, end } of joints) {
    const wall = nodes.find((node): node is WallNode => node.id === wallId && node.kind === "wall")!;
    const from = findWallEnds(wall)[end];
    const moved = wall.isLocked ? null : moveWallEnd(wall, end, [from[0] + shift[0], from[1], from[2] + shift[2]]);
    if (moved) walls.push(moved);
    else blocked.push(wallId);
  }
  return { walls, blocked };
}

/// Стіну тягнуть цілою — сусіди подовжуються за нею.
export function moveWallWithNeighbours(nodes: readonly WorldNode[], wall: WallNode, shift: Vec3Mm): JointMove {
  const others = nodes.filter(({ id }) => id !== wall.id);
  const joints = findWallEnds(wall).flatMap((end) => listJoints(others, end, wall.size[2]));
  const unique = joints.filter((joint, index) => joints.findIndex(({ wallId }) => wallId === joint.wallId) === index);
  const { walls, blocked } = stretchWalls(others, unique, shift);
  return { walls: [{ ...wall, at: roundVec([wall.at[0] + shift[0], wall.at[1] + shift[1], wall.at[2] + shift[2]]) }, ...walls], blocked };
}
