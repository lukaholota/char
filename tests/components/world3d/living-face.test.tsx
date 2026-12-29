import { DataUtils, Vector2, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { EyeGaze, findConvergence } from "@/components/games/world3d/hero/eye-gaze";
import { findClosingShare, findRestingEyes, seatLashes, traceOpenings } from "@/components/games/world3d/hero/eyes";
import { EXPRESSIONS, FaceMotion, findLidDrop } from "@/components/games/world3d/hero/face-motion";
import { paintFollow } from "@/components/games/world3d/hero/face-shapes";
import { paintStrandSpots } from "@/components/games/world3d/hero/strand-hair";
import { createDice } from "@/components/games/world3d/mesh-writer";

const FRAME = 1 / 60;
const AHEAD = { aside: 0, up: 0 };
const CALM = { isActing: false, actShare: 0, up: 0, glance: 0 };
const share = (face: FaceMotion, name: (typeof EXPRESSIONS)[number]) => face.shares[EXPRESSIONS.indexOf(name)];

function countBlinks(face: FaceMotion, seconds: number) {
  let [count, wasShut] = [0, false];
  for (let passed = 0; passed < seconds; passed += FRAME) {
    face.update(FRAME, CALM);
    const isShut = share(face, "blink") > 0.85;
    if (isShut && !wasShut) count += 1;
    wasShut = isShut;
  }
  return count;
}

describe("погляд героя", () => {
  it("далеку ціль бере стрибком за десяту секунди, а не ковзає до неї", () => {
    const gaze = new EyeGaze(createDice(1), true);
    expect(gaze.update({ aside: 0.4, up: 0 }, FRAME)).toBeCloseTo(0.4);
    for (let frame = 0; frame < 5; frame += 1) expect(gaze.update({ aside: 0.4, up: 0 }, FRAME)).toBe(0);
    expect(gaze.turn.aside).toBeCloseTo(0.4);
  });

  it("не виходить за межі ока й без зменшеного руху ледь блукає навколо цілі", () => {
    const [alive, calm] = [new EyeGaze(createDice(3)), new EyeGaze(createDice(3), true)];
    const seen = Array.from({ length: 300 }, () => (alive.update(AHEAD, FRAME), calm.update(AHEAD, FRAME), alive.turn.aside));
    expect(new Set(seen.map((aside) => aside.toFixed(3))).size).toBeGreaterThan(3);
    expect(Math.max(...seen.map(Math.abs))).toBeLessThan(0.03);
    expect(calm.turn).toEqual(AHEAD);
    for (let frame = 0; frame < 60; frame += 1) alive.update({ aside: 3, up: -3 }, FRAME);
    expect([alive.turn.aside, alive.turn.up]).toEqual([expect.closeTo(0.42, 2), expect.closeTo(-0.26, 2)]);
  });

  it("зводить очі на близькій цілі й не косить на далекій", () => {
    expect(findConvergence(0.032, 0.5)).toBeCloseTo(0.064, 2);
    expect(findConvergence(0.032, 10)).toBeLessThan(0.004);
    expect(findConvergence(0.032, 0)).toBeLessThanOrEqual(0.12);
  });
});

it("вія повертається з повікою, на якій росте", () => {
  const lid = Float32Array.of(0.03, 0.77, 0.14), dropped = -0.004;
  const expressions = { step: dropped, morphs: { blink: [0, 1] as [number, number] }, ids: [0], moves: [0, 1, 0] };
  const lash = paintStrandSpots(Float32Array.of(0.03, 0.7705, 0.1405, 0, 0.03, 0.772, 0.147, 0));
  const follow = paintFollow(expressions, { rests: lid, plain: lid, normals: new Int8Array(3), eyes: [{ center: [0.03, 0.765, 0.125], radius: 0.0166 }] }, { spots: lash, seeds: new Uint8Array(2), count: 1, points: 2, whole: 1 });
  const [, down, , turn] = Array.from(follow.image.data as Uint16Array).slice(EXPRESSIONS.indexOf("blink") * 4).map(DataUtils.fromHalfFloat);
  expect(down).toBeCloseTo(dropped, 4);
  expect(turn).toBeLessThan(-0.2);
});

describe("посадка повік", () => {
  const ball = { center: new Vector3(0.03, 1.7, 0.1), radius: 0.017 };
  const trace = (upper: number, lower: number, inside = 0, extra: number[][] = []) => {
    const spots = [[-0.8, 0.6, 0.7], [0.8, 0.6, 0.7], [inside, upper, 1], [-0.8, -0.6, 0.7], [0.8, -0.6, 0.7], [inside, lower, 0.95], ...extra];
    return traceOpenings([ball], spots.flatMap(([x, y, z]) => [ball.center.x + x * ball.radius, ball.center.y + y * ball.radius, ball.center.z + z * ball.radius]), spots.map((_, at) => at));
  };

  it("край повік той самий, хоч де на ребрі лежать вершини", () => {
    const [middle, shifted] = [trace(0.2, -0.4)[8], trace(0.2, -0.4, 0.08)[8]];
    expect(middle.x).toBeCloseTo(0.24, 2);
    expect(middle.y).toBeCloseTo(-0.43, 1);
    expect(shifted.x).toBeCloseTo(0.2, 2);
  });

  it("просвіт між рідкими гранями скроні — не розтин", () => {
    const temple = [[0.95, 0.4, 0.5], [1.25, 0.4, 0.3], [1.1, 0.45, 0.4], [0.95, -0.4, 0.5], [1.25, -0.4, 0.3], [1.1, -0.45, 0.4]];
    const [beside, middle] = [trace(0.2, -0.4, 0, temple)[14], trace(0.2, -0.4, 0, temple)[8]];
    expect(beside.x).toBe(beside.y);
    expect(middle.x - middle.y).toBeGreaterThan(0.5);
  });

  it("сонне око розкриває, витріщене прикриває, а погляд опускає до нижньої повіки", () => {
    const sleepy = findRestingEyes(Array.from({ length: 16 }, () => new Vector2(0.05, -0.42)), 1);
    const scared = findRestingEyes(Array.from({ length: 16 }, () => new Vector2(0.4, -0.35)), 1);
    expect(sleepy.lid).toBeLessThan(-0.1);
    expect(sleepy.drop).toBeCloseTo(0.07);
    expect(scared.lid).toBeCloseTo(0.2, 2);
    expect(scared.drop).toBeCloseTo(0);
    const [sleepyRim, scaredRim] = [0.05 - sleepy.lid * 0.47 + sleepy.drop, 0.4 - scared.lid * 0.75 + scared.drop];
    expect(sleepyRim).toBeCloseTo(scaredRim, 5);
    expect(scaredRim).toBeLessThan(0.34);
    expect(scaredRim).toBeGreaterThan(0.17);
  });

  it("чоловікові верхня повіка накриває райдужку глибше, ніж жінці", () => {
    const [rimOfMan, rimOfWoman] = [0, 1].map((feminine) => 0.1 - findRestingEyes(Array.from({ length: 16 }, () => new Vector2(0.1, -0.45)), feminine).lid * 0.55 + 0.1);
    expect(rimOfMan).toBeCloseTo(0.17);
    expect(rimOfWoman).toBeCloseTo(0.25);
  });

  it("притомний герой відкриває райдужку, але білка над нею не видно", () => {
    for (const feminine of [0, 1]) for (const [upper, lower] of [[0.1, -0.45], [0.05, -0.42], [0.4, -0.35]]) {
      const openings = Array.from({ length: 16 }, () => new Vector2(upper, lower));
      const [calm, awake] = [findRestingEyes(openings, feminine), findRestingEyes(openings, feminine, true)];
      const rim = upper - awake.lid * (upper - lower) + awake.drop;
      expect(awake.lid).toBeLessThan(calm.lid);
      expect(awake.drop).toBeLessThanOrEqual(calm.drop);
      expect(rim).toBeLessThan(0.33);
    }
  });

  it("жінка моргає слабше, бо спокійна повіка вже в формі її голови", () => {
    const edges = [new Vector2(0.3, -0.3)];
    expect([0, 0.5, 1].map((feminine) => findClosingShare(edges, [new Vector2(0.1, -0.1)], feminine))).toEqual([1, 0.92, 0.84].map((share) => expect.closeTo(share)));
  });

  it("не виходить за межі й мовчить, коли повік поруч немає", () => {
    expect(findRestingEyes(Array.from({ length: 16 }, () => new Vector2(-0.2, -0.6))).lid).toBe(-0.32);
    expect(findRestingEyes(traceOpenings([ball], [], []))).toEqual({ lid: 0, drop: 0 });
  });

  it("ширший розтин моргає дужче, а куточок і рідка сітка не збивають", () => {
    const edges = (gap: number) => [new Vector2(gap / 2, -gap / 2), new Vector2(0.08, -0.08), new Vector2()];
    expect(findClosingShare(edges(0.6), edges(0.3))).toBe(1);
    expect(findClosingShare(edges(0.66), edges(0.36))).toBeCloseTo(1.1);
    expect(findClosingShare(edges(0.6), edges(0))).toBe(1);
  });

  describe("вії", () => {
    const seat = (lashes: number[][], feminine = 0) => {
      const spots = Float32Array.from(lashes.flatMap(([x, y]) => [x, y, 0.116, 0, x, y + 0.001, 0.124, 0])), seeds = Uint8Array.from(lashes.flatMap((_, at) => [200, at]));
      const kept = seatLashes(spots, seeds, 2, [{ center: ball.center.toArray(), radius: ball.radius }], Array.from({ length: 16 }, () => new Vector2(0.2, -0.4)), feminine);
      return { spots, seeds, kept };
    };

    it("вія сідає коренем на край повіки цієї голови й не міняє довжини", () => {
      const { spots, seeds, kept } = seat([[0.03, 1.702]]);
      expect(kept).toBe(1);
      expect((spots[1] - ball.center.y) / ball.radius).toBeCloseTo(0.2);
      expect(Math.hypot(spots[5] - spots[1], spots[6] - spots[2])).toBeCloseTo(Math.hypot(0.001, 0.008));
      expect(seeds[0]).toBe(200);
    });

    it("нижні вії рідші й тонші, а біля носа їх немає", () => {
      const { spots, seeds, kept } = seat([[0.02, 1.694], [0.03, 1.694], [0.032, 1.694], [0.034, 1.702]]);
      expect(kept).toBe(2);
      expect([...seeds.slice(0, 4)]).toEqual([70, 2, 200, 3]);
      expect(spots[0]).toBeCloseTo(0.032);
      expect((spots[9] - ball.center.y) / ball.radius).toBeCloseTo(0.2);
    });

    it("нижні вії жінки тонші за чоловічі", () => {
      expect(seat([[0.03, 1.694], [0.032, 1.694]], 1).seeds[0]).toBe(44);
    });
  });
});

describe("живе обличчя", () => {
  it("повіки падають швидше, ніж підіймаються, і змикаються повністю", () => {
    expect([findLidDrop(0), findLidDrop(0.09), findLidDrop(1)]).toEqual([0, 1, 0]);
    expect(findLidDrop(0.0375)).toBeGreaterThan(0.3);
    expect(findLidDrop(0.105 + 0.0375)).toBeGreaterThan(0.6);
  });

  it("моргає у звичному людям ритмі, однаково для того самого зерна й по-різному для різних", () => {
    const [first, same, other] = [7, 7, 8].map((seed) => new FaceMotion(seed));
    const blinks = countBlinks(first, 120);
    expect(blinks).toBeGreaterThan(18);
    expect(blinks).toBeLessThan(50);
    countBlinks(same, 120);
    countBlinks(other, 120);
    expect(same.shares).toEqual(first.shares);
    expect(other.shares).not.toEqual(first.shares);
  });

  it("кліпає, коли далеко переводить погляд", () => {
    const face = new FaceMotion(2);
    face.update(FRAME, { ...CALM, glance: 0.6 });
    for (let frame = 0; frame < 5; frame += 1) face.update(FRAME, CALM);
    expect(share(face, "blink")).toBeGreaterThan(0.9);
  });

  it("за зменшеного руху не кліпає, але на удар кривиться", () => {
    const face = new FaceMotion(5, true);
    expect(countBlinks(face, 60)).toBe(0);
    face.update(FRAME, { ...CALM, glance: 0.6 });
    expect(share(face, "blink")).toBeLessThan(0.5);
    face.play("hurt");
    for (let frame = 0; frame < 60; frame += 1) face.update(FRAME, { ...CALM, isActing: true, actShare: 1 });
    expect(share(face, "pain")).toBeGreaterThan(0.95);
  });

  it("зі зброєю в руках лице напружене", () => {
    const face = new FaceMotion(4, true);
    countBlinks(face, 1);
    const calm = share(face, "frown");
    face.hold("armed");
    countBlinks(face, 1);
    expect(share(face, "frown")).toBeGreaterThan(calm + 0.3);
  });
});
