import { findNodeBox, listBoxCorners } from "@/rules/world3d/edit/node-box";
import type { WallNode, WallOpening, WorldNode } from "@/rules/world3d/nodes";
import { placeLocal, rotateFlat } from "@/rules/world3d/units";

/// face — з якого боку стіни лягає відчинене полотно, hinges — на яких лутках воно висить.
export type DoorSwing = { face: 1 | -1; hinges: readonly (1 | -1)[] };
export type WallSwings = ReadonlyMap<string, DoorSwing>;
type Span = { x: [number, number]; y: [number, number]; z: [number, number] };

const WIDE_MM = 1900;
const OPEN_DEPTH_MM = 320;
const SHUTTER_JAMB_MM = 140;
const LOW_MM = 80;
const NEAR_MM = 4500;
const PROP_REACH_MM = 4000;
const PASSED_KINDS: readonly WorldNode["kind"][] = ["terrain", "cut", "water", "zone", "light", "roof"];

/// Вікну потрібен лише бік віконниць, дверям — ще й завіси. Сусідів збираємо раз на стіну й лише поблизу дверей.
export function findWallSwings(wall: WorldNode, nodes: readonly WorldNode[]): WallSwings {
  if (wall.kind !== "wall" || !wall.openings.length) return new Map();
  const zones = nodes.filter((node) => node.kind === "zone");
  return new Map(wall.openings.map((opening) => [opening.id, opening.kind === "door" ? findDoorSwing(wall, opening, [...zones, ...listNear(wall, opening, nodes)]) : { face: findOuterFace(wall, opening, zones), hinges: [] }]));
}

export const describeSwings = (swings: WallSwings) => [...swings.values()].map(({ face, hinges }) => `${face}/${hinges}`).join();

function listNear(wall: WallNode, opening: WallOpening, nodes: readonly WorldNode[]): WorldNode[] {
  const [x, , z] = placeLocal(wall.at, wall.yaw, [opening.at, 0, 0]);
  return nodes.filter((node) => !PASSED_KINDS.includes(node.kind) && Math.hypot(node.at[0] - x, node.at[2] - z) < NEAR_MM + opening.width + ("size" in node ? node.size[0] + node.size[2] : PROP_REACH_MM));
}

/// Відчинене полотно лягає на вільну ділянку стіни. Рахується лише з вузлів, тож у всіх глядачів двері однакові.
/// shortcut: дві пари дверей, що ділять один простінок, одна про одну не знають, доки такої сцени немає.
export function findDoorSwing(wall: WallNode, opening: WallOpening, nodes: readonly WorldNode[]): DoorSwing {
  const outer = findOuterFace(wall, opening, nodes);
  const halves = [-1, 1] as const;
  const hinges: readonly DoorSwing["hinges"][] = opening.width > WIDE_MM ? [halves] : [[-1], [1], halves];
  const swings = ([outer, -outer] as (1 | -1)[]).flatMap((face) => hinges.map((sides): DoorSwing => ({ face, hinges: sides })));
  return swings.find((swing) => listOpenLeaves(wall, opening, swing).every((leaf) => isFree(wall, opening, leaf, swing.face, nodes))) ?? { face: outer, hinges: halves };
}

function findOuterFace(wall: WallNode, opening: WallOpening, nodes: readonly WorldNode[]): 1 | -1 {
  const isIndoors = (face: number) => {
    const [x, y, z] = placeLocal(wall.at, wall.yaw, [opening.at, opening.sill + 1000, face * (wall.size[2] / 2 + 500)]);
    return nodes.some((node) => {
      if (node.kind !== "zone" || node.use !== "interior") return false;
      const local = rotateFlat(x - node.at[0], z - node.at[2], -node.yaw);
      return Math.abs(local.x) <= node.size[0] / 2 && Math.abs(local.z) <= node.size[2] / 2 && y >= node.at[1] && y <= node.at[1] + node.size[1];
    });
  };
  return isIndoors(1) && !isIndoors(-1) ? -1 : 1;
}

function listOpenLeaves(wall: WallNode, opening: WallOpening, { face, hinges }: DoorSwing): Span[] {
  const [near, far] = [wall.size[2] / 2 + 20, wall.size[2] / 2 + OPEN_DEPTH_MM];
  return hinges.map((side) => {
    const jamb = opening.at + (side * opening.width) / 2;
    const tip = jamb + (side * opening.width) / hinges.length;
    return { x: [Math.min(jamb, tip), Math.max(jamb, tip)], y: [opening.sill + LOW_MM, opening.sill + opening.height], z: face > 0 ? [near, far] : [-far, -near] };
  });
}

function isFree(wall: WallNode, opening: WallOpening, leaf: Span, face: number, nodes: readonly WorldNode[]): boolean {
  if (Math.max(-leaf.x[0], leaf.x[1]) > (wall.size[0] + wall.size[2]) / 2) return false;
  if (wall.openings.some((other) => other !== opening && isOverlapping(leaf, findOpeningSpan(wall, other, findOuterFace(wall, other, nodes) === face)))) return false;
  return !nodes.some((node) => node.id !== wall.id && !PASSED_KINDS.includes(node.kind) && isOverlapping(leaf, findLocalSpan(wall, node)));
}

function findOpeningSpan(wall: WallNode, { kind, at, width, height, sill }: WallOpening, hasShutters: boolean): Span {
  const reach = kind === "window" && hasShutters ? width + SHUTTER_JAMB_MM : width / 2;
  return { x: [at - reach, at + reach], y: [sill, sill + height], z: [-wall.size[2], wall.size[2]] };
}

/// Сусід під косим кутом займає трохи більше, ніж насправді: полотно радше перейде на другий бік, ніж зачепить його.
function findLocalSpan(wall: WallNode, node: WorldNode): Span {
  const box = findNodeBox(node);
  const corners = listBoxCorners(box).map((corner) => rotateFlat(corner[0] - wall.at[0], corner[2] - wall.at[2], -wall.yaw));
  const [xs, zs] = [corners.map(({ x }) => x), corners.map(({ z }) => z)];
  const middle = box.center[1] - wall.at[1];
  return { x: [Math.min(...xs), Math.max(...xs)], y: [middle - box.size[1] / 2, middle + box.size[1] / 2], z: [Math.min(...zs), Math.max(...zs)] };
}

const isOverlapping = (left: Span, right: Span) => (["x", "y", "z"] as const).every((axis) => left[axis][0] < right[axis][1] && right[axis][0] < left[axis][1]);
