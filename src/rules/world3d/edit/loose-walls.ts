import type { WallNode, WorldDocument, WorldNode, ZoneNode } from "../nodes";
import { rotateFlat, roundVec } from "../units";
import { ensureLevel, isInterior, isWall, listGroup, topOf, ZONE_BELOW_MM } from "./building";
import type { MakeId, NodeEdits } from "./document";
import { findGap, findNodeBox } from "./node-box";
import { isEnclosing, planRoof } from "./roof-plan";

const TOUCH_MM = 100;
/// Стіни, ставлені поодинці на нерівному, стоять і кінчаються на різній висоті.
const UNEVEN_MM = 1500;

/// Стіни, складені в контур без інструмента «Кімната», стають будівлею: спільна група, рівень і зона «всередині». null — контур не замкнено.
export function gatherHouse(document: WorldDocument, wall: WallNode, freeGroup: string, makeId: MakeId): { group: string; edits: NodeEdits } | null {
  const { nodes } = document;
  const group = wall.group ?? freeGroup;
  const members = wall.group ? listGroup(nodes, wall.group) : [];
  const walls = wall.group ? members.filter(isWall) : listLinkedWalls(nodes, wall);
  if (!isEnclosing(walls)) return wall.group ? { group, edits: {} } : null;
  if (members.some(isInterior)) return { group, edits: {} };
  const [floor, top] = [Math.min(...walls.map(({ at }) => at[1])), Math.max(...walls.map(topOf))];
  const { settings, levelId } = ensureLevel(document.settings, floor, top - floor, makeId);
  const even = walls.map((node): WallNode => ({ ...node, group, level: node.level ?? levelId, size: [node.size[0], top - topOf(node) < UNEVEN_MM ? top - node.at[1] : node.size[1], node.size[2]] }));
  return { group, edits: { settings, put: [...even, ...buildZones(even, group, floor, top, makeId)] } };
}

function listLinkedWalls(nodes: readonly WorldNode[], from: WallNode): WallNode[] {
  const loose = nodes.filter((node): node is WallNode => isWall(node) && !node.group);
  const isTouching = (one: WallNode, other: WallNode) => Math.abs(one.at[1] - other.at[1]) < UNEVEN_MM && findGap(findNodeBox(one), findNodeBox(other)) < TOUCH_MM;
  const found = new Set([from]);
  for (const wall of found) for (const other of loose) if (isTouching(wall, other)) found.add(other);
  return [...found];
}

/// Кожне крило має свою зону, як у намальованої кімнати.
function buildZones(walls: readonly WallNode[], name: string, floor: number, top: number, makeId: MakeId): ZoneNode[] {
  const { origin, yaw, parts } = planRoof(walls) ?? { origin: [0, 0], yaw: 0, parts: [] };
  return parts.map(({ x, z, isAlongX, length, span }): ZoneNode => {
    const flat = rotateFlat(x, z, yaw);
    const [width, depth] = isAlongX ? [length, span] : [span, length];
    return { id: makeId("zone"), kind: "zone", at: roundVec([origin[0] + flat.x, floor - ZONE_BELOW_MM, origin[1] + flat.z]), yaw, size: roundVec([width, top - floor + ZONE_BELOW_MM, depth]), use: "interior", name, group: name };
  });
}
