// @vitest-environment jsdom
import { InstancedMesh, ShaderChunk, ShaderLib, Texture, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Atmosphere } from "@/components/games/world3d/atmosphere";
import { readGround } from "@/components/games/world3d/build-terrain";
import { layPicture, Underlay, type PictureSide } from "@/components/games/world3d/draw-underlay";
import { matchLawn } from "@/components/games/world3d/foliage";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldStage } from "@/components/games/world3d/world-stage";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type WorldDocument, type WorldNode, type WorldSettings } from "@/rules/world3d/nodes";
import { findPropSpec } from "@/rules/world3d/props";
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
function openUnderlay(underlay?: Partial<Sheet>, side: PictureSide = 2048, hasGrain = true) {
  const [material, plain] = [createGround(), compile(createGround()).fragmentShader];
  const picture = new Underlay({ initTexture }, side, hasGrain);
  picture.print(material);
  picture.show(settings(underlay));
  return { picture, material, plain };
}

const closed = vi.fn();
const sizes = { width: 5108, height: 3284 };
const fetched = vi.fn(async (_url: string) => ({ ok: true, blob: async () => new Blob() }));
/// Намальована мапа: сусідні точки різні. Гладка: ліва половина дошки, права лука.
const NOISY = (x: number, y: number) => ((x * 7 + y * 13) % 3 ? [40, 40, 40] : [190, 180, 170]);
const SMOOTH = (x: number, y: number) => (x >= 192 ? [120, 170, 90] : y % 24 === 0 ? [120, 70, 30] : [170, 110, 60]);
let paintAt = NOISY;
const readPixels = (_x: number, _y: number, width: number, height: number) => ({ data: Uint8ClampedArray.from({ length: width * height * 4 }, (_, at) => paintAt((at >> 2) % width, Math.floor(at / 4 / width))[at % 4] ?? 255) });
beforeEach(() => {
  paintAt = NOISY;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn(), getImageData: readPixels } as never);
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
    const grain = after.slice(after.indexOf("if(uPictureFeel.x>0."), after.indexOf("ink*=(1.-"));
    expect(countLayers(grain)).toBe(1);
    expect(countLayers(after) - countLayers(grain)).toBe(bodyPlain - countLayers(ground));
    expect(after).toContain("lampReach");
  });

  it("не просить у відеокарти сімнадцятої текстури: картинка стає на місце таблиці відблиску", () => {
    const resolve = (text: string): string => text.replace(/^[ \t]*#include +<([\w./]+)>/gm, (_, name: string) => resolve(ShaderChunk[name as keyof typeof ShaderChunk]));
    const listTextures = ({ material }: { material: MeshStandardMaterial }) => resolve(compile(material).fragmentShader);
    expect(listTextures(openUnderlay())).toContain("dfgLUT");
    expect(listTextures(openUnderlay({}))).not.toContain("dfgLUT");
  });

  it("сніг лише припорошує картинку, а на землі без неї лягає як завжди", () => {
    const { material, plain } = openUnderlay({});
    const findSnow = (text: string) => text.match(/float snowed=uSnow\*[^;]+;/)?.[0];
    expect(findSnow(plain)).not.toContain("printed");
    expect(findSnow(compile(material).fragmentShader)).toBe(findSnow(plain)!.replace("uSnow*", "uSnow*(1.-0.75*printed)*"));
  });

  it("картинка ціла до свого краю, перехід іде назовні; дрібне рване дочитує лише край гладкої картинки", () => {
    const { fragmentShader } = compile(openUnderlay({}).material);
    const count = (text: string, call: string) => text.split(call).length - 1;
    const mask = fragmentShader.slice(fragmentShader.indexOf("vec2 onPicture="), fragmentShader.indexOf("if(printed<1.){"));
    expect(mask).toContain("outside=max(abs(p-uPictureFrame.xy)-uPictureFrame.zw*.5,0.)");
    expect(mask).toContain("if(away>0.&&away<1.){ vec4 waves=readClouds(");
    expect([count(fragmentShader, "textureGrad(uPicture,"), count(fragmentShader, "uPicture,")]).toEqual([1, 2]);
    expect(mask.split("uPictureFeel.x>0.?").map((part) => count(part, "readClouds("))).toEqual([1, 1]);
    expect(mask.replace("if(printed>0.){ drawn=textureGrad(uPicture,", "")).not.toContain("texture");
  });

  it("просто неба за ясного дня картинка темніша, щоб сонце її не вицвічувало, а в кімнаті, у дощ і вночі та сама", () => {
    const { fragmentShader } = compile(openUnderlay({}).material);
    const dim = fragmentShader.match(/ink\*=\((.+?)\); paint=/)![1];
    expect(fragmentShader.indexOf("float open=")).toBeLessThan(fragmentShader.indexOf("vec3 ink="));
    const read = new Function("uDaylight", "open", `const smoothstep=(from,to,at)=>{ const share=Math.min(1,Math.max(0,(at-from)/(to-from))); return share*share*(3-2*share); }; return ${dim};`);
    expect([read(0.952, 0.3), read(0, 1), read(0.76, 1), read(0.952, 1)]).toEqual([1, 1, 1, 0.75]);
  });

  it("незнайомий шейдер не чіпає", () => expect(layPicture("void main(){}")).toBe("void main(){}"));
});

describe("світіння картинки для майстра", () => {
  const glowFor = (picture: Underlay, isMaster: boolean, isInEyes: boolean) => { picture.glow({ isMaster, isInEyes }); return picture.uniforms.uPictureSpot.value.w; };

  it("є лише в майстра й лише згори: гравець і майстер очима героя бачать темряву темрявою", () => {
    const { picture } = openUnderlay({});
    expect(picture.uniforms.uPictureSpot.value.w).toBe(0);
    expect([glowFor(picture, false, false), glowFor(picture, false, true), glowFor(picture, true, true)]).toEqual([0, 0, 0]);
    expect(glowFor(picture, true, false)).toBeGreaterThan(0);
  });

  it("не гасне, коли майстер посунув картинку", () => {
    const { picture } = openUnderlay({});
    const share = glowFor(picture, true, false);
    picture.show(settings({ center: [5000, 0] }));
    expect(picture.uniforms.uPictureSpot.value.w).toBe(share);
  });

  it("додається під картинкою, а не на всю землю", () => {
    expect(compile(openUnderlay({}).material).fragmentShader).toContain("totalEmissiveRadiance+=ink*(printed*uPictureSpot.w)");
  });
});

describe("файл картинки", () => {
  it.each([[2048, 2048, 1317], [1024, 1024, 658]] as const)("сторона не більша за %i", async (side, width, height) => {
    const { picture } = openUnderlay({}, side);
    expect(await picture.load("https://media.test/map.webp")).toBe(false);
    expect(picture.uniforms.uPicture.value.image).toMatchObject({ width, height });
    expect(picture.uniforms.uPictureSpot.value.y).toBe(1);
    expect(closed).toHaveBeenCalledTimes(3);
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

describe("побачене шматками", () => {
  const piece = (isInked = (u: number, _v: number) => u < 0.5) => ({ image: { width: 1024, height: 614, close: closed } as unknown as ImageBitmap, isInked });

  it("на небаченому картинка не накриває: там росте трава", async () => {
    const { picture } = openUnderlay({ shownTo: "seen" });
    expect(await picture.load(piece())).toBe(true);
    expect([picture.isCovering(-6, 0, 0), picture.isCovering(10, 0, 0)]).toEqual([true, false]);
    expect(fetched).not.toHaveBeenCalled();
  });

  it("новий шматок: стара картинка лежить, доки нова їде, а траву пересіваємо", async () => {
    const { picture } = openUnderlay({ shownTo: "seen" });
    await picture.load(piece());
    const [before, texture] = [picture.cover, picture.uniforms.uPicture.value];
    const growing = picture.load(piece(() => true));
    expect([picture.cover, picture.uniforms.uPicture.value]).toEqual([before, texture]);
    expect(await growing).toBe(true);
    expect(picture.cover).not.toBe(before);
    expect(picture.isCovering(10, 0, 0)).toBe(true);
  });

  it("нічого не бачено — картинки немає, а повна адреса після шматків не тягне за собою їхню маску", async () => {
    const { picture } = openUnderlay({ shownTo: "seen" });
    await picture.load(piece());
    await picture.load(null);
    expect([picture.cover, picture.isCovering(-6, 0, 0)]).toEqual([null, false]);
    await picture.load(piece());
    await picture.load("https://media.test/map.webp");
    expect(picture.isCovering(10, 0, 0)).toBe(true);
  });

  it("край побаченого не темніє: барву ділимо на покриття, а без нього землю не фарбуємо", () => {
    const { fragmentShader } = compile(openUnderlay({ shownTo: "seen" }).material);
    expect(fragmentShader).toContain("printed*=drawn.a;");
    expect(fragmentShader).toContain("drawn.rgb/max(drawn.a,.01)");
  });
});

describe("фактура гладкої картинки", () => {
  const MAP = "https://media.test/map.webp";
  const loadFeel = async (paint: typeof NOISY, hasGrain = true) => {
    paintAt = paint;
    const { picture } = openUnderlay({}, 2048, hasGrain);
    const isChanged = await picture.load(MAP);
    return { picture, isChanged, smooth: picture.uniforms.uPictureFeel.value.x };
  };

  it("намальована мапа лишається сама собою: ні фактури, ні трави", async () => {
    const { picture, isChanged, smooth } = await loadFeel(NOISY);
    expect([smooth, isChanged]).toEqual([0, false]);
    expect([picture.isCovering(-6, 0, 0), picture.isCovering(10, 0, 0)]).toEqual([true, true]);
  });

  it("на гладкій дошки лишаються картинкою з фактурою, а на луці росте трава", async () => {
    const { picture, isChanged, smooth } = await loadFeel(SMOOTH);
    expect([smooth, isChanged]).toEqual([1, true]);
    expect([picture.isCovering(-6, 0, 0), picture.isCovering(10, 0, 0)]).toEqual([true, false]);
    expect(picture.uniforms.uPictureFeel.value.toArray().slice(2)).toEqual([1, 0]);
    const ground = readGround(buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [2, 2], side: 16, cell: 1000, findHeight: () => 0, findPaint: () => "earth" }));
    const { findPaint } = picture.sow(ground);
    expect([findPaint(-6, 0), findPaint(10, 0), findPaint(10, 12), findPaint(99, 0)]).toEqual(["earth", "grass", "earth", null]);
    picture.show(settings({ shownTo: "none" }));
    expect(picture.sow(ground)).toBe(ground);
  });

  it("на «Економному» мапа лишається чистою: ні читань текстури, ні рідких травинок", async () => {
    const { picture, isChanged, smooth } = await loadFeel(SMOOTH, false);
    expect([smooth, isChanged, picture.lawn, picture.isCovering(10, 0, 0)]).toEqual([0, false, null, true]);
  });

  it("відтінок живої трави дістає лише мапа, на якій є лука", async () => {
    const { picture } = await loadFeel(SMOOTH);
    expect(picture.uniforms.uPictureLawn.value.z).toBeLessThan(1);
    expect(compile(openUnderlay({}).material).fragmentShader).toContain("ink*=mix(vec3(1.),uPictureLawn,");
    paintAt = NOISY;
    await picture.load(`${MAP}?noisy`);
    expect(picture.uniforms.uPictureLawn.value.toArray()).toEqual([1, 1, 1]);
  });
});

it("рослина бере підсвітку майстра з клітинки аркуша, без нового атрибута", () => {
  expect(compile(createWorldMaterial(createSharedUniforms(), "solid")).vertexShader).toContain("if(sprig.y>=1.) vGlow=uMasterGlow;");
});

it("трава на луці лише трохи темніша за мапу під собою, хоч яка та мапа", () => {
  for (const tone of [0.15, 0.3, 0.45, 0.6]) {
    const share = (0.17 * matchLawn(tone, false)) / tone ** 2;
    expect(share).toBeGreaterThan(0.7);
    expect(share).toBeLessThan(0.8);
  }
});

it("квітка на світлій луці лишає свою барву, а на нічній мапі гасне разом із травою", () => {
  for (const tone of [0.5, 0.75]) expect(matchLawn(tone, true)).toBe(1);
  expect(matchLawn(0.2, true)).toBe(matchLawn(0.2, false));
});

describe("трава на місці картинки", () => {
  it("не росте до самого краю картинки й на ближчій половині переходу", () => {
    const { picture } = openUnderlay({});
    const [edgeX, edgeZ, half] = [12, 6, 0.48];
    const isCovered = (past: number) => [picture.isCovering(edgeX + past, 0, 0), picture.isCovering(2, 0, edgeZ + past), picture.isCovering(edgeX + past, 0, edgeZ + past)];
    expect([-0.01, half - 0.01].map(isCovered)).toEqual([[true, true, true], [true, true, true]]);
    expect(isCovered(half + 0.01)).toEqual([false, false, false]);
  });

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
  const listSprigs = (stage: WorldStage) => {
    const plants: { x: number; z: number; height: number; isLit: boolean }[] = [];
    stage.scene.traverse((object) => {
      const sprigs = object instanceof InstancedMesh && object.geometry.getAttribute("sprig");
      if (!sprigs) return;
      const { array } = (object as InstancedMesh).instanceMatrix;
      const points = (object as InstancedMesh).geometry.getAttribute("position");
      const top = Math.max(...Array.from({ length: points.count }, (_, index) => points.getY(index)));
      for (let index = 0; index < (object as InstancedMesh).count; index += 1) plants.push({ x: array[index * 16 + 12], z: array[index * 16 + 14], height: top * array[index * 16 + 5], isLit: sprigs.getY(index) >= 1 });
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

  it("на намальованій луці росте лише низька трава, світиться разом із мапою й обходить кожну річ, хай і пласку", async () => {
    paintAt = SMOOTH;
    vi.spyOn(Atmosphere.prototype as unknown as { bakeEnvironment: () => void }, "bakeEnvironment").mockImplementation(() => {});
    const stage = new WorldStage(document.createElement("canvas"), findGraphics("high"));
    const meadow = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [2, 2], side: 16, cell: 1000, findHeight: () => 0, findPaint: () => "meadow" });
    const things = [
      { id: "rug", kind: "prop", model: "rug", at: [5000, 0, 0], yaw: 0, scale: 1 },
      { id: "trap", kind: "block", shape: "box", at: [9000, 0, 3000], yaw: 45, size: [1500, 20, 1500], material: "timber", picture: "library/trap.webp" },
      { id: "oak", kind: "prop", model: "oak", at: [5000, 0, 3000], yaw: 0, scale: 1.5 },
      { id: "wall", kind: "wall", at: [9000, 0, -4000], yaw: 0, size: [4000, 3000, 300], material: "fieldstone", openings: [] },
    ] as unknown as WorldNode[];
    stage.show({ settings: settings({}), nodes: [...meadow, ...things] }, EMPTY_RUNTIME);
    await stage.showUnderlay("https://media.test/map.webp");
    await grow(stage);
    const plants = listSprigs(stage);
    const [lawn, wild] = [plants.filter(({ x, z }) => x > 2.5 && x < 11.5 && Math.abs(z) < 5.5), plants.filter(({ x, z }) => x < -9 || Math.abs(z) > 8)];
    expect(lawn.length).toBeGreaterThan(200);
    expect(Math.max(...lawn.map(({ height }) => height))).toBeLessThanOrEqual(0.3);
    expect(Math.max(...wild.map(({ height }) => height))).toBeGreaterThan(0.4);
    expect([new Set(lawn.map(({ isLit }) => isLit)), new Set(wild.map(({ isLit }) => isLit))]).toEqual([new Set([true]), new Set([false])]);
    const isNear = (x: number, z: number, halfX: number, halfZ: number, yaw = 0) => (plant: { x: number; z: number }) => {
      const [across, along, cos, sin] = [plant.x - x, plant.z - z, Math.cos(yaw), Math.sin(yaw)];
      return Math.abs(across * cos - along * sin) < halfX + 0.28 && Math.abs(across * sin + along * cos) < halfZ + 0.28;
    };
    const [width, , depth] = findPropSpec("rug")!.size;
    expect([isNear(5, 0, width / 2000, depth / 2000), isNear(9, 3, 0.75, 0.75, Math.PI / 4), isNear(9, -4, 2, 0.15)].map((isClose) => lawn.filter(isClose).length)).toEqual([0, 0, 0]);
    const isInTrunk = ({ x, z }: { x: number; z: number }) => Math.abs(x - 5) < 0.67 && Math.abs(z - 3) < 0.67;
    const isByTrunk = ({ x, z }: { x: number; z: number }) => Math.abs(x - 5) < 0.95 && Math.abs(z - 3) < 0.95;
    expect(lawn.filter(isInTrunk)).toEqual([]);
    expect(lawn.filter(isByTrunk).length).toBeGreaterThan(0);
    const rim = plants.filter(({ x, z, isLit }) => !isLit && x > 13 && x < 13.8 && Math.abs(z) < 6);
    expect(rim.length).toBeGreaterThan(20);
    expect(Math.max(...rim.map(({ height }) => height))).toBeLessThan(0.5);
    stage.show({ settings: settings({ center: [-2000, 0] }), nodes: [...meadow, ...things] }, EMPTY_RUNTIME);
    await vi.waitUntil(() => (stage as unknown as { lateLight: Iterator<void> | null }).lateLight, { timeout: 5000 });
    await grow(stage);
    const moved = listSprigs(stage).filter(({ z }) => Math.abs(z) < 5.5);
    expect(new Set(moved.filter(({ x }) => x > -1.5 && x < 7.5).map(({ isLit }) => isLit))).toEqual(new Set([true]));
    expect(new Set(moved.filter(({ x }) => x > 9.5 && x < 11.5).map(({ isLit }) => isLit))).toEqual(new Set([false]));
    await stage.showUnderlay(null);
    await grow(stage);
    expect(listSprigs(stage).filter(({ isLit }) => isLit)).toEqual([]);
  }, 60_000);
});
