import { BufferGeometry } from "three";
import type { WaterNode } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";
import { createDice, hashText } from "./mesh-writer";
import { WAKE, weaveLayers } from "./water-fall";
import type { Obstacle } from "./water-stones";

const SMALLEST = 0.16;
const OVER_WATER = 0.02;
/// Третину каменів вода обтікає без піни.
const BARE = 1 / 3;

/// Під каменем у річці — клапоть піни на самій воді: клин спереду, хвіст за течією. Координати світу.
export function buildWakes(river: WaterNode, obstacles: readonly Obstacle[]): BufferGeometry | null {
  const flow = rotateFlat(0, 1, river.yaw);
  const level = river.at[1] / 1000 + OVER_WATER;
  const cut = obstacles.map((obstacle) => ({ ...obstacle, luck: createDice(hashText(`${obstacle.x.toFixed(2)} ${obstacle.z.toFixed(2)}`)).roll() })).filter(({ reach, luck }) => reach > SMALLEST && luck > BARE);
  return cut.length ? weaveLayers(cut.map(({ x, z, reach, luck }) => {
    const [wide, before, after] = [reach * 1.4 + 0.3, -reach * 1.4 - 0.3, reach + 1.6];
    return [before, after].map((along) => [-wide, wide].map((aside) => ({
      at: [x + flow.x * along + flow.z * aside, level, z + flow.z * along - flow.x * aside] as [number, number, number],
      sheet: [aside, along, reach, WAKE] as [number, number, number, number],
      jet: [Math.sign(aside), 1, (luck - BARE) / (1 - BARE)] as [number, number, number],
    })));
  })) : null;
}
