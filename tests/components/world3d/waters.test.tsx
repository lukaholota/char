import { Group, InstancedBufferGeometry, Mesh, MeshStandardMaterial, PointLight, Scene, Vector3, type BufferGeometry, type Material, type ShaderMaterial, type Texture, type Vector4, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { buildGroundMap, type GroundMap } from "@/components/games/world3d/ground-map";
import { Waters } from "@/components/games/world3d/water";
import { PartStates } from "@/components/games/world3d/part-states";
import { WaterMirror } from "@/components/games/world3d/water-mirror";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import type { WaterNode, WaterStyle, WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace, SWIM_DEPTH_MM } from "@/rules/world3d/space";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const pour = (style: WaterStyle, at: WaterNode["at"], size: WaterNode["size"]): WaterNode => ({ id: `${style}-${at.join()}`, kind: "water", style, at, yaw: 0, size });
const WATERS = [
  pour("river", [0, 3000, -8000], [6000, 1000, 12000]),
  pour("fall", [0, 0, -2000], [6000, 3000, 600]),
  pour("river", [0, 0, 6000], [6000, 1000, 16000]),
  pour("still", [-10000, 0, 6000], [6000, 1000, 6000]),
  pour("marsh", [10000, 0, 6000], [6000, 1000, 6000]),
  pour("lava", [10000, 0, -6000], [6000, 1000, 6000]),
];
const layGround = () => {
  const nodes: WorldNode[] = buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => -1000, findPaint: () => "grass" });
  const ground = readGround(nodes);
  ground.map = buildGroundMap(ground, nodes);
  return ground;
};
const pourAll = () => {
  const waters = new Waters(createSharedUniforms());
  waters.show(WATERS, layGround());
  return waters;
};
const collectMeshes = (waters: Waters) => waters.root.children as Mesh<BufferGeometry, Material>[];
const readPace = (waters: Waters) => collectMeshes(waters).map(({ material }) => (material as ShaderMaterial).uniforms?.uPace?.value).filter((pace) => pace !== undefined);
const answerMotion = (isReduced: boolean) => vi.stubGlobal("matchMedia", () => ({ matches: isReduced }));

afterEach(() => vi.unstubAllGlobals());

describe("вода", () => {
  it("малює кожен вид води без зіпсованих чисел", () => {
    const meshes = collectMeshes(pourAll());
    expect(meshes.length).toBeGreaterThanOrEqual(WATERS.length);
    for (const { geometry } of meshes)
      for (const attribute of Object.values(geometry.attributes)) expect([...attribute.array].every(Number.isFinite)).toBe(true);
  });

  it("кола йдуть від перших чотирьох плавців і зникають, щойно ніхто не пливе", () => {
    const waters = pourAll();
    const { uSwimmers } = collectMeshes(waters).map(({ material }) => (material as ShaderMaterial).uniforms).find((uniforms) => uniforms?.uSwimmers)!;
    const swim = (x: number, lift: number) => ({ spot: new Vector3(x, -1, 2), waterTop: 0.5, lift });
    const places = [...uSwimmers.value];
    waters.follow([swim(1, 0.3), ...[2, 3, 4, 5].map((x) => swim(x, 1.3))]);
    expect(uSwimmers.value.map((place: Vector4) => place.toArray())).toEqual([[1, 0.5, 2, 0.5], [2, 0.5, 2, 1], [3, 0.5, 2, 1], [4, 0.5, 2, 1]]);
    waters.follow([]);
    expect(uSwimmers.value.map(({ w }: Vector4) => w)).toEqual([0, 0, 0, 0]);
    expect(uSwimmers.value.every((place: Vector4, at: number) => place === places[at])).toBe(true);
  });

  it("стояча вода темніє саме там, де починається плавання", () => {
    const still = collectMeshes(pourAll()).map(({ material }) => material).find((material) => material instanceof MeshStandardMaterial)!;
    const shader = { uniforms: {}, vertexShader: "", fragmentShader: "#include <map_fragment>" };
    still.onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, null as never);
    const [, from, to] = shader.fragmentShader.match(/sink=smoothstep\(([\d.]+),([\d.]+),vStream\.z/)!.map(Number);
    expect((from + to) / 2).toBeCloseTo(SWIM_DEPTH_MM / 1000);
    expect(to - from).toBeLessThanOrEqual(0.5);
  });

  it("звільняє всю геометрію, матеріали й текстуру хвиль", () => {
    const waters = pourAll();
    const meshes = collectMeshes(waters).slice();
    const freed = new Set<unknown>();
    const owned = new Set<BufferGeometry | Material | Texture>(meshes.flatMap(({ geometry, material }) => [geometry, material]));
    const waves = meshes.map(({ material }) => (material as ShaderMaterial).uniforms?.uWater?.value as Texture | undefined).find(Boolean);
    expect(waves).toBeDefined();
    owned.add(waves!);
    owned.forEach((item) => (item as Texture).addEventListener("dispose", () => freed.add(item)));
    waters.dispose();
    expect(freed.size).toBe(owned.size);
    expect(waters.root.children).toHaveLength(0);
  });

  it("під час перебудови лишає матеріали, а геометрію міняє", () => {
    const waters = pourAll();
    const before = collectMeshes(waters).slice();
    let freed = 0;
    before.forEach(({ geometry }) => geometry.addEventListener("dispose", () => { freed += 1; }));
    waters.show(WATERS, layGround());
    expect(freed).toBe(before.length);
    expect(new Set(collectMeshes(waters).map(({ material }) => material))).toEqual(new Set(before.map(({ material }) => material)));
  });

  it("«менше руху» сповільнює всю воду одразу", () => {
    answerMotion(false);
    const waters = pourAll();
    expect(waters.isCalm).toBe(false);
    expect(new Set(readPace(waters))).toEqual(new Set([1]));
    answerMotion(true);
    const calm = pourAll();
    expect(calm.isCalm).toBe(true);
    const paces = readPace(calm);
    expect(paces.length).toBeGreaterThan(1);
    expect(Math.max(...paces)).toBeLessThan(0.2);
  });

  it("бризки всіх водоспадів — одна партія", () => {
    const spray = collectMeshes(pourAll()).filter(({ geometry }) => geometry instanceof InstancedBufferGeometry && geometry.hasAttribute("toss"));
    expect(spray).toHaveLength(1);
  });
});

describe("дзеркало печерного плеса", () => {
  const POOL = pour("still", [0, 0, 0], [6000, 1000, 6000]);
  const enterCave = (openness = 0) => {
    const [mirror, scene, world, hero, parts] = [new WaterMirror(), new Scene(), new Group(), new Group(), new PartStates()];
    scene.add(world, hero, new PointLight());
    parts.set(3, 0, 1.2, 1);
    const uParts = { value: parts.texture as Texture | null };
    const shots: { isHeroSeen: boolean; isWorldSeen: boolean; roof: number }[] = [];
    let target: unknown = null;
    const renderer = {
      shadowMap: { autoUpdate: true }, getRenderTarget: () => target, setRenderTarget: (next: unknown) => { target = next; },
      render: () => shots.push({ isHeroSeen: hero.visible, isWorldSeen: world.visible, roof: (uParts.value!.image as { data: Float32Array }).data[12] }),
    } as unknown as WebGLRenderer;
    const show = () => mirror.show([POOL], buildWorldSpace([]), () => openness);
    const live = (seconds: number, focus = new Vector3()) => { for (let passed = 0; passed < seconds; passed += 0.05) mirror.update({ renderer, scene, shown: [world], parts: uParts, focus, seconds: 0.05 }); };
    show();
    return { mirror, shots, show, live, uParts, parts, hero, readTarget: () => target };
  };

  it("знімає залу один раз: без героїв і з цілою стелею", () => {
    const { mirror, shots, live, uParts, parts, hero, readTarget } = enterCave();
    live(3);
    expect(shots).toHaveLength(5);
    expect(shots.every(({ isHeroSeen, isWorldSeen, roof }) => !isHeroSeen && isWorldSeen && roof === 1)).toBe(true);
    expect([hero.visible, uParts.value, readTarget(), mirror.uniforms.uMirrorShare.value]).toEqual([true, parts.texture, null, 1]);
  });

  it("знімає знову після зміни світла й коли до води вперше підійшли", () => {
    const { shots, show, live } = enterCave();
    live(3, new Vector3(60, 0, 0));
    expect(shots).toHaveLength(5);
    live(3);
    expect(shots).toHaveLength(10);
    show();
    live(3);
    expect(shots).toHaveLength(15);
  });

  it("не працює просто неба й звільняє текстуру", () => {
    const outside = enterCave(1);
    outside.live(3);
    expect(outside.shots).toHaveLength(0);
    const { mirror, live } = enterCave();
    live(3);
    const freed = vi.fn();
    mirror.uniforms.uMirror.value!.addEventListener("dispose", freed);
    (mirror as unknown as { target: { addEventListener: (type: string, run: () => void) => void } }).target.addEventListener("dispose", freed);
    mirror.dispose();
    expect(freed).toHaveBeenCalled();
    expect(mirror.uniforms.uMirror.value).toBeNull();
  });
});

describe("берег стоячої води", () => {
  const LEVEL = -150;
  /// Овальне дно 14×10 м посеред рівної землі: прямокутник води ширший за саму воду.
  const isBed = (x: number, z: number) => Math.hypot(x / 7000, z / 5000) < 1;
  const soak = (water: WaterNode, findHeight = (x: number, z: number) => (isBed(x, z) ? -1700 : 0)) => {
    const nodes: WorldNode[] = [...buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight, findPaint: () => "grass" }), water];
    const map = buildGroundMap(readGround(nodes), nodes);
    if (!map) throw new Error("немає мапи землі");
    return map;
  };
  const readOver = ({ texture, minX, minZ, step, columns, rows }: GroundMap, x: number, z: number, height = 0) => {
    const pixels = texture.image.data as Uint8Array;
    const at = (columns * rows * 2 + Math.floor((z - minZ) / step) * columns + Math.floor((x - minX) / step)) * 4;
    return pixels[at + 3] ? height - ((pixels[at] * 256 + pixels[at + 1]) / 100 - 327.68) : Infinity;
  };
  const pond = soak(pour("still", [0, LEVEL, 0], [14000, 1500, 10000]));

  it("мокне смуга біля води, а кут прямокутника води сухий", () => {
    const [middle, bank, corner] = [[0.1, 0.1], [7.1, 0.1], [6.8, 4.8]] as const;
    expect(pond.readTraits(...middle).damp).toBeGreaterThan(0.9);
    for (const [x, z] of [bank, [-7.1, 0.1], [0.1, 5.1], [0.1, -5.1]]) expect(pond.readTraits(x, z).damp).toBeGreaterThan(0.5);
    expect(pond.readTraits(...corner).damp).toBeLessThan(pond.readTraits(...bank).damp - 0.3);
    expect(readOver(pond, ...bank)).toBeCloseTo(0.15);
    expect(readOver(pond, ...corner)).toBeGreaterThan(0.25);
  });

  it("рівний берег сохне поступово: там, де позначка кінчається, земля вже суха", () => {
    const away = Array.from({ length: 12 }, (_, index) => readOver(pond, 7.1 + index * 0.5, 0.1));
    const edge = away.indexOf(Infinity);
    expect(edge).toBeGreaterThan(3);
    expect(away[edge - 1]).toBeGreaterThan(0.3);
    away.slice(1, edge).forEach((over, index) => expect(over - away[index]).toBeLessThan(0.13));
  });

  it("крутий берег лишається мокрим за висотою, як і був", () => {
    const steep = soak(pour("still", [0, 0, 0], [10000, 1500, 7000]), (x) => (Math.abs(x) - 3000) * 0.6);
    expect(readOver(steep, 4.25, 0.25, 0.75)).toBeCloseTo(0.75);
  });

  it("річка мочить увесь свій прямокутник, а вода на підлозі — довкола себе, як раніше", () => {
    const river = soak(pour("river", [0, LEVEL, 0], [14000, 1500, 10000]));
    expect(river.readTraits(6.8, 4.8).damp).toBeGreaterThan(0.6);
    expect(readOver(river, 6.8, 4.8)).toBeCloseTo(0.15);
    const basin = soak(pour("still", [0, 0, 0], [2000, 500, 2000]), () => 0);
    expect(basin.readTraits(0.1, 0.1).damp).toBeGreaterThan(0.9);
    expect(basin.readTraits(1.6, 0.1).damp).toBeGreaterThan(0.5);
  });

  it("озеро на весь світ не мочить протилежного краю", () => {
    const wide = soak(pour("still", [0, LEVEL, 0], [40000, 1500, 40000]), (x) => (x > 14000 ? -1700 : 0));
    expect(wide.readTraits(15.9, 0.1).damp).toBeGreaterThan(0.9);
    expect(wide.readTraits(-15.9, 0.1).damp).toBe(0);
  });
});
