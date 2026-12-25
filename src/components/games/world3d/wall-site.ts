import type { RoofNode, SlabNode, WallNode, WorldNode } from "@/rules/world3d/nodes";
import { rotateFlat, toRadians } from "@/rules/world3d/units";
import type { SurfaceLayer } from "./surface-layers";

type Cover = RoofNode | SlabNode;
/// reach — скільки від кінця осі до зовнішнього рогу; turn — чий камінь лягає в парний ряд; until — вище сусіда ріг уже свій.
export type WallCorner = { reach: number; width: number; turn: 0 | 1; until: number };
/// "open" — вільний торець, "joined" — стіна впирається в іншу, і рогу там немає.
export type WallEnd = "open" | "joined" | WallCorner;
/// openSides — боки під небом: лише там росте мох, а в кімнаті мур чистий. Двері на це не впливають.
export type WallSite = { openSides: readonly number[]; ivySides: readonly number[]; ends: readonly [left: WallEnd, right: WallEnd]; isBareTop: boolean };

/// Дерев'яна стіна без каркаса й каменю — зруб.
export const isLogWall = ({ material, trim, top }: WallNode) => (material === "timber" || material === "darkwood") && trim !== "timber" && trim !== "stone" && top !== "rail";

const CLIMBED: readonly SurfaceLayer[] = ["fieldstone", "ashlar", "brick"];
const CORNER_REACH_MM = 250;
const NOTHING_NEAR_MM = 1500;

export type WallNeighbours = { covers: readonly Cover[]; walls: readonly WallNode[] };
export const listNeighbours = (nodes: readonly WorldNode[]): WallNeighbours => ({
  covers: nodes.filter((node): node is Cover => node.kind === "roof" || node.kind === "slab"),
  walls: nodes.filter((node): node is WallNode => node.kind === "wall" && node.top !== "rail"),
});

export function findWallSite(node: WallNode, ground: number | null, { covers, walls }: WallNeighbours): WallSite {
  const openSides = findOpenSides(node, covers);
  return { openSides, ivySides: canClimb(node, ground) ? openSides : [], ends: [findWallEnd(node, -1, walls), findWallEnd(node, 1, walls)], isBareTop: CLIMBED.includes(node.material) && !node.gable && !isCovered(node, [...covers, ...walls]) };
}

const canClimb = ({ at, size, material }: WallNode, ground: number | null) => size[1] > 1800 && CLIMBED.includes(material) && Math.abs((ground ?? Infinity) - at[1]) < 700;

/// Небо видно за метр від стіни: звис власного даху бік не закриває.
function findOpenSides(node: WallNode, covers: readonly Cover[]): readonly number[] {
  return [1, -1].filter((side) => ![-0.4, 0, 0.4].some((share) => {
    const probe = rotateFlat(node.size[0] * share, side * (node.size[2] / 2 + 1100), node.yaw);
    return isUnderCover([node.at[0] + probe.x, node.at[1], node.at[2] + probe.z], covers);
  }));
}

export const isUnderCover = ([x, y, z]: readonly number[], covers: readonly Cover[]) => covers.some(({ at, size, yaw }) => {
  const local = rotateFlat(x - at[0], z - at[2], -yaw);
  return at[1] > y + 1800 && Math.abs(local.x) <= size[0] / 2 && Math.abs(local.z) <= size[2] / 2;
});

export function findWallEnd(node: WallNode, side: 1 | -1, walls: readonly WallNode[]): WallEnd {
  const tip = rotateFlat((side * node.size[0]) / 2, 0, node.yaw);
  const [tipX, tipZ] = [node.at[0] + tip.x, node.at[2] + tip.z];
  for (const other of walls) {
    if (other.id === node.id || !(isLogWall(node) ? isLogWall(other) : other.trim === "stone") || Math.hypot(tipX - other.at[0], tipZ - other.at[2]) > other.size[0] / 2 + other.size[2]) continue;
    const until = other.at[1] + other.size[1] - node.at[1];
    if (until < 300 || other.at[1] > node.at[1] + 300) continue;
    const local = rotateFlat(tipX - other.at[0], tipZ - other.at[2], -other.yaw);
    const [half, thick] = [other.size[0] / 2, other.size[2] / 2];
    if (Math.abs(local.z) > thick + 60 || Math.abs(local.x) > half + CORNER_REACH_MM) continue;
    const across = side * -Math.sin(toRadians(node.yaw - other.yaw));
    if (Math.abs(across) < 0.8 || Math.abs(local.x) < half - thick - CORNER_REACH_MM) return "joined";
    return { reach: (thick - Math.sign(across) * local.z) / Math.abs(across), width: other.size[2], turn: node.id < other.id ? 0 : 1, until };
  }
  return "open";
}

/// Голий верх мокне: лише йому потрібні накривні камені.
function isCovered({ id, at, size }: WallNode, above: readonly (Cover | WallNode)[]): boolean {
  const top = at[1] + size[1];
  return above.some((other) => {
    const local = rotateFlat(at[0] - other.at[0], at[2] - other.at[2], -other.yaw);
    return other.id !== id && other.at[1] > top - 400 && other.at[1] < top + NOTHING_NEAR_MM && Math.abs(local.x) <= other.size[0] / 2 + 400 && Math.abs(local.z) <= other.size[2] / 2 + 400;
  });
}
