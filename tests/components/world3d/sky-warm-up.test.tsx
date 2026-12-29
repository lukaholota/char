// @vitest-environment jsdom
import { Color, Scene, WebGLCoordinateSystem, type Camera, type Mesh, type Object3D, type ShaderMaterial, type WebGLRenderer, type WebGLRenderTarget } from "three";
import { describe, expect, it, vi } from "vitest";
import { Atmosphere, findSky } from "@/components/games/world3d/atmosphere";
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

const mix = (from: number, to: number, share: number) => from * (1 - share) + to * share;
const smoothstep = (from: number, to: number, at: number) => { const share = Math.min(1, Math.max(0, (at - from) / (to - from))); return share * share * (3 - 2 * share); };

/// Рядки хмар зі справжнього шейдера: GLSL і JS пишуть їх однаково.
function findClouds(veil: number, disc: number, body: number) {
  const { fragmentShader } = openSky().sky.dome.material as ShaderMaterial;
  const read = (pattern: RegExp) => fragmentShader.match(pattern)![1];
  const run = new Function("mix", "smoothstep", "uVeil", "uDisc", "body", `const heavy=${read(/float heavy=([^;]+), bare/)}, bare=${read(/bare=([^;]+);/)}; return { cover: ${read(/float cover=([^;]+);/)}, bare };`);
  return run(mix, smoothstep, veil, disc, body) as { cover: number; bare: number };
}

describe("хмари в негоду", () => {
  const BODIES = [0.3, 0.4, 0.48, 0.65, 0.8];
  const wasCover = (veil: number, body: number) => smoothstep(mix(0.66, 0.22, veil), mix(0.9, 0.72, veil), body);

  it.each(["rain", "snow", "fog", "ash"] as const)("%s затягує все небо, зорі й диск сонця гаснуть", (weather) => {
    const { veil } = findSky({ ...settings, weather });
    for (const body of BODIES) expect(findClouds(veil, 1, body).cover).toBeGreaterThan(0.7);
    expect(findClouds(veil, 1, 0.5).bare).toBe(0);
  });

  it("ясне небо й запечене світло лишаються як були", () => {
    const { veil } = findSky({ ...settings, weather: "clear" });
    for (const body of BODIES) {
      expect(findClouds(veil, 1, body)).toEqual({ cover: wasCover(veil, body), bare: 1 });
      expect(findClouds(0.6, 0, body)).toEqual({ cover: wasCover(0.6, body), bare: 1 });
    }
  });
});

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
