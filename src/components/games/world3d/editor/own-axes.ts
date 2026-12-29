import type { WorldNode } from "@/rules/world3d/nodes";
import { findBounds } from "@/rules/world3d/edit/node-box";
import { floatOnWater, layOnSlope, standOnSurface, turnShift, type TurnAxis } from "@/rules/world3d/edit/slope";
import { setTilt } from "@/rules/world3d/tilt";
import type { Vec3Mm } from "@/rules/world3d/units";
import { INK, type EditorInk } from "./editor-ink";
import type { WorldEditor } from "./world-editor";

const BEYOND_MM = 600;

/// Нахил має лише предмет: стіну чи сходи разом із ним крутимо тільки довкола вертикалі.
export const findTurnAxis = (editor: WorldEditor, nodes: readonly WorldNode[]): TurnAxis =>
  nodes.length && nodes.every(({ kind }) => kind === "prop") ? editor.state.options.select.turnAxis : "y";

export const findAxisYaw = (editor: WorldEditor, nodes: readonly WorldNode[]) => (editor.state.options.select.isLocal ? nodes[0]?.yaw ?? 0 : 0);

/// Лишає один напрям — той, яким потягнули далі.
export function keepMainWay(shift: Vec3Mm, yaw: number): Vec3Mm {
  const [x, y, z] = turnShift(shift, -yaw);
  const [east, up, south] = turnShift(Math.abs(x) > Math.abs(z) ? [x, y, 0] : [0, y, z], yaw);
  return [Math.round(east), up, Math.round(south)];
}

/// Предмет, що стоїть основою на поверхні, лягає за її нахилом або зберігає свій.
export function settleProp(editor: WorldEditor, node: WorldNode, isFree: boolean): WorldNode {
  if (node.kind !== "prop") return node;
  const { space } = editor.session.stage;
  const afloat = isFree ? node : floatOnWater(space, node);
  if (afloat !== node) return editor.state.isAlongSlope ? setTilt(afloat, { pitch: 0, roll: 0 }) : afloat;
  return editor.state.isAlongSlope && !isFree ? layOnSlope(space, node) : standOnSurface(space, node);
}

/// Осі видно, лише коли від них щось залежить.
export function drawOwnAxes(ink: EditorInk, editor: WorldEditor, nodes: readonly WorldNode[]) {
  const bounds = findBounds(nodes);
  const axis = findTurnAxis(editor, nodes);
  if (!bounds || (axis === "y" && !editor.state.options.select.isLocal)) return;
  const { min, max } = bounds;
  const middle: Vec3Mm = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];
  const reach = Math.max(max[0] - min[0], max[2] - min[2]) / 2 + BEYOND_MM;
  const ways: Record<"X" | "Z", Vec3Mm> = { X: [reach, 0, 0], Z: [0, 0, reach] };
  for (const [name, way] of Object.entries(ways)) {
    const [x, , z] = turnShift(way, nodes[0].yaw);
    const end: Vec3Mm = [middle[0] + x, middle[1], middle[2] + z];
    const isMain = axis === name.toLowerCase();
    ink.line([[middle[0] - x, middle[1], middle[2] - z], end], { color: isMain ? INK.warm : INK.quiet, width: isMain ? 3 : 1.5 });
    ink.label(end, name);
  }
}
