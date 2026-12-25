import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import type { WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { buildLightReader } from "@/rules/world3d/sight/light";
import { BLOCKS_SIGHT, RAY_EDGE_MM } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";

const HOLE = { x: 0, z: -3000, w: 2000, d: 2000 };
/// Рядок z навколо країв дірки: тут шматки плити заходять один на одного.
const SEAMS = [-4000, -2000].flatMap((edge) => [-4, -3, -2, -1, 0, 1, 2, 3, 4].map((shift) => edge + shift));
const buildFloor = (yaw: number, isPierced: boolean): WorldNode => ({ id: "floor", kind: "slab", at: [0, 0, 0], yaw, size: [12_000, 300, 12_000], material: "planks", holes: isPierced ? [HOLE] : [] });
const buildTurnedFloors = (yaw: number) => ({ whole: buildWorldSpace([buildFloor(yaw, false)]), pierced: buildWorldSpace([buildFloor(yaw, true)]), place: (point: Vec3Mm) => placeLocal([0, 0, 0], yaw, point) });

describe.each([0, 30, 45, 90])("стик шматків плити, поворот %d", (yaw) => {
  const { whole, pierced, place } = buildTurnedFloors(yaw);
  const body = findActorBody("MEDIUM");

  it("дає одну опору на висоті підлоги, а дірка лишається своєї ширини", () => {
    for (const z of SEAMS) {
      const [x, , depth] = place([3000, 0, z]);
      expect(pierced.listSurfaces(x, depth), `z ${z}`).toEqual(whole.listSurfaces(x, depth));
    }
    for (const [x, z] of [[-990, -3000], [990, -3000], [0, -3990], [0, -2010]]) {
      const [atX, , atZ] = place([x, 0, z]);
      expect(pierced.listSurfaces(atX, atZ), `${x} ${z}`).toEqual([]);
    }
  });

  it("проходиться за ту саму ціну, що й суцільна підлога", () => {
    const walk = (space: typeof whole) => findWorldPath(space, { from: place([3000, 0, -5000]), goal: place([3000, 0, 0]), body, mode: "walk" });
    expect(walk(pierced)).toEqual(walk(whole));
  });

  it("світла не міняє: ні над стиком, ні під ним", () => {
    const lamps = [{ at: place([3000, 1500, 1000]), brightMm: 4000, dimMm: 9000 }];
    const [readWhole, readPierced] = [whole, pierced].map((space) => buildLightReader(space, "bright", lamps, () => false));
    for (const z of SEAMS)
      for (const y of [1, 900]) expect(readPierced(place([3000, y, z])), `z ${z} y ${y}`).toEqual(readWhole(place([3000, y, z])));
    for (const z of SEAMS) expect(pierced.isRayClear(place([3000, 1000, z]), place([3000, -1000, z]), BLOCKS_SIGHT), `z ${z}`).toBe(false);
  });
});

/// Перекриття рівно у два звуження лишає шматкам спільну лише лінію, і за повороту 45° округлення пускало промінь крізь неї.
it("під 45° промінь не проходить лінією, де сходяться обидва звужені шматки", () => {
  const { pierced, place } = buildTurnedFloors(45);
  const leaks = [-4000 - RAY_EDGE_MM, -2000 + RAY_EDGE_MM].flatMap((z) =>
    Array.from({ length: 90 }, (_, index) => 1100 + index * 50).filter((x) => pierced.isRayClear(place([x, 1000, z]), place([x, -1000, z]), BLOCKS_SIGHT)).map((x) => [x, z]));
  expect(leaks).toEqual([]);
});
