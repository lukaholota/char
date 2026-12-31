import { describe, expect, it } from "vitest";
import { listPropPieces, posePiece, type PropCourse, type PropMotion, type PropPiece } from "@/rules/world3d/spells/prop-forms";

const createRoll = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const COURSE: PropCourse = { motion: "hang", points: "up", radius: 0, tall: 0, size: 0.4, turns: 0, opens: 0.5, lasts: 2 };
const ALONE: PropPiece = { angle: 0, level: 0, way: 1, lean: 0, seed: 0 };
const pose = (course: Partial<PropCourse>, age: number, isCalm = false, piece = ALONE) => posePiece({ ...COURSE, ...course }, piece, age, isCalm);

describe("solid things put up by spells", () => {
  it("puts a single thing on the spot and upright", () => {
    const [only, ...more] = listPropPieces(1, false, createRoll());
    expect(more).toEqual([]);
    expect(pose({}, 0, false, only)).toMatchObject({ side: 0, ahead: 0, pitch: 0, roll: 0, scale: 1 });
  });

  it.each([5, 9, 12, 13])("spreads %i crossed blades over all heights without a staircase", (count) => {
    const pieces = listPropPieces(count, true, createRoll());
    expect(new Set(pieces.map(({ level }) => level.toFixed(3))).size).toBe(count);
    expect(Math.min(...pieces.map(({ level }) => level))).toBe(-0.5);
    expect(Math.max(...pieces.map(({ level }) => level))).toBe(0.5);
    const steps = pieces.slice(1).map(({ level }, index) => Math.abs(level - pieces[index].level));
    expect(Math.min(...steps)).toBeGreaterThan(1.5 / (count - 1));
    expect(new Set(pieces.map(({ way }) => way))).toEqual(new Set([1, -1]));
  });

  it("turns crossed blades against each other and keeps them on the ring", () => {
    const [left, right] = listPropPieces(4, true, createRoll()).map((piece) => [0, 0.1].map((age) => pose({ radius: 1, turns: 1, points: "along" }, age, false, piece)));
    const spin = ([before, after]: ReturnType<typeof posePiece>[]) => Math.sign(before.ahead * after.side - before.side * after.ahead);
    expect(spin(left)).toBe(-spin(right));
    [...left, ...right].forEach(({ side, ahead }) => expect(Math.hypot(side, ahead)).toBeCloseTo(1));
  });

  it.each([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const)("flies nose first along the ring with turns %i and way %i", (turns, way) => {
    const [before, now, after] = [0.09, 0.1, 0.11].map((age) => pose({ radius: 1, turns, points: "along" }, age, false, { ...ALONE, way }));
    expect(Math.sin(now.yaw) * (after.side - before.side) + Math.cos(now.yaw) * (after.ahead - before.ahead)).toBeGreaterThan(0);
  });

  it("closes a crown from wide to its true size and a ring from far to its radius", () => {
    expect(pose({ motion: "close" }, 0).scale).toBeGreaterThan(1.8);
    expect(pose({ motion: "close" }, 0.5).scale).toBe(1);
    expect(pose({ motion: "close", radius: 1 }, 0).ahead).toBeGreaterThan(2);
    expect(pose({ motion: "close", radius: 1 }, 0.5)).toMatchObject({ ahead: 1, scale: 1 });
  });

  it("falls, opens and spreads into place by the end of opening", () => {
    expect(pose({ motion: "fall" }, 0).up).toBeGreaterThan(2);
    expect(pose({ motion: "fall" }, 0.5).up).toBe(0);
    expect(pose({ motion: "open" }, 0).scale).toBeLessThan(0.1);
    expect(pose({ motion: "open" }, 0.5).scale).toBe(1);
    expect(pose({ motion: "spread", radius: 1 }, 0).ahead).toBeLessThan(0.2);
    expect(pose({ motion: "spread", radius: 1 }, 0.5).ahead).toBe(1);
  });

  it("swings a bell by its top: the top stays, the mouth moves", () => {
    const swung = pose({ motion: "swing", size: 1 }, 0.375);
    expect(Math.abs(swung.roll)).toBeGreaterThan(0.3);
    expect(swung.side - Math.sin(swung.roll) * 0.5).toBeCloseTo(0);
    expect(swung.up + Math.cos(swung.roll) * 0.5).toBeCloseTo(0.5);
  });

  it("stands still at once when motion is reduced", () => {
    (["hang", "fall", "open", "close", "spin", "swing", "spread", "tremble", "sprout"] satisfies PropMotion[]).forEach((motion) => {
      const [early, late] = [0, 1.7].map((age) => pose({ motion, radius: 1, turns: 1 }, age, true, { ...ALONE, seed: 0.3 }));
      expect(late).toEqual(early);
      expect(early.scale).toBe(1);
      expect(early.up).toBeCloseTo(0, 1);
    });
  });

  it("grows from a root that stays put and bows its tip to the middle of the ring", () => {
    const base = (age: number) => { const { up, scale } = pose({ motion: "sprout", size: 1 }, age); return up - scale / 2; };
    expect(pose({ motion: "sprout" }, 0).scale).toBeLessThan(0.1);
    expect(base(0.1)).toBeCloseTo(base(0.5));
    const { yaw, roll, ahead } = pose({ motion: "sprout", radius: 1 }, 0.5);
    expect(Math.sign(-Math.sin(yaw) * ahead)).toBe(-1);
    expect(roll).toBeLessThan(0);
  });

  it("points the tip where the data says", () => {
    expect(pose({ points: "down" }, 0).pitch).toBeCloseTo(Math.PI);
    expect(pose({ points: "out" }, 0).pitch).toBe(-pose({ points: "in" }, 0).pitch);
  });
});
