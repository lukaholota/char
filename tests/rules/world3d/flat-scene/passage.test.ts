import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import { FLAT_PLACES, type FlatPlace } from "@/rules/world3d/flat-scene/scene";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { createIds } from "../edit/helpers";
import { buildChoice, buildDrawnWall, buildLine, buildScene, INN } from "./helpers";

const CELL = 0.1;

/// Коридор на 5 футів уздовж мапи: зсув пересуває його відносно сітки світу, двері стоять упоперек.
function walkCorridor(place: FlatPlace, shift: number, hasDoor: boolean) {
  const top = 0.4 + CELL * shift, bottom = top + CELL;
  const door = buildLine("door", [0.5, top], [0.5, bottom], { isOpen: true });
  const scene = buildScene({ walls: [buildDrawnWall([0.1, top], [0.9, top]), buildDrawnWall([0.1, bottom], [0.9, bottom]), ...(hasDoor ? [door] : [])] });
  const { world, leftovers } = convertFlatScene(scene, buildChoice(place), createIds())!;
  const space = buildWorldSpace(world.nodes, EMPTY_RUNTIME), z = Math.round((top + CELL / 2 - 0.5) * INN.depth);
  const land = (x: number): Vec3Mm => [x, space.findSurfaceNear([x, 0, z], 900)!.y, z];
  const doors = world.nodes.flatMap((node) => (node.kind === "wall" ? node.openings : []));
  return { doors, leftovers, z, result: findWorldPath(space, { from: land(-9000), goal: land(9000), body: findActorBody("MEDIUM"), mode: "walk" }) };
}

describe("коридор на 5 футів", () => {
  it.each(FLAT_PLACES.flatMap((place) => [false, true].map((hasDoor) => [place, hasDoor] as const)))("%s, двері: %s — середній герой проходить на кожному зсуві сітки", (place, hasDoor) => {
    for (let step = 0; step < 6; step += 1) {
      const { result, doors, z } = walkCorridor(place, step / 6, hasDoor);
      expect(doors).toHaveLength(hasDoor ? 1 : 0);
      expect(result.ok && result.path.points.every((point) => Math.abs(point[2] - z) < 762), `зсув ${step}/6`).toBe(true);
    }
  });
});
