import type { BlockNode, PropNode, WallNode, WorldMaterial, WorldNode } from "../nodes";
import type { MakeId } from "../edit/document";
import { addOpening, changeOpening, type OpeningPreset } from "../edit/openings";
import { buildPropLight } from "../prop-lights";
import type { Vec3Mm } from "../units";
import type { Thing } from "./library-things";

export const createNumbers = (): MakeId => {
  let next = 0;
  return (kind) => `library-${kind}-${(next += 1)}`;
};

/// Свічник чи вогнище приносить своє світло так само, як коли його ставить майстер.
export const furnish = (group: string, things: readonly Thing[], makeId: MakeId): WorldNode[] =>
  things.flatMap(([model, x, z, yaw = 0, y = 0, look]) => {
    const prop: PropNode = { id: makeId("prop"), kind: "prop", model, at: [x, y, z], yaw, scale: 1, ...look, group };
    return [prop, buildPropLight(prop, makeId("light")) ?? []].flat();
  });

/// Ліхтар під стелею чи на стіні: решту світла приносять самі речі.
export const hangLantern = (at: Vec3Mm, group: string, makeId: MakeId): WorldNode => ({ id: makeId("light"), kind: "light", at, yaw: 0, style: "lantern", color: 0xffb765, power: 60, reach: 9000, group });

type BlockLook = { shape?: BlockNode["shape"]; yaw?: number };
export const createBlockMaker = (group: string, makeId: MakeId) => (at: Vec3Mm, size: Vec3Mm, material: WorldMaterial, { shape = "box", yaw = 0 }: BlockLook = {}): BlockNode =>
  ({ id: makeId("block"), kind: "block", at, yaw, size, material, shape, group });

export type OpeningLook = { width?: number; height?: number; sill?: number };
export function cutOpening(wall: WallNode, preset: OpeningPreset, at: number, look: OpeningLook, makeId: MakeId): WallNode {
  const made = addOpening(wall, preset, at, makeId);
  return (made && changeOpening(made.wall, made.openingId, look)) ?? wall;
}

/// Стіна прямокутної будівлі на потрібному боці: north — менші Z.
export type Side = "north" | "east" | "south" | "west";
const SIDE_REACH: Record<Side, (wall: WallNode) => number> = { north: ({ at }) => -at[2], south: ({ at }) => at[2], west: ({ at }) => -at[0], east: ({ at }) => at[0] };
export function findSideWall(nodes: readonly WorldNode[], side: Side, y: number): WallNode {
  const walls = nodes.filter((node): node is WallNode => node.kind === "wall" && node.top !== "rail" && Math.abs(node.at[1] - y) < 100);
  return walls.reduce((best, wall) => (SIDE_REACH[side](wall) > SIDE_REACH[side](best) ? wall : best));
}
