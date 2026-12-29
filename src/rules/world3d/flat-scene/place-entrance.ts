import { findActorBody } from "../actor-body";
import type { FlatPoint } from "../edit/outline";
import type { ZoneNode } from "../nodes";
import type { RoomGrid } from "./find-rooms";
import type { MapSize } from "./map-size";
import type { Segment } from "./measure-clearance";
import { findNearestOnEdge, measure } from "./wall-paths";

const ENTRANCE_MM = 4500;
const BEFORE_MAP_MM = 3000;
/// Стіни випрямлено, тож вони стоять трохи не там, де намальовані.
const SPARE_MM = 150;

/// Герої зʼявляються там, де на мапі вільно стоїть котрийсь із них, далі — посеред найпросторішої кімнати чи всієї мапи. Перед мапою стін немає ніколи.
export function buildEntrance(heroes: readonly FlatPoint[], { width, depth }: MapSize, rooms: RoomGrid, segments: readonly Segment[], thickness: number, isTaken: (spot: FlatPoint) => boolean): ZoneNode {
  const reach = findActorBody("MEDIUM").radius + thickness / 2 + SPARE_MM;
  const isFree = (spot: FlatPoint) => !isTaken(spot) && segments.every(([from, to]) => measure(spot, findNearestOnEdge(spot, from, to)) >= reach);
  const onMap = heroes.filter(([x, z]) => Math.abs(x) <= width / 2 && Math.abs(z) <= depth / 2);
  const [x, z] = [...onMap, ...findWidestRoom(rooms, isTaken), [0, 0] as const].find(isFree) ?? [0, Math.round(depth / 2) + BEFORE_MAP_MM];
  return { id: "zone-entrance", kind: "zone", at: [x, -500, z], yaw: 0, size: [ENTRANCE_MM, 3000, ENTRANCE_MM], use: "entrance", name: "Вхід" };
}

/// Кімната, де є двері, світло чи хтось живий, — раніше за найпросторішу порожнину.
function findWidestRoom({ clearance, isRoom, isLived, findCenter }: RoomGrid, isTaken: (spot: FlatPoint) => boolean): FlatPoint[] {
  const inside = clearance.flatMap((_, index) => (isRoom[index] && !isTaken(findCenter(index)) ? [index] : []));
  const lived = inside.filter((index) => isLived[index]);
  return inside.length ? [findCenter((lived.length ? lived : inside).reduce((best, index) => (clearance[index] > clearance[best] ? index : best)))] : [];
}
