import { DataArrayTexture } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetHeroAssets, loadHeroAssets } from "@/components/games/world3d/actors/hero-figure";
import { ModelStore } from "@/components/games/world3d/assets/model-loader";
import { createSharedUniforms } from "@/components/games/world3d/world-material";

const { loadCloth } = vi.hoisted(() => ({ loadCloth: vi.fn() }));
vi.mock("@/components/games/world3d/hero/hero-textures", async (load) => ({ ...(await load<object>()), loadClothLayers: loadCloth }));

const OFFLINE = new TypeError("Failed to fetch");
const createCloth = () => {
  const [cloth, onFreed] = [new DataArrayTexture(), vi.fn()];
  cloth.addEventListener("dispose", onFreed);
  return { cloth, onFreed };
};
const openStore = () => new ModelStore(createSharedUniforms(), () => "");
/// Той самий порядок, що й у world-session: спершу моделі, далі спільна комора.
const leaveScene = (...stores: ModelStore[]) => {
  stores.forEach((store) => store.dispose());
  forgetHeroAssets();
};
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
  loadCloth.mockReset();
});
afterEach(() => {
  forgetHeroAssets();
  vi.useRealTimers();
});

describe("тканина зброї моделей", () => {
  it("одна на героїв і всі комори зброї; звільняється рівно раз, із виходом зі сцени", async () => {
    const { cloth, onFreed } = createCloth();
    loadCloth.mockResolvedValue(cloth);
    const [trial, placed] = [openStore(), openStore()];
    await Promise.all([trial.openRack("high"), trial.openRack("high"), placed.openRack("high")]);
    expect((await (await loadHeroAssets("high")).openCloth()).value).toBe(cloth);
    expect(loadCloth).toHaveBeenCalledOnce();

    trial.dispose();
    await settle();
    expect(onFreed).not.toHaveBeenCalled();
    leaveScene(placed);
    leaveScene(placed);
    await vi.runAllTimersAsync();
    expect(onFreed).toHaveBeenCalledOnce();
  });

  it("прибула вже після виходу — звільняється одразу й рівно раз", async () => {
    const { cloth, onFreed } = createCloth();
    let deliver = (_cloth: DataArrayTexture) => {};
    loadCloth.mockReturnValue(new Promise((done) => { deliver = done; }));
    const store = openStore();
    const opening = store.openRack("high");
    await vi.waitFor(() => expect(loadCloth).toHaveBeenCalledOnce());
    leaveScene(store);
    deliver(cloth);
    await opening;
    await vi.runAllTimersAsync();
    expect(onFreed).toHaveBeenCalledOnce();
  });

  it("вихід, поки ще їде код зброї, не відкриває нової комори", async () => {
    loadCloth.mockImplementation(async () => createCloth().cloth);
    const store = openStore();
    const refused = expect(store.openRack("high")).rejects.toThrow();
    leaveScene(store);
    await vi.runAllTimersAsync();
    await refused;
    expect(loadCloth).not.toHaveBeenCalled();
  });

  it("відмову HeroKit не памʼятає: наступне звернення просить тканину знову й отримує її", async () => {
    const { cloth } = createCloth();
    loadCloth.mockRejectedValueOnce(OFFLINE).mockResolvedValue(cloth);
    const kit = await loadHeroAssets("high");
    await expect(kit.openCloth()).rejects.toBe(OFFLINE);
    expect((await kit.openCloth()).value).toBe(cloth);
    expect(loadCloth).toHaveBeenCalledTimes(2);
  });

  it("відмова не застрягає: повтор і наступний openRack просять тканину знову", async () => {
    const { cloth } = createCloth();
    loadCloth.mockRejectedValue(OFFLINE);
    const store = openStore();
    const refused = expect(store.openRack("high")).rejects.toBe(OFFLINE);
    await vi.runAllTimersAsync();
    await refused;
    expect(loadCloth).toHaveBeenCalledTimes(4);

    loadCloth.mockResolvedValue(cloth);
    await expect(store.openRack("high")).resolves.toBeDefined();
    expect(loadCloth).toHaveBeenCalledTimes(5);
    leaveScene(store);
  });
});
