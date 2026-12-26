import type { WorldNode } from "@/rules/world3d/nodes";
import type { NodeEdits } from "@/rules/world3d/edit/document";
import { findBounds, findNodeBox, findPivot } from "@/rules/world3d/edit/node-box";
import { isSizedNode } from "@/rules/world3d/edit/sizes";
import { findWallEnds, snapDirection, snapValue } from "@/rules/world3d/edit/snap";
import { resizeNode, turnNodes } from "@/rules/world3d/edit/transform";
import { moveJoint } from "@/rules/world3d/edit/walls";
import { MM_PER_FOOT, placeLocal, rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { moveWithStairs } from "../editor-actions";
import { formatExactFeet } from "../editor-names";
import type { HandleIcon } from "../editor-ink";
import type { Grip } from "../editor-tool";
import type { WorldEditor } from "../world-editor";

/// Правка, яку жест дав би просто зараз, і підпис до неї.
export type GestureView = { edits: NodeEdits; note: string } | null;
export type Pull = (spot: ScreenSpot, grip: Grip) => GestureView;
export type Handle = { key: string; at: Vec3Mm; icon: HandleIcon; label: string; start(spot: ScreenSpot): Pull };

const LIFT_MM = 700;
const TURN_AWAY_MM = 900;
const SNAP_HEIGHT_FEET = 0.5;

/// Ручки вибраного: висота й поворот — завжди, розміри — для одного обʼєкта.
export function listHandles(editor: WorldEditor, nodes: readonly WorldNode[]): Handle[] {
  const free = nodes.filter((node) => !node.isLocked && node.kind !== "terrain");
  const bounds = findBounds(free);
  if (!bounds) return [];
  const pivot = findPivot(free);
  const [single] = free.length === 1 ? free : [];
  const middle: Vec3Mm = [pivot[0], bounds.max[1], pivot[2]];
  return [
    { key: "height", at: [middle[0], middle[1] + LIFT_MM, middle[2]], icon: "height", label: "Висота", start: (spot) => pullHeight(editor, free, middle, spot) },
    { key: "turn", at: [pivot[0], bounds.min[1], bounds.max[2] + TURN_AWAY_MM], icon: "turn", label: "Поворот", start: () => pullTurn(editor, free, single ? single.at : pivot) },
    ...(single ? listSizeHandles(editor, single) : []),
  ];
}

function pullHeight(editor: WorldEditor, nodes: readonly WorldNode[], base: Vec3Mm, start: ScreenSpot): Pull {
  const from = editor.eye.findHeight(start, base);
  return (spot, { isAlt }) => {
    const raw = editor.eye.findHeight(spot, base) - from;
    const shift = isAlt ? Math.round(raw) : snapValue(raw, SNAP_HEIGHT_FEET * MM_PER_FOOT);
    return { edits: moveWithStairs(editor, nodes, [0, shift, 0]), note: `${shift >= 0 ? "+" : ""}${formatExactFeet(shift)}` };
  };
}

function pullTurn(editor: WorldEditor, nodes: readonly WorldNode[], pivot: Vec3Mm): Pull {
  return (spot, { isAlt }) => {
    const point = editor.eye.findOnPlane(spot, pivot[1]);
    if (!point) return null;
    const angle = (Math.atan2(point[0] - pivot[0], point[2] - pivot[2]) * 180) / Math.PI;
    const turned = isAlt ? Math.round(angle) : snapValue(angle, editor.state.yawStep);
    return { edits: { put: turnNodes(nodes, pivot, turned) }, note: `${turned}°` };
  };
}

function listSizeHandles(editor: WorldEditor, node: WorldNode): Handle[] {
  if (!isSizedNode(node) || node.kind === "asset") return [];
  const box = findNodeBox(node);
  const place = (x: number, y: number, z: number) => placeLocal(box.center, box.yaw, [x * box.size[0] / 2, y * box.size[1] / 2, z * box.size[2] / 2]);
  const top: Handle = { key: "top", at: place(0, 1, 0), icon: "dot", label: "Вища чи нижча", start: () => pullTop(editor, node) };
  if (node.kind === "wall") {
    return [top, ...findWallEnds(node).map((end, index): Handle => ({ key: `end${index}`, at: end, icon: "dot", label: "Кінець стіни", start: () => pullWallEnd(editor, node, index as 0 | 1) }))];
  }
  if (node.kind === "stairs" || node.kind === "ladder") return [];
  const sides = ([[0, 1], [0, -1], [2, 1], [2, -1]] as const).map(([axis, side]): Handle => ({
    key: `${axis}${side}`, at: place(axis === 0 ? side : 0, 0, axis === 2 ? side : 0), icon: "dot", label: "Розмір", start: () => pullSide(editor, node, axis, side),
  }));
  return node.kind === "slab" || (node.kind === "water" && node.style !== "fall") || node.kind === "hatch" || node.kind === "bridge" ? sides : [top, ...sides];
}

function pullTop(editor: WorldEditor, node: WorldNode & { size: Vec3Mm }): Pull {
  return (spot, { isAlt }) => {
    const raw = editor.eye.findHeight(spot, node.at) - node.at[1];
    const resized = resizeNode(node, 1, isAlt ? raw : snapValue(raw, SNAP_HEIGHT_FEET * MM_PER_FOOT));
    return { edits: { put: [resized] }, note: formatExactFeet((resized as typeof node).size[1]) };
  };
}

function pullSide(editor: WorldEditor, node: WorldNode & { size: Vec3Mm }, axis: 0 | 2, side: 1 | -1): Pull {
  const ignored = new Set([node.id]);
  return (spot, { isAlt }) => {
    const raw = editor.eye.findOnPlane(spot, node.at[1]);
    if (!raw) return null;
    const { point } = editor.snap(raw, { isFree: isAlt, ignored });
    const local = rotateFlat(point[0] - node.at[0], point[2] - node.at[2], -node.yaw);
    const resized = resizeNode(node, axis, side * (axis === 0 ? local.x : local.z) + node.size[axis] / 2, side);
    return { edits: { put: [resized] }, note: formatExactFeet((resized as typeof node).size[axis]) };
  };
}

function pullWallEnd(editor: WorldEditor, wall: Extract<WorldNode, { kind: "wall" }>, end: 0 | 1): Pull {
  const from = findWallEnds(wall)[end];
  const other = findWallEnds(wall)[end === 0 ? 1 : 0];
  return (spot, { isAlt, isShift }) => {
    const raw = editor.eye.findOnPlane(spot, wall.at[1]);
    if (!raw) return null;
    const snapped = editor.snap(raw, { from: other, isFree: isAlt, ignored: new Set([wall.id]) }).point;
    const point = isShift ? snapDirection(other, snapped, editor.state.yawStep) : snapped;
    const { walls, blocked } = moveJoint(editor.document.nodes, from, wall.size[2], [point[0] - from[0], 0, point[2] - from[2]]);
    const own = walls.find(({ id }) => id === wall.id);
    return own ? { edits: { put: walls }, note: blocked.length ? "Сусідню стіну замкнено" : formatExactFeet(own.size[0]) } : null;
  };
}
