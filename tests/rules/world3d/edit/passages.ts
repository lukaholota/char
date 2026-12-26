import type { PropNode, WallNode, WorldNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";

const FIVE_FEET = 1524;
const HEAD_ROOM = 1900;
const STAIR_FOOT = 800;
const HATCH = 1300;
const SLACK = 40;
/// Стільці засувають під стіл, а килим і шкура лежать під усім.
const SPREAD = ["rug", "hide"];
const TUCKED = ["stool", "chair", "bench", "armchair", ...SPREAD];

/// Контрфорс спирається на стіну спиною, тож увесь стоїть перед своєю точкою.
const BACKED = ["fortress-buttress"];

type Zone = { name: string; at: Vec3Mm; yaw: number; size: Vec3Mm };

const listCorners = ({ at, yaw, size: [w, , d] }: Zone) =>
  ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, z]) => { const [px, , pz] = placeLocal(at, yaw, [(x * w) / 2, 0, (z * d) / 2]); return [px, pz] as const; });

function isOverlapping(a: Zone, b: Zone): boolean {
  if (Math.min(a.at[1] + a.size[1], b.at[1] + b.size[1]) - Math.max(a.at[1], b.at[1]) <= SLACK) return false;
  const [cornersA, cornersB] = [listCorners(a), listCorners(b)];
  return [a.yaw, a.yaw + 90, b.yaw, b.yaw + 90].every((yaw) => {
    const [x, , z] = placeLocal([0, 0, 0], yaw, [1, 0, 0]);
    const [onA, onB] = [cornersA, cornersB].map((corners) => corners.map(([cx, cz]) => cx * x + cz * z));
    return Math.min(Math.max(...onA), Math.max(...onB)) - Math.max(Math.min(...onA), Math.min(...onB)) > SLACK;
  });
}

function buildPropZone({ id, model, at, yaw, scale }: PropNode): Zone {
  const size = WORLD_PROPS[model as PropModel].size.map((side) => side * scale) as unknown as Vec3Mm;
  return { name: `${model} ${id} [${at}]`, at: BACKED.includes(model) ? placeLocal(at, yaw, [0, 0, -size[2] / 2]) : at, yaw, size };
}

const listDoorways = (wall: WallNode): Zone[] =>
  wall.openings.filter(({ kind }) => kind !== "window").map(({ at, width, sill }) => ({
    name: `двері ${wall.id}`, at: placeLocal(wall.at, wall.yaw, [at, sill + 60, 0]), yaw: wall.yaw, size: [width, HEAD_ROOM, wall.size[2] + 2 * FIVE_FEET],
  }));

function listPassages(node: WorldNode): Zone[] {
  if (node.kind === "wall") return listDoorways(node);
  if (node.kind === "stairs") {
    const [width, rise, run] = node.size;
    const place = (y: number, from: number, to: number, high: number): Zone => ({ name: `сходи ${node.id}`, at: placeLocal(node.at, node.yaw, [0, y, (from + to) / 2]), yaw: node.yaw, size: [width, high, to - from] });
    return [place(0, -STAIR_FOOT, run, rise + HEAD_ROOM), place(rise, run, run + FIVE_FEET, HEAD_ROOM)];
  }
  if (node.kind === "ladder") return [0, node.size[1]].map((up) => ({ name: `драбина ${node.id}`, at: placeLocal(node.at, node.yaw, [0, up + 60, -500]), yaw: node.yaw, size: [HATCH, HEAD_ROOM, HATCH] }));
  return [];
}

export function findBlockedPassages(nodes: readonly WorldNode[]): string[] {
  const passages = nodes.flatMap(listPassages);
  return nodes.filter((node) => node.kind === "prop" && !SPREAD.includes(node.model)).flatMap((node) => {
    const thing = buildPropZone(node as PropNode);
    return passages.filter((zone) => isOverlapping(zone, thing)).map((zone) => `${zone.name} × ${thing.name}`);
  });
}

export function findCollisions(nodes: readonly WorldNode[]): string[] {
  const things = nodes.filter((node): node is PropNode => node.kind === "prop" && !TUCKED.includes(node.model)).map(buildPropZone);
  const walls = nodes.filter((node): node is WallNode => node.kind === "wall").map((wall): Zone => ({ name: `стіна ${wall.id}`, at: wall.at, yaw: wall.yaw, size: wall.size }));
  return things.flatMap((thing, index) => [...things.slice(index + 1), ...walls].filter((other) => isOverlapping(thing, other)).map((other) => `${thing.name} × ${other.name}`));
}
