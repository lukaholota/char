import { Group, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import type { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import type { WorldMoveMode } from "@/rules/world3d/path";

const hold = vi.hoisted(() => vi.fn());
const setDetail = vi.hoisted(() => vi.fn());
const updateHero = vi.hoisted(() => vi.fn());
vi.mock("@/components/games/world3d/hero/tailored-hero", () => ({
  listParts: () => [],
  TailoredHero: class { root = new Group(); motion = { setProne() {}, jumpTo() {} }; hold = hold; setDetail = setDetail; update = updateHero; },
}));

import { HeroFigure, prepareHero } from "@/components/games/world3d/actors/hero-figure";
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
  // Довгий кадр під навантаженням відкладає наступну зміну рівня: годинник стоїть.
  const clock = vi.spyOn(performance, "now").mockReturnValue(1e9);
  const figure = new HeroFigure({} as never, { peek: () => ({}) } as unknown as HeroKit, DEFAULT_APPEARANCE, (_, y) => y, 0, "high");
  const standAt = (distance: number) => {
    figure.update({ spot: new Vector3(), yaw: 0, speed: 0, way: "walk", lookAt: null, camera: new Vector3(0, 0, distance), cameraPitch: 0 }, new Vector3(), 0.1);
    const [detail, , isClose] = setDetail.mock.lastCall!;
    return [detail, isClose];
  };
  expect([5, 7.8, 7.9, 8.1].map(standAt)).toEqual([[1, true], [1, true], [2, true], [2, false]]);
  clock.mockRestore();
});

it("далекий герой, що зʼявився, вже в першому кадрі стоїть на новому місці, а далі й далі ощадить кадри", () => {
  const figure = new HeroFigure({} as never, { peek: () => ({}) } as unknown as HeroKit, DEFAULT_APPEARANCE, (_, y) => y, 0, "high");
  const findShownAt = (isVisible: boolean, x: number) => {
    figure.root.visible = isVisible;
    updateHero.mockClear();
    figure.update({ spot: new Vector3(x, 0, 0), yaw: 0, speed: 1, way: "walk", lookAt: null, camera: new Vector3(0, 0, 20), cameraPitch: 0 }, new Vector3(), 1 / 60);
    return (updateHero.mock.lastCall?.[0].spot.x as number | undefined) ?? null;
  };
  expect([findShownAt(true, 1), findShownAt(false, 2), findShownAt(false, 3), findShownAt(true, 4), findShownAt(true, 5), findShownAt(true, 6)]).toEqual([1, null, null, 4, null, 6]);
});

it("гурт героїв стає на поле по одному за раз, за порядком і без пропусків", async () => {
  vi.useFakeTimers();
  const assets = { links: { rests: [], step: 1 }, grades: new Map() };
  const kit = { peek: () => assets } as unknown as HeroKit;
  const shown: string[][] = [];
  const standing: string[] = [];
  const show = () => {
    const came = ["перший", "другий", "третій", "четвертий"].filter((name) => {
      const isReady = prepareHero(kit, DEFAULT_APPEARANCE, show);
      if (standing.includes(name) || !isReady) return false;
      new HeroFigure({} as never, kit, DEFAULT_APPEARANCE, (_, y) => y, 0, "high");
      return standing.push(name);
    });
    if (came.length) shown.push(came);
  };
  show();
  expect(standing).toEqual([]);
  await vi.runAllTimersAsync();
  vi.useRealTimers();
  expect(shown).toEqual([["перший"], ["другий"], ["третій"], ["четвертий"]]);
});
