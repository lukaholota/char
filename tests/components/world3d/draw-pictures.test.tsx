import { Mesh, type WebGLRenderer } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BlockPictures, drawPictureBlock, liftBlack, readTint, type PictureLook } from "@/components/games/world3d/draw-pictures";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { buildLevels, findArea, placeSlots, RIM_SHARE, traceOutline } from "@/components/games/world3d/picture-shape";
import { SURFACE_LAYERS } from "@/components/games/world3d/surface-layers";
import type { SurfaceTextures } from "@/components/games/world3d/surface-textures";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { finishSteps } from "@/rules/world3d/movement/steps";
import { EMPTY_RUNTIME, type BlockNode } from "@/rules/world3d/nodes";

const SIDE = 128;
/// Малюнок у частках рамки; довкола нього поле, як у готовому місці.
const paint = (isSolid: (x: number, y: number) => boolean, side = SIDE, tone = [200, 100, 50]) => {
  const pixels = new Uint8ClampedArray(side * side * 4);
  const toShare = (value: number) => ((value + 0.5) / side - RIM_SHARE) / (1 - RIM_SHARE * 2);
  for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) {
    const [u, v] = [toShare(x), toShare(y)];
    if (u > 0 && u < 1 && v > 0 && v < 1 && isSolid(u, v)) pixels.set([...tone, 255], (y * side + x) * 4);
  }
  return pixels;
};
const trace = (isSolid: (x: number, y: number) => boolean) => traceOutline(finishSteps(buildLevels(paint(isSolid), SIDE)), SIDE);
const listAreas = (isSolid: (x: number, y: number) => boolean) => trace(isSolid)!.map((loop) => Math.round(findArea(loop) * 100) / 100);

it("контур: повна картинка, діра, дві частини, літера Г", () => {
  expect(listAreas(() => true)).toEqual([expect.closeTo(1, 1)]);
  const ring = listAreas((x, y) => Math.abs(x - 0.5) > 0.2 || Math.abs(y - 0.5) > 0.2);
  expect(ring).toEqual([expect.closeTo(1, 1), expect.closeTo(-0.16, 1)]);
  expect(listAreas((x) => x < 0.3 || x > 0.6)).toEqual([expect.closeTo(0.4, 1), expect.closeTo(0.3, 1)]);
  const corner = trace((x, y) => x < 0.4 || y > 0.7)!;
  expect(corner).toHaveLength(1);
  expect(findArea(corner[0])).toBeCloseTo(0.58, 1);
  expect(corner[0].length).toBeLessThanOrEqual(12);
});

it("порожня картинка контуру не має, павутина бере рамку, а складний край вкладається в 48 точок", () => {
  expect(trace(() => false)).toBeNull();
  expect(trace((x, y) => x < 0.02 && y < 0.02)).toEqual([[[0, 0], [1, 0], [1, 1], [0, 1]]]);
  const star = trace((x, y) => Math.hypot(x - 0.5, y - 0.5) < 0.35 + 0.12 * Math.sin(Math.atan2(y - 0.5, x - 0.5) * 24))!;
  expect(star.flat().length).toBeLessThanOrEqual(48);
});

it("прозорі точки беруть колір краю на кожному рівні: облямівки немає", () => {
  const levels = finishSteps(buildLevels(paint((x) => x < 0.5), SIDE));
  expect(levels).toHaveLength(8);
  for (const level of levels.slice(0, 6)) {
    const own = [level[(level.length / 4 / 2) * 4], level[(level.length / 4 / 2) * 4 + 4 * (Math.sqrt(level.length / 4) - 1)]];
    expect(Math.abs(own[0] - own[1])).toBeLessThan(3);
  }
});

it("колір боків — від самої речі, а не від чорного обведення; чорна річ лишається чорною", () => {
  const pixels = paint(() => true, SIDE, [8, 6, 4]);
  const body = paint((x, y) => Math.min(x, y, 1 - x, 1 - y) > 0.02);
  body.forEach((value, at) => { if (body[at - (at % 4) + 3]) pixels[at] = value; });
  const edge = [[0, 0.5], [1, 0.5], [0.5, 1], [0, 0]] as const;
  const wood = finishSteps(buildLevels(pixels, SIDE));
  for (const spot of edge) expect(readTint(wood, SIDE, spot)[0]).toBeGreaterThan(0.35);
  const iron = finishSteps(buildLevels(paint(() => true, SIDE, [8, 6, 4]), SIDE));
  for (const spot of edge) expect(readTint(iron, SIDE, spot)[0]).toBeLessThan(0.01);
});

it("боки чорної речі темно-сірі, а не дірка, і відтінок той самий; решта кольорів без змін", () => {
  const [red, green, blue] = liftBlack([0.006, 0.004, 0.002]);
  expect(red * 0.2 + green * 0.7 + blue * 0.1).toBeCloseTo(0.045);
  expect(red).toBeGreaterThan(blue);
  expect(liftBlack([0.2, 0.1, 0.05])).toEqual([0.2, 0.1, 0.05]);
});

it("місця не накладаються, лежать на своїй сітці й не виходять за межу", () => {
  const sides = [256, 256, 128, 64, 64, 64, 32, 16];
  const plan = placeSlots(sides, { side: 256, layers: 3, from: 0 })!;
  const taken = new Set<string>();
  for (const { layer, x, y, side } of plan.slots) {
    expect([x % side, y % side]).toEqual([0, 0]);
    for (let row = 0; row < side; row += 16) for (let column = 0; column < side; column += 16) {
      const cell = [layer, x + column, y + row].join();
      expect(taken.has(cell)).toBe(false);
      taken.add(cell);
    }
  }
  expect(placeSlots(sides, { side: 256, layers: 2, from: 0 })).toBeNull();
});

const block = (id: number, more: Partial<BlockNode> = {}) => ({ id: `b${id}`, kind: "block", shape: "box", at: [0, 0, 0], yaw: 0, size: [1000, 800, 1000], picture: `library/p${id}.webp`, ...more }) as unknown as BlockNode;
const uploads: number[][] = [];
const gl = { texSubImage3D: (...given: number[]) => uploads.push(given.slice(1, 7)) };
const renderer = { getContext: () => gl, properties: { get: () => ({ __webglTexture: {} }) }, state: { bindTexture: vi.fn(), unbindTexture: vi.fn(), pixelStorei: vi.fn() } } as unknown as WebGLRenderer;
let clock = 0;
let answers: (url: string) => number;
const asked: { url: string; accept: string }[] = [];
let isSolid = (x: number, y: number) => x + y >= 0;
let cut: number[] = [];

beforeEach(() => {
  uploads.length = asked.length = 0;
  answers = () => 200;
  isSolid = () => true;
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  vi.stubGlobal("fetch", async (url: string, { headers }: { headers: { accept: string } }) => {
    asked.push({ url, accept: headers.accept });
    const status = answers(url);
    return { ok: status === 200, status, blob: async () => url };
  });
  vi.stubGlobal("createImageBitmap", async () => ({ width: 1000, height: 1000, close: () => {} }));
  const context = { drawImage: (_: unknown, ...given: number[]) => { cut = given; }, getImageData: (_x: number, _y: number, side: number) => ({ data: paint(isSolid, side) }) };
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => context }) });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const start = (nodes: BlockNode[], sheets: "light" | "high" = "high") => {
  const pictures = new BlockPictures(renderer, { value: null }, sheets);
  pictures.show(nodes);
  pictures.textures = { color: { depth: SURFACE_LAYERS.length + pictures.layers } } as unknown as SurfaceTextures;
  return pictures;
};
const settle = async (pictures: BlockPictures, frames = 30) => {
  let news = 0;
  for (let frame = 0; frame < frames; frame += 1) {
    clock += 500;
    news += Number(pictures.advance());
    for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
  }
  return news;
};

it("однакові предмети беруть одну картинку, а світ без картинок нічого не просить", async () => {
  const same = [block(1), block(2, { picture: "library/p1.webp" }), block(3, { picture: "library/p1.webp", size: [2000, 20, 500] })];
  const pictures = start(same);
  expect(pictures.find(same[0])).toBe("waiting");
  await settle(pictures);
  expect(asked).toHaveLength(1);
  expect(asked[0].accept).toBe("image/webp");
  expect(new Set(same.map((node) => (pictures.find(node) as PictureLook).key)).size).toBe(1);
  asked.length = 0;
  const bare = start([block(1, { picture: undefined }), block(2, { shape: "wedge" } as never)]);
  expect(bare.layers).toBe(0);
  expect(await settle(bare)).toBe(0);
  expect(asked).toHaveLength(0);
});

it("з полотна беремо саму рамку, і різні рамки — різні місця", async () => {
  const framed = block(1, { pictureFrame: [250, 100, 500, 800] });
  const pictures = start([framed, block(1)]);
  await settle(pictures);
  expect(asked).toHaveLength(2);
  expect(pictures.find(framed)).not.toEqual(pictures.find(block(1)));
  const only = start([framed]);
  await settle(only);
  expect(cut.slice(0, 4)).toEqual([250, 100, 500, 800]);
});

it("зайнятий сервер питаємо ще, а відсутню картинку — ні: лишається короб", async () => {
  let calls = 0;
  answers = (url) => (url.includes("p1") ? ((calls += 1) < 3 ? [429, 503][calls - 1] : 200) : 404);
  const pictures = start([block(1), block(2)]);
  await settle(pictures);
  expect(pictures.find(block(1))).toMatchObject({ layer: SURFACE_LAYERS.length });
  expect(pictures.find(block(2))).toBeNull();
  expect(asked).toHaveLength(4);
});

it("прозора картинка лишає короб", async () => {
  isSolid = () => false;
  const pictures = start([block(1)]);
  await settle(pictures);
  expect(pictures.find(block(1))).toBeNull();
  expect(uploads).toHaveLength(0);
});

it("картинок безліч — вони дрібніші, але є всі, і памʼять не росте", async () => {
  const many = Array.from({ length: 400 }, (_, id) => block(id, { size: [3000, 800, 3000] }));
  for (const [sheets, side, most] of [["high", 512, 24], ["light", 256, 24]] as const) {
    const pictures = start(many, sheets);
    expect(pictures.layers).toBe(most);
    expect((pictures.layers * side * side * 16) / 3).toBeLessThanOrEqual((sheets === "high" ? 32 : 8) * 2 ** 20);
    expect(many.every((node) => pictures.find(node) === "waiting")).toBe(true);
  }
});

const draw = (node: BlockNode, isFull: (x: number, y: number) => boolean) => {
  const outline = trace(isFull)!;
  const writer = new MeshWriter();
  drawPictureBlock(writer, node, { key: "k", layer: SURFACE_LAYERS.length + 2, corner: [0, 0], share: 1, outline, tints: outline.map((loop) => loop.map(() => [0.2, 0.1, 0.05] as const)) });
  return writer.build()!;
};

it("пласке — самий верх картинкою, верх картинки дивиться на −Z", () => {
  const flat = draw(block(1, { size: [2000, 20, 1000] }), () => true);
  const [spots, uvs] = [flat.getAttribute("position"), flat.getAttribute("uv")];
  expect(spots.count).toBe(6);
  for (let index = 0; index < spots.count; index += 1) {
    expect(spots.getY(index)).toBeCloseTo(0.02);
    expect(uvs.getY(index)).toBeCloseTo(spots.getZ(index) + 0.5, 1);
    expect(uvs.getX(index)).toBeCloseTo(spots.getX(index) / 2 + 0.5, 1);
  }
});

it("високе: усі грані дивляться назовні, і в дірці теж", () => {
  const tall = draw(block(1, { size: [1000, 800, 1000] }), (x, y) => Math.abs(x - 0.5) > 0.2 || Math.abs(y - 0.5) > 0.2);
  const [spots, normals] = [tall.getAttribute("position"), tall.getAttribute("normal")];
  const read = (index: number) => [spots.getX(index), spots.getY(index), spots.getZ(index)];
  for (let at = 0; at < spots.count; at += 3) {
    const [a, b, c] = [read(at), read(at + 1), read(at + 2)];
    const [p, q] = [b.map((value, axis) => value - a[axis]), c.map((value, axis) => value - a[axis])];
    const facing = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    expect(facing[0] * normals.getX(at) + facing[1] * normals.getY(at) + facing[2] * normals.getZ(at)).toBeGreaterThan(0);
    if (normals.getY(at) > 0.5) continue;
    const middle = [0, 2].map((axis) => (a[axis] + b[axis] + c[axis]) / 3);
    const isOuter = Math.max(...middle.map(Math.abs)) > 0.35;
    expect((middle[0] * normals.getX(at) + middle[1] * normals.getZ(at)) * (isOuter ? 1 : -1)).toBeGreaterThan(0);
  }
});

it("вихід і прибраний блок обривають завантаження: ні новин, ні запису, ні повторів", async () => {
  const signals: AbortSignal[] = [];
  vi.stubGlobal("fetch", (_: string, { signal }: { signal: AbortSignal }) => new Promise((_done, fail) => {
    signals.push(signal);
    signal.addEventListener("abort", () => fail(new DOMException("", "AbortError")));
  }));
  const pictures = start([block(1), block(2)]);
  await settle(pictures, 2);
  expect(signals).toHaveLength(2);
  pictures.dispose();
  expect(signals.every(({ aborted }) => aborted)).toBe(true);
  expect(await settle(pictures)).toBe(0);
  expect(signals).toHaveLength(2);
  expect(uploads).toHaveLength(0);
  expect(pictures.find(block(1))).toBeNull();
});

it("викинутий із сцени предмет не заважає іншим, а повернутий бере своє місце без нового запиту", async () => {
  const pictures = start([block(1), block(2)]);
  pictures.advance();
  pictures.show([block(2)]);
  await settle(pictures);
  pictures.show([block(1), block(2)]);
  expect(pictures.find(block(1))).toMatchObject({ layer: SURFACE_LAYERS.length });
  await settle(pictures);
  expect(asked).toHaveLength(2);
});

it("поворот блока повертає картинку разом із ним, а до її приходу блока не видно", async () => {
  const shared = createSharedUniforms();
  const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
  const turned = block(1, { yaw: -90, size: [2000, 20, 1000], at: [500, 0, 500] });
  const pictures = start([turned]);
  world.findPicture = pictures.find;
  world.show([turned], EMPTY_RUNTIME);
  const listSpots = () => {
    const spots: { x: number; z: number; v: number }[] = [];
    world.root.traverse((item) => {
      if (!(item instanceof Mesh)) return;
      const [position, uv] = [item.geometry.getAttribute("position"), item.geometry.getAttribute("uv")];
      item.updateWorldMatrix(true, false);
      for (let index = 0; index < position.count; index += 1) {
        const at = item.position.clone().fromBufferAttribute(position, index).applyMatrix4(item.matrixWorld);
        spots.push({ x: at.x, z: at.z, v: uv.getY(index) });
      }
    });
    return spots;
  };
  expect(listSpots()).toHaveLength(0);
  await settle(pictures);
  for (const _ of world.catchUp());
  const spots = listSpots();
  expect(spots).toHaveLength(4);
  const top = Math.min(...spots.map(({ v }) => v));
  for (const { x, z, v } of spots) {
    expect(Math.sign(x - 0.5)).toBe(v === top ? 1 : -1);
    expect(Math.abs(z - 0.5)).toBeGreaterThan(0.9);
  }
  world.dispose();
});
