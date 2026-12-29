import { isOverlapping, type Footprint } from "./flat-scene/footprint";
import type { ZoneNode } from "./nodes";

const TOUCH_MM = 60;

const findPlan = ({ at, yaw, size }: ZoneNode): Footprint => ({ at: [at[0], at[2]], yaw, w: size[0] + TOUCH_MM, d: size[2] + TOUCH_MM });
const isOneBuilding = (one: ZoneNode, other: ZoneNode) =>
  !!one.group && one.group === other.group && one.level === other.level
  && one.at[1] < other.at[1] + other.size[1] && other.at[1] < one.at[1] + one.size[1]
  && isOverlapping(findPlan(one), findPlan(other));

/// Крила дому мають по своїй зоні, а будівля одна: та сама група, той самий рівень, і зони торкаються. Два згруповані майстром будинки лишаються двома.
export function groupBuildingZones(zones: readonly ZoneNode[]): ZoneNode[][] {
  return zones.reduce<ZoneNode[][]>((buildings, zone) => {
    const own = buildings.filter((building) => building.some((known) => isOneBuilding(known, zone)));
    return [...buildings.filter((building) => !own.includes(building)), [...own.flat(), zone]];
  }, []);
}
