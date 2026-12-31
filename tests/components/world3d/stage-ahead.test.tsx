// @vitest-environment jsdom
import { Mesh, ShaderLib, Vector3, type Data3DTexture, type Material, type Object3D, type WebGLProgramParametersWithUniforms } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ModelStore } from "@/components/games/world3d/assets/model-loader";
import { PlacedModels } from "@/components/games/world3d/assets/placed-models";
import { Atmosphere } from "@/components/games/world3d/atmosphere";
import { CreatureYard } from "@/components/games/world3d/creatures/creature-yard";
import type { Underlay } from "@/components/games/world3d/draw-underlay";
import { EffectStage, type EffectBase } from "@/components/games/world3d/effects/effect-stage";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { GroundCache } from "@/components/games/world3d/ground-cache";
import { SURFACE_LAYERS } from "@/components/games/world3d/surface-layers";
import { createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldStage } from "@/components/games/world3d/world-stage";
import { buildOpeningKey, EMPTY_RUNTIME, type WorldDocument } from "@/rules/world3d/nodes";
import type { CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

/// Відеокарти тут немає: перевіряємо, що саме сцена складає й коли, а не як це намальовано.
vi.mock("@/components/games/world3d/open-renderer", () => ({
  openRenderer: () => ({ shadowMap: {}, info: {}, extensions: { has: () => true, get: () => ({}) }, capabilities: {}, renderLists: { dispose() {} }, dispose() {}, forceContextLoss() {} }),
}));
const { paint, awaitPrograms } = vi.hoisted(() => ({ paint: vi.fn(), awaitPrograms: vi.fn() }));
vi.mock("@/components/games/world3d/warm-programs", async (load) => ({ ...await load<object>(), awaitPrograms }));
vi.mock("@/components/games/world3d/surface-textures", () => ({ paintSurfaceTextures: paint, SHEET_SIDES: { light: 256, high: 512, ultra: 1024 } }));

const MILL = buildWorldFromTemplate("mill");
const LAMP = MILL.nodes.find(({ kind }) => kind === "light")!;
/// Куток млина з ліхтарем: увесь млин рахувався б утричі довше.
const CORNER: WorldDocument = { ...MILL, nodes: MILL.nodes.filter(({ kind, at }) => kind !== "zone" && Math.hypot(at[0] - LAMP.at[0], at[2] - LAMP.at[2]) < 15_000) };
const BARE: WorldDocument = { ...MILL, nodes: CORNER.nodes.filter(({ kind }) => kind === "terrain" || kind === "light") };
const first = { document: CORNER, runtime: EMPTY_RUNTIME };

const openStage = () => {
  const stage = new WorldStage(document.createElement("canvas"), findGraphics("economy"));
  const settle = vi.spyOn(stage, "settle").mockResolvedValue(undefined);
  return { stage, settle };
};

const listMeshes = (stage: WorldStage) => {
  const meshes: string[] = [];
  stage.scene.traverse((object) => {
    const { geometry, instanceMatrix } = object as Mesh & { instanceMatrix?: { array: ArrayLike<number> } };
    if (geometry) meshes.push([object.visible, geometry.index?.count, ...[geometry.getAttribute("position")?.array ?? [], instanceMatrix?.array ?? []].map(hash)].join(" "));
  });
  return meshes;
};
const hash = (numbers: ArrayLike<number>) => { let sum = numbers.length; for (let index = 0; index < numbers.length; index += 1) sum = (sum * 31 + Math.round(numbers[index] * 1000)) | 0; return sum; };
const readLight = ({ volume }: WorldStage) => [volume!.light, volume!.occlusion].map((texture: Data3DTexture) => hash(texture.image.data as Uint8Array));
const describeWorld = (stage: WorldStage) => ({ meshes: listMeshes(stage), light: readLight(stage) });
const showAtOnce = (world: WorldDocument) => { const { stage } = openStage(); stage.show(world, EMPTY_RUNTIME); return describeWorld(stage); };

/// Кожен погляд на годинник забирає 10 мс, тож порція — це кілька кроків, а не швидкість машини.
beforeEach(() => {
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => (now += 10));
  vi.spyOn(Atmosphere.prototype as unknown as { bakeEnvironment: () => void }, "bakeEnvironment").mockImplementation(() => {});
  vi.spyOn(Atmosphere.prototype, "warm").mockImplementation(() => {});
  awaitPrograms.mockResolvedValue(undefined);
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  paint.mockImplementation(async () => ({ color: {}, detail: {}, dispose() {} }));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const letOthersWork = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("світ, складений наперед", () => {
  it("віддає потік між порціями й дає той самий світ, що й показ одним шматком", async () => {
    const { stage, settle } = openStage();
    let turns = 0;
    let isDone = false;
    const preparing = stage.prepare(() => true, first).then((isReady) => { isDone = true; return isReady; });
    while (!isDone) { await letOthersWork(); turns += 1; }
    expect(await preparing).toBe(true);
    expect(turns).toBeGreaterThan(20);
    expect(settle).toHaveBeenCalledTimes(2);
    const ahead = describeWorld(stage);
    expect(ahead).toEqual(showAtOnce(CORNER));
    const rebuild = vi.spyOn(stage.world, "showSteps");
    stage.show(CORNER, EMPTY_RUNTIME);
    expect(rebuild).not.toHaveBeenCalled();
  }, 60_000);

  it("земля й предмети теж ідуть порціями, а не одним заходом", async () => {
    const { stage } = openStage();
    const cut = vi.spyOn(stage.cutaway, "show");
    const preparing = stage.prepare(() => true, first);
    for (let turn = 0; turn < 5; turn += 1) await letOthersWork();
    expect(stage.world.root.children.length).toBeGreaterThan(0);
    expect(cut).not.toHaveBeenCalled();
    await preparing;
    expect(cut).toHaveBeenCalledOnce();
  }, 60_000);

  it("небо чекає на свої програми, а світло й трава вже не чекають на шейдери сцени", async () => {
    const { stage, settle } = openStage();
    const apply = vi.spyOn(Atmosphere.prototype, "apply");
    const cut = vi.spyOn(stage.cutaway, "show");
    let finishSky = () => {};
    awaitPrograms.mockReturnValue(new Promise<void>((resolve) => { finishSky = resolve; }));
    const lightAtSettle: boolean[] = [];
    settle.mockImplementation(async () => { lightAtSettle.push(Boolean(stage.volume)); });
    const preparing = stage.prepare(() => true, first);
    while (!cut.mock.calls.length) await letOthersWork();
    for (let turn = 0; turn < 20; turn += 1) await letOthersWork();
    expect(apply).not.toHaveBeenCalled();
    finishSky();
    await preparing;
    expect(apply).toHaveBeenCalledOnce();
    expect(lightAtSettle).toEqual([false, true]);
  }, 60_000);

  it("складена сцена не чекає своїх шейдерів: ефекти й звук відкриваються, поки відеокарта їх збирає", async () => {
    const { stage, settle } = openStage();
    settle.mockReturnValue(new Promise(() => {}));
    expect(await stage.prepare(() => true, first)).toBe(true);
    expect(settle).toHaveBeenCalledTimes(2);
  }, 60_000);

  it("збій шейдерів під час складання не губить вхід: його покаже останній settle", async () => {
    const { stage, settle } = openStage();
    settle.mockRejectedValue(new Error("втрачений контекст"));
    expect(await stage.prepare(() => true, first)).toBe(true);
  }, 60_000);

  it("прогрів неба не вдався: світ складається, як і без нього", async () => {
    const { stage } = openStage();
    awaitPrograms.mockRejectedValue(new Error("втрачений контекст"));
    expect(await stage.prepare(() => true, first)).toBe(true);
    expect(stage.volume).not.toBeNull();
  }, 60_000);

  it("сцену закрито, поки збирається небо: далі нічого не складається", async () => {
    const { stage, settle } = openStage();
    const cut = vi.spyOn(stage.cutaway, "show");
    let finishSky = () => {};
    awaitPrograms.mockReturnValue(new Promise<void>((resolve) => { finishSky = resolve; }));
    const preparing = stage.prepare(() => true, first);
    while (!cut.mock.calls.length) await letOthersWork();
    for (let turn = 0; turn < 5; turn += 1) await letOthersWork();
    stage.dispose();
    finishSky();
    await preparing;
    expect(stage.volume).toBeNull();
    expect(settle).not.toHaveBeenCalled();
  }, 60_000);

  it.each<[string, (stage: WorldStage, leave: () => void) => void]>([
    ["сцену закрито", (stage) => stage.dispose()],
    ["вхід скасовано", (_, leave) => leave()],
  ])("%s посередині: ні світла, ні трави, ні шейдерів", async (_, stop) => {
    const { stage, settle } = openStage();
    let isWanted = true;
    const preparing = stage.prepare(() => isWanted, first);
    for (let turn = 0; turn < 12; turn += 1) await letOthersWork();
    stop(stage, () => { isWanted = false; });
    const left = listMeshes(stage);
    await preparing;
    for (let turn = 0; turn < 12; turn += 1) await letOthersWork();
    expect(stage.volume).toBeNull();
    expect(listMeshes(stage)).toEqual(left);
    expect(settle).not.toHaveBeenCalled();
  }, 60_000);

  it("поки атласи не намалювалися, а складання йде, збій прибирає сцену й нічого не дописує", async () => {
    const { stage, settle } = openStage();
    paint.mockRejectedValue(new Error("атлас"));
    await expect(stage.prepare(() => true, first)).rejects.toThrow("атлас");
    stage.dispose();
    for (let turn = 0; turn < 1000; turn += 1) await letOthersWork();
    expect(stage.volume).toBeNull();
    expect(settle).not.toHaveBeenCalled();
  }, 60_000);

  it("інший світ посередині складання перемагає, старий нічого не дописує", async () => {
    const { stage, settle } = openStage();
    const preparing = stage.prepare(() => true, first);
    for (let turn = 0; turn < 12; turn += 1) await letOthersWork();
    stage.show(BARE, EMPTY_RUNTIME);
    await preparing;
    expect(describeWorld(stage)).toEqual(showAtOnce(BARE));
    expect(settle).not.toHaveBeenCalled();
  }, 60_000);
});

const readVertexShader = (material: Material) => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  material.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, null as never);
  return shader.vertexShader;
};

describe("глибина окремим проходом", () => {
  it.each(["economy", "light", "high", "ultra"] as const)("%s: проходить у сцені, лише якщо так каже профіль, і зникає разом із нею", (quality) => {
    const graphics = findGraphics(quality);
    const stage = new WorldStage(document.createElement("canvas"), graphics);
    const { depthFirst } = stage as unknown as { depthFirst: { mesh: Mesh; passes: Map<Material, { depth: Material; seen: Material }> } | null };
    expect(Boolean(depthFirst)).toBe(graphics.isDepthFirst);
    expect(stage.scene.children.filter(({ renderOrder }) => renderOrder === -1000)).toEqual(depthFirst ? [depthFirst.mesh] : []);
    const left = new Set<Material>();
    depthFirst?.passes.forEach(({ depth, seen }, whole) => {
      /// Прохід без зрізу скелі закрив би глибиною відкриту печеру.
      for (const pass of [depth, seen]) expect(readVertexShader(pass)).toBe(readVertexShader(whole));
      seen.addEventListener("dispose", () => left.add(seen));
    });
    stage.dispose();
    /// Третій — дешева земля кеша, він є лише на High.
    expect(left.size).toBe(depthFirst ? (quality === "high" ? 3 : 2) : 0);
  });
});

describe("нерухомі тіні ліхтарів", () => {
  const openHigh = () => {
    const stage = new WorldStage(document.createElement("canvas"), findGraphics("high"));
    vi.spyOn(stage, "settle").mockResolvedValue(undefined);
    vi.spyOn((stage as unknown as { post: { render: () => void } }).post, "render").mockImplementation(() => {});
    vi.spyOn(stage.waters.mirror, "update").mockImplementation(() => {});
    Object.assign(stage.renderer.info, { reset() {} });
    return stage;
  };
  const listSlots = (stage: WorldStage) => (stage.lamps as unknown as { slots: { lamp: object | null; staleSides: number; knownSides: number }[] }).slots.filter(({ lamp }) => lamp);
  /// Ніби кожна лампа вже намальована й памʼятає нерухомий світ з усіх боків.
  const rememberWorld = (stage: WorldStage) => listSlots(stage).forEach((slot) => Object.assign(slot, { staleSides: 0, knownSides: 63 }));
  const readMemory = (stage: WorldStage) => new Set(listSlots(stage).map(({ knownSides }) => knownSides));
  const settleDown = (stage: WorldStage) => {
    for (let frame = 0; frame < 400; frame += 1) { rememberWorld(stage); stage.render(0.05); if (listSlots(stage).length && [...readMemory(stage)].every((known) => known === 63)) return; }
    throw new Error("світ не заспокоївся");
  };
  const countForgetting = (stage: WorldStage) => {
    let count = 0;
    for (let frame = 0; frame < 60; frame += 1) { rememberWorld(stage); stage.render(0.05); if (readMemory(stage).has(0)) count += 1; }
    return count;
  };

  it.each(["light", "high"] as const)("%s: шов стоїть одразу за світом і травою, до ліхтарів та фігур", (quality) => {
    const graphics = findGraphics(quality);
    const stage = new WorldStage(document.createElement("canvas"), graphics);
    const { grass } = stage as unknown as { grass: Object3D };
    const { children } = stage.scene;
    const start = children.indexOf(stage.world.root);
    const seam = children.filter((part) => "isMesh" in part && !(part instanceof Mesh));
    expect(seam).toHaveLength(graphics.hasLampShadows ? 1 : 0);
    expect(children.slice(start, start + 4 + seam.length)).toEqual([stage.world.root, grass, ...seam, stage.world.turning, stage.lamps.root]);
    expect(children.slice(0, start).filter((part) => part instanceof Mesh && part.castShadow)).toEqual([]);
    stage.dispose();
  });

  it("предмет у русі, прикликана істота й ефект стають у сцену після шва: у запамʼятаний світ вони не потрапляють", async () => {
    const stage = openHigh();
    const find = (part: Object3D) => stage.scene.children.indexOf(part);
    const seam = stage.scene.children.findIndex((part) => "isMesh" in part && !(part instanceof Mesh));
    const before = new Set(stage.scene.children);
    const wake = vi.fn();
    const models = new PlacedModels(stage, {} as ModelStore, wake);
    const pen = new Proxy({}, { get: () => () => undefined, set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(pen as never);
    const effects = new EffectStage({ stage, quality: "high", isCalm: true } as unknown as EffectBase);
    const herd = new Mesh();
    const load = vi.spyOn(CreatureYard.prototype as unknown as { bring: () => Promise<void> }, "bring").mockImplementation(async function (this: unknown) { (this as { scene: Object3D }).scene.add(herd); });
    await new CreatureYard(stage.scene, stage.shared, "high").load({ body: "wolf" } as unknown as CreatureRecipe);
    load.mockRestore();
    const added = stage.scene.children.filter((part) => !before.has(part));
    expect(added.length).toBeGreaterThan(10);
    expect(Math.min(...added.map(find))).toBeGreaterThan(seam);
    const inWorld = new Set<Object3D>();
    for (const part of [stage.world.root, (stage as unknown as { grass: Object3D }).grass]) part.traverse((child) => void inWorld.add(child));
    expect(added.filter((part) => inWorld.has(part))).toEqual([]);
    effects.dispose();
    models.dispose();
    stage.dispose();
  });

  it("двері й люк у русі, інший світ, моделі, трава й атласи скидають запамʼятане; зріз стін — ні", async () => {
    const stage = openHigh();
    stage.show(CORNER, EMPTY_RUNTIME);
    settleDown(stage);
    expect(countForgetting(stage)).toBe(0);

    const expectForgotten = (act: () => void) => { rememberWorld(stage); act(); expect(readMemory(stage)).toEqual(new Set([0])); };
    const [shutDoor, shutHatch] = [{ [buildOpeningKey("mill-south", "main")]: "closed" }, { "mill-hatch": "closed" }] as const;
    for (const openings of [shutDoor, { ...shutDoor, ...shutHatch }]) {
      expectForgotten(() => stage.show(CORNER, { ...EMPTY_RUNTIME, openings }));
      settleDown(stage);
    }
    stage.show(CORNER, { ...EMPTY_RUNTIME, openings: shutHatch });
    expect(countForgetting(stage)).toBeGreaterThan(3);
    settleDown(stage);

    expectForgotten(() => stage.refreshModels());
    expectForgotten(() => (stage as unknown as { showMeadow: (meadow: null) => void }).showMeadow(null));
    rememberWorld(stage);
    await stage.prepare(() => true);
    expect(readMemory(stage)).toEqual(new Set([0]));
    expectForgotten(() => stage.show({ ...CORNER, nodes: CORNER.nodes.filter(({ id }) => id !== "mill-west") }, EMPTY_RUNTIME));
    settleDown(stage);

    stage.focus = [-10_200, 0, -4_000];
    expect(countForgetting(stage)).toBe(0);
    const { distance } = (stage as unknown as { materials: { shadows: { distance: Material } } }).materials.shadows;
    const shader = { uniforms: {}, vertexShader: ShaderLib.distance.vertexShader, fragmentShader: ShaderLib.distance.fragmentShader };
    distance.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, null as never);
    expect(shader.vertexShader).toContain("vBeam");
    /// Від розрізу тінь не залежить; лише річ, що зникла зовсім, забирає її з собою.
    expect((shader.vertexShader + shader.fragmentShader).match(/texelFetch\(uParts,ivec2\([^)]*\),0\)\S{0,5}/g)).toEqual(["texelFetch(uParts,ivec2(ownPart%64,ownPart/64),0).x<0."]);
    stage.dispose();
  }, 120_000);

  it("лампа перемальовує світ, коли поруч зникла чи повернулася річ", () => {
    const stage = openHigh();
    stage.show(CORNER, EMPTY_RUNTIME);
    settleDown(stage);
    const refresh = vi.spyOn(stage.lamps, "refreshShadows");
    const spot = new Vector3(1, 2, 3);
    vi.spyOn(stage.cutaway, "update").mockImplementation(() => void stage.cutaway.shadeNews.splice(0, Infinity, spot));
    stage.render(0.05);
    expect(refresh.mock.calls).toEqual([[spot]]);
    stage.dispose();
  }, 120_000);

  it("колесо млина стоїть після шва й щокадру оновлює свої боки, а нерухомий світ лишається запамʼятаним", () => {
    const stage = openHigh();
    const wheel = MILL.nodes.find(({ id }) => id === "mill-wheel")!;
    stage.show({ ...CORNER, nodes: [...CORNER.nodes.filter(({ id }) => id !== wheel.id), wheel] }, EMPTY_RUNTIME);
    settleDown(stage);
    const inWorld: Object3D[] = [];
    stage.world.root.traverse((part) => inWorld.push(part));
    expect(stage.world.turning.children).toHaveLength(1);
    const [group] = stage.world.turning.children;
    const readTurn = () => group.children[0].rotation.x;
    expect(inWorld).not.toContain(group);
    const refresh = vi.spyOn(stage.lamps, "refreshTurning");
    const before = readTurn();
    expect(countForgetting(stage)).toBe(0);
    expect(readTurn()).toBeGreaterThan(before);
    expect(refresh).toHaveBeenCalledTimes(60);
    expect(refresh.mock.calls[0]).toEqual([group, 2.6]);
    stage.show({ ...CORNER, nodes: CORNER.nodes.filter(({ id }) => id !== wheel.id) }, EMPTY_RUNTIME);
    expect(stage.world.turning.children).toEqual([]);
    stage.dispose();
  }, 120_000);
});

describe("предмети в темряві", () => {
  const openGlow = () => {
    const stage = new WorldStage(document.createElement("canvas"), findGraphics("economy"));
    const { post, underlay } = stage as unknown as { post: { render: () => void }; underlay: Underlay };
    vi.spyOn(post, "render").mockImplementation(() => {});
    vi.spyOn(stage.waters.mirror, "update").mockImplementation(() => {});
    Object.assign(stage.renderer.info, { reset() {} });
    const findGlow = (isMaster: boolean, isInEyes: boolean) => {
      stage.isMaster = isMaster;
      stage.rig.watchFrom(isInEyes ? new Vector3(0, 1.7, 0) : null);
      stage.render(0.05);
      return stage.shared.uMasterGlow.value;
    };
    const layMap = (shownTo: "all" | "gm" | "none") => underlay.show({ ...MILL.settings, underlay: { center: [0, 0], size: [20_000, 20_000], y: 0, shownTo } });
    return { underlay, findGlow, layMap };
  };

  it("світяться майстрові тією ж мірою, що й підкладка, і лише згори", () => {
    const { underlay, findGlow, layMap } = openGlow();
    layMap("gm");
    expect(findGlow(true, false)).toBeGreaterThan(0);
    expect(findGlow(true, false)).toBe(underlay.uniforms.uPictureSpot.value.w);
    expect(findGlow(true, true)).toBe(0);
  });

  it("мапи немає, її вимкнено чи файлу немає — підсвітки немає", async () => {
    const { underlay, findGlow, layMap } = openGlow();
    expect(findGlow(true, false)).toBe(0);
    layMap("none");
    expect(findGlow(true, false)).toBe(0);
    layMap("all");
    expect(findGlow(true, false)).toBeGreaterThan(0);
    await underlay.load(null);
    expect(findGlow(true, false)).toBe(0);
  });

  it("гравець не бачить жодної зміни: ні з мапою, ні без неї, ні очима", () => {
    const { findGlow, layMap } = openGlow();
    for (const shownTo of ["none", "gm", "all"] as const) {
      layMap(shownTo);
      expect([findGlow(false, false), findGlow(false, true)]).toEqual([0, 0]);
    }
  });

  it("світяться картинки й меблі: ні стіни, ні земля, ні шибки від підсвітки не залежать", () => {
    const read = (kind: "solid" | "terrain") => {
      const shader = { vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader, uniforms: {} };
      createWorldMaterial(createSharedUniforms(), kind).onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, {} as never);
      return shader.fragmentShader;
    };
    expect(read("solid")).toContain(`if(vKind.x>=${SURFACE_LAYERS.length}) totalEmissiveRadiance+=paint.rgb*uMasterGlow; else totalEmissiveRadiance+=diffuseColor.rgb*(part.w*uMasterGlow*.6/sqrt(max(dot(diffuseColor.rgb,vec3(.333)),.001)));`);
    expect(read("solid").split("part.w")).toHaveLength(2);
    expect(read("terrain")).not.toContain("uMasterGlow");
    const { stage } = openStage();
    stage.show(CORNER, EMPTY_RUNTIME);
    const { cutaway, parts } = stage as unknown as { cutaway: { pieces: { node: { kind: string }; parts: { index: number }[] }[] }; parts: { texture: { image: { data: Float32Array } } } };
    const lit = cutaway.pieces.flatMap(({ node, parts: own }) => own.map(({ index }) => [node.kind === "prop", parts.texture.image.data[index * 4 + 3]]));
    expect(new Set(lit.map(String))).toEqual(new Set(["true,1", "false,0"]));
  });
});

describe("світ без запаленої лампи", () => {
  const DARK: WorldDocument = { ...CORNER, nodes: CORNER.nodes.filter(({ kind }) => kind === "terrain") };
  const LIT: WorldDocument = { ...DARK, nodes: [...DARK.nodes, { ...LAMP, style: "torch" } as WorldDocument["nodes"][number]] };

  it("відкривається без світел, а запалений смолоскип до готових шейдерів світить запасною плямою", async () => {
    vi.spyOn(GroundCache.prototype as unknown as { bake: () => void }, "bake").mockImplementation(() => {});
    const stage = new WorldStage(document.createElement("canvas"), findGraphics("high"));
    const { post } = stage as unknown as { post: { render: () => void; compile: () => Promise<void> } };
    vi.spyOn(post, "render").mockImplementation(() => {});
    vi.spyOn(post, "compile").mockResolvedValue(undefined);
    vi.spyOn(stage.waters.mirror, "update").mockImplementation(() => {});
    let target: unknown = null;
    const seen: boolean[] = [];
    const compile = vi.fn((_part: Object3D, _camera: unknown, _lights: unknown) => void seen.push(stage.lamps.root.visible));
    Object.assign(stage.renderer.info, { reset() {} });
    Object.assign(stage.renderer, { compile, getRenderTarget: () => target, setRenderTarget: (next: unknown) => { target = next; } });
    const listLooks = () => { const looks: unknown[] = []; stage.scene.traverse((part) => looks.push((part as Mesh).material)); return looks; };
    let finishPrograms = () => {};
    awaitPrograms.mockReturnValue(new Promise<void>((resolve) => { finishPrograms = resolve; }));

    stage.show(DARK, EMPTY_RUNTIME);
    expect(stage.lamps.root.visible).toBe(false);
    for (let frame = 0; frame < 300; frame += 1) stage.render(0.05);
    /// Темний світ збирає лише програми кеша землі, і жодної з лампами.
    expect(new Set(seen)).toEqual(new Set([false]));
    seen.length = 0;

    stage.show(LIT, EMPTY_RUNTIME);
    awaitPrograms.mockClear();
    const looks = listLooks();
    for (let frame = 0; frame < 20_000 && !awaitPrograms.mock.calls.length; frame += 1) {
      const before = compile.mock.calls.length;
      stage.render(0.001);
      expect(compile.mock.calls.length - before).toBeLessThan(3);
    }
    expect(new Set(seen)).toEqual(new Set([true]));
    expect(listLooks()).toEqual(looks);
    expect(target).toBeNull();
    stage.render(0.5);
    stage.render(0.5);
    expect(stage.lamps.root.visible).toBe(false);
    expect(stage.shared.uSpareCount.value).toBe(1);

    const warmed = compile.mock.calls.length;
    finishPrograms();
    await letOthersWork();
    expect(stage.lamps.root.visible).toBe(true);
    /// Світла перелічено ще до кадру, і без жодної нової програми.
    expect(compile).toHaveBeenCalledTimes(warmed + 1);
    const [part, , lights] = compile.mock.lastCall!;
    expect(part.children).toEqual([]);
    expect(lights).toBe(stage.scene);
    for (let frame = 0; frame < 40; frame += 1) stage.render(0.05);
    expect(stage.shared.uSpareCount.value).toBe(0);
    stage.dispose();
  }, 120_000);

  it("нове в сцені й нову картинку мапи перемикач ламп бачить, а повторний показ тієї самої картинки — ні", async () => {
    const stage = new WorldStage(document.createElement("canvas"), findGraphics("high"));
    const { post, underlay, lampSwitch } = stage as unknown as { post: { compile: () => Promise<void>; compilePart: () => Promise<void> }; underlay: { load: () => Promise<boolean> }; lampSwitch: { refresh: () => void } };
    vi.spyOn(post, "compile").mockResolvedValue(undefined);
    vi.spyOn(post, "compilePart").mockResolvedValue(undefined);
    const load = vi.spyOn(underlay, "load").mockResolvedValue(false);
    const refresh = vi.spyOn(lampSwitch, "refresh");
    await stage.settle();
    expect(refresh).toHaveBeenCalledTimes(1);
    await stage.settlePart([]);
    expect(refresh).toHaveBeenCalledTimes(2);
    await stage.showUnderlay();
    expect(refresh).toHaveBeenCalledTimes(2);
    load.mockResolvedValue(true);
    await stage.showUnderlay("map.webp");
    expect(refresh).toHaveBeenCalledTimes(3);
    stage.dispose();
  }, 120_000);

  it("набір із лампами малює лише останній settle перед першим кадром: ні складання наперед, ні гра на нього не чекають", async () => {
    const stage = new WorldStage(document.createElement("canvas"), findGraphics("high"));
    const { post } = stage as unknown as { post: { render: () => void; compile: () => Promise<void>; warm: () => Promise<void> } };
    vi.spyOn(post, "render").mockImplementation(() => {});
    vi.spyOn(post, "compile").mockResolvedValue(undefined);
    vi.spyOn(stage.waters.mirror, "update").mockImplementation(() => {});
    Object.assign(stage.renderer, { compile() {} });
    Object.assign(stage.renderer.info, { reset() {} });
    const isLit: boolean[] = [];
    vi.spyOn(post, "warm").mockImplementation(async () => { isLit.push(stage.lamps.root.visible); });
    await stage.prepare(() => true, { document: DARK, runtime: EMPTY_RUNTIME });
    expect(isLit).toEqual([]);
    await stage.settle();
    expect(isLit).toEqual([true]);
    expect(stage.lamps.root.visible).toBe(false);
    stage.render(0.05);
    await stage.settle();
    expect(isLit).toHaveLength(1);
    stage.dispose();
  }, 120_000);

  it("наперед малюємо й те, що поза кадром, а відсікання повертаємо лише тим, хто його мав", async () => {
    const stage = new WorldStage(document.createElement("canvas"), findGraphics("high"));
    const { post } = stage as unknown as { post: { render: () => void; warm: (scene: Object3D, camera: unknown) => Promise<void> } };
    stage.show(DARK, EMPTY_RUNTIME);
    const listCulled = () => { const culled: boolean[] = []; stage.scene.traverse((part) => { if ("geometry" in part) culled.push(part.frustumCulled); }); return culled; };
    const before = listCulled();
    let whileDrawn: boolean[] = [];
    vi.spyOn(post, "render").mockImplementation(() => { whileDrawn = listCulled(); });
    await post.warm(stage.scene, stage.rig.camera);
    expect(new Set(before)).toEqual(new Set([true, false]));
    expect(new Set(whileDrawn)).toEqual(new Set([false]));
    expect(listCulled()).toEqual(before);
    stage.dispose();
  }, 120_000);
});

it("листя й камінці малює на землі лише «Економний»", () => {
  const isStrewn = (["economy", "light", "high", "ultra"] as const).map((quality) => {
    const stage = new WorldStage(document.createElement("canvas"), findGraphics(quality));
    const { terrain } = (stage as unknown as { materials: { terrain: Material } }).materials;
    stage.dispose();
    return "STREWN" in terrain.defines!;
  });
  expect(isStrewn).toEqual([true, false, false, false]);
});
