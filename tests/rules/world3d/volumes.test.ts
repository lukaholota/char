import { describe, expect, it } from "vitest";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { placeLocal, toMm, type Vec3Mm } from "@/rules/world3d/units";
import { findActorBody } from "@/rules/world3d/actor-body";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import { isBodyInSight, isBodyInVolume, isPointInVolume, type SpellVolume } from "@/rules/world3d/volumes";

const feet = (x: number, y: number, z: number): Vec3Mm => [toMm(x), toMm(y), toMm(z)];
const FIREBALL: SpellVolume = { shape: "sphere", origin: feet(0, 15, 0), sizeFeet: 20 };
const HERO = { radius: 400, height: 1800 };
const floor = (holes: { x: number; z: number; w: number; d: number }[]): WorldNode => ({ id: "f", kind: "slab", at: feet(0, 10, 0), yaw: 0, size: [20_000, 300, 20_000], material: "planks", holes });

describe("обʼєми заклинань", () => {
  it("Вогнекуля з центром на 15 футах: межа, підвал і назовні", () => {
    expect(isPointInVolume(FIREBALL, feet(12, 15, 16))).toBe(true);
    expect(isPointInVolume(FIREBALL, feet(0, -5, 0))).toBe(true);
    expect(isPointInVolume(FIREBALL, feet(12, 15, 17))).toBe(false);
    expect(isPointInVolume(FIREBALL, feet(0, 0, 0))).toBe(true);
  });

  it("крізь отвір дістає того, хто внизу, крізь суцільне перекриття — ні", () => {
    const target = { at: feet(0, 0, 0), body: HERO };
    expect(isBodyInVolume(FIREBALL, target, buildWorldSpace([floor([{ x: 0, z: 0, w: 2000, d: 2000 }])]))).toBe(true);
    expect(isBodyInVolume(FIREBALL, target, buildWorldSpace([floor([])]))).toBe(false);
    expect(isBodyInVolume(FIREBALL, target, null)).toBe(true);
  });

  it("сфера й циліндр з однаковим колом розходяться по висоті", () => {
    const cylinder: SpellVolume = { shape: "cylinder", origin: feet(0, 0, 0), sizeFeet: 20, heightFeet: 40 };
    expect(isPointInVolume(cylinder, feet(19, 39, 0))).toBe(true);
    expect(isPointInVolume({ ...cylinder, shape: "sphere" }, feet(19, 39, 0))).toBe(false);
    expect(isPointInVolume(cylinder, feet(0, -5, 0))).toBe(false);
  });

  it("конус, лінія й куб тримають напрямок, зокрема вгору", () => {
    const cone: SpellVolume = { shape: "cone", origin: feet(0, 0, 0), sizeFeet: 60, yaw: 90, pitch: 0 };
    expect(isPointInVolume(cone, feet(60, 0, 0))).toBe(true);
    expect(isPointInVolume(cone, feet(30, 14, 0))).toBe(true);
    expect(isPointInVolume(cone, feet(30, 16, 0))).toBe(false);
    expect(isPointInVolume(cone, feet(-5, 0, 0))).toBe(false);
    expect(isPointInVolume({ ...cone, pitch: 90 }, feet(0, 50, 0))).toBe(true);
    const line: SpellVolume = { ...cone, shape: "line", sizeFeet: 100 };
    expect(isPointInVolume(line, feet(99, 2, 0))).toBe(true);
    expect(isPointInVolume(line, feet(99, 3, 0))).toBe(false);
    const cube: SpellVolume = { ...cone, shape: "cube", sizeFeet: 15 };
    expect(isPointInVolume(cube, feet(15, 7, 7))).toBe(true);
    expect(isPointInVolume(cube, feet(15, 9, 0))).toBe(false);
  });
});

describe("край тіла, що визирає з-за рогу", () => {
  /// Джерело за 4 м від стіни; тіло одразу за нею, а його край то захований, то визирає на долю радіуса.
  const EDGE_X = 1000;
  const ORIGIN: Vec3Mm = [0, 1000, -4000];
  it.each(["TINY", "SMALL", "MEDIUM", "LARGE", "HUGE"] as const)("%s: з будь-якого боку й за будь-якого повороту рахується від першого видимого краю", (size) => {
    const body = findActorBody(size);
    const centreZ = 200 + body.radius;
    for (const yaw of [0, 30, 90, 200]) for (const side of [-1, 1]) {
      const turn = ([x, y, z]: Vec3Mm) => placeLocal([0, 0, 0], yaw, [x * side, y, z]);
      const space = buildWorldSpace([{ id: "wall", kind: "wall", at: turn([EDGE_X - 10_000, -500, 0]), yaw, size: [20_000, 9000, 300], material: "stone", openings: [] }]);
      /// Наскільки край силуету виходить за промінь, що торкається рогу.
      const seen = [-150, -60, -20, 20, 60, 150, body.radius].map((peek) => {
        const [slope, away] = [EDGE_X / 3850, centreZ + 4000];
        const x = slope * away + (peek - body.radius) * Math.hypot(1, slope);
        const target = { at: turn([x, 0, centreZ]), body };
        return [isBodyInVolume({ shape: "sphere", origin: turn(ORIGIN), sizeFeet: 60 }, target, space), isBodyInSight(space, turn(ORIGIN), target, BLOCKS_SIGHT)];
      });
      expect(seen, `поворот ${yaw}, бік ${side}`).toEqual([false, false, false, true, true, true, true].map((isSeen) => [isSeen, isSeen]));
    }
  });
});
