import { BufferAttribute, BufferGeometry, Mesh, Scene, ShaderChunk, ShaderLib, Vector3, type Material, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DepthFirst } from "@/components/games/world3d/depth-first";
import { canKeepGround, GroundCache, writeBaker, writeKept, type View } from "@/components/games/world3d/ground-cache";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";

vi.mock("@/components/games/world3d/warm-programs", () => ({ awaitPrograms: () => Promise.resolve() }));

const CELL = 4;
const CELLS = 40;
const HALF = (CELL * CELLS) / 2;
/// Рівна земля 160×160 м; steep — де нормаль похила.
function buildLand(isSteep: (x: number, z: number) => boolean = () => false) {
  const [position, normal, index]: number[][] = [[], [], []];
  for (let row = 0; row <= CELLS; row += 1) for (let column = 0; column <= CELLS; column += 1) {
    const [x, z, at] = [column * CELL - HALF, row * CELL - HALF, row * (CELLS + 1) + column];
    position.push(x, 0, z);
    normal.push(...(isSteep(x, z) ? [0.8, 0.6, 0] : [0, 1, 0]));
    if (row < CELLS && column < CELLS) index.push(at, at + CELLS + 1, at + 1, at + 1, at + CELLS + 1, at + CELLS + 2);
  }
  return new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(position), 3)).setAttribute("normal", new BufferAttribute(new Float32Array(normal), 3)).setIndex(index);
}

const EYE = new Vector3(0, 2, 0);
const VIEW: View = { seconds: 0.3, eye: EYE, target: new Vector3(), distance: 0, isInEyes: true, isQuiet: true, nodes: [] };

function openCache({ isSteep, cuts = [], isBarren = false }: { isSteep?: (x: number, z: number) => boolean; cuts?: unknown[]; isBarren?: boolean } = {}) {
  const shared = createSharedUniforms();
  const terrain = createWorldMaterial(shared, "terrain");
  terrain.defines!.IS_BARREN = String(isBarren);
  const depthFirst = new DepthFirst({ solid: createWorldMaterial(shared, "solid"), terrain }, (kind, pass) => createWorldMaterial(shared, kind, pass));
  const land = { lands: [new Mesh(buildLand(isSteep), terrain as Material)], ground: { map: {}, cuts } };
  const passes: { layer: number; isMip: boolean }[] = [];
  const tries: number[] = [];
  let layer = -1;
  const renderer = {
    autoClear: false, info: { programs: [] }, getRenderTarget: () => null, initRenderTarget: vi.fn(), compile: vi.fn(),
    setRenderTarget: (target: unknown, to = 0) => { layer = target ? to : -1; },
    render: ({ children }: Scene) => {
      if ((children[0] as Mesh | undefined)?.geometry.attributes.position.count === 3) tries.push(passes.length);
      else passes.push({ layer, isMip: children.length === 0 });
    },
  };
  const scene = new Scene();
  const settle = vi.fn(() => Promise.resolve());
  const cache = new GroundCache({ renderer: renderer as unknown as WebGLRenderer, scene, land: land as never, terrain, shared, depthFirst, dress: () => {}, settle });
  const step = async (view: Partial<View> = {}) => { const before = passes.length; cache.update({ ...VIEW, ...view }); await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); return passes.length - before; };
  const isShown = () => Array.isArray(land.lands[0].material);
  const settleDown = async (view: Partial<View> = {}) => { for (let frame = 0; frame < 200; frame += 1) await step(view); };
  const isBakedBarren = () => Reflect.get(cache, "uniforms").uIsBarren.value;
  /// Трикутники, які малює дешева програма, — середини.
  const listKept = () => land.lands.flatMap(({ geometry: { groups, index, attributes: { position } } }) => groups.filter(({ materialIndex }) => materialIndex === 1).flatMap(({ start, count }) =>
    Array.from({ length: count / 3 }, (_, at) => [0, 1, 2].map((corner) => index!.getX(start + at * 3 + corner))).map((corners) => ({ corners, x: corners.reduce((sum, one) => sum + position.getX(one), 0) / 3, z: corners.reduce((sum, one) => sum + position.getZ(one), 0) / 3 }))));
  return { cache, land, terrain, passes, tries, scene, settle, step, settleDown, isShown, isBakedBarren, listKept };
}

beforeEach(() => { vi.restoreAllMocks(); });

describe("кеш землі", () => {
  it("є лише на High", () => {
    expect((["economy", "light", "high", "ultra"] as const).filter((profile) => canKeepGround(findGraphics(profile)))).toEqual(["high"]);
    expect(canKeepGround(findGraphics("high", { sharpness: "light" }))).toBe(false);
  });

  it("не печеться, поки світ складається, а печеться по одній смузі за кадр і стоїть лише готовий", async () => {
    const { step, settleDown, isShown, passes } = openCache();
    for (let frame = 0; frame < 20; frame += 1) expect(await step({ isQuiet: false })).toBe(0);
    for (let frame = 0; frame < 200 && !isShown(); frame += 1) expect(await step()).toBeLessThanOrEqual(1);
    expect(isShown()).toBe(true);
    expect(passes.filter(({ isMip }) => isMip)).toHaveLength(3);
    expect(new Set(passes.map(({ layer }) => layer)).size).toBe(9);
    const { length } = passes;
    await settleDown();
    expect(passes).toHaveLength(length);
  });

  it("обидві програми малюють по порожньому трикутнику ще за завісою, а посеред гри дешева чекає, доки збереться", async () => {
    const { cache, scene, tries, settleDown, terrain, step } = openCache();
    expect(scene.children).toHaveLength(1);
    const [sample] = scene.children as Mesh[];
    expect([sample.visible, sample.frustumCulled, sample.geometry.attributes.position.count]).toEqual([true, false, 3]);
    const warming = cache.warm();
    expect(sample.visible).toBe(true);
    await warming;
    expect(tries).toEqual([0]);
    await settleDown();
    expect(tries).toHaveLength(1);
    terrain.needsUpdate = true;
    await step({ isQuiet: false });
    const again = cache.warm();
    expect(sample.visible).toBe(false);
    await again;
    expect([sample.visible, tries]).toEqual([true, [0]]);
  });

  it("закритий посеред підготовки більше нічого не малює", async () => {
    const { cache, tries } = openCache();
    const warming = cache.warm();
    cache.dispose();
    await warming;
    expect(tries).toEqual([]);
  });

  it("крутий шматок лишається звичайній програмі", async () => {
    const { settleDown, listKept } = openCache({ isSteep: (x) => x >= 20 && x <= 40 });
    await settleDown();
    const kept = listKept();
    expect(kept.length).toBeGreaterThan(100);
    expect(kept.filter(({ x }) => x > 16 && x < 44)).toEqual([]);
  });

  it("край ями лишається звичайній програмі", async () => {
    const { settleDown, listKept } = openCache({ cuts: [{ at: [30000, 0, 0], size: [6000, 3000, 8000] }] });
    await settleDown();
    expect(listKept().length).toBeGreaterThan(100);
    expect(listKept().filter(({ x, z }) => Math.hypot(x - 30, z) < 5)).toEqual([]);
  });

  it("ближче девʼяти метрів малює звичайна програма, а з картинкою — ще далі; за камерою межа йде слідом", async () => {
    const { settleDown, step, listKept, terrain } = openCache();
    const findNearest = (eye: Vector3) => Math.min(...listKept().map(({ x, z }) => Math.hypot(x - eye.x, z - eye.z)));
    await settleDown();
    expect(findNearest(EYE)).toBeGreaterThan(9);
    expect(findNearest(EYE)).toBeLessThan(14);
    const eye = new Vector3(3, 2, 0);
    await step({ eye });
    expect(findNearest(eye)).toBeGreaterThan(9);
    terrain.defines!.HAS_PICTURE = "true";
    terrain.needsUpdate = true;
    await settleDown();
    expect(findNearest(EYE)).toBeGreaterThan(19);
  });

  it("жодного трикутника не губить і не малює двічі", async () => {
    const { settleDown, land } = openCache();
    const list = () => { const { array } = land.lands[0].geometry.index!; return Array.from({ length: array.length / 3 }, (_, at) => [array[at * 3], array[at * 3 + 1], array[at * 3 + 2]].join()).sort(); };
    const before = list();
    await settleDown();
    expect(list()).toEqual(before);
    const { groups, index } = land.lands[0].geometry;
    expect(groups.reduce((sum, { count }) => sum + count, 0)).toBe(index!.count);
  });

  it.each<[string, (open: ReturnType<typeof openCache>) => void]>([
    ["рельєфу", ({ land }) => { land.lands[0].geometry = buildLand(); }],
    ["мапи ґрунту", ({ land }) => { land.ground.map = {}; }],
    ["картинки чи біому", ({ terrain }) => { terrain.needsUpdate = true; }],
  ])("після правки %s того ж кадру вертається звичайна земля, а тоді печеться заново", async (_, change) => {
    const open = openCache();
    await open.settleDown();
    expect(open.isShown()).toBe(true);
    const { length } = open.passes;
    change(open);
    await open.step({ isQuiet: false });
    expect(open.isShown()).toBe(false);
    await open.settleDown();
    expect(open.isShown()).toBe(true);
    expect(open.passes.length).toBe(length * 2);
  });

  it("двері й лампи зеленої землі не перепікають, а гола чекає нового світла", async () => {
    const [green, barren] = [openCache(), openCache({ isBarren: true })];
    for (const open of [green, barren]) await open.settleDown();
    for (const open of [green, barren]) await open.step({ nodes: [] });
    expect([green.isShown(), barren.isShown()]).toEqual([true, false]);
    await barren.settleDown();
    expect([green.isBakedBarren(), barren.isBakedBarren()]).toEqual([false, true]);
  });

  it("за камерою печеться лише той квадрат, з якого вона вийшла", async () => {
    const { settleDown, passes } = openCache();
    await settleDown();
    const { length } = passes;
    await settleDown({ eye: new Vector3(5, 2, 0) });
    expect(passes.length - length).toBe(19);
  });

  it("закривши, вертає землю й сцену, якими вони були", async () => {
    const { cache, settleDown, land, terrain, scene } = openCache();
    await settleDown();
    cache.dispose();
    expect(land.lands[0].material).toBe(terrain);
    expect(land.lands[0].geometry.groups).toEqual([]);
    expect(scene.children).toEqual([]);
  });
});

describe("шейдер кеша", () => {
  const build = (isStrewn = false) => {
    const material = createWorldMaterial(createSharedUniforms(), "terrain") as MeshStandardMaterial;
    if (isStrewn) material.defines!.STREWN = "";
    new RockCut().trim(material);
    const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    material.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, null as never);
    return shader.fragmentShader;
  };
  const readMain = (text: string) => text.slice(text.indexOf("void main()"));

  it("спечене не залежить від місця камери й часу", () => {
    const baked = readMain(writeBaker(build()));
    expect(baked).toContain("uKeptMap");
    expect(baked.slice(baked.indexOf("vec3 stepX=dFdx(vWorld)"))).not.toMatch(/cameraPosition|findRollingShare|uTime/);
    expect(writeBaker(build())).not.toContain("IS_BARREN");
  });

  it("листя й камінці намальовано на землі лише з прапорцем STREWN", () => {
    expect(build()).not.toMatch(/isStone|STREW/);
    expect(build(true)).toContain("isStone");
  });

  it("дешева земля не читає шарів поверхні й таблиці блиску, а картинці майстра лишає місце серед шістнадцяти текстур", () => {
    const kept = writeKept(build());
    const block = readMain(kept).slice(readMain(kept).indexOf("vec3 stepX=dFdx(vWorld)"), readMain(kept).indexOf("vec3 lampReach="));
    expect(block).not.toMatch(/readGround\(|planTiling|uSurfaceColor/);
    expect(block.slice(0, block.indexOf("#ifndef HAS_PICTURE"))).not.toContain("readMirrored");
    expect(kept.replaceAll("#include <lights_physical_pars_fragment>", ShaderChunk.lights_physical_pars_fragment)).not.toContain("dfgLUT");
  });

  it("дешева земля дає решті шейдера все, що давала звична", () => {
    const [usual, kept] = [readMain(build()), readMain(writeKept(build()))];
    const [from, to] = [usual.indexOf("vec3 stepX=dFdx(vWorld)"), usual.indexOf("vec3 lampReach=")];
    const [land, rest] = [usual.slice(from, to), usual.slice(to).replace(/#define.*/g, "")];
    const given = kept.slice(kept.indexOf("vec3 stepX=dFdx(vWorld)"), kept.indexOf("vec3 lampReach="));
    const listNames = (text: string) => new Set([...text.matchAll(/(?<![\w.])([a-z]\w*)=(?!=)/gi)].map(([, name]) => name));
    const isDeclaredIn = (text: string, name: string) => new RegExp(`\\b(float|bool|int|vec[234]|[A-Z]\\w+)( |[^;]*, )${name} ?[=;]`).test(text);
    const asked = [...listNames(land)].filter((name) => new RegExp(`(?<![\\w.])${name}\\b`).test(rest) && !isDeclaredIn(rest, name));
    expect(asked).toEqual(expect.arrayContaining(["paint", "detail", "lush", "pool", "under", "film"]));
    expect(asked.filter((name) => !listNames(given).has(name))).toEqual([]);
  });

  it("незнайомий шейдер лишає як був", () => {
    expect([writeBaker("void main(){}"), writeKept("void main(){}")]).toEqual(["void main(){}", "void main(){}"]);
  });
});
