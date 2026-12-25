import type { WallNode, WorldNode } from "@/rules/world3d/nodes";
import { changeOpening, findWallPlace } from "@/rules/world3d/edit/openings";
import { snapValue } from "@/rules/world3d/edit/snap";
import { moveWallWithNeighbours } from "@/rules/world3d/edit/walls";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { moveWithStairs } from "../editor-actions";
import { formatExactFeet } from "../editor-names";
import type { WorldEditor } from "../world-editor";
import type { Pull } from "./handles";

const isLoose = (node: WorldNode) => node.kind === "prop" || node.kind === "asset";

/// Тягнуть саме вибране: предмет лягає на те, що під ним, стіна веде сусідів, решта їде своєю площиною.
export function pullNodes(editor: WorldEditor, nodes: readonly WorldNode[], grabbed: Vec3Mm, start: ScreenSpot): Pull | null {
  const ignored = new Set(nodes.map(({ id }) => id));
  const [single] = nodes;
  const follows = nodes.every(isLoose) && nodes.length === 1;
  const height = follows ? (editor.findPlace(start, ignored)?.[1] ?? single.at[1]) : grabbed[1];
  const find = (spot: ScreenSpot) => (follows ? editor.findPlace(spot, ignored) : editor.eye.findOnPlane(spot, height));
  const from = find(start);
  if (!from) return null;
  return (spot, { isAlt, isShift }) => {
    const to = find(spot);
    if (!to) return null;
    const wanted: Vec3Mm = [single.at[0] + to[0] - from[0], single.at[1], single.at[2] + to[2] - from[2]];
    const { point } = editor.snap(wanted, { isFree: isAlt, ignored });
    const raw: Vec3Mm = [point[0] - single.at[0], follows ? to[1] - single.at[1] : 0, point[2] - single.at[2]];
    const shift: Vec3Mm = !isShift ? raw : Math.abs(raw[0]) > Math.abs(raw[2]) ? [raw[0], raw[1], 0] : [0, raw[1], raw[2]];
    const edits = nodes.length === 1 && single.kind === "wall" ? { put: moveWallWithNeighbours(editor.document.nodes, single, shift).walls } : moveWithStairs(editor, nodes, shift);
    return { edits, note: formatExactFeet(Math.hypot(shift[0], shift[2])) };
  };
}

export function pullOpening(editor: WorldEditor, wall: WallNode, openingId: string, start: ScreenSpot): Pull | null {
  const opening = wall.openings.find(({ id }) => id === openingId);
  const findAlong = (spot: ScreenSpot) => {
    const point = opening && editor.eye.findOnPlane(spot, wall.at[1]);
    return point ? findWallPlace(wall, point) : null;
  };
  const from = findAlong(start);
  if (!opening || from === null) return null;
  return (spot, { isAlt }) => {
    const to = findAlong(spot);
    if (to === null) return null;
    const at = opening.at + to - from;
    const moved = changeOpening(wall, openingId, { at: isAlt ? at : snapValue(at, toMm(editor.state.stepFeet) / 2) });
    const place = moved?.openings.find(({ id }) => id === openingId)?.at ?? 0;
    return moved && { edits: { put: [moved] }, note: `${formatExactFeet(place + wall.size[0] / 2)} від краю` };
  };
}
