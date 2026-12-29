// @vitest-environment jsdom
import { Group, InstancedBufferGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PointLight, Scene, Vector3, type BufferGeometry, type Material, type ShaderMaterial, type Texture, type Vector4, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { buildGroundMap, type GroundMap } from "@/components/games/world3d/ground-map";
import { Waters } from "@/components/games/world3d/water";
import { SceneDepth } from "@/components/games/world3d/effects/scene-depth";
import { PartStates } from "@/components/games/world3d/part-states";
import { buildJets, planFall } from "@/components/games/world3d/water-fall";
import { buildShadowMap } from "@/components/games/world3d/shadow-map";
import { WaterMirror } from "@/components/games/world3d/water-mirror";
import { buildSpray, SPRAY_VERTEX } from "@/components/games/world3d/water-spray";
import { furnishShore, LOW_STONE, readBank } from "@/components/games/world3d/water-stones";
import { buildWakes } from "@/components/games/world3d/water-wakes";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import type { WaterNode, WaterStyle, WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace, SWIM_DEPTH_MM } from "@/rules/world3d/space";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { prepareEditorBench } from "../world-editor-bench";

const pour = (style: WaterStyle, at: WaterNode["at"], size: WaterNode["size"]): WaterNode => ({ id: `${style}-${at.join()}`, kind: "water", style, at, yaw: 0, size });
const WATERS = [
  pour("river", [0, 3000, -8000], [6000, 1000, 12000]),
  pour("fall", [0, 0, -2000], [6000, 3000, 600]),
  pour("river", [0, 0, 6000], [6000, 1000, 16000]),
  pour("still", [-10000, 0, 6000], [6000, 1000, 6000]),
  pour("marsh", [10000, 0, 6000], [6000, 1000, 6000]),
  pour("lava", [10000, 0, -6000], [6000, 1000, 6000]),
];
const layLand = (pit?: [number, number]) => buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x, z) => (x === pit?.[0] && z === pit[1] ? -1400 : -1000), findPaint: () => "grass" });
const layGround = (pit?: [number, number]) => {
  const nodes: WorldNode[] = layLand(pit);
  const ground = readGround(nodes);
  ground.map = buildGroundMap(ground, nodes);
  return ground;
};
const [FAR, NEAR]: [number, number][] = [[-14000, -14000], [-4000, 6000]];
/// Матеріал світу вода лише позичає: каміння малюється ним, а звільняє його сцена.
const SOLID = new MeshBasicMaterial();
const pourAll = () => {
  const waters = new Waters(createSharedUniforms(), { solid: SOLID });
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
    const [, from, to] = shader.fragmentShader.match(/sink=smoothstep\(([\d.]+),([\d.]+),vLane\.z/)!.map(Number);
    expect((from + to) / 2).toBeCloseTo(SWIM_DEPTH_MM / 1000);
    expect(to - from).toBeLessThanOrEqual(1.11);
  });

  it("ставок просто неба не має білої крайки: її дає лише печера", () => {
    const still = collectMeshes(pourAll()).map(({ material }) => material).find((material) => material instanceof MeshStandardMaterial)!;
    const shader = { uniforms: {}, vertexShader: "", fragmentShader: "#include <map_fragment>" };
    still.onBeforeCompile(shader as unknown as WebGLProgramParametersWithUniforms, null as never);
    expect(shader.fragmentShader).toMatch(/float lap=[^;]*\*cave[^;]*;/);
    expect(shader.fragmentShader).toContain("float brim=cave*");
  });

  it("над сходинкою дна темнота набігає метра півтора, а її середина лишається над сходинкою", () => {
    const waters = new Waters(createSharedUniforms(), { solid: SOLID });
    waters.show([pour("still", [0, -150, 0], [14000, 1500, 10000])], readGround(buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findPaint: () => "grass", findHeight: (x) => (x < 0 ? -650 : -2250) })));
    const { position, lane } = collectMeshes(waters).find(({ geometry }) => geometry.hasAttribute("bank"))!.geometry.attributes;
    const nearest = Math.min(...Array.from({ length: position.count }, (_, at) => Math.abs(position.getZ(at))));
    const row = Array.from({ length: position.count }, (_, at) => ({ x: position.getX(at), z: position.getZ(at), depth: lane.getZ(at) })).filter(({ z }) => Math.abs(z) === nearest).sort((left, right) => left.x - right.x);
    const findCrossing = (depth: number) => {
      const at = row.findIndex((spot) => spot.depth >= depth);
      const [before, after] = [row[at - 1], row[at]];
      return before.x + ((depth - before.depth) / (after.depth - before.depth)) * (after.x - before.x);
    };
    expect(findCrossing(1.85) - findCrossing(0.75)).toBeGreaterThan(1.5);
    expect(findCrossing(1.85) - findCrossing(0.75)).toBeLessThan(2.2);
    expect(Math.abs(findCrossing(SWIM_DEPTH_MM / 1000) + 0.5)).toBeLessThan(0.3);
  });

  it("звільняє всю геометрію, матеріали й текстуру хвиль", () => {
    const waters = pourAll();
    const meshes = collectMeshes(waters).slice();
    const freed = new Set<unknown>();
    const owned = new Set<BufferGeometry | Material | Texture>(meshes.flatMap(({ geometry, material }) => [geometry, material]));
    const waves = meshes.map(({ material }) => (material as ShaderMaterial).uniforms?.uWater?.value as Texture | undefined).find(Boolean);
    expect(waves).toBeDefined();
    owned.add(waves!);
    owned.delete(SOLID);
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
    waters.show(WATERS, layGround(NEAR));
    waters.finish();
    expect(freed).toBe(before.length);
    expect(new Set(collectMeshes(waters).map(({ material }) => material))).toEqual(new Set(before.map(({ material }) => material)));
  });

  it("той самий світ удруге не перебудовує", () => {
    const [waters, ground] = [new Waters(createSharedUniforms(), { solid: SOLID }), layGround()];
    waters.show(WATERS, ground);
    const before = collectMeshes(waters).slice();
    waters.show([...WATERS], ground);
    expect(collectMeshes(waters)).toEqual(before);
    waters.show(WATERS.slice(1), ground);
    waters.finish();
    expect(collectMeshes(waters)[0]).not.toBe(before[0]);
  });

  it("каміння й колоди всієї карти — одна сітка в матеріалі світу", () => {
    expect(collectMeshes(pourAll()).filter(({ material }) => material === SOLID)).toHaveLength(1);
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

  it("струмені, плівка й піна біля каменів усієї карти — одна сітка", () => {
    expect(collectMeshes(pourAll()).filter(({ geometry }) => geometry.hasAttribute("sheet"))).toHaveLength(1);
  });

  it.each([["бризки", "toss"], ["серпанок болота", "seed"]])("%s малюються до хмар заклинань: густа хмара перед ними їх ховає", (_, part) => {
    const veil = collectMeshes(pourAll()).find(({ geometry }) => geometry.hasAttribute(part))!;
    const surfaces = collectMeshes(pourAll()).filter((mesh) => (mesh.material as ShaderMaterial).transparent && !(mesh.geometry instanceof InstancedBufferGeometry));
    expect(veil.renderOrder).toBeLessThan(new SceneDepth().layer.cover.renderOrder);
    expect(veil.renderOrder).toBeGreaterThan(Math.max(...surfaces.map(({ renderOrder }) => renderOrder)));
  });

  it("бризки всіх водоспадів — одна партія", () => {
    const spray = collectMeshes(pourAll()).filter(({ geometry }) => geometry instanceof InstancedBufferGeometry && geometry.hasAttribute("toss"));
    expect(spray).toHaveLength(1);
  });
});

/// Урвище 5 м: згори й знизу русло, на боках ущелини земля вища за воду.
const FALL = pour("fall", [0, 0, 0], [7000, 5000, 500]);
const layCliff = () => readGround(buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findPaint: () => "grass", findHeight: (x, z) => {
  const isBed = Math.abs(x) < 5000;
  if (z < 0) return isBed ? 3600 : 5400;
  return isBed ? -1600 + Math.max(0, 1 - z / 2000) * 5200 : 400;
} }));

describe("водоспад", () => {
  it("розпадається на 2–5 струменів, між якими лишається сухий камінь", () => {
    const { jets, stones } = planFall(FALL, layCliff());
    expect(jets.length).toBeGreaterThanOrEqual(2);
    expect(jets.length).toBeLessThanOrEqual(5);
    const wet = jets.reduce((sum, { path }) => sum + path[4].wide, 0);
    expect(wet).toBeLessThan(FALL.size[0] / 1000 * 0.75);
    const sorted = [...jets].sort((left, right) => left.path[0].x - right.path[0].x);
    sorted.slice(1).forEach(({ path }, index) => expect(path[4].x - path[4].wide / 2).toBeGreaterThan(sorted[index].path[4].x + sorted[index].path[4].wide / 2));
    expect(stones.length).toBeGreaterThan(jets.length);
  });

  it("головний струмінь несе половину ширини, решта помітно тонші", () => {
    for (const id of ["a", "b", "c", "d"]) {
      const [main, ...rest] = planFall({ ...FALL, id }, layCliff()).jets.map(({ path }) => path[0].wide).sort((left, right) => right - left);
      expect(main / 7).toBeGreaterThan(0.4);
      expect(main / 7).toBeLessThan(0.6);
      rest.forEach((wide) => expect(wide).toBeLessThan(main / 3));
    }
  });

  it("між струменями вода стікає самою скелею, а не висить перед нею", () => {
    const ground = layCliff();
    for (const column of planFall(FALL, ground).film)
      for (const [x, y, z] of column.slice(1, -1)) {
        expect(y).toBeGreaterThan(ground.findHeight(x, z)!);
        expect(ground.findHeight(x, z - 0.5)!).toBeGreaterThan(y - 0.9);
      }
  });

  it("кожен струмінь тече лише вниз, поза скелею, і падає в плесо під порогом", () => {
    const ground = layCliff();
    for (const { path, foot } of planFall(FALL, ground).jets) {
      path.slice(1).forEach((step, index) => expect(step.y).toBeLessThanOrEqual(path[index].y));
      path.slice(3).forEach(({ x, y, z }) => expect(y).toBeGreaterThan(ground.findHeight(x, z)! - 0.05));
      expect(foot.y).toBe(0);
      expect(foot.z).toBeLessThan(4);
    }
  });

  it("однаковий щоразу, а інший водоспад має інші струмені", () => {
    const read = (id: string) => planFall({ ...FALL, id }, layCliff()).jets.map(({ foot }) => foot.x);
    expect(read("a")).toEqual(read("a"));
    expect(read("a")).not.toEqual(read("b"));
  });

  it("річка над порогом нахиляється й закінчується, а не висить над урвищем", () => {
    const waters = new Waters(createSharedUniforms(), { solid: SOLID });
    waters.show([pour("river", [0, 5000, -5000], [7000, 1500, 16000]), FALL], layCliff());
    const surface = collectMeshes(waters).find(({ geometry }) => geometry.hasAttribute("bank"))!;
    const { position, stream } = surface.geometry.attributes;
    const drawn = [...new Set(surface.geometry.index!.array)].filter((at) => stream.getZ(at) > 0).map((at) => ({ y: position.getY(at), z: position.getZ(at) + surface.position.z }));
    expect(Math.max(...drawn.map(({ z }) => z))).toBeLessThan(-1);
    expect(Math.min(...drawn.map(({ y }) => y))).toBeLessThan(-0.15);
    drawn.filter(({ z }) => z < -3).forEach(({ y }) => expect(y).toBeCloseTo(0));
  });

  it("перед порогом смуги течії сходяться до струменів, а далі йдуть прямо", () => {
    const waters = new Waters(createSharedUniforms(), { solid: SOLID });
    waters.show([pour("river", [0, 5000, -5000], [7000, 1500, 16000]), FALL], layCliff());
    const { position, lane } = collectMeshes(waters).find(({ geometry }) => geometry.hasAttribute("bank"))!.geometry.attributes;
    const strays = Array.from({ length: position.count }, (_, at) => ({ z: position.getZ(at) - 5, by: Math.abs(lane.getX(at) - position.getX(at)) }));
    expect(Math.max(...strays.filter(({ z }) => z < -8).map(({ by }) => by))).toBeCloseTo(0);
    expect(Math.max(...strays.filter(({ z }) => z > -3 && z < -1.5).map(({ by }) => by))).toBeGreaterThan(0.5);
  });

  it("піна в плесі густа під струменями, а далі 6 м від них лежить лише за камінням", () => {
    const waters = new Waters(createSharedUniforms(), { solid: SOLID });
    const [river, ground] = [pour("river", [0, 0, 8000], [7000, 1000, 24000]), layCliff()];
    waters.show([river, FALL], ground);
    const surface = collectMeshes(waters).find(({ geometry }) => geometry.hasAttribute("bank"))!;
    const { position, stream } = surface.geometry.attributes;
    const churned = Array.from({ length: position.count }, (_, at) => ({ x: position.getX(at) + surface.position.x, z: position.getZ(at) + surface.position.z, churn: stream.getW(at) })).filter(({ churn }) => churn > 0.03);
    const stones = furnishShore(river, ground, [FALL]).obstacles;
    const isBehindStone = (spot: { x: number; z: number }) => stones.some(({ x, z, reach }) => reach >= 0.2 && Math.abs(spot.x - x) < 2.6 * reach + 0.5 && spot.z > z - reach - 0.6 && spot.z < z + 3.2 * reach + 0.8);
    expect(Math.max(...churned.map(({ churn }) => churn))).toBeGreaterThan(0.7);
    const boilEnd = Math.max(...planFall(FALL, ground).jets.map(({ foot }) => foot.z)) + 6;
    expect(churned.filter((spot) => spot.z > boilEnd && !isBehindStone(spot))).toEqual([]);
  });

  it("серпанок росте з місця, де струмінь торкається води, і вітер не зносить його далі ніж на пів метра", () => {
    const plan = planFall(FALL, layCliff());
    const { origin, toss } = buildSpray([plan], [], [])!.attributes;
    const mist = Array.from({ length: origin.count }, (_, at) => at).filter((at) => toss.getW(at) === 0);
    expect(mist.length).toBeGreaterThan(10);
    for (const at of mist) expect(Math.min(...plan.jets.map(({ foot }) => Math.abs(origin.getX(at) - foot.x) - foot.wide * 0.65))).toBeLessThan(0.01);
    const [strongest, share] = [0.725, Number(SPRAY_VERTEX.match(/uWind\*t\*\(isMist\?([\d.]+)/)![1])];
    expect(Math.max(...mist.map((at) => strongest * share * origin.getW(at)))).toBeLessThan(0.5);
  });

  it("не ламається там, де землі немає або поріг нижчий за метр", () => {
    for (const plan of [planFall(FALL, readGround([])), planFall({ ...FALL, size: [600, 500, 300] }, layCliff())])
      for (const { array } of Object.values(buildJets(plan).attributes)) expect([...array].every(Number.isFinite)).toBe(true);
  });
});

describe("каміння у воді", () => {
  const RIVER = pour("river", [0, -300, 0], [12000, 1500, 30000]);
  const layBed = (change = 0) => readGround(buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findPaint: () => "grass", findHeight: (x, z) => {
    const depth = Math.max(0, 1 - Math.abs(x) / 5000) * 3200;
    return -Math.min(2000, depth) + (z > 9000 ? change : 0);
  } }));

  it("де йдуть пішки, не вище за 0,3 м над дном: правила перешкоди там не знають", () => {
    const [ground, level] = [layBed(), RIVER.at[1] / 1000];
    const { stones } = furnishShore(RIVER, ground);
    expect(stones.length).toBeGreaterThan(20);
    const tall = stones.filter(({ at, size }) => {
      const bank = readBank(ground, level, at[0], at[2])!;
      return bank.depth < SWIM_DEPTH_MM / 1000 - 0.1 && bank.steep < 1.1 && at[1] + size[1] / 2 > level - bank.depth + LOW_STONE + 0.01;
    });
    expect(tall).toEqual([]);
  });

  it("серед каменів є великі, середні й дрібні, і дрібних найбільше", () => {
    const wides = furnishShore(RIVER, layBed()).stones.map(({ size }) => Math.max(size[0], size[2]));
    const [large, small] = [wides.filter((wide) => wide > 1.8).length, wides.filter((wide) => wide < 0.7).length];
    expect(large).toBeGreaterThan(0);
    expect(wides.length - large - small).toBeGreaterThan(large);
    expect(small).toBeGreaterThan(large * 2);
  });

  it("третину каменів вода обтікає без піни, а решта піниться кожен по-своєму", () => {
    const stones = Array.from({ length: 90 }, (_, at) => ({ x: at % 9 - 4, z: Math.floor(at / 9) - 5, reach: 0.5 }));
    const { jet } = buildWakes(RIVER, stones)!.attributes;
    const seeds = new Set(Array.from({ length: jet.count }, (_, at) => jet.getZ(at)));
    expect(seeds.size / stones.length).toBeGreaterThan(0.5);
    expect(seeds.size / stones.length).toBeLessThan(0.8);
    expect(buildWakes(RIVER, [])).toBeNull();
  });

  it("правка в одному кінці русла не пересаджує решти", () => {
    const readFar = (change: number) => furnishShore(RIVER, layBed(change)).stones.filter(({ at }) => at[2] < 5);
    expect(readFar(0).length).toBeGreaterThan(5);
    expect(readFar(-400)).toEqual(readFar(0));
  });
});

describe("дзеркало печерного плеса", () => {
  const POOL = pour("still", [0, 0, 0], [6000, 1000, 6000]);
  const enterCave = (openness = 0) => {
    const [mirror, scene, world, hero, parts] = [new WaterMirror(), new Scene(), new Group(), new Group(), new PartStates()];
    const [lamp, drawn] = [new PointLight(), new WeakSet<object>()];
    scene.add(world, hero, lamp);
    parts.set(3, 0, 1.2, 1);
    const uParts = { value: parts.texture as Texture | null };
    const shots: { isHeroSeen: boolean; isWorldSeen: boolean; roof: number }[] = [];
    let target: unknown = null;
    const renderer = {
      properties: { has: (texture: object) => drawn.has(texture) }, shadowMap: { autoUpdate: true }, getRenderTarget: () => target, setRenderTarget: (next: unknown) => { target = next; },
      render: () => shots.push({ isHeroSeen: hero.visible, isWorldSeen: world.visible, roof: (uParts.value!.image as { data: Float32Array }).data[12] }),
    } as unknown as WebGLRenderer;
    const show = () => mirror.show([POOL], buildWorldSpace([]), () => openness);
    const live = (seconds: number, focus = new Vector3()) => { for (let passed = 0; passed < seconds; passed += 0.05) mirror.update({ renderer, scene, shown: [world], parts: uParts, focus, seconds: 0.05 }); };
    show();
    return { mirror, shots, show, live, uParts, parts, hero, lamp, drawn, readTarget: () => target };
  };

  it("знімає залу один раз: без героїв і з цілою стелею", () => {
    const { mirror, shots, live, uParts, parts, hero, readTarget } = enterCave();
    live(3);
    expect(shots).toHaveLength(5);
    expect(shots.every(({ isHeroSeen, isWorldSeen, roof }) => !isHeroSeen && isWorldSeen && roof === 1)).toBe(true);
    expect([hero.visible, uParts.value, readTarget(), mirror.uniforms.uMirrorShare.value]).toEqual([true, parts.texture, null, 1]);
  });

  it("чекає, доки кадр намалює нову карту тіней, а на оновлення вже намальованої не зважає", () => {
    const { shots, live, lamp, drawn } = enterCave();
    lamp.castShadow = true;
    lamp.shadow.map = buildShadowMap(4, true);
    live(3);
    expect(shots).toHaveLength(0);
    drawn.add(lamp.shadow.map.depthTexture!);
    lamp.shadow.needsUpdate = true;
    live(1);
    expect(shots).toHaveLength(5);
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
    expect(readOver(pond, ...bank)).toBeGreaterThanOrEqual(0.145);
    expect(readOver(pond, ...corner)).toBeGreaterThan(0.25);
  });

  it("мокра смуга ставка місцями сходить нанівець, а не обводить його рівним обідком", () => {
    const rim = Array.from({ length: 48 }, (_, index) => (index / 48) * Math.PI * 2).map((angle) => readOver(pond, Math.cos(angle) * 7.4, Math.sin(angle) * 5.4));
    expect(Math.min(...rim)).toBeLessThan(0.2);
    expect(Math.max(...rim)).toBeGreaterThan(0.38);
  });

  it("рівний берег сохне поступово: там, де позначка кінчається, земля вже суха", () => {
    const away = Array.from({ length: 12 }, (_, index) => readOver(pond, 7.1 + index * 0.5, 0.1));
    const edge = away.indexOf(Infinity);
    expect(edge).toBeGreaterThan(3);
    expect(away[edge - 1]).toBeGreaterThan(0.3);
    away.slice(1, edge).forEach((over, index) => expect(over - away[index]).toBeLessThan(0.22));
  });

  it("крутий берег лишається мокрим за висотою, як і був", () => {
    const steep = soak(pour("river", [0, 0, 0], [10000, 1500, 7000]), (x) => (Math.abs(x) - 3000) * 0.6);
    expect(readOver(steep, 4.25, 0.25, 0.75)).toBeCloseTo(0.75);
  });

  it("річка мочить берег від краю русла, а вода на підлозі — довкола себе", () => {
    const river = soak(pour("river", [0, LEVEL, 0], [14000, 1500, 10000]));
    expect(river.readTraits(0.1, 5.1).damp).toBeGreaterThan(0.5);
    expect(river.readTraits(6.8, 4.8).damp).toBeLessThan(river.readTraits(0.1, 5.1).damp - 0.3);
    expect(readOver(river, 6.8, 4.8)).toBeGreaterThan(0.25);
    const basin = soak(pour("still", [0, 0, 0], [2000, 500, 2000]), () => 0);
    expect(basin.readTraits(0.1, 0.1).damp).toBeGreaterThan(0.9);
    expect(basin.readTraits(1.6, 0.1).damp).toBeGreaterThan(0.5);
  });

  it("скеля під порогом мокра лише від бризок, а не вся ширина річки", () => {
    const river = pour("river", [0, LEVEL, -1000], [14000, 1500, 18000]);
    const fall = pour("fall", [0, -6000, 4000], [3000, 6000 + LEVEL, 400]);
    const findHeight = (x: number, z: number) => (z > 4000 ? Math.max(-6000, -1700 - (z - 4000) * 2.5) : isBed(x, z) ? -1700 : 0);
    const nodes: WorldNode[] = [...buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 64, cell: 500, findHeight, findPaint: () => "grass" }), river, fall];
    const map = buildGroundMap(readGround(nodes), nodes)!;
    const findWetTop = (x: number, z: number) => {
      const at = (map.columns * map.rows * 2 + Math.floor((z - map.minZ) / map.step) * map.columns + Math.floor((x - map.minX) / map.step)) * 4;
      const [high, low, , mark] = map.texture.image.data!.slice(at, at + 4) as Uint8Array;
      return mark ? (high * 256 + low) / 100 - 327.68 : -Infinity;
    };
    expect(findWetTop(0.1, 4.6)).toBeGreaterThan(-1.5);
    expect(map.readTraits(2.6, 4.6).damp).toBeLessThan(map.readTraits(0.1, 4.6).damp - 0.2);
    expect(findWetTop(5.6, 5.1)).toBe(-Infinity);
    const readMark = (x: number, z: number) => (map.texture.image.data as Uint8Array)[(map.columns * map.rows * 2 + Math.floor((z - map.minZ) / map.step) * map.columns + Math.floor((x - map.minX) / map.step)) * 4 + 3];
    expect(readMark(0.1, 4.6)).toBe(64);
    expect(readMark(0.1, 0.1)).toBe(255);
    expect(map.readTraits(0.1, 4.6).damp).toBeGreaterThan(0.7);
    const edge = [-1, 1].flatMap((side) => [4.6, 5.1, 5.6].map((z) => map.readTraits(side * 2.6, z).damp));
    expect(new Set(edge.map((damp) => damp.toFixed(2))).size).toBeGreaterThan(3);
    expect(map.readTraits(5.6, 5.1).damp).toBeLessThan(0.2);
    expect(map.readTraits(0.1, 0.1).damp).toBeGreaterThan(0.9);
  });

  it("озеро на весь світ не мочить протилежного краю", () => {
    const wide = soak(pour("still", [0, LEVEL, 0], [40000, 1500, 40000]), (x) => (x > 14000 ? -1700 : 0));
    expect(wide.readTraits(15.9, 0.1).damp).toBeGreaterThan(0.9);
    expect(wide.readTraits(-15.9, 0.1).damp).toBe(0);
  });
});

describe("вода під час правки рельєфу", () => {
  const frames = new Map<number, () => void>();
  let asked = 0;
  const holdFrames = () => {
    frames.clear();
    asked = 0;
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => { frames.set((asked += 1), run); return asked; });
    vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => (now += 1));
  };
  const runFrame = () => {
    const [[id, run]] = frames;
    frames.delete(id);
    run();
  };
  const runFrames = () => { while (frames.size) runFrame(); };
  const readNumbers = (waters: Waters) => collectMeshes(waters).map(({ geometry }) => [...Object.values(geometry.attributes), ...(geometry.index ? [geometry.index] : [])].map(({ array }) => Array.from(array).join()));
  /// Скільки разів нова вода стала на місце старої.
  const countSwaps = (waters: Waters) => {
    const add = vi.spyOn(waters.root, "add");
    return () => add.mock.calls.filter((meshes) => meshes.length > 1).length;
  };
  afterEach(() => vi.restoreAllMocks());

  it("далеко від води не перераховує нічого", () => {
    holdFrames();
    const [waters, before] = [pourAll(), layGround()];
    const shown = collectMeshes(waters).slice();
    waters.show(WATERS, layGround(FAR));
    waters.show(WATERS, before);
    expect(asked).toBe(0);
    expect(collectMeshes(waters)).toEqual(shown);
  });

  it("біля берега стара вода стоїть, доки нова не готова, і нова така сама, як порахована одразу", () => {
    holdFrames();
    const waters = pourAll();
    const [shown, countNew] = [collectMeshes(waters).slice(), countSwaps(waters)];
    waters.show(WATERS, layGround(NEAR));
    runFrame();
    expect(collectMeshes(waters)).toEqual(shown);
    runFrames();
    expect(asked).toBeGreaterThan(5);
    expect(countNew()).toBe(1);
    const fresh = new Waters(createSharedUniforms(), { solid: SOLID });
    fresh.show(WATERS, layGround(NEAR));
    expect(readNumbers(waters)).toEqual(readNumbers(fresh));
  });

  it("друга правка посеред перерахунку починає його спочатку, а прибрана сцена його спиняє", () => {
    holdFrames();
    const waters = pourAll();
    const countNew = countSwaps(waters);
    waters.show(WATERS, layGround(NEAR));
    runFrame();
    waters.show(WATERS, layGround([-4000, 7000]));
    runFrames();
    expect(countNew()).toBe(1);
    waters.show(WATERS, layGround(NEAR));
    waters.dispose();
    runFrames();
    expect(countNew()).toBe(1);
    expect(waters.root.children).toHaveLength(0);
  });

  describe("пензлем", () => {
    const world = buildWorldFromTemplate("empty");
    const bench = prepareEditorBench({ ...world, nodes: [...layLand(), ...WATERS] });

    it.each([["біля берега", NEAR, 1], ["далеко від води", FAR, 0]])("%s: під час руху вода не рахується, після відпускання — раз або жодного", async (_, spot, count) => {
      const editor = await bench.openBare();
      holdFrames();
      const { session } = editor;
      const waters = new Waters(createSharedUniforms(), { solid: SOLID });
      const show = (nodes: readonly WorldNode[]) => waters.show(nodes.filter((node): node is WaterNode => node.kind === "water"), readGround(nodes));
      show(editor.document.nodes);
      const countNew = countSwaps(waters);
      vi.mocked(session.showPreview).mockImplementation((shown) => { if (shown) show(shown.nodes); });
      vi.mocked(session.showPreview).mockClear();
      const strokes = [-1100, -1200, -1300].map((y) => ({ put: layLand().map((tile) => ({ ...tile, heights: layLand(spot)[0].heights.map((height) => (height < -1000 ? y : height)) })) }));
      for (const stroke of strokes) { editor.showGesture(stroke); runFrames(); }
      expect(session.stage.world.show).toHaveBeenCalled();
      expect(session.showPreview).not.toHaveBeenCalled();
      expect(editor.commit("Яма", strokes[2])).toBe(true);
      runFrames();
      expect(session.showPreview).toHaveBeenCalled();
      expect(countNew()).toBe(count);
    });
  });
});
