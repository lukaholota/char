import { WebGLArrayRenderTarget, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SURFACE_LAYERS } from "@/components/games/world3d/surface-layers";
import type * as Photos from "@/components/games/world3d/surface-photos";
import { paintSurfaceTextures } from "@/components/games/world3d/surface-textures";

vi.mock("@/components/games/world3d/surface-photos", async (load) => ({ ...(await load<object>()), loadSurfacePhotos: async () => null }));

it("обидва атласи одразу мають усі рівні, ще до першого малювання", async () => {
  const steps: string[] = [];
  const gl = { TEXTURE_2D_ARRAY: 1, RGBA8: 2, texStorage3D: (...size: number[]) => steps.push(size.slice(1).join()) };
  const renderer = {
    capabilities: { getMaxAnisotropy: () => 16 }, compileAsync: async () => {}, initRenderTarget: vi.fn(), getContext: () => gl,
    properties: { get: () => ({ __webglTexture: {} }) }, state: { bindTexture: vi.fn(), unbindTexture: vi.fn() },
    getRenderTarget: () => null, setRenderTarget: vi.fn(), render: () => steps.push("малюнок"),
  };
  const textures = await paintSurfaceTextures(renderer as unknown as WebGLRenderer, "light", () => true);
  expect(textures?.color).toBeInstanceOf(WebGLArrayRenderTarget);
  const listLevels = (levels: number, side: number) => [levels, 2, side, side, SURFACE_LAYERS.length].join();
  expect(steps.slice(0, 3)).toEqual([listLevels(9, 256), listLevels(8, 128), "малюнок"]);
  expect(steps).toHaveLength(2 + SURFACE_LAYERS.length * 2);
});

describe("завантаження атласів", () => {
  afterEach(() => vi.unstubAllGlobals());
  const load = async (failing: string) => {
    const { loadSurfacePhotos } = await vi.importActual<typeof Photos>("@/components/games/world3d/surface-photos");
    const log: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => ({ ok: !url.includes(failing), blob: async () => url }));
    vi.stubGlobal("createImageBitmap", async () => ({ close: () => log.push("закрито") }));
    vi.stubGlobal("setTimeout", (next: () => void) => { log.push("кадр"); queueMicrotask(next); });
    const photos = await loadSurfacePhotos("high", { initTexture: (texture) => { texture.addEventListener("dispose", () => log.push("звільнено")); log.push("заливка"); } });
    return { photos, log };
  };

  it("кожен атлас іде на відеокарту окремим кадром і одразу звільняє памʼять", async () => {
    const { photos, log } = await load("немає такого");
    expect(photos).not.toBeNull();
    expect(log.slice(0, 8)).toEqual(["заливка", "закрито", "кадр", "заливка", "закрито", "кадр", "заливка", "закрито"]);
  });

  it("без одного атласу решта не лишається у відеопамʼяті", async () => {
    const { photos, log } = await load("height");
    expect(photos).toBeNull();
    expect(log.filter((step) => step === "звільнено")).toHaveLength(2);
  });
});
