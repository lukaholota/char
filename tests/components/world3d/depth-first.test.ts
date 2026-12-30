import { BufferGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, ShaderLib, type Material, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
import { describe, expect, it, vi } from "vitest";
import { DepthFirst } from "@/components/games/world3d/depth-first";
import { RockCut } from "@/components/games/world3d/rock-cut";
import type { GroundMap } from "@/components/games/world3d/ground-map";
import { findLayerIndex, type SurfaceLayer } from "@/components/games/world3d/surface-layers";
import { aimGround, createSharedUniforms, createWorldMaterial, type WorldKind, type WorldPass } from "@/components/games/world3d/world-material";

const shared = createSharedUniforms();
const compile = (material: MeshStandardMaterial) => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  material.onBeforeCompile(shader as WebGLProgramParametersWithUniforms, null as never);
  return shader;
};
const countCuts = (text: string) => text.split("discard;").length - 1;

function layOver(override: Material | null = null) {
  const [solid, terrain, other] = [createWorldMaterial(shared, "solid"), createWorldMaterial(shared, "terrain"), new MeshBasicMaterial()];
  const made = new Map<string, Material>();
  const depthFirst = new DepthFirst({ solid, terrain }, (kind, pass) => { const material = createWorldMaterial(shared, kind, pass); made.set(`${kind} ${pass}`, material); return material; });
  const scene = new Scene();
  scene.overrideMaterial = override;
  const listed = [solid, other, terrain].map((material) => ({ object: new Mesh(new BufferGeometry(), material), geometry: new BufferGeometry(), material: material as Material }));
  const prepared = vi.fn();
  listed.forEach(({ object }) => { object.onBeforeRender = prepared; });
  const laid: { geometry: BufferGeometry; material: Material; wasPainted: boolean; isPrepared: boolean }[] = [];
  const renderBufferDirect = (_camera: unknown, _scene: unknown, geometry: BufferGeometry, material: Material) => {
    laid.push({ geometry, material, wasPainted: ![solid, terrain].includes(listed.find((item) => item.geometry === geometry)!.material as MeshStandardMaterial), isPrepared: prepared.mock.calls.length === laid.length + 1 });
  };
  /// Кожен рівень вкладеного малювання має свій список; чужий читати не можна.
  const renderLists = { get: (asked: Scene, level: number) => ({ opaque: asked === scene && level === 0 ? listed : [] }) };
  const { mesh } = depthFirst;
  const drawFrame = () => mesh.onBeforeRender({ renderBufferDirect, renderLists } as unknown as WebGLRenderer, scene, new PerspectiveCamera(), mesh.geometry, solid, null as never);
  drawFrame();
  const drawAgain = () => { listed.forEach((item, at) => { item.material = [solid, other, terrain][at]; }); drawFrame(); };
  return { listed, laid, solid, terrain, other, made, depthFirst, drawAgain };
}

describe("глибина наперед", () => {
  it("спершу кладе глибину речей і землі, а тоді фарбує їх без вирізів", () => {
    const { listed, laid, other, made } = layOver();
    expect(laid).toEqual([[0, "solid depth"], [2, "terrain depth"]].map(([at, look]) => ({ geometry: listed[at as number].geometry, material: made.get(look as string), wasPainted: false, isPrepared: true })));
    expect(listed.map(({ material }) => material)).toEqual([made.get("solid seen"), other, made.get("terrain seen")]);
  });

  it("земля з двох частин: глибина спільна, у кожної свій діапазон і свій колір", () => {
    const [terrain, near, far] = [createWorldMaterial(shared, "terrain"), new MeshBasicMaterial(), new MeshBasicMaterial()];
    const depthFirst = new DepthFirst({ solid: createWorldMaterial(shared, "solid"), terrain }, (kind, pass) => createWorldMaterial(shared, kind, pass));
    depthFirst.pair(terrain, near, far);
    const [object, geometry] = [new Mesh(new BufferGeometry(), [terrain, near]), new BufferGeometry()];
    const groups = [{ start: 6, count: 3, materialIndex: 0 }, { start: 0, count: 6, materialIndex: 1 }];
    const listed = groups.map((group) => ({ object, geometry, group, material: [terrain, near][group.materialIndex] as Material }));
    const laid: unknown[][] = [];
    const renderer = { renderBufferDirect: (...[, , , material, , group]: unknown[]) => laid.push([material, group]), renderLists: { get: () => ({ opaque: listed }) } };
    const { mesh } = depthFirst;
    mesh.onBeforeRender(renderer as unknown as WebGLRenderer, new Scene(), new PerspectiveCamera(), mesh.geometry, terrain, null as never);
    const [depth, seen] = depthFirst.looks.map((look) => look(object) as Material[]);
    expect(laid).toEqual([[depth[0], groups[0]], [depth[0], groups[1]]]);
    expect(depth[1]).toBe(depth[0]);
    expect(listed.map(({ material }) => material)).toEqual(seen);
    expect(seen[1]).toBe(far);
  });

  it("не чіпає кадру, де всіх одягли в один матеріал", () => {
    const { listed, laid, solid, terrain, other } = layOver(new MeshBasicMaterial());
    expect(laid).toEqual([]);
    expect(listed.map(({ material }) => material)).toEqual([solid, other, terrain]);
  });

  it("земля бере карту ґрунту основного матеріалу, хоч коли її навели", () => {
    const { terrain, made } = layOver();
    expect(made.get("terrain seen")!.userData).toBe(terrain.userData);
  });

  it("біом землі — стала шейдера, спільна для проходів; перезбирає його лише зміна біому", () => {
    const { terrain, made, drawAgain } = layOver();
    const seen = made.get("terrain seen")!;
    const aim = (layer: SurfaceLayer) => {
      const before = terrain.version;
      aimGround(terrain, { texture: null, beyond: findLayerIndex(layer), beyondTone: [1, 1, 1], minX: 0, minZ: 0, step: 1, columns: 1, rows: 1 } as unknown as GroundMap);
      drawAgain();
      expect(seen.defines).toBe(terrain.defines);
      expect(seen.version).toBeGreaterThanOrEqual(terrain.version);
      return { isBarren: terrain.defines!.IS_BARREN, isRebuilt: terrain.version > before };
    };
    const [barren, green] = ["true", "false"];
    expect(aim("salt")).toEqual({ isBarren: barren, isRebuilt: false });
    expect(aim("grass")).toEqual({ isBarren: green, isRebuilt: true });
    const { version } = seen;
    for (const layer of ["meadow", "moss", "autumn"] as const) expect(aim(layer)).toEqual({ isBarren: green, isRebuilt: false });
    expect(seen.version).toBe(version);
    expect(aim("rock")).toEqual({ isBarren: barren, isRebuilt: true });
    expect(seen.version).toBeGreaterThan(version);
  });

  it("у землі немає циклів шарів, а лампа, що не дістає, не коштує вибірки тіні", () => {
    const { fragmentShader } = compile(createWorldMaterial(shared, "terrain"));
    expect(fragmentShader).not.toMatch(/(weights|kinds)\[[ij]\]/);
    expect(fragmentShader).toMatch(/getPointLightInfo\(.*\); if \( directLight\.visible \) \{[^]*?getPointShadow\([^]*?RE_Direct\( directLight.*\); \}/);
  });

  it.each(["solid", "terrain"] as const)("%s: глибина й колір рахують вершину однаково, разом зі зрізом скелі", (kind: WorldKind) => {
    const cut = (pass: WorldPass) => { const material = createWorldMaterial(shared, kind, pass); const rock = new RockCut(); if (kind === "terrain") rock.trim(material); else rock.hideLining(material); return compile(material); };
    const [whole, depth, seen] = (["whole", "depth", "seen"] as const).map(cut);
    expect(depth.vertexShader).toBe(whole.vertexShader);
    expect(seen.vertexShader).toBe(whole.vertexShader);
    expect(whole.vertexShader).toContain("uRock");
    expect(depth.vertexShader).toContain("invariant gl_Position;");
    expect(depth.fragmentShader).toMatch(/gl_FragColor=vec4\(0\.[^;]*\); return;/);
  });

  it("малюється найпершою, хоч де дивиться камера", () => {
    const { mesh } = layOver().depthFirst;
    expect(mesh.renderOrder).toBeLessThan(-1);
    expect(mesh.frustumCulled).toBe(false);
  });

  it("звільняє всі свої матеріали", () => {
    const { depthFirst, made } = layOver();
    const gone = new Set<Material>();
    for (const material of made.values()) material.addEventListener("dispose", () => gone.add(material));
    depthFirst.dispose();
    expect(gone.size).toBe(4);
  });

  it("вирізає в глибині все, що вирізав суцільний матеріал, і нічого — у кольорі", () => {
    const [whole, depth, seen] = (["whole", "depth", "seen"] as const).map((pass) => compile(createWorldMaterial(shared, "solid", pass)));
    expect(countCuts(whole.fragmentShader)).toBeGreaterThan(0);
    expect(countCuts(depth.fragmentShader)).toBe(countCuts(whole.fragmentShader));
    expect(countCuts(seen.fragmentShader)).toBe(0);
    for (const { vertexShader } of [depth, seen]) expect(vertexShader).toContain("invariant gl_Position;");
    expect(depth.vertexShader).toBe(seen.vertexShader);
  });
});
