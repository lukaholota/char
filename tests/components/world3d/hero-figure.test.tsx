import { Group, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import type { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import type { WorldMoveMode } from "@/rules/world3d/path";

const hold = vi.hoisted(() => vi.fn());
const setDetail = vi.hoisted(() => vi.fn());
vi.mock("@/components/games/world3d/hero/tailored-hero", () => ({
  listParts: () => [],
  TailoredHero: class { root = new Group(); motion = { setProne() {}, jumpTo() {} }; hold = hold; setDetail = setDetail; update() {} },
}));

import { HeroFigure } from "@/components/games/world3d/actors/hero-figure";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";

it.each(["armed", "play", "rest"] as const)("у воді зброю сховано і в бою, і в позі «%s», а на березі повертається", (pose) => {
  hold.mockClear();
  const figure = new HeroFigure({} as never, { peek: () => ({}) } as unknown as HeroKit, { ...DEFAULT_APPEARANCE, pose }, (_, y) => y, 0, "high");
  const move = (way: WorldMoveMode) => figure.update({ spot: new Vector3(), yaw: 0, speed: 1, way, lookAt: null, camera: new Vector3(), cameraPitch: 0 }, new Vector3(), 0.1);
  move("walk");
  expect(hold).toHaveBeenLastCalledWith(pose);
  move("swim");
  expect(hold).toHaveBeenLastCalledWith("rest");
  figure.setAlert(true);
  expect(hold).toHaveBeenLastCalledWith("rest");
  move("walk");
  expect(hold).toHaveBeenLastCalledWith("armed");
  figure.setAlert(false);
  expect(hold).toHaveBeenLastCalledWith(pose);
});

it("рівень 1 відпускає з 7,84 м, а повні карти — лише з 8 м", () => {
  const figure = new HeroFigure({} as never, { peek: () => ({}) } as unknown as HeroKit, DEFAULT_APPEARANCE, (_, y) => y, 0, "high");
  const standAt = (distance: number) => {
    figure.update({ spot: new Vector3(), yaw: 0, speed: 0, way: "walk", lookAt: null, camera: new Vector3(0, 0, distance), cameraPitch: 0 }, new Vector3(), 0.1);
    const [detail, , isClose] = setDetail.mock.lastCall!;
    return [detail, isClose];
  };
  expect([5, 7.8, 7.9, 8.1].map(standAt)).toEqual([[1, true], [1, true], [2, true], [2, false]]);
});
