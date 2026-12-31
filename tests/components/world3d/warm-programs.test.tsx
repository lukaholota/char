// @vitest-environment jsdom
import { BackSide, BoxGeometry, DataArrayTexture, DepthTexture, DirectionalLight, DoubleSide, FrontSide, Mesh, MeshDepthMaterial, MeshDistanceMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, PointLight, Scene, Texture, type Material, type WebGLRenderer } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PostPipeline } from "@/components/games/world3d/post";
import { awaitPrograms, ShadowLooks, uploadTextures } from "@/components/games/world3d/warm-programs";

const buildProgram = (readyAfter: number) => {
  let asked = 0;
  return { program: {} as object | undefined, isReady: vi.fn(() => asked++ >= readyAfter), getUniforms: vi.fn(), getAttributes: vi.fn() };
};
type Program = ReturnType<typeof buildProgram>;
/// Черга відеокарти порожніє через стільки запитів.
const buildContext = (busyFor = 0) => ({ UNSIGNALED: 1, fenceSync: () => ({}), flush: () => {}, deleteSync: vi.fn(), getSyncParameter: vi.fn(() => (busyFor-- > 0 ? 1 : 2)) });
const waitFor = (programs: Program[], gl: object = buildContext(), render = { frame: 0 }) => awaitPrograms({ info: { programs, render }, getContext: () => gl } as unknown as WebGLRenderer);

const buildCaster = (material: Material) => Object.assign(new Mesh(new BoxGeometry(), material), { castShadow: true });
const castLight = <T extends DirectionalLight | PointLight>(light: T) => Object.assign(light, { castShadow: true });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("прогрів програм", () => {
  it("чекає кожну програму, а не лише останню, і питає її до малювання", async () => {
    const [slow, quick] = [buildProgram(3), buildProgram(0)];
    let isDone = false;
    const waiting = waitFor([slow, quick]).then(() => { isDone = true; });
    await vi.advanceTimersByTimeAsync(20);
    expect(isDone).toBe(false);
    expect(slow.getUniforms).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(40);
    await waiting;
    for (const program of [slow, quick]) {
      expect(program.getUniforms).toHaveBeenCalledOnce();
      expect(program.getAttributes).toHaveBeenCalledOnce();
    }
  });

  it("програм, відомих до того, не чіпає", async () => {
    const [world, spark] = [buildProgram(Infinity), buildProgram(0)];
    const waiting = awaitPrograms({ info: { programs: [world, spark], render: { frame: 0 } }, getContext: () => buildContext() } as unknown as WebGLRenderer, new Set([world]) as never);
    await vi.advanceTimersByTimeAsync(40);
    await waiting;
    expect([world.getUniforms.mock.calls.length, spark.getUniforms.mock.calls.length]).toEqual([0, 1]);
  });

  it("не чекає програму, яку прибрали посеред прогріву", async () => {
    const gone = buildProgram(Infinity);
    const waiting = waitFor([gone]);
    await vi.advanceTimersByTimeAsync(20);
    gone.program = undefined;
    await vi.advanceTimersByTimeAsync(40);
    await waiting;
    expect(gone.getUniforms).not.toHaveBeenCalled();
  });
});

describe("черга відеокарти", () => {
  it("посеред гри чекає чергу раз на програму, а не поки світ перестане малюватися", async () => {
    const [programs, gl] = [[buildProgram(0), buildProgram(0)], buildContext()];
    const renderer = { info: { programs: [] as Program[], render: { get frame() { return performance.now(); } } }, getContext: () => gl, getRenderTarget: () => null, setRenderTarget: () => {}, compile: () => { renderer.info.programs = programs; }, extensions: { has: () => true }, properties: { get: () => ({}) } };
    for (const program of programs) program.getUniforms.mockImplementation(() => vi.advanceTimersByTime(2));
    const post = new PostPipeline(renderer as unknown as WebGLRenderer, true, 4);
    const waiting = post.compilePart([new Mesh()], new Scene(), new PerspectiveCamera());
    await vi.advanceTimersByTimeAsync(200);
    await waiting;
    expect(gl.deleteSync).toHaveBeenCalledTimes(3);
  });

  it("питає програму лише тоді, коли намальоване вже виконано", async () => {
    const [program, gl] = [buildProgram(0), buildContext(2)];
    const waiting = waitFor([program], gl);
    await vi.advanceTimersByTimeAsync(25);
    expect(program.getUniforms).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(20);
    await waiting;
    expect(program.getUniforms).toHaveBeenCalledOnce();
    expect(gl.deleteSync).toHaveBeenCalledOnce();
  });

  it("кадр, намальований під час чекання, теж дочікуємо, але безперервне малювання прогріву не тримає", async () => {
    const [program, gl, render] = [buildProgram(0), buildContext(), { frame: 0 }];
    setTimeout(() => { render.frame += 1; }, 5);
    const waiting = waitFor([program], gl, render);
    await vi.advanceTimersByTimeAsync(40);
    await waiting;
    expect(gl.deleteSync).toHaveBeenCalledTimes(2);
    const busy = waitFor([program], gl, { get frame() { return performance.now(); } });
    await vi.advanceTimersByTimeAsync(100);
    await busy;
  });

  it("чергу, зайняту іншою вкладкою, не чекає без кінця", async () => {
    const [programs, gl] = [[buildProgram(0), buildProgram(0)], buildContext(Infinity)];
    for (const program of programs) program.getUniforms.mockImplementation(() => vi.advanceTimersByTime(50));
    void waitFor(programs, gl);
    await vi.advanceTimersByTimeAsync(4000);
    expect(programs[0].getUniforms).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1200);
    expect(programs.map(({ getAttributes }) => getAttributes.mock.calls.length)).toEqual([1, 1]);
  });

  it("втрачений контекст прогріву не тримає", async () => {
    const lost = buildContext();
    const waits = [waitFor([], { ...lost, fenceSync: () => null }), waitFor([], { ...lost, getSyncParameter: () => null })];
    await vi.advanceTimersByTimeAsync(20);
    await Promise.all(waits);
  });
});

it("карти нового героя йдуть на відеокарту по одній, а вже завантажені й чужі — ні", async () => {
  const buildMap = () => Object.assign(new DataArrayTexture(new Uint8Array(4), 1, 1, 1), { needsUpdate: true });
  const [cloth, skin, kept, depth, material] = [buildMap(), buildMap(), buildMap(), Object.assign(new DepthTexture(1, 1), { needsUpdate: true }), new MeshStandardMaterial()];
  const known = new Map<unknown, object>([[material, { uniforms: Object.fromEntries([cloth, skin, kept, depth, cloth, new Texture(), 1].map((value, at) => [at, { value }])) }], [kept, { __version: kept.version }]]);
  const initTexture = vi.fn();
  const uploading = uploadTextures({ properties: { get: (key: unknown) => known.get(key) ?? {} }, initTexture } as unknown as WebGLRenderer, new Scene().add(buildCaster(material)));
  expect(initTexture.mock.calls).toEqual([[cloth]]);
  await vi.advanceTimersByTimeAsync(10);
  await uploading;
  expect(initTexture.mock.calls).toEqual([[cloth], [skin]]);
});

describe("матеріал тіні", () => {
  const listWorn = (scene: Scene, mesh: Mesh, looks = new ShadowLooks()) => looks.list(scene).map((find) => find(mesh));

  it("меш без власного матеріалу тіні вдягає звичайний зі стороною, яку вибере three", () => {
    const scene = new Scene().add(castLight(new DirectionalLight()), castLight(new PointLight()));
    const worn = listWorn(scene, buildCaster(new MeshStandardMaterial({ side: FrontSide })));
    expect(worn).toEqual([expect.any(MeshDepthMaterial), expect.any(MeshDistanceMaterial)]);
    expect(worn.map((look) => (look as Material).side)).toEqual([BackSide, BackSide]);
    const [both] = listWorn(scene, buildCaster(new MeshStandardMaterial({ side: FrontSide, shadowSide: DoubleSide })));
    expect(both).toMatchObject({ side: DoubleSide });
  });

  it("виріз і карта переходять у тінь, а однакові меші ділять один матеріал", () => {
    const scene = new Scene().add(castLight(new DirectionalLight()));
    const [looks, map] = [new ShadowLooks(), new Texture()];
    const build = () => buildCaster(new MeshStandardMaterial({ map, alphaToCoverage: true }));
    const [first] = listWorn(scene, build(), looks);
    expect(first).toMatchObject({ map, alphaTest: 0.5 });
    expect(listWorn(scene, build(), looks)[0]).toBe(first);
    expect(listWorn(scene, buildCaster(new MeshStandardMaterial()), looks)[0]).not.toBe(first);
    const own = Object.assign(build(), { customDepthMaterial: new MeshDepthMaterial() });
    expect(listWorn(scene, own)).toEqual([own.customDepthMaterial]);
    expect(own.customDepthMaterial).toMatchObject({ side: BackSide, map, alphaTest: 0.5 });
  });

  it("без ламп із тінню зайвих програм не збираємо, а меш без тіні лишається як був", () => {
    const scene = new Scene().add(castLight(new DirectionalLight()), new PointLight());
    const own = Object.assign(buildCaster(new MeshStandardMaterial()), { customDepthMaterial: new MeshDepthMaterial() });
    expect(listWorn(scene, own)).toEqual([own.customDepthMaterial]);
    expect(listWorn(scene, new Mesh(new BoxGeometry(), new MeshStandardMaterial()))).toEqual([undefined]);
  });

  it("шов кешу тіней кидає тінь без матеріалу, і його минаємо", () => {
    const scene = new Scene().add(castLight(new DirectionalLight()), castLight(new PointLight()));
    const seam = Object.assign(new Object3D(), { isMesh: true, castShadow: true }) as unknown as Mesh;
    expect(listWorn(scene.add(seam), seam)).toEqual([undefined, undefined]);
  });
});

it("кадр готовий, коли зібрано й звичайну тінь землі, а меш лишається у своєму матеріалі", async () => {
  const seen: unknown[] = [];
  const [scene, land, program] = [new Scene().add(castLight(new DirectionalLight())), buildCaster(new MeshStandardMaterial()), buildProgram(1)];
  scene.add(land);
  const { material } = land;
  const renderer = {
    extensions: { has: () => true }, info: { programs: [program], render: { frame: 0 } }, properties: { get: () => ({}) }, getContext: () => buildContext(), getRenderTarget: () => null, setRenderTarget: () => {},
    compile: (shown: Scene) => { if (shown === scene) seen.push(land.material); },
  } as unknown as WebGLRenderer;
  const waiting = new PostPipeline(renderer, true, 4).compile(scene, new PerspectiveCamera());
  expect(seen).toEqual([material, expect.any(MeshDepthMaterial)]);
  expect(land.material).toBe(material);
  await vi.advanceTimersByTimeAsync(40);
  await waiting;
  expect(program.getUniforms).toHaveBeenCalledOnce();
});

it("додане до світу збираємо у світлі всієї сцени й для кадру, а решту вдруге не обходимо", async () => {
  const [scene, spark, target] = [new Scene().add(new Mesh()), new Mesh(), { now: null as unknown }];
  const compile = vi.fn(() => { seen.push(target.now); });
  const seen: unknown[] = [];
  const renderer = {
    extensions: { has: () => true }, info: { programs: [], render: { frame: 0 } }, properties: { get: () => ({}) }, getContext: () => buildContext(),
    getRenderTarget: () => null, setRenderTarget: (next: unknown) => { target.now = next; }, compile,
  } as unknown as WebGLRenderer;
  const [post, camera] = [new PostPipeline(renderer, true, 4), new PerspectiveCamera()];
  const waiting = post.compilePart([spark], scene, camera);
  await vi.advanceTimersByTimeAsync(40);
  await waiting;
  expect(compile.mock.calls).toEqual([[spark, camera, scene]]);
  expect([seen[0] !== null, target.now]).toEqual([true, null]);
});
