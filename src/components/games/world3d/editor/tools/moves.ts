import type { WallNode, WorldNode } from "@/rules/world3d/nodes";
import { listPassedRoofs } from "@/rules/world3d/edit/dependents";
import { changeOpening, findWallPlace } from "@/rules/world3d/edit/openings";
import { snapValue } from "@/rules/world3d/edit/snap";
import { moveNodes } from "@/rules/world3d/edit/transform";
import { moveWallWithNeighbours } from "@/rules/world3d/edit/walls";
import { findDistanceMm, toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { ScreenSpot } from "../../session/world-picker";
import { moveWithStairs } from "../editor-actions";
import { formatExactFeet } from "../editor-names";
import { findAxisYaw, keepMainWay, settleProp } from "../own-axes";
import type { WorldEditor } from "../world-editor";
import { findFooting, findTabletop, isTableThing, listNarrowSupports, seatOnGround } from "./aim";
import { findHookMate, findWallMount, isOnWall } from "./mount";
import type { Pull } from "./handles";

const isLoose = (node: WorldNode) => node.kind === "prop" || node.kind === "asset";

/// Тягнуть саме вибране: предмет лягає на те, що під ним, стіна веде сусідів, решта їде своєю площиною.
export function pullNodes(editor: WorldEditor, nodes: readonly WorldNode[], grabbed: Vec3Mm, start: ScreenSpot): Pull | null {
  const ignored = new Set(nodes.map(({ id }) => id));
  const [single] = nodes;
  const mate = nodes.length === 1 ? findHookMate(editor, single) : null;
  if (mate) ignored.add(mate.id);
  if (nodes.length === 1 && isOnWall(editor, start, single, ignored)) return pullAlongWalls(editor, single, mate, ignored);
  const follows = nodes.every(isLoose) && nodes.length === 1;
  const passed = new Set([...ignored, ...listPassedRoofs(editor.shownNodes, nodes)]);
  const find = (spot: ScreenSpot, isAlt = false) => (follows ? editor.findPlace(spot, listNarrowSupports(editor, spot, findFooting(single), isAlt ? ignored : passed)) : editor.eye.findOnPlane(spot, grabbed[1]));
  const findTop = (spot: ScreenSpot) => (follows && isTableThing(single) ? findTabletop(editor, spot, ignored) : null);
  const from = findTop(start) ?? find(start);
  if (!from) return null;
  return (spot, { isAlt, isShift }) => {
    const top = findTop(spot);
    const to = top ?? find(spot, isAlt);
    if (!to) return null;
    const wanted: Vec3Mm = [single.at[0] + to[0] - from[0], single.at[1], single.at[2] + to[2] - from[2]];
    const { point } = editor.snap(wanted, { isFree: isAlt || !!top, ignored });
    const raw: Vec3Mm = [point[0] - single.at[0], 0, point[2] - single.at[2]];
    const [x, , z] = isShift ? keepMainWay(raw, findAxisYaw(editor, nodes)) : raw;
    const shift: Vec3Mm = [x, follows ? seatOnGround(editor, to, [single.at[0] + x, to[1], single.at[2] + z])[1] - single.at[1] : 0, z];
    if (follows && !top) return { edits: { put: moveNodes(nodes, shift).map((node) => settleProp(editor, node, isAlt)) }, note: formatExactFeet(Math.hypot(shift[0], shift[2])) };
    const edits = nodes.length === 1 && single.kind === "wall" ? { put: moveWallWithNeighbours(editor.document.nodes, single, shift).walls } : moveWithStairs(editor, nodes, shift);
    return { edits, note: formatExactFeet(Math.hypot(shift[0], shift[2])) };
  };
}

/// Річ зі стіни їде стінами: повз стіну їй нема на чому висіти.
const pullAlongWalls = (editor: WorldEditor, node: WorldNode, mate: WorldNode | null, ignored: ReadonlySet<string>): Pull => (spot, { isAlt }) => {
  const mount = findWallMount(editor, spot, node, isAlt, ignored);
  const put = mount && [node, ...(mate ? [mate] : [])].map((thing): WorldNode => ({ ...thing, at: [mount.at[0], mount.at[1] + thing.at[1] - node.at[1], mount.at[2]], yaw: mount.yaw }));
  return mount && put && { edits: { put }, note: formatExactFeet(findDistanceMm(node.at, mount.at)) };
};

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
