import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { buildStairs } from "@/rules/world3d/edit/stairs";
import { buildSpiral } from "@/rules/world3d/spiral";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";
import { Walk } from "@/components/games/world3d/actors/walk";
import type { WorldActorMove } from "@/rules/world3d/protocol";

/// Куди дивиться тіло вздовж шляху: +1 — уперед за ходом (+x), −1 — задом наперед, 0 — напрямок лишається попередній.
function watchFacing(points: WorldActorMove["points"], mode: WorldActorMove["mode"]) {
  const walk = new Walk({ points, durationMs: 4000, ageMs: 0, mode });
  const [spot, heading] = [new Vector3(), new Vector3()];
  const seen: { x: number; y: number; faces: number }[] = [];
  for (let isGoing = true; isGoing;) {
    isGoing = walk.step(1 / 60, spot, heading);
    seen.push({ x: spot.x, y: spot.y, faces: Math.abs(heading.x) < 0.01 ? 0 : Math.sign(heading.x) });
  }
  return seen;
}
const listFacings = (seen: ReturnType<typeof watchFacing>) => [...new Set(seen.map(({ faces }) => faces))];

describe("спуск лицем до схилу", () => {
  const slope: WorldActorMove["points"] = [[0, 3000, 0], [2000, 3000, 0], [3000, 1500, 0], [4000, 0, 0], [6000, 0, 0]];

  it("лазінням униз герой розвертається біля краю, а внизу йде вперед", () => {
    const seen = watchFacing(slope, "climb");
    for (const { x, y, faces } of seen) {
      if (y < 2990 / 1000 && y > 0.01) expect(faces, `на схилі, x=${x}`).toBe(-1);
      if (x < 1.65 || x > 4.05) expect(faces, `на рівному, x=${x}`).toBe(1);
    }
    expect(seen.find(({ faces }) => faces === -1)!.x).toBeLessThan(2);
  });

  it("угору, пологим схилом чи з низького уступу — лицем за ходом", () => {
    expect(listFacings(watchFacing([...slope].reverse().map(([x, y, z]) => [6000 - x, y, z]), "climb"))).toEqual([1]);
    expect(listFacings(watchFacing([[0, 2000, 0], [4000, 0, 0]], "climb"))).toEqual([1]);
    expect(listFacings(watchFacing([[0, 700, 0], [1000, 700, 0], [1200, 0, 0], [3000, 0, 0]], "climb"))).toEqual([1]);
    expect(listFacings(watchFacing(slope, "fly"))).toEqual([1]);
  });

  it("прямовисною драбиною вниз — лицем до неї, а не від неї", () => {
    const seen = watchFacing([[0, 3000, 0], [1000, 3000, 0], [1000, 1500, 0], [1000, 0, 0], [3000, 0, 0]], "walk");
    for (const { y, faces } of seen) if (y < 2.99 && y > 0.01) expect(faces).toBe(-1);
    expect(seen.at(-1)!.faces).toBe(1);
  });
});

it("плавець випростується перед кінцем шляху й поворотом, а на прямій і плавному вигині лежить", () => {
  const readSpeeds = (points: WorldActorMove["points"]) => {
    const walk = new Walk({ points, durationMs: 4000, ageMs: 0, mode: "swim" });
    const [spot, heading] = [new Vector3(), new Vector3()];
    const seen: { x: number; z: number; speed: number }[] = [];
    while (walk.step(1 / 60, spot, heading)) seen.push({ x: spot.x, z: spot.z, speed: walk.swimSpeed });
    return seen;
  };
  const LIES = 1.35;
  const turned = readSpeeds([[0, 0, 0], [4000, 0, 0], [4000, 0, 4000]]);
  expect(turned.find(({ x }) => x > 2)!.speed).toBeGreaterThan(LIES);
  expect(turned.findLast(({ z }) => z === 0)!.speed).toBeLessThan(0.1);
  expect(turned.find(({ z }) => z > 1)!.speed).toBeGreaterThan(LIES);
  expect(turned.at(-1)!.speed).toBeLessThan(0.1);
  for (const { z, speed } of readSpeeds([[0, 0, 0], [0, 0, 3000], [1000, 0, 6000]])) if (z < 4.5) expect(speed).toBeGreaterThan(LIES);
});

describe("хода з гвинтом на шляху", () => {
  const stairs = buildStairs({ at: [0, 0, 0], yaw: 0, width: 1200, rise: 4500, turn: "spiralLeft", material: "timber", hasRail: false }, "stairs");
  const { steps, lane, exitYaw } = buildSpiral(stairs);
  const climb = steps.map(({ yaw, top }) => placeLocal([0, 0, 0], yaw, [0, top, lane]));
  const points: Vec3Mm[] = [[-4000, 0, climb[0][2]], [-2000, 0, climb[0][2]], ...climb, placeLocal([0, 0, 0], exitYaw, [0, 4500, 5000])];

  it("гвинтом тіло йде втричі повільніше за рівне, без стрибків, і закінчує вчасно", () => {
    const walk = new Walk({ points, durationMs: 6000, ageMs: 0, mode: "walk" }, [stairs]);
    const [spot, heading, before] = [new Vector3(), new Vector3(), new Vector3()];
    const paces: { y: number; pace: number }[] = [];
    walk.step(0, before, heading);
    let seconds = 0;
    while (walk.step(1 / 60, spot, heading)) {
      seconds += 1 / 60;
      paces.push({ y: spot.y, pace: spot.distanceTo(before) * 60 });
      expect(paces.at(-1)!.pace).toBeLessThan(walk.speed * 3 + 0.01);
      before.copy(spot);
    }
    const [flat, winding] = [paces.filter(({ y }) => y === 0), paces.filter(({ y }) => y > 0.5 && y < 4)].map((list) => list.reduce((sum, { pace }) => sum + pace, 0) / list.length);
    expect(flat / winding).toBeGreaterThan(2.8);
    expect(flat / winding).toBeLessThan(3.2);
    expect(seconds).toBeCloseTo(6, 1);
    expect(spot.toArray().map((value) => Math.round(value * 1000))).toEqual(points.at(-1)!.map(Math.round));
  });
});
