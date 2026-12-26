import type { WallNode } from "./nodes";
import { rotateFlat, toRadians } from "./units";

/// reach — скільки від кінця осі до зовнішнього рогу; turn — чий камінь лягає в парний ряд; until — вище сусіда ріг уже свій; outer — опуклий бік рогу.
export type WallCorner = { reach: number; width: number; turn: 0 | 1; until: number; outer: 1 | -1 };
/// "open" — вільний торець, "joined" — стіна впирається в іншу, і рогу там немає.
export type WallEnd = "open" | "joined" | WallCorner;

/// Дерев'яна стіна без каркаса й каменю — зруб.
export const isLogWall = ({ material, trim, top }: WallNode) => (material === "timber" || material === "darkwood") && trim !== "timber" && trim !== "stone" && top !== "rail";

const CORNER_REACH_MM = 250;

export function findWallEnd(node: WallNode, side: 1 | -1, walls: readonly WallNode[], canMeet = (other: WallNode) => (isLogWall(node) ? isLogWall(other) : other.trim === "stone")): WallEnd {
  const tip = rotateFlat((side * node.size[0]) / 2, 0, node.yaw);
  const [tipX, tipZ] = [node.at[0] + tip.x, node.at[2] + tip.z];
  for (const other of walls) {
    if (other.id === node.id || !canMeet(other) || Math.hypot(tipX - other.at[0], tipZ - other.at[2]) > other.size[0] / 2 + other.size[2]) continue;
    const until = other.at[1] + other.size[1] - node.at[1];
    if (until < 300 || other.at[1] > node.at[1] + 300) continue;
    const local = rotateFlat(tipX - other.at[0], tipZ - other.at[2], -other.yaw);
    const [half, thick] = [other.size[0] / 2, other.size[2] / 2];
    if (Math.abs(local.z) > thick + 60 || Math.abs(local.x) > half + CORNER_REACH_MM) continue;
    const across = side * -Math.sin(toRadians(node.yaw - other.yaw));
    if (Math.abs(across) < 0.8 || Math.abs(local.x) < half - thick - CORNER_REACH_MM) return "joined";
    return { reach: (thick - Math.sign(across) * local.z) / Math.abs(across), width: other.size[2], turn: node.id < other.id ? 0 : 1, until, outer: rotateFlat(other.at[0] - node.at[0], other.at[2] - node.at[2], -node.yaw).z > 0 ? -1 : 1 };
  }
  return "open";
}
