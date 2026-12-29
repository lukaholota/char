import { Group, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import type { WorldMoveMode } from "@/rules/world3d/path";

const hold = vi.hoisted(() => vi.fn());
const setDetail = vi.hoisted(() => vi.fn());
const updateHero = vi.hoisted(() => vi.fn());
vi.mock("@/components/games/world3d/hero/tailored-hero", () => ({
  listParts: () => [],
  TailoredHero: class { root = new Group(); motion = { setProne() {}, jumpTo() {} }; hold = hold; setDetail = setDetail; update = updateHero; dispose() {} },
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

describe("черга побудови рівнів", () => {
  afterEach(() => {
    setDetail.mockReset();
    vi.restoreAllMocks();
  });

  let now = 2e9;

  /// Герої з відстанями до камери; кожному лишилося зібрати slices уривків. Перепочинок попереднього тесту вже минув.
  const openLine = (gaps: Record<string, number>, slices: number) => {
    const clock = vi.spyOn(performance, "now").mockReturnValue(now += 1e6);
    const [figures, left] = [new Map<string, HeroFigure>(), new Map<string, number>()];
    let [asked, built]: [string, string[]] = ["", []];
    setDetail.mockImplementation((_: number, patience = Infinity) => {
      const rest = left.get(asked) ?? 0;
      if (!rest || patience < 0) return rest > 0;
      built.push(asked);
      left.set(asked, rest - 1);
      return rest > 1;
    });
    const come = (name: string) => {
      asked = "";
      figures.set(name, new HeroFigure({} as never, { peek: () => ({}) } as unknown as HeroKit, DEFAULT_APPEARANCE, (_, y) => y, 0, "high"));
      left.set(name, slices);
    };
    Object.keys(gaps).forEach(come);
    const draw = () => {
      built = [];
      for (const [name, figure] of figures) {
        asked = name;
        figure.update({ spot: new Vector3(), yaw: 0, speed: 0, way: "walk", lookAt: null, camera: new Vector3(0, 0, gaps[name]), cameraPitch: 0 }, new Vector3(), 1 / 60);
      }
      return built.join();
    };
    return { figures, gaps, come, clock, film: (frames: number) => Array.from({ length: frames }, draw) };
  };

  it("за кадр працює лише один герой, найближчий до камери першим", () => {
    const { film } = openLine({ далекий: 12, близький: 3, середній: 6 }, 2);
    expect(film(8)).toEqual(["", "близький", "близький", "середній", "середній", "далекий", "далекий", ""]);
  });

  it("хто опинився ближче посеред черги, той і будується", () => {
    const { film, gaps } = openLine({ перший: 3, другий: 6 }, 4);
    expect(film(3)).toEqual(["", "перший", "перший"]);
    gaps.другий = 2;
    expect(film(7)).toEqual(["перший", "другий", "другий", "другий", "другий", "перший", ""]);
  });

  it("після довгого уривка перепочивають усі, а черга не губиться", () => {
    const { film, clock } = openLine({ перший: 3, другий: 6 }, 2);
    film(1);
    clock.mockImplementation(() => (now += 5));
    expect(film(1)).toEqual(["перший"]);
    clock.mockReturnValue(now);
    expect(film(2)).toEqual(["", ""]);
    clock.mockReturnValue(now += 60);
    expect(film(4)).toEqual(["перший", "другий", "другий", ""]);
  });

  it.each(["сховався", "пішов", "змінив вигляд"])("хто %s посеред побудови, той черги не тримає", (how) => {
    const { film, figures, come } = openLine({ перший: 3, другий: 6 }, 3);
    expect(film(2)).toEqual(["", "перший"]);
    const gone = figures.get("перший")!;
    if (how === "сховався") gone.root.visible = false;
    else gone.dispose();
    if (how === "пішов") figures.delete("перший");
    if (how === "змінив вигляд") come("перший");
    const others = ["другий", "другий", "другий"];
    // Новий герой, перший у списку, зсуває межу кадру: два короткі уривки можуть зійтися в одному.
    expect(film(9).filter(Boolean).join().split(",")).toEqual(how === "змінив вигляд" ? ["перший", "перший", "перший", ...others] : others);
  });
});
