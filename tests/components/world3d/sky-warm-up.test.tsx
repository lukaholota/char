// @vitest-environment jsdom
import { Color, Scene, WebGLCoordinateSystem, type Camera, type Mesh, type Object3D, type ShaderMaterial, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { describe, expect, it, vi } from "vitest";
import { Atmosphere } from "@/components/games/world3d/atmosphere";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

const { settings } = buildWorldFromTemplate("mill");

/// Програму three впізнає за текстом шейдера, стороною й ціллю, у яку малюють.
const openRecorder = () => {
  let target: WebGLRenderTarget | null = null;
  const calls = { render: [] as string[], compile: [] as string[] };
  const alive = new Set<ShaderMaterial>();
  const record = (kind: keyof typeof calls) => (scene: Object3D, _: Camera) => scene.traverse((object) => {
    const material = (object as Mesh).material as ShaderMaterial | undefined;
    if (!material) return;
    if (kind === "compile" && !alive.has(material)) {
      alive.add(material);
      material.addEventListener("dispose", () => alive.delete(material));
    }
    const program = [material.name, material.vertexShader, material.fragmentShader, material.side, target?.texture.type, target?.texture.colorSpace].join("|");
    if (!calls[kind].includes(program)) calls[kind].push(program);
  });
  const renderer = {
    isWebGLRenderer: true, coordinateSystem: WebGLCoordinateSystem, xr: { enabled: false }, autoClear: false, autoClearColor: true, autoClearDepth: true, autoClearStencil: true,
    state: { buffers: { depth: { getReversed: () => false } } }, getClearColor: (color: Color) => color, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    getRenderTarget: () => target, setRenderTarget: (next: WebGLRenderTarget | null) => { target = next; }, render: record("render"), compile: record("compile"),
  };
  return { calls, alive, renderer: renderer as unknown as WebGLRenderer };
};

const openSky = () => {
  const scene = new Scene();
  return { scene, sky: new Atmosphere(scene, createSharedUniforms(), 1024) };
};

describe("небо збирається наперед", () => {
  it("ті самі чотири програми, що й у запіканні, і жодного малювання", () => {
    const { calls, renderer } = openRecorder();
    const { sky, scene } = openSky();
    sky.warm(renderer);
    expect(calls.render).toEqual([]);
    expect(calls.compile).toHaveLength(4);
    expect([sky.dome.parent, (sky.dome.material as ShaderMaterial).uniforms.uDisc.value, renderer.autoClear, renderer.getRenderTarget()]).toEqual([scene, 1, false, null]);
    sky.apply(renderer, settings);
    expect(calls.render).toEqual(calls.compile);
  });

  it("тримає зібране до кінця запікання, а потім віддає", () => {
    const { alive, renderer } = openRecorder();
    const { sky } = openSky();
    sky.warm(renderer);
    const heldWhileBaking: number[] = [];
    const draw = renderer.render;
    vi.spyOn(renderer, "render").mockImplementation((...drawn) => { heldWhileBaking.push(alive.size); draw(...drawn); });
    sky.apply(renderer, settings);
    expect(new Set(heldWhileBaking)).toEqual(new Set([4]));
    expect([...alive]).toEqual([sky.dome.material]);
    sky.dispose();
  });

  it("сцену закрито до запікання: нічого не лишається", () => {
    const { alive, renderer } = openRecorder();
    const { sky } = openSky();
    sky.warm(renderer);
    sky.dispose();
    expect(alive.size).toBe(0);
  });
});
