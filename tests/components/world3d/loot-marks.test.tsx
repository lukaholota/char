import { Box3, DataArrayTexture, InstancedMesh, Mesh, MeshBasicMaterial, Scene, Vector3, type BufferGeometry } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetHeroAssets } from "@/components/games/world3d/actors/hero-figure";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import { openLootMarks } from "@/components/games/world3d/staging/loot-marks";
import { LootModels } from "@/components/games/world3d/staging/loot-models";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import { LOOT_SHOWN_LIMIT, type LootView } from "@/rules/world3d/loot";
import { LOOT_SHAPES, type LootShape } from "@/rules/world3d/loot-shapes";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import { readFigure } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", async (load) => ({ ...(await load<object>()), loadClothLayers: async () => new DataArrayTexture() }));

const SOLID = new MeshBasicMaterial();
const GEAR: readonly LootShape[] = ["sword", "greatsword", "rapier", "dagger", "axe", "greataxe", "hammer", "maul", "mace", "greatclub", "spear", "staff", "bow", "crossbow", "quiver", "shield", "lute", "plate", "leather", "hide", "cloth", "cloak"];
const read = vi.fn(async (url: string) => readFigure(url.split("?")[0]));

beforeEach(() => {
  read.mockClear();
  vi.stubGlobal("fetch", read);
});
afterEach(() => {
  forgetHeroAssets();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const lay = (id: number, shape: LootShape, more: Partial<LootView> = {}) => ({ id, at: [id * 1000, 0, 0], shape, nodeId: null, ...more }) as unknown as LootView;

function openGround({ phase = "ready", findHeight = (_x: number, _z: number) => 0 }: { phase?: "ready" | "loading"; findHeight?: (x: number, z: number) => number } = {}) {
  const [scene, hud, wake, refreshShadows, isPointHidden] = [new Scene(), createWorldHudStore(), vi.fn(), vi.fn(), vi.fn((_spot: unknown) => false)];
  hud.setState({ phase } as never);
  const shadow = new MeshBasicMaterial();
  const stage = { scene, quality: "high", shared: createSharedUniforms(), materials: { solid: SOLID, shadows: { depth: shadow, distance: shadow } }, cutaway: { isPointHidden }, lamps: { refreshShadows }, space: { findSurfaceNear: ([x, , z]: readonly number[]) => ({ y: findHeight(x, z) }) } };
  const marks = openLootMarks({ stage, hud, wake } as unknown as WorldContext);
  const show = (items: readonly LootView[]) => {
    marks.showWorld?.({ loot: { items, requests: [] } } as unknown as WorldSnapshot);
    return marks.update?.(0);
  };
  const list = () => scene.children.filter((child): child is Mesh => child instanceof Mesh && !(child instanceof InstancedMesh));
  const rings = scene.children.find((child) => child instanceof InstancedMesh) as InstancedMesh;
  return { marks, show, list, rings, scene, stage, hud, wake, refreshShadows, isPointHidden };
}
const measure = (geometry: BufferGeometry) => new Box3().setFromBufferAttribute(geometry.getAttribute("position") as never);

async function loadShape(shape: LootShape, quality: "high" | "light" = "high") {
  const onArrival = vi.fn();
  const models = new LootModels({ quality, shared: createSharedUniforms(), materials: { solid: SOLID } } as never, onArrival);
  models.find(shape);
  await vi.waitFor(() => expect(onArrival).toHaveBeenCalled(), { timeout: 20_000 });
  return models.find(shape);
}

describe("лут на землі", () => {
  it("без луту й до першого кадру не вантажить нічого", async () => {
    const empty = openGround();
    empty.show([lay(1, "axe", { nodeId: "chest-1" })]);
    const early = openGround({ phase: "loading" });
    expect(early.show([lay(1, "axe")])).toBe(false);
    await new Promise((done) => setTimeout(done, 20));
    expect(read).not.toHaveBeenCalled();
    early.hud.setState({ phase: "ready" } as never);
    expect(early.marks.update?.(0)).toBe(true);
    await vi.waitFor(() => expect(read.mock.calls.some(([url]) => url.includes("props/axe-1"))).toBe(true));
  });

  it("поки модель їде й після збою на місці речі торбина, а далі сама річ", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    read.mockRejectedValue(new TypeError("Failed to fetch"));
    const ground = openGround();
    ground.show([lay(1, "sword")]);
    const bag = ground.list()[0].geometry;
    expect(bag.getAttribute("position").count).toBeGreaterThan(20);
    await vi.waitFor(() => expect(warn).toHaveBeenCalledWith("Модель луту лишилась торбиною", "sword", expect.anything()));
    expect(ground.wake).toHaveBeenCalledTimes(1);

    read.mockReset().mockImplementation(async (url: string) => readFigure(url.split("?")[0]));
    ground.show([lay(1, "sword"), lay(2, "sword")]);
    await vi.waitFor(() => { ground.marks.update?.(0); expect(ground.list()[0].geometry).not.toBe(bag); });
    expect(ground.list()[1].geometry).toBe(ground.list()[0].geometry);
  });

  it("понад межу річ не малюємо, кільця не виходять за своє місце у відеопамʼяті", () => {
    const ground = openGround();
    ground.show(Array.from({ length: LOOT_SHOWN_LIMIT + 1 }, (_, id) => lay(id, "bag")));
    expect([ground.list().length, ground.rings.count, ground.rings.instanceMatrix.count]).toEqual([LOOT_SHOWN_LIMIT, LOOT_SHOWN_LIMIT, LOOT_SHOWN_LIMIT]);
  });

  it("узяте зникає, зрізаний поверх ховає свої речі, а без змін кадр не перемальовується", () => {
    const ground = openGround();
    ground.show([lay(1, "bag"), lay(2, "bag")]);
    expect(ground.marks.update?.(0)).toBe(false);
    ground.show([lay(2, "bag")]);
    expect(ground.list().map(({ name }) => name)).toEqual(["loot-2"]);
    expect(ground.refreshShadows).toHaveBeenCalledTimes(2);
    ground.isPointHidden.mockReturnValue(true);
    ground.marks.update?.(0);
    expect(ground.list()).toEqual([]);
  });

  it("на схилі річ нахиляється за землею, у ямці спирається на її краї", () => {
    const slope = openGround({ findHeight: (x) => (x - 1000) / 4 });
    slope.show([lay(1, "bag")]);
    const up = new Vector3().setFromMatrixColumn(slope.list()[0].matrix, 1);
    expect(up.angleTo(new Vector3(-0.25, 1, 0).normalize())).toBeLessThan(0.01);
    const pit = openGround({ findHeight: (x, z) => (x === 1000 && z === 0 ? 0 : 60) });
    pit.show([lay(1, "bag")]);
    expect(new Vector3().setFromMatrixPosition(pit.list()[0].matrix).y).toBeCloseTo(0.068);
  });

  it("вихід зі сцени прибирає і речі, і кільця", () => {
    const ground = openGround();
    ground.show([lay(1, "bag")]);
    ground.marks.dispose?.();
    expect(ground.scene.children).toEqual([]);
  });
});

describe("моделі луту", () => {
  it.each(["high", "light"] as const)("%s: кожна форма має власну модель, лежить на землі й уміщається в клітинку", async (quality) => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const bag = measure((await loadShape("bag", quality)).geometry).getSize(new Vector3()).toArray().join();
    for (const shape of LOOT_SHAPES) {
      const { geometry } = await loadShape(shape, quality);
      const box = measure(geometry);
      const size = box.getSize(new Vector3());
      expect(box.min.y, shape).toBeCloseTo(0, 4);
      expect(Math.max(size.x, size.z), shape).toBeLessThan(2.4);
      expect(size.length(), shape).toBeGreaterThan(0.1);
      if (shape !== "bag") expect(size.toArray().join(), shape).not.toBe(bag);
      if (GEAR.includes(shape)) expect([size.y <= size.z + 1e-4, size.z <= size.x + 1e-4], shape).toEqual([true, true]);
    }
    expect(console.warn).not.toHaveBeenCalled();
  }, 60_000);
});
