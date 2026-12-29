import { expect, it } from "vitest";
import { feelPictureSteps, findStuff, matchGrass } from "@/components/games/world3d/feel-picture";
import { finishSteps } from "@/rules/world3d/movement/steps";

type Paint = (x: number, y: number) => readonly number[];
const SIDE = 96;
const feel = (paint: Paint) => finishSteps(feelPictureSteps(Uint8ClampedArray.from({ length: SIDE * SIDE * 4 }, (_, at) => paint((at >> 2) % SIDE, Math.floor(at / 4 / SIDE))[at % 4] ?? 255), SIDE, SIDE));
const [PLANK, SEAM, LAWN, STONE] = [[170, 110, 60], [120, 70, 30], [120, 170, 90], [128, 126, 122]];
const boards: Paint = (_, y) => (y % 12 ? PLANK : SEAM);

it("дошки — брунатне з рівними швами, і видно, куди вони тягнуться", () => {
  expect(feel(boards)).toMatchObject({ smooth: 1, planked: 1, isAcross: false });
  expect(feel((x, y) => boards(y, x))).toMatchObject({ planked: 1, isAcross: true });
  expect(feel((x, y) => (x % 12 && y % 12 ? PLANK : SEAM)).planked).toBe(0);
  expect(feel(() => PLANK).planked).toBe(0);
});

it("намальована мапа й сама темрява не гладкі", () => {
  expect(feel((x, y) => ((x * 7 + y * 13) % 3 ? [40, 40, 40] : LAWN)).smooth).toBe(0);
  expect(feel(() => [4, 4, 4]).smooth).toBe(0);
});

it("лука — лише зелене гладкої мапи", () => {
  const { findLawn, lawnTone } = feel((x) => (x < 48 ? LAWN : PLANK));
  expect(lawnTone).toEqual(LAWN.map((channel) => expect.closeTo(channel / 255)));
  expect([[0.1, 0.5], [0.9, 0.5], [1, 0.5], [-0.1, 0.5]].map(([u, v]) => findLawn!(u, v))).toEqual([expect.closeTo(380 / 765), 0, 0, 0]);
  expect(feel((x, y) => ((x * 7 + y * 13) % 3 ? [30, 60, 20] : LAWN)).findLawn).toBeNull();
});

it("одна барва — одна речовина: перехід між ними веде через чисту картинку", () => {
  const share = (from: readonly number[], to: readonly number[], part: number) => findStuff([0, 1, 2].map((channel) => (from[channel] + (to[channel] - from[channel]) * part) / 255) as [number, number, number]);
  expect([share(PLANK, PLANK, 0).brown, share(LAWN, LAWN, 0).green, share(STONE, STONE, 0).grey]).toEqual([1, 1, 1]);
  for (const [from, to] of [[PLANK, LAWN], [LAWN, STONE], [STONE, PLANK]]) for (let step = 0; step <= 100; step += 1) {
    const { green, brown, grey } = share(from, to, step / 100);
    expect([green, brown, grey].filter(Boolean).length).toBeLessThan(2);
  }
});

it("стежка, печера й килим — не дошки", () => {
  const isWood = ([red, green, blue]: readonly number[]) => findStuff([red / 255, green / 255, blue / 255]).wood;
  const [PATH, CAVE, CARPET, NIGHT_PLANK] = [[170, 141, 96], [74, 66, 57], [161, 70, 57], [48, 32, 18]];
  expect([PLANK, NIGHT_PLANK, PATH, CAVE, CARPET].map(isWood)).toEqual([1, 1, 0, 0, 0]);
  expect(findStuff([161 / 255, 70 / 255, 57 / 255]).brown).toBe(0);
});

it("мʼятна лука дістає відтінок живої трави, а яскравість лишається її", () => {
  const [mint, grass] = [[0.5, 0.54, 0.37], [0.38, 0.42, 0.23]] as const;
  const seen = matchGrass(mint, grass).map((share, channel) => share * mint[channel]);
  expect(seen[2] / seen[1]).toBeCloseTo(grass[2] / grass[1]);
  expect(seen[0] + seen[1] + seen[2]).toBeCloseTo(1.41);
});
