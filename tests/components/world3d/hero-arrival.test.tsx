import { Texture } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE, type HeroRecipe } from "@/rules/world3d/appearance";
import { HeroFigure, prepareHero } from "@/components/games/world3d/actors/hero-figure";
import { CageLinks } from "@/components/games/world3d/hero/cage";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { loadClothLayers } from "@/components/games/world3d/hero/hero-textures";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listParts, TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import { readFigure } from "./hero-bench";

/// jsdom не вантажить картинок.
vi.mock("@/components/games/world3d/hero/card-hair", async (load) => ({ ...(await load<object>()), loadCardMap: async () => new Texture() }));

const buildKit = (load: () => Promise<unknown>) => ({ peek: () => null, load: vi.fn(load) }) as unknown as HeroKit;

const stubImages = () => {
  vi.stubGlobal("createImageBitmap", async () => ({ width: 2, height: 4, close: () => undefined }));
  vi.stubGlobal("OffscreenCanvas", class { getContext = () => ({ clearRect: () => undefined, drawImage: () => undefined, getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }) }); });
};

describe("поява героя, складники якого ще в дорозі", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("кличе сцену, щойно складники прийшли", async () => {
    const onReady = vi.fn();
    expect(prepareHero(buildKit(async () => undefined), DEFAULT_APPEARANCE, onReady)).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("після обриву кличе сцену один раз на всіх героїв і лише після перепочинку", async () => {
    const onReady = vi.fn();
    const kit = buildKit(() => Promise.reject(new Error("обрив")));
    for (let hero = 0; hero < 4; hero += 1) prepareHero(kit, DEFAULT_APPEARANCE, onReady);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(onReady).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(onReady).toHaveBeenCalledTimes(1);

    prepareHero(kit, DEFAULT_APPEARANCE, onReady);
    await vi.advanceTimersByTimeAsync(16_000);
    expect(onReady).toHaveBeenCalledTimes(2);
  });

  it("натовп різних героїв перепитують раз на прибуття, а не дедалі частіше", async () => {
    const waiting = Array.from({ length: 8 }, () => { const { promise, resolve } = Promise.withResolvers<void>(); return { kit: buildKit(() => promise), arrive: resolve }; });
    const askAll = vi.fn(() => waiting.forEach(({ kit }) => prepareHero(kit, DEFAULT_APPEARANCE, askAll)));
    askAll();
    while (waiting.length) { waiting.shift()!.arrive(); await vi.advanceTimersByTimeAsync(20); }
    expect(askAll).toHaveBeenCalledTimes(9);
  });
});

describe("примірка одягу до появи героя", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /// Змінене обличчя тягне за собою волосся, бороду й капелюх.
  const look = { ...DEFAULT_APPEARANCE, morphs: { nose_long: 0.6 }, parts: { ...DEFAULT_APPEARANCE.parts, hair: "long", beard: "long", helm: "wizard-hat" } } as const;

  const openKit = async (worn: HeroRecipe = look) => {
    vi.stubGlobal("fetch", readFigure);
    stubImages();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const kit = new HeroKit("/world3d/figures", [2, 3], true);
    await kit.load(listParts(buildLookFromRecipe(worn)));
    const find = vi.spyOn(CageLinks.prototype as unknown as { collectNear: CageLinks["find"] }, "collectNear");
    return { kit, find };
  };

  it.each(["long", "wave", "undercut", "bangs"] as const)("героя із зачіскою %s пускає лише з приміряним одягом, і поява вже нічого не дораховує", async (hair) => {
    const worn = { ...look, parts: { ...look.parts, hair } };
    const { kit, find } = await openKit(worn);
    const onReady = vi.fn();
    expect(prepareHero(kit, worn, onReady)).toBe(false);
    expect(prepareHero(kit, worn, vi.fn())).toBe(false);
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1), 60_000);
    const fitted = find.mock.calls.length;
    expect(fitted).toBeGreaterThan(1000);

    expect(prepareHero(kit, worn, onReady)).toBe(true);
    const setDetail = vi.spyOn(TailoredHero.prototype, "setDetail");
    new HeroFigure({} as never, kit, worn, (_, y) => y, 0, "light");
    expect(setDetail).toHaveBeenCalledWith(3);
    expect(find).toHaveBeenCalledTimes(fitted);
  }, 120_000);

  it("вихід зі світу посеред примірки спиняє її, і сцену вже не кличуть", async () => {
    const { kit, find } = await openKit();
    const onReady = vi.fn();
    prepareHero(kit, look, onReady);
    await vi.waitFor(() => expect(find).toHaveBeenCalled(), 10_000);
    kit.dispose();
    const atLeaving = find.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(find).toHaveBeenCalledTimes(atLeaving);
    expect(onReady).not.toHaveBeenCalled();
  }, 60_000);

  it("жоден крок докладного рівня не рахує цілу зачіску чи річ одразу", async () => {
    const { kit, find } = await openKit();
    const parts = buildLookFromRecipe(look);
    const assets = await kit.load(listParts(parts));
    const hero = new TailoredHero({} as never, assets, parts, () => 0);
    hero.setDetail(3);
    assets.ask(2);
    await vi.waitFor(() => expect(assets.grades.has(2)).toBe(true), 10_000);
    find.mockClear();
    let [most, before] = [0, 0];
    for (let isGoing = true; isGoing;) {
      isGoing = hero.setDetail(2, 0);
      most = Math.max(most, find.mock.calls.length - before);
      before = find.mock.calls.length;
    }
    expect(before).toBeGreaterThan(1000);
    expect(most).toBeLessThanOrEqual(32 * 8);
    hero.dispose();
  }, 60_000);

  const plainSet = () => ({
    links: { rests: [], step: 1, find: () => ({ ids: [], shares: [] }) },
    grades: new Map([[3, { head: { read: () => [0, 0, 0], restStep: 1, eyes: [] }, wear: [{ read: () => [0, 0, 0], space: "body", offsetStep: 1 }], strands: new Map() }]]),
  });
  const brokenSet = () => ({ ...plainSet(), grades: new Map([[3, {}]]) });
  const rest = () => new Promise((resolve) => setTimeout(resolve, 60));

  it("биті дані речі лишають слід у консолі, а герой стає без примірки", async () => {
    const complain = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const assets = brokenSet();
    const kit = { peek: () => assets } as unknown as HeroKit;
    const onReady = vi.fn();
    expect(prepareHero(kit, look, onReady)).toBe(false);
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1), 10_000);
    expect(complain).toHaveBeenCalledTimes(1);
    await rest();
    expect(prepareHero(kit, look, onReady)).toBe(true);
  });

  it("набір замінили посеред примірки: сцена питає знову й дістає героя з новим", async () => {
    let assets = plainSet();
    const kit = { peek: () => assets } as unknown as HeroKit;
    const onReady = vi.fn();
    expect(prepareHero(kit, look, onReady)).toBe(false);
    assets = plainSet();
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(1), 10_000);
    await rest();
    expect(prepareHero(kit, look, onReady)).toBe(false);
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledTimes(2), 10_000);
    expect(prepareHero(kit, look, onReady)).toBe(true);
  });

  it("вихід посеред примірки з битими даними теж тихий для сцени", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    let assets: object | null = brokenSet();
    const onReady = vi.fn();
    prepareHero({ peek: () => assets } as unknown as HeroKit, look, onReady);
    assets = null;
    await rest();
    expect(onReady).not.toHaveBeenCalled();
  });
});

describe("карти героя", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("після заливки у відеопам'ять не тримають копії в пам'яті сторінки", async () => {
    vi.stubGlobal("fetch", async () => new Response(new Blob()));
    stubImages();
    const texture = await loadClothLayers("/cloth.webp", 2);
    expect(texture.image.data).toHaveLength(2 * 2 * 4 * 2);
    texture.onUpdate?.(texture);
    expect(texture.image.data).toBeNull();
    expect(texture.image).toMatchObject({ width: 2, height: 2, depth: 2 });
  });

  it("крайні рядки шару тканини, змішані з сусіднім шаром, беруть сусідній рядок", async () => {
    vi.stubGlobal("fetch", async () => new Response(new Blob()));
    vi.stubGlobal("createImageBitmap", async () => ({ width: 1, height: 8, close: () => undefined }));
    vi.stubGlobal("OffscreenCanvas", class { getContext = () => ({ clearRect: () => undefined, drawImage: () => undefined, getImageData: () => ({ data: Uint8ClampedArray.from([9, 1, 2, 7].flatMap((value) => Array(4).fill(value))) }) }); });
    const { data } = (await loadClothLayers("/cloth.webp", 2)).image;
    expect(Array.from(data!).filter((_, at) => at % 4 === 0)).toEqual([1, 1, 2, 2, 1, 1, 2, 2]);
  });
});
