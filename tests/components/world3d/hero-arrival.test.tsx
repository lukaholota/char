import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { prepareHero } from "@/components/games/world3d/actors/hero-figure";
import type { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { loadClothLayers } from "@/components/games/world3d/hero/hero-textures";

const buildKit = (load: () => Promise<unknown>) => ({ peek: () => null, load: vi.fn(load) }) as unknown as HeroKit;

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
});

describe("карти героя", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("після заливки у відеопам'ять не тримають копії в пам'яті сторінки", async () => {
    vi.stubGlobal("fetch", async () => new Response(new Blob()));
    vi.stubGlobal("createImageBitmap", async () => ({ width: 2, height: 4, close: () => undefined }));
    vi.stubGlobal("OffscreenCanvas", class { getContext = () => ({ drawImage: () => undefined, getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }) }); });
    const texture = await loadClothLayers("/cloth.webp", 2);
    expect(texture.image.data).toHaveLength(2 * 2 * 4 * 2);
    texture.onUpdate?.(texture);
    expect(texture.image.data).toBeNull();
    expect(texture.image).toMatchObject({ width: 2, height: 2, depth: 2 });
  });
});
