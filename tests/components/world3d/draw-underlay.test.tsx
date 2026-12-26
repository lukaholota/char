// @vitest-environment jsdom
import { InstancedMesh, ShaderChunk, ShaderLib, Texture, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Atmosphere } from "@/components/games/world3d/atmosphere";
import { layPicture, Underlay, type PictureSide } from "@/components/games/world3d/draw-underlay";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldStage } from "@/components/games/world3d/world-stage";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldDocument, type WorldSettings } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const { initTexture } = vi.hoisted(() => ({ initTexture: vi.fn() }));
vi.mock("@/components/games/world3d/open-renderer", () => ({
  openRenderer: () => ({ initTexture, shadowMap: {}, info: {}, extensions: { has: () => true, get: () => ({}) }, capabilities: {}, renderLists: { dispose() {} }, dispose() {}, forceContextLoss() {} }),
}));

type Sheet = NonNullable<WorldSettings["underlay"]>;
const SHEET: Sheet = { size: [20_000, 12_000], center: [2000, 0], y: 0, shownTo: "all" };
const settings = (underlay?: Partial<Sheet>): WorldSettings => ({ ...DEFAULT_WORLD_SETTINGS, ...(underlay && { underlay: { ...SHEET, ...underlay } }) });

const compile = (material: MeshStandardMaterial) => {
  const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  material.onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, null as never);
  return shader;
};
const createGround = () => { const material = createWorldMaterial(createSharedUniforms(), "terrain"); new RockCut().trim(material); return material; };
function openUnderlay(underlay?: Partial<Sheet>, side: PictureSide = 2048) {
  const [material, plain] = [createGround(), compile(createGround()).fragmentShader];
  const picture = new Underlay({ initTexture }, side);
  picture.print(material);
  picture.show(settings(underlay));
  return { picture, material, plain };
}

const closed = vi.fn();
const sizes = { width: 5108, height: 3284 };
const fetched = vi.fn(async (_url: string) => ({ ok: true, blob: async () => new Blob() }));
beforeEach(() => {
  vi.stubGlobal("fetch", fetched);
  vi.stubGlobal("createImageBitmap", async (_source: unknown, options: { resizeWidth?: number; resizeHeight?: number }) => ({ width: options.resizeWidth ?? sizes.width, height: options.resizeHeight ?? sizes.height, close: closed }));
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("картинка мапи в шейдері землі", () => {
  it("без картинки шейдер землі той самий, байт у байт", () => {
    const { material, plain } = openUnderlay();
    expect(compile(material).fragmentShader).toBe(plain);
    expect(openUnderlay({ shownTo: "none" }).material.defines).not.toHaveProperty("HAS_PICTURE");
  });

  it("увімкнена вдруге картинка має свої uniform: three лишає їх від компіляції без неї", () => {
    const { picture, material } = openUnderlay({});
    picture.show(settings({ shownTo: "none" }));
    expect(compile(material).uniforms).toMatchObject(picture.uniforms);
  });

  it("під картинкою шари землі не рахуються, а світло й туман лишаються спільні", () => {
    const { material, plain } = openUnderlay({});
    const { fragmentShader, uniforms } = compile(material);
    expect(fragmentShader).not.toBe(plain);
    expect(uniforms).toHaveProperty("uPicture");
    const [before, rest] = fragmentShader.split("if(printed<1.){");
    const [ground, after] = rest.split("vec2 at=own_at;");
    const countLayers = (text: string) => text.split("uSurfaceColor").length - 1;
    const [body, bodyPlain] = [before, plain].map((text) => countLayers(text.slice(text.indexOf("void main"))));
    expect(countLayers(ground)).toBeGreaterThan(0);
    expect(body).toBe(0);
    expect(countLayers(after)).toBe(bodyPlain - countLayers(ground));
    expect(after).toContain("lampReach");
  });

  it("не просить у відеокарти сімнадцятої текстури: картинка стає на місце таблиці відблиску", () => {
    const resolve = (text: string): string => text.replace(/^[ \t]*#include +<([\w./]+)>/gm, (_, name: string) => resolve(ShaderChunk[name as keyof typeof ShaderChunk]));
    const listTextures = ({ material }: { material: MeshStandardMaterial }) => resolve(compile(material).fragmentShader);
    expect(listTextures(openUnderlay())).toContain("dfgLUT");
    expect(listTextures(openUnderlay({}))).not.toContain("dfgLUT");
  });

  it("незнайомий шейдер не чіпає", () => expect(layPicture("void main(){}")).toBe("void main(){}"));
});

describe("файл картинки", () => {
  it.each([[2048, 2048, 1317], [1024, 1024, 658]] as const)("сторона не більша за %i", async (side, width, height) => {
    const { picture } = openUnderlay({}, side);
    expect(await picture.load("https://media.test/map.webp")).toBe(false);
    expect(picture.uniforms.uPicture.value.image).toMatchObject({ width, height });
    expect(picture.uniforms.uPictureSpot.value.y).toBe(1);
    expect(closed).toHaveBeenCalledTimes(2);
  });

  it("не приїхав — лишається звичайна земля з травою", async () => {
    const { picture, material, plain } = openUnderlay({});
    expect(picture.isCovering(0, 0, 0)).toBe(true);
    fetched.mockResolvedValueOnce({ ok: false, blob: async () => new Blob() });
    expect(await picture.load("https://media.test/map.webp")).toBe(true);
    expect(picture.isCovering(0, 0, 0)).toBe(false);
    expect(compile(material).fragmentShader).toBe(plain);
  });

  it("зсув і розмір файла не перечитують, увімкнення читає його раз", async () => {
    const { picture } = openUnderlay({ shownTo: "none" });
    await picture.load("https://media.test/map.webp");
    expect(fetched).not.toHaveBeenCalled();
    for (const change of [{}, { center: [9000, 0] as [number, number] }, { size: [30_000, 18_000] as [number, number] }]) {
      picture.show(settings(change));
      await picture.load();
    }
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(picture.uniforms.uPictureFrame.value.toArray()).toEqual([2, 0, 30, 18]);
  });

  it("запізніла картинка й картинка закритого світу не лягають", async () => {
    const { picture } = openUnderlay({});
    const [late, next] = [picture.load("https://media.test/old.webp"), picture.load("https://media.test/new.webp")];
    expect(await Promise.all([late, next])).toEqual([false, false]);
    expect(initTexture).toHaveBeenCalledTimes(1);
    const { picture: left } = openUnderlay({});
    const leaving = left.load("https://media.test/map.webp");
    left.dispose();
    await leaving;
    expect(initTexture).toHaveBeenCalledTimes(1);
  });

  it("на виході звільняє відеопамʼять", async () => {
    const { picture } = openUnderlay({});
    await picture.load("https://media.test/map.webp");
    const free = vi.spyOn(Texture.prototype, "dispose");
    picture.dispose();
    expect(free.mock.contexts).toEqual([picture.uniforms.uPicture.value]);
  });
});

describe("трава на місці картинки", () => {
  const CLIFF = (x: number, z: number) => (x > 9000 && x < 11_000 && Math.abs(z) < 4000 ? 3000 : 0);
  const nodes = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [2, 2], side: 16, cell: 1000, findHeight: CLIFF, findPaint: () => "meadow" });
  const listPlants = (stage: WorldStage) => {
    const plants: [number, number, number][] = [];
    stage.scene.traverse((object) => {
      if (!(object instanceof InstancedMesh) || !object.geometry.getAttribute("sprig")) return;
      for (let index = 0; index < object.count; index += 1) plants.push([...object.instanceMatrix.array.slice(index * 16 + 12, index * 16 + 15)] as [number, number, number]);
    });
    return plants;
  };
  const isUnder = ([x, y, z]: number[]) => Math.abs(x - 2) < 9 && Math.abs(z) < 5 && Math.abs(y) < 0.3;
  const grow = async (stage: WorldStage) => { for (const steps = (stage as unknown as { lateLight: Iterator<void> | null }).lateLight; steps && !steps.next().done;); };

  it("не росте, доки картинка є, і вертається, щойно її немає", async () => {
    vi.spyOn(Atmosphere.prototype as unknown as { bakeEnvironment: () => void }, "bakeEnvironment").mockImplementation(() => {});
    const air = vi.spyOn(Atmosphere.prototype, "apply");
    const stage = new WorldStage(document.createElement("canvas"), findGraphics("high"));
    const world = (underlay?: Partial<Sheet>): WorldDocument => ({ settings: settings(underlay), nodes });
    stage.show(world({}), EMPTY_RUNTIME);
    expect(listPlants(stage).length).toBeGreaterThan(500);
    expect(listPlants(stage).filter(isUnder)).toEqual([]);
    await stage.showUnderlay(null);
    await grow(stage);
    expect(listPlants(stage).filter(isUnder).length).toBeGreaterThan(100);
    stage.show(world({ center: [0, 0] }), EMPTY_RUNTIME);
    expect(air).toHaveBeenCalledTimes(1);
  }, 60_000);
});
