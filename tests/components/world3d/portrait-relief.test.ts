import { expect, it } from "vitest";
import { buildRelief, findPortraitCut, type AlphaGrid } from "@/components/games/world3d/actors/portrait-relief";

const SIDE = 24;
const draw = (isSolid: (x: number, y: number) => boolean): AlphaGrid => ({ width: SIDE, height: SIDE, alpha: Uint8Array.from({ length: SIDE * SIDE }, (_, at) => (isSolid(at % SIDE, Math.floor(at / SIDE)) ? 255 : 0)) });
const PICTURE = draw(() => true);
const DISC = draw((x, y) => Math.hypot(x - 11.5, y - 11.5) < 12);
const BODY = draw((x, y) => x >= 7 && x < 17 && y >= 2);
const SIZE = { width: 1, height: 1 };

it("картина з тлом і намальоване коло стають жетоном, постать — ні", () => {
  expect([PICTURE, DISC, BODY].map(findPortraitCut)).toEqual(["token", "token", "figure"]);
});

it("постать опукла посередині, сходить до краю й має темну спину", () => {
  const { position, color } = buildRelief(BODY, SIZE, "figure").attributes;
  const cells = SIDE * SIDE, at = (x: number, y: number) => y * SIDE + x;
  const [middle, edge] = [position.getZ(at(12, 13)), position.getZ(at(7, 13))];
  expect(middle).toBeGreaterThan(edge * 1.3);
  expect(position.getZ(at(12, 13) + cells)).toBeLessThan(0);
  expect(color.getX(at(12, 13) + cells)).toBeLessThan(color.getX(at(12, 13)) / 2);
});

it("сітка є лише там, де є постать, і лицем дивиться до глядача", () => {
  const { index, attributes: { position } } = buildRelief(BODY, SIZE, "figure");
  const [whole, own] = [buildRelief(PICTURE, SIZE, "figure").index!.count, index!.count];
  expect(own).toBeLessThan(whole * 0.6);
  const [a, b, c] = [0, 1, 2].map((corner) => index!.getX(corner));
  const turn = (position.getX(b) - position.getX(a)) * (position.getY(c) - position.getY(a)) - (position.getY(b) - position.getY(a)) * (position.getX(c) - position.getX(a));
  expect(turn).toBeGreaterThan(0);
});
