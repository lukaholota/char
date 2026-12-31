import { BufferGeometry, Color, Mesh, PerspectiveCamera, ShaderMaterial, Vector3, WebGLRenderTarget, type Scene, type WebGLRenderer } from "three";
import { describe, expect, it } from "vitest";
import { CALM_SECONDS, findCover } from "@/components/games/world3d/effects/cloud-layer";
import { SceneDepth } from "@/components/games/world3d/effects/scene-depth";

function buildCloud(at: [number, number, number], radius = 2) {
  const cloud = new Mesh(new BufferGeometry(), new ShaderMaterial());
  cloud.position.set(...at);
  cloud.scale.setScalar(radius);
  return cloud;
}
type Cloud = ReturnType<typeof buildCloud>;

function buildCamera() {
  const camera = new PerspectiveCamera(42, 16 / 9, 0.1, 200);
  camera.position.set(0, 3, 12);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  return camera;
}

const openLayer = (...clouds: Cloud[]) => openLayerOf(true, clouds);

function openLayerOf(isHigh: boolean, clouds: Cloud[]) {
  const { layer } = new SceneDepth(isHigh);
  const frame = new WebGLRenderTarget(101, 60);
  let target: WebGLRenderTarget | null = frame, moves = 0;
  const drawn: { cloud: Cloud; corners: number; into: WebGLRenderTarget | null }[] = [];
  const renderer = {
    getClearColor: () => new Color(), getClearAlpha: () => 1, setClearColor: () => {}, clear: () => {}, state: { buffers: { color: { setMask: () => {} } } },
    getRenderTarget: () => target, setRenderTarget: (next: WebGLRenderTarget | null) => { target = next; moves += 1; },
    renderBufferDirect: (_camera: unknown, _scene: unknown, geometry: BufferGeometry, _material: unknown, cloud: Cloud) => { drawn.push({ cloud, corners: geometry.drawRange.count, into: target }); },
  } as unknown as WebGLRenderer;
  layer.add(clouds);
  const paint = (into = frame, camera = buildCamera()) => layer.paint(renderer, {} as Scene, camera, into);
  return { layer, frame, drawn, paint, readTarget: () => target, countMoves: () => moves, countCorners: () => layer.cover.geometry.drawRange.count };
}

describe("спільний малий буфер хмар", () => {
  it("усі видимі хмари лягають у нього від дальньої до ближньої, у самому кадрі трикутників не мають, а малювання вертається в кадр", () => {
    const [near, far, hidden] = [buildCloud([0, 1, 4]), buildCloud([0, 1, -9]), buildCloud([0, 1, 0])];
    hidden.visible = false;
    const { layer, frame, drawn, paint, readTarget, countCorners } = openLayer(near, hidden, far);
    const countInFrame = () => [near, far, hidden].map(({ geometry }) => geometry.drawRange.count);
    expect(countInFrame()).toEqual([0, 0, 0]);
    paint();
    expect(drawn.map(({ cloud }) => cloud)).toEqual([far, near]);
    expect(drawn.map(({ corners }) => corners)).toEqual([Infinity, Infinity]);
    expect(countInFrame()).toEqual([0, 0, 0]);
    const small = drawn[0].into!;
    expect(small).not.toBe(frame);
    expect(small.width * small.height).toBeLessThanOrEqual((frame.width * frame.height) / 3);
    expect(layer.uniforms.uLayer.value).toBe(small.texture);
    expect(countCorners()).toBe(6);
    expect(readTarget()).toBe(frame);
  });

  it("рідша сітка буфера лише у високій якості: на меншому кадрі вона видна плямами", () => {
    const [high, light] = [true, false].map((isHigh) => {
      const { drawn, paint } = openLayerOf(isHigh, [buildCloud([0, 1, 0])]);
      paint();
      return drawn[0].into!;
    });
    expect([high.width, high.height]).toEqual([17, 10]);
    expect([light.width, light.height]).toEqual([26, 15]);
  });

  it("без хмар буфер не перемикається й прямокутника немає", () => {
    const cloud = buildCloud([0, 1, 0]);
    const { drawn, paint, countMoves, countCorners } = openLayer(cloud);
    paint();
    const before = countMoves();
    cloud.visible = false;
    paint();
    expect(countMoves()).toBe(before);
    expect(drawn).toHaveLength(1);
    expect(countCorners()).toBe(0);
  });

  it("прибрана хмара більше не малюється, а чиста сцена вертає памʼять", () => {
    const [kept, gone] = [buildCloud([0, 1, 0]), buildCloud([1, 1, 0])];
    const { layer, drawn, paint } = openLayer(kept, gone);
    layer.remove([gone]);
    paint();
    expect(drawn.map(({ cloud }) => cloud)).toEqual([kept]);
    let freed = 0;
    drawn[0].into!.addEventListener("dispose", () => { freed += 1; });
    layer.clear();
    expect(freed).toBe(1);
    expect(layer.uniforms.uLayer.value).toBeNull();
  });

  it("новий розмір кадру дає новий буфер і звільняє старий, той самий — лишає", () => {
    const { drawn, paint } = openLayer(buildCloud([0, 1, 0]));
    paint();
    paint();
    expect(drawn[1].into).toBe(drawn[0].into);
    let freed = 0;
    drawn[0].into!.addEventListener("dispose", () => { freed += 1; });
    paint(new WebGLRenderTarget(400, 240));
    expect(freed).toBe(1);
    expect(drawn[2].into!.width).toBeGreaterThan(drawn[0].into!.width);
  });
});

describe("зона, що стоїть", () => {
  function openHeld() {
    const now = { value: 1 }, clouds = [buildCloud([0, 1, 0]), buildCloud([0, 1, 5])];
    for (const cloud of clouds) {
      cloud.material.uniforms.uNow = now;
      cloud.userData.isHeld = true;
    }
    const opened = openLayer(...clouds);
    opened.paint();
    opened.drawn.length = 0;
    return { ...opened, now, clouds };
  }

  it("малюється рідше за кадр, а прямокутник лишається в кожному", () => {
    const { now, drawn, paint, countCorners } = openHeld();
    now.value += CALM_SECONDS / 2;
    paint();
    expect(drawn).toHaveLength(0);
    expect(countCorners()).toBe(6);
    now.value += CALM_SECONDS;
    paint();
    expect(drawn).toHaveLength(2);
  });

  it.each<[string, (held: ReturnType<typeof openHeld>) => void]>([
    ["камера рушила", ({ paint, frame }) => { const camera = buildCamera(); camera.position.x += 0.1; camera.updateMatrixWorld(); paint(frame, camera); }],
    ["поруч накладають хмару", ({ paint, clouds }) => { clouds[1].userData.isHeld = false; paint(); }],
    ["одна зона пішла", ({ paint, clouds }) => { clouds[1].visible = false; paint(); }],
    ["кадр іншого розміру", ({ paint }) => paint(new WebGLRenderTarget(400, 240))],
    ["час стоїть, а кадр попросив рух на столі", ({ paint, now }) => { now.value = 1; paint(); }],
  ])("малюється одразу, коли %s", (_, change) => {
    const held = openHeld();
    held.now.value += CALM_SECONDS / 4;
    change(held);
    expect(held.drawn.length).toBeGreaterThan(0);
  });
});

describe("прямокутник хмар на екрані", () => {
  it.each([[[0, 1, 0]], [[-5, 0, 2]], [[4, 4, 3]], [[0, 1, 0], [-6, 1, -8]]] as [number, number, number][][])("жодна точка хмари не виходить за нього", (...places) => {
    const camera = buildCamera(), clouds = places.map((at) => buildCloud(at));
    const { edges, far } = findCover(clouds, camera);
    for (const { position, scale } of clouds) for (let turn = 0; turn < 400; turn += 1) {
      const y = 1 - (2 * (turn + 0.5)) / 400, round = Math.sqrt(1 - y * y), way = turn * 2.39996;
      const point = new Vector3(Math.cos(way) * round, y, Math.sin(way) * round).multiplyScalar(scale.x).add(position);
      expect(-point.clone().applyMatrix4(camera.matrixWorldInverse).z).toBeLessThanOrEqual(far + 1e-6);
      point.project(camera);
      if (Math.abs(point.x) > 1 || Math.abs(point.y) > 1) continue;
      expect(point.x).toBeGreaterThanOrEqual(edges.x - 1e-6);
      expect(point.x).toBeLessThanOrEqual(edges.z + 1e-6);
      expect(point.y).toBeGreaterThanOrEqual(edges.y - 1e-6);
      expect(point.y).toBeLessThanOrEqual(edges.w + 1e-6);
    }
  });

  it("мала хмара не бере весь екран, а зсередини хмари він увесь її", () => {
    const camera = buildCamera();
    const { edges } = findCover([buildCloud([0, 1, 0])], camera);
    expect((edges.z - edges.x) * (edges.w - edges.y)).toBeLessThan(1.5);
    expect(findCover([buildCloud([0, 1, 0]), buildCloud([0, 3, 11], 3)], camera).edges.toArray()).toEqual([-1, -1, 1, 1]);
  });
});

it("на краю постаті хмара береться з клітинки тієї самої глибини, а не з тла", () => {
  const { fragmentShader } = new SceneDepth(true).layer.cover.material;
  const sum = fragmentShader.match(/kept=([^;]+);/)![1].replace("abs", "Math.abs");
  const weigh = (x: number, y: number, there: number, here: number) => new Function("share", "there", "here", `return ${sum};`)({ x, y }, there, here) as number;
  const own = weigh(0.2, 0.2, 5, 5), behind = weigh(0.8, 0.8, 14, 5);
  expect(own / (own + behind)).toBeGreaterThan(0.75);
  expect(weigh(0.8, 0.8, 5, 5) / weigh(0.2, 0.2, 5, 5)).toBeGreaterThan(10);
});

it("покривало знає, де стоїть кожна видима хмара відносно камери, а прибрана місця не тримає", () => {
  const [near, far] = [buildCloud([0, 1, 4]), buildCloud([0, 1, -9], 3)];
  const { layer, paint } = openLayer(near, far);
  paint();
  const depths = () => layer.uniforms.uLayerBalls.value.filter(({ w }) => w > 0).map(({ z, w }) => [Math.round(-z), w]);
  expect(depths()).toEqual([[21, 3], [8, 2]]);
  near.visible = false;
  paint();
  expect(depths()).toEqual([[21, 3]]);
});

/// pow від нуля в GLSL невизначений, тож тут він NaN: інакше тест не помітить пропалої межі непрозорості.
it("тонка річ перед хмарою лишається чистою, у хмарі тьмяніє частково, а за нею вкрита повністю", () => {
  const { fragmentShader } = new SceneDepth(true).layer.cover.material;
  const share = fragmentShader.match(/return (clamp\(\(here.+\));/)![1], keep = fragmentShader.match(/mix\(1\.,(.+),apart\);/)![1];
  const cover = (here: number, there: number, alpha: number) => alpha * (new Function("here", "there", "span", "found", `
    const { max, min } = Math, pow = (base, power) => (base > 0 ? base ** power : NaN), clamp = (value, low, high) => min(max(value, low), high), findAhead = (here, back) => { const there = back; return ${share}; }, back = there;
    return ${keep};`)(here, there, { x: 10, y: 20 }, { a: alpha }) as number);
  expect(cover(8, 40, 0.9)).toBe(0);
  expect(cover(8, 40, 1)).toBe(0);
  expect(cover(15, 40, 0.9)).toBeCloseTo(1 - Math.sqrt(0.1));
  expect(cover(30, 40, 0.9)).toBeCloseTo(0.9);
  expect(cover(9, 9.5, 0)).toBe(0);
});

it("зерно в одну клітинку згладжується, а рівна хмара лишається рівною", () => {
  const { fragmentShader } = new SceneDepth(true).layer.cover.material;
  const [, middle, side] = fragmentShader.match(/share=mix\((.+),(\.5\*.+),abs\(side\)\);/)!;
  const weigh = new Function("part", "side", `return side ? ${side} : ${middle};`) as (part: number, side: number) => number;
  const blend = (part: number, grain: (cell: number) => number) => [-1, 0, 1].reduce((sum, step) => sum + grain(step) * weigh(part, step), 0);
  for (const part of [-0.5, -0.2, 0, 0.35, 0.5]) {
    expect(blend(part, () => 1)).toBeCloseTo(1);
    expect(Math.abs(blend(part, (cell) => (cell % 2 ? -1 : 1)))).toBeLessThanOrEqual(0.5);
  }
});
