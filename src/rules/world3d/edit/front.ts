import { groupBuildingZones } from "../building-zones";
import type { WorldNode, ZoneNode } from "../nodes";
import { findFlatDistanceMm, placeLocal, type Vec3Mm } from "../units";

/// Куди обернути річ, яку читають спереду: лицем (−z) до найближчого входу на сцену, а без входу — до середини між будівлями. null — немає ні того, ні того.
export function findFrontYaw(nodes: readonly WorldNode[], at: Vec3Mm): number | null {
  const reader = findNearestEntrance(nodes, at) ?? findSquareCenter(nodes);
  if (!reader) return null;
  const findAway = (yaw: number) => findFlatDistanceMm(placeLocal(at, yaw, [0, 0, -1000]), reader);
  return [0, 90, 180, 270].reduce((best, yaw) => (findAway(yaw) < findAway(best) ? yaw : best));
}

function findNearestEntrance(nodes: readonly WorldNode[], at: Vec3Mm): Vec3Mm | null {
  const entrances = nodes.flatMap((node) => (node.kind === "zone" && node.use === "entrance" ? [node.at] : []));
  return entrances.length ? entrances.reduce((best, spot) => (findFlatDistanceMm(spot, at) < findFlatDistanceMm(best, at) ? spot : best)) : null;
}

/// Одна будівля площі не робить: дошка під її стіною дивилася б у стіну.
function findSquareCenter(nodes: readonly WorldNode[]): Vec3Mm | null {
  const rooms = nodes.filter((node): node is ZoneNode => node.kind === "zone" && node.use === "interior");
  const houses = groupBuildingZones(rooms).map((wings) => averageSpots(wings.map((wing) => wing.at)));
  return houses.length < 2 ? null : averageSpots(houses);
}

function averageSpots(spots: readonly Vec3Mm[]): Vec3Mm {
  const average = (axis: 0 | 2) => spots.reduce((sum, spot) => sum + spot[axis], 0) / spots.length;
  return [average(0), 0, average(2)];
}
