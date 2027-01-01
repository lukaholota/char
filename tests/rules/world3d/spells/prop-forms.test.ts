import { Color, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { shapeProp } from "@/components/games/world3d/effects/prop-shapes";
import { placeProps } from "@/components/games/world3d/effects/stage-props";
import type { PropStep } from "@/rules/world3d/spells/effect-steps";
import { listPropPieces, posePiece, type PropCourse, type PropMotion, type PropPiece } from "@/rules/world3d/spells/prop-forms";

const createRoll = (seed = 7) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const COURSE: PropCourse = { motion: "hang", points: "up", radius: 0, tall: 0, size: 0.4, turns: 0, opens: 0.5, lasts: 2 };
const ALONE: PropPiece = { angle: 0, level: 0, way: 1, lean: 0, seed: 0 };
const pose = (course: Partial<PropCourse>, age: number, isCalm = false, piece = ALONE) => posePiece({ ...COURSE, ...course }, piece, age, isCalm);

const findGripMiddle = () => {
  const shape = shapeProp("sword");
  const [spots, cells] = [shape.getAttribute("position"), shape.getAttribute("aCell")];
  const heights = [...Array(spots.count).keys()].filter((at) => cells.getW(at) === 3).map((at) => spots.getY(at));
  return new Vector3(0, (Math.min(...heights) + Math.max(...heights)) / 2, 0);
};

const findDrawnGrip = (size: number, forearm: Vector3) => {
  const [elbow, hand] = [new Vector3(0, 1.1, 0), new Vector3(0, 1.1, 0).add(forearm)];
  const drawn: Vector3[] = [];
  const findJoint = (name: string) => ({ spot: name.startsWith("hand") ? hand : elbow, turn: new Quaternion() });
  const stage = {
    findActor: () => ({ yaw: 0, spot: new Vector3(), figure: { height: 1.8, findJoint } }),
    props: { place: () => ({ move: (spot: Vector3, way: Quaternion, scale: number) => drawn.push(findGripMiddle().multiplyScalar(size * scale).applyQuaternion(way).add(spot)) }) },
    follow: ({ step }: { step: (now: number) => void }) => step(1),
  };
  const show = { roll: createRoll(), colors: { body: new Color(), edge: new Color() }, isCalm: true, origin: new Vector3(), startAt: 0, schedule: { impact: 0 } };
  const sword = { kind: "prop", from: "start", at: 0, lasts: 2000, place: "source", form: "sword", matter: "metal", stands: "wrist", size, count: 1, radius: 0, tall: 0, points: "in", motion: "open", turns: 0, opensMs: 200, ends: "melt", tint: "body", trim: "edge", glow: 0 } satisfies PropStep;
  placeProps(stage as never, show as never, sword);
  return { grip: drawn[0], hand };
};

describe("solid things put up by spells", () => {
  it.each([["held out", new Vector3(0, 0, 0.27)], ["raised", new Vector3(0, 0.2, 0.18)], ["hanging", new Vector3(0, -0.26, 0.07)]])("keeps the grip of a wrist sword on the wrist with the arm %s", (_, forearm) => {
    [0.9, 1.4].forEach((size) => {
      const { grip, hand } = findDrawnGrip(size, forearm);
      expect(grip.distanceTo(hand)).toBeLessThan(0.05);
    });
  });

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
    (["hang", "fall", "open", "close", "spin", "swing", "spread", "tremble", "sprout", "volley"] satisfies PropMotion[]).forEach((motion) => {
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

  it("ends a thorn in a point at both ends, with no flat foot", () => {
    const spots = shapeProp("thorn").getAttribute("position");
    const all = [...Array(spots.count).keys()].map((at) => new Vector3().fromBufferAttribute(spots, at));
    const lowest = Math.min(...all.map(({ y }) => y));
    const foot = all.filter(({ y }) => y < lowest + 0.02);
    const spread = Math.max(...foot.flatMap((from) => foot.map((to) => from.distanceTo(to))));
    expect(spread).toBeLessThan(0.06);
  });
});
