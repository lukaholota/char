import type { MakeId } from "../edit/document";
import type { FlatPoint } from "../edit/outline";
import type { PropNode, WallNode } from "../nodes";
import { findNoise } from "../templates/terrain";
import { rotateFlat } from "../units";
import type { RoomGrid } from "./find-rooms";
import { measure } from "./wall-paths";

const GAP_MM = 3600;
const STEP_MM = 700;
const FROM_WALL_MM = 60;
const BEFORE_WALL_MM = 700;
const FROM_DOOR_MM = 1700;
const MOST_HEAPS = 40;
const [SMALLEST, UNEVEN] = [0.24, 0.26];

/// Осип під скельною стіною: переступити можна, а рівний стик стіни з підлогою ховається. doors — де проходять.
export function strewRubble(walls: readonly WallNode[], rooms: RoomGrid, doors: readonly FlatPoint[], makeId: MakeId): PropNode[] {
  const spots = walls.filter(({ openings }) => !openings.length).flatMap((wall) => listFeet(wall, rooms))
    .filter(({ at }) => doors.every((door) => measure(at, door) >= FROM_DOOR_MM));
  let heaps = spreadFeet(spots, GAP_MM);
  for (let gap = GAP_MM * 1.25; heaps.length > MOST_HEAPS; gap *= 1.25) heaps = spreadFeet(spots, gap);
  return heaps.map(({ at: [x, z], yaw }) => {
    const roll = Math.min(1, Math.max(0, findNoise(x * 7, z * 7, 900) + 0.5));
    return { id: makeId("prop"), kind: "prop", model: "rockHeap", at: [x, -20, z], yaw: (yaw + Math.round(roll * 40) + 340) % 360, scale: Math.round((SMALLEST + UNEVEN * roll) * 100) / 100 };
  });
}

type Foot = { at: FlatPoint; yaw: number };

function listFeet({ at, yaw, size }: WallNode, { isRoom, findIndex }: RoomGrid): Foot[] {
  const count = Math.max(1, Math.floor(size[0] / STEP_MM));
  return Array.from({ length: count }, (_, index) => ((index + 0.5) / count - 0.5) * size[0]).flatMap((place) => [1, -1].flatMap((side): Foot[] => {
    const put = (away: number): FlatPoint => {
      const { x, z } = rotateFlat(place, side * (size[2] / 2 + away), yaw);
      return [Math.round(at[0] + x), Math.round(at[2] + z)];
    };
    return isRoom[findIndex(put(BEFORE_WALL_MM))] ? [{ at: put(FROM_WALL_MM), yaw: Math.round(side > 0 ? yaw : yaw + 180) % 360 }] : [];
  }));
}

const spreadFeet = (feet: readonly Foot[], gap: number) =>
  feet.reduce<Foot[]>((kept, foot) => (kept.every(({ at }) => measure(at, foot.at) >= gap) ? [...kept, foot] : kept), []);
