import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, ShaderLib, Vector3, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from "three";
import { describe, expect, it, vi } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { buildOpeningKey, DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type PropNode, type RoofNode, type WallNode, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { findPropSpec } from "@/rules/world3d/props";
import { buildWorldSpace } from "@/rules/world3d/space";
import { SALT_UPPER_MM } from "@/rules/world3d/templates/salt";
import { rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { Cutaway } from "@/components/games/world3d/cutaway";
import { PartStates, ROCK_CUT } from "@/components/games/world3d/part-states";
import { readGround } from "@/components/games/world3d/build-terrain";
import { findPropDraw } from "@/components/games/world3d/draw-props";
import { createDice, MeshWriter } from "@/components/games/world3d/mesh-writer";
import { RockCut } from "@/components/games/world3d/rock-cut";
import { findLayerIndex } from "@/components/games/world3d/surface-layers";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { expectStandable } from "../../fixtures/world3d/standing";
import { buildLinedSaltWorld } from "./lined-salt";
import { openWholePack } from "./open-packs";

vi.mock("@/components/games/world3d/prop-models", async (load) => ({ ...(await load<object>()), findPackedModel: (name: string) => pack.get(name) ?? null }));

const { nodes } = buildLinedSaltWorld();
const space = buildWorldSpace(nodes, EMPTY_RUNTIME);
const ground = readGround(nodes);
const pack = openWholePack("public/world3d/structures", "cave");
const QUARTERS = [0, 90, 180, 270];
/// Середина зали, берег, підніжжя сходів, південний вхід, північна стіна.
const SPOTS: Vec3Mm[] = [[0, 0, 0], [2500, 0, 2000], [-2200, 0, 900], [8500, 0, 1000], [1500, 0, 8500], [2500, 0, -6100]];
/// Герой посеред сходів до табору.
const STAIRS: Vec3Mm = [13_000, 1800, 1000];
const CAMP: Vec3Mm = [21_000, SALT_UPPER_MM, 1000];
const AROUND_METERS = 1.5;

/// Для правил гри пласт — не перешкода, тож затуляння видно лише за справжньою сіткою, обабіч грані.
const rocks = nodes.filter((node): node is PropNode => node.kind === "prop" && ["rockStrata", "rockLedge"].includes(node.model)).map((node) => {
  const rock = new Mesh(pack.get(node.model)!.levels[0]!, new MeshBasicMaterial({ side: DoubleSide }));
  rock.name = node.id;
  rock.position.fromArray(node.at).divideScalar(1000);
  rock.rotation.y = (node.yaw * Math.PI) / 180;
  rock.scale.setScalar(node.scale);
  rock.updateMatrixWorld();
  return rock;
});

function aimCamera(at: Vec3Mm, yaw: number, distance: number) {
  const rig = new CameraRig();
  const hero = new Vector3().fromArray(at).divideScalar(1000);
  rig.look({ target: hero, yaw: (yaw * Math.PI) / 180, pitch: 0.82, distance }, true);
  rig.update(0);
  return { rig, hero };
}

function openCave(at: Vec3Mm, yaw: number, distance: number) {
  const { rig, hero } = aimCamera(at, yaw, distance);
  const cutaway = new Cutaway(new PartStates());
  const rock = new RockCut();
  rock.show(nodes, true);
  rock.update(at, rig.camera.position, ground, false);
  cutaway.isFaceless = (node) => rock.isCutBehind(node, ground);
  const parts = new Map(nodes.map(({ id }, index) => [id, index]));
  cutaway.show(nodes, (key) => parts.get(key) ?? 4000);
  for (let frame = 0; frame < 3; frame += 1) cutaway.update({ at, camera: rig.camera.position, distance }, space, 0.5);
  return { rig, hero, cutaway, rock };
}

function listCovering(at: Vec3Mm, yaw: number, distance: number): string[] {
  const { rig, hero, cutaway } = openCave(at, yaw, distance);
  const floor = Array.from({ length: 8 }, (_, turn) => hero.clone().add(new Vector3(Math.sin((turn * Math.PI) / 4), 0.05, Math.cos((turn * Math.PI) / 4)).multiply(new Vector3(AROUND_METERS, 1, AROUND_METERS))));
  const body = [0.3, 1.1, 1.7].map((height) => hero.clone().setY(hero.y + height));
  const covering = [...body, ...floor].flatMap((point) => {
    const way = point.clone().sub(rig.camera.position);
    const ray = new Raycaster(rig.camera.position, way.clone().normalize(), 0, way.length() - 0.02);
    return ray.intersectObjects(rocks).filter((hit) => hit.point.y * 1000 < cutaway.findTopLimit(hit.object.name)).map((hit) => hit.object.name);
  });
  return [...new Set(covering)];
}

describe("тіні скельних модулів", () => {
  it.each([["rockStrata", true], ["rockLedge", true], ["crystalCluster", true], ["rockHeap", false]] as const)("%s: втоплений у стіну — %s", (model, isFlush) => {
    const writer = new MeshWriter();
    findPropDraw(model)(writer, createDice(1), null, "green");
    expect(writer.models.map((placed) => placed.isFlush)).toEqual([isFlush]);
  });
});

describe("озерна зала згори", () => {
  it("герой справді може стати в кожній точці огляду", () => expectStandable(space, [...SPOTS, STAIRS, CAMP]));

  it.each([16, 40])("з %i м жоден видимий пласт не затуляє героя й підлоги довкола нього", (distance) => {
    const found = SPOTS.flatMap((at) => QUARTERS.map((yaw) => ({ at, yaw, covering: listCovering(at, yaw, distance) })));
    expect(found.filter(({ covering }) => covering.length)).toEqual([]);
  });
});

/// Клітинки зали, де герой справді може стати. Западину озера закриває власний берег, а не схил.
const cells = Array.from({ length: 24 * 16 }, (_, index): [number, number] => [(index % 24) * 1500 - 17_250, Math.floor(index / 24) * 1500 - 9250]).flatMap(([x, z]): Vec3Mm[] => {
  const floor = space.findSurfaceNear([x, 0, z], 600);
  const isInHall = Math.hypot(x / 14_500, (z - 2000) / 9500) < 1.05;
  return isInHall && floor && floor.y > -300 && space.isBodyClear([x, floor.y, z], findActorBody("MEDIUM")) ? [[x, floor.y, z]] : [];
});

function cutFrom(at: Vec3Mm, yaw: number, distance: number, isWhole = false) {
  const { rig } = aimCamera(at, yaw, distance);
  const rock = new RockCut();
  rock.show(nodes, true);
  rock.update(at, rig.camera.position, ground, isWhole);
  return { rock, camera: rig.camera.position };
}

function isCoveredByRock(cell: Vec3Mm, { rock, camera }: ReturnType<typeof cutFrom>): boolean {
  const from = new Vector3(cell[0] / 1000, cell[1] / 1000 + 0.05, cell[2] / 1000);
  const steps = Math.ceil(from.distanceTo(camera) / 0.1);
  return Array.from({ length: steps }, (_, step) => from.clone().lerp(camera, (step + 1) / steps)).some(({ x, y, z }) => {
    const height = ground.findHeight(x, z);
    return height !== null && y < height && y < rock.findTop(x, z, height, ground);
  });
}

describe("ближній схил озерної зали", () => {
  const views = [...SPOTS.flatMap((at) => QUARTERS.map((yaw) => [at, yaw, 16] as const)), [[-1500, 0, 3000], 149, 24] as const];

  it("не закриває жодної клітинки, де можна стати", () => {
    expect(cells.length).toBeGreaterThan(100);
    const covered = views.flatMap(([at, yaw, distance]) => {
      const cut = cutFrom([...at] as Vec3Mm, yaw, distance);
      return cells.filter((cell) => isCoveredByRock(cell, cut)).map((cell) => ({ at, yaw, cell }));
    });
    expect(covered).toEqual([]);
  });

  /// Зі сходів і збоку пласт над зрізаною скелею видно зсередини: чорні зубці й «дірки».
  it("не лишає пластів і осипу без скелі за ними, а далека стіна їх зберігає", () => {
    const lining = nodes.filter((node): node is PropNode => node.kind === "prop" && node.group === "Стіни печери");
    const found = [...views, [STAIRS, 90, 16] as const, [CAMP, 90, 16] as const, [CAMP, 270, 16] as const].map(([at, yaw, distance]) => {
      const { cutaway, rock } = openCave([...at] as Vec3Mm, yaw, distance);
      const shown = lining.filter((node) => cutaway.findTopLimit(node.id) > node.at[1]);
      const bare = shown.filter((node) => {
        const [x, z] = [node.at[0] / 1000, node.at[2] / 1000];
        const height = ground.findHeight(x, z)!;
        return rock.findTop(x, z, height, ground) < Math.min(height, node.at[1] / 1000 + findPropSpec(node.model)!.size[1] * node.scale / 1000) - 0.5;
      });
      return { at, yaw, bare: bare.map(({ id }) => id), shown: shown.length };
    });
    expect(found.filter(({ bare }) => bare.length)).toEqual([]);
    expect(Math.min(...found.filter(({ at }) => at[1] === 0).map(({ shown }) => shown))).toBeGreaterThan(8);
  });

  it("не ховає пластів, коли скелю не зрізано: надворі й для очей героя", () => {
    const hero: Vec3Mm = [0, 0, 0];
    const peak = { ...readGround([]), findHeight: (_x: number, z: number) => (z < 2 ? 0 : 30) };
    const face: PropNode = { id: "face", kind: "prop", model: "rockStrata", at: [0, 24_000, 6000], yaw: 0, scale: 1.5 };
    const isHidden = (isUnderground: boolean, isWhole: boolean) => {
      const rock = new RockCut();
      rock.show([face], isUnderground);
      rock.update(hero, aimCamera(hero, 0, 40).rig.camera.position, peak, isWhole);
      return rock.isCutBehind(face, peak);
    };
    expect([isHidden(true, false), isHidden(false, false), isHidden(true, true)]).toEqual([true, false, false]);
  });

  it("ховає високий пласт, коли камера бачить його спину, і лишає його нижчій камері", () => {
    const hero: Vec3Mm = [0, 0, 0];
    const flat = { ...readGround([]), findHeight: () => 0 };
    const rock = new RockCut();
    const far: PropNode = { id: "far", kind: "prop", model: "rockStrata", at: [0, 0, -6000], yaw: 180, scale: 1.5 };
    rock.show([far], true);
    const isHidden = (eyeHeight: number, isWhole = false) => {
      rock.update(hero, new Vector3(0, eyeHeight, 8), flat, isWhole);
      return [far, { ...far, model: "rockLedge" as const }].map((node) => rock.isCutBehind(node, flat));
    };
    expect([isHidden(12), isHidden(6), isHidden(12, true)]).toEqual([[true, false], [false, false], [false, false]]);
  });

  it("сходить від підлоги сусідньої зали рівно, а не сходинками сітки", () => {
    const { rock, camera } = cutFrom(STAIRS, 90, 16);
    const readTop = (x: number, z: number) => rock.findTop(x, z, ground.findHeight(x, z)!, ground);
    const spots = Array.from({ length: 12 * 24 }, (_, index): [number, number] => [15 + (index % 12), Math.floor(index / 12) - 11]).filter(([x, z]) => [[0, 0], [1, 0], [0, 1]].every(([dx, dz]) => ground.findHeight(x + dx, z + dz)! > SALT_UPPER_MM / 1000 - 0.1));
    expect(camera.x).toBeGreaterThan(20);
    expect(spots.length).toBeGreaterThan(100);
    expect(spots.filter(([x, z]) => [[1, 0], [0, 1]].some(([dx, dz]) => Math.abs(readTop(x, z) - readTop(x + dx, z + dz)) > 1.3))).toEqual([]);
  });

  /// Різкий стик зрізів двох зал на освітленій породі видно прямою складкою. Рядки ближче за x = 3,5 м — власний схил зрізу.
  it("стик зрізів табору й озерної зали плавний", () => {
    const { rock } = cutFrom(STAIRS, 90, 16);
    const step = 0.25;
    const readTop = (x: number, z: number) => rock.findTop(x, z, 60, ground);
    const bends = Array.from({ length: 106 * 128 }, (_, index) => [3.5 + (index % 106) * step, Math.floor(index / 106) * step - 16]).map(([x, z]) =>
      Math.max(readTop(x - step, z) + readTop(x + step, z), readTop(x, z - step) + readTop(x, z + step)) - 2 * readTop(x, z));
    expect(Math.max(...bends) / step).toBeLessThan(0.1);
  });

  /// Намальоване склепіння ширше за вузол і несе товщу скелі над собою.
  it("не ховається за склепінням іншої зали", () => {
    const vaults = nodes.filter((node): node is RoofNode => node.kind === "roof" && node.shape === "vault");
    expect(vaults.length).toBeGreaterThan(4);
    const covered = views.flatMap(([at, yaw, distance]) => {
      const { rig, cutaway } = openCave([...at] as Vec3Mm, yaw, distance);
      const eye = rig.camera.position.toArray().map((value) => value * 1000) as Vec3Mm;
      return vaults.filter((vault) => cutaway.findTopLimit(vault.id) > vault.at[1] && cells.some((cell) => [0, vault.size[1] + 2300].some((rise) => {
        const share = (vault.at[1] + rise - cell[1]) / (eye[1] - cell[1]);
        return share > 0 && share < 1 && [0, 2].every((axis) => Math.abs(cell[axis] + (eye[axis] - cell[axis]) * share - vault.at[axis]) < vault.size[axis] / 2 + 900);
      }))).map(({ id }) => ({ at, yaw, id }));
    });
    expect(covered).toEqual([]);
  });

  it("лишає невисокий зріз спереду, а позаду й для очей героя скеля ціла", () => {
    const { rock } = cutFrom([0, 0, 2000], 0, 16);
    const [near, far] = [ground.findHeight(-8, 14)!, ground.findHeight(-9, -8)!];
    expect(near).toBeGreaterThan(6);
    expect(rock.findTop(-8, 14, near, ground)).toBeCloseTo(0.7, 0);
    expect(rock.findTop(-9, -8, far, ground)).toBe(far);
    const { rock: whole } = cutFrom([0, 0, 2000], 0, 16, true);
    expect(whole.findTop(-8, 14, near, ground)).toBe(near);
  });

  it("дотик крізь зрізане влучає в підлогу під курсором", () => {
    const listMissed = (at: Vec3Mm, yaw: number, distance: number, isAware: boolean) => {
      const { rock, camera } = cutFrom(at, yaw, distance);
      const from = camera.toArray().map((value) => value * 1000) as Vec3Mm;
      return cells.filter((cell) => {
        const to = cell.map((value, axis) => value + (value - from[axis]) * 0.05) as Vec3Mm;
        const hit = space.findRayHit(isAware ? rock.skip(from, to, ground) : from, to);
        return hit?.supportId.includes("ground") && Math.hypot(hit.point[0] - cell[0], hit.point[2] - cell[2]) > 400;
      });
    };
    const closeViews = [[[1500, 0, 8500], 0, 24], [[1500, 0, 8500], 315, 24], [[-1500, 0, 3000], 0, 40]] as const;
    for (const [at, yaw, distance] of closeViews) {
      expect(listMissed([...at], yaw, distance, false).length, "без зрізу скеля тут справді на шляху").toBeGreaterThan(3);
      expect(listMissed([...at], yaw, distance, true)).toEqual([]);
    }
  });

  /// Уся видима скеля перед залою — низький зріз. Дотик до нього не має ставити ціль на невидиму гору над ним.
  it("дотик до самого зрізу не дає точки на верху гори", () => {
    const at: Vec3Mm = [0, 0, 2000];
    const { rock, camera } = cutFrom(at, 0, 16);
    const from = camera.toArray().map((value) => value * 1000) as Vec3Mm;
    const faces = Array.from({ length: 60 }, (_, index): Vec3Mm => [(index % 12) * 2000 - 11_000, 0, 12_500 + Math.floor(index / 12) * 1000]).flatMap(([x, , z]): Vec3Mm[] => {
      const height = ground.findHeight(x / 1000, z / 1000)!;
      const top = rock.findTop(x / 1000, z / 1000, height, ground);
      return height > top + 1 ? [[x, top * 1000, z]] : [];
    });
    expect(faces.length).toBeGreaterThan(20);
    const onMountain = faces.flatMap((face) => {
      const to = face.map((value, axis) => from[axis] + (value - from[axis]) * 5) as Vec3Mm;
      const hit = space.findRayHit(rock.skip(from, to, ground), to);
      return hit && hit.point[1] > 1000 ? [{ face, point: hit.point }] : [];
    });
    expect(onMountain).toEqual([]);
  });

  it("правила гри зрізу не бачать: скеля далі закриває погляд і шлях", () => {
    const [inside, outside]: Vec3Mm[] = [[0, 1500, 2000], [-8000, 1500, 20_000]];
    const read = () => ({ isClear: space.isRayClear(inside, outside), floor: space.listSurfaces(-8000, 14_000), height: ground.findHeight(-8, 14), nodes: JSON.stringify(nodes) });
    const before = read();
    const { rock } = cutFrom([0, 0, 2000], 0, 16);
    expect(rock.findTop(-8, 14, ground.findHeight(-8, 14)!, ground)).toBeLessThan(1);
    expect(before.isClear).toBe(false);
    expect(read()).toEqual(before);
  });

  /// Власний матеріал тіні на землі зробив би тінь залежною від камери: three мусить узяти свій, без зрізу.
  it("тінь від породи рахується з повної скелі", () => {
    const shared = createSharedUniforms();
    const terrain = createWorldMaterial(shared, "terrain");
    new RockCut().trim(terrain);
    const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain, shadows: createShadowMaterials(shared) });
    world.show(nodes.filter(({ kind }) => kind === "terrain"), EMPTY_RUNTIME);
    const land: Mesh[] = [];
    world.root.traverse((item) => { if (item instanceof Mesh && item.material === terrain && item.castShadow) land.push(item); });
    expect(land.length).toBeGreaterThan(0);
    expect(land.filter((mesh) => mesh.customDepthMaterial || mesh.customDistanceMaterial)).toEqual([]);
    world.dispose();
  }, 60_000);
});

/// Печера з редактора: зона зали, склепіння над нею й колона, вища за голову героя.
describe("склепіння й камера в залі", () => {
  const vault: RoofNode = { id: "vault", kind: "roof", shape: "vault", material: "rock", at: [0, 5000, 0], yaw: 30, size: [24_000, 3000, 18_000] };
  const column: PropNode = { id: "column", kind: "prop", model: "caveColumn", at: [3000, 0, -3000], yaw: 0, scale: 1 };
  const hall: WorldNode = { id: "hall", kind: "zone", at: [0, 0, 0], yaw: 0, size: [22_000, 5000, 16_000], use: "interior" };
  const cave = [vault, column, hall];
  const room = buildWorldSpace(cave, EMPTY_RUNTIME);
  const look = (camera: Vector3) => {
    const cutaway = new Cutaway(new PartStates());
    cutaway.show(cave, (key) => cave.findIndex(({ id }) => id === key));
    for (let frame = 0; frame < 3; frame += 1) cutaway.update({ at: [0, 0, 0], camera, distance: camera.length() }, room, 0.5);
    return [vault, column].map(({ id }) => cutaway.findTopLimit(id));
  };

  it("з висоти очей стеля й колона цілі, хоч би де під нею стояла камера", () => {
    for (const camera of [[0, 1.7, 4], [-6, 2.4, 3], [5, 5.6, 0]]) expect(look(new Vector3(...camera))).toEqual([Infinity, Infinity]);
  });

  it("над склепінням і збоку від нього камера бачить залу згори", () => {
    for (const camera of [[0, 14, 10], [0, 9, 0], [0, 10, 16]]) expect(look(new Vector3(...camera))[0]).toBeLessThanOrEqual(vault.at[1]);
  });

  /// Провалля нижче за обидві зали: сам герой не в жодній, а камера над ним — у товщі сусіднього склепіння.
  it("героя на дні провалля поза залами не закриває намальована товща сусіднього склепіння", () => {
    const beside: RoofNode = { ...vault, at: [0, 5000, -15_000], yaw: 0 };
    const cutaway = new Cutaway(new PartStates());
    const pit = [beside, { ...hall, at: [0, 0, -15_000] } satisfies WorldNode];
    cutaway.show(pit, (key) => pit.findIndex(({ id }) => id === key));
    const drop: Vec3Mm = [0, -4000, -3000];
    for (let frame = 0; frame < 3; frame += 1) cutaway.update({ at: drop, camera: new Vector3(0, 9, -6), distance: 13.3 }, buildWorldSpace(pit, EMPTY_RUNTIME), 0.5);
    expect(cutaway.findTopLimit(beside.id)).toBe(-Infinity);
  });

  it("надворі будівля зі склепінням відступає, лише коли стоїть між камерою й героєм, і втрачає тільки верх", () => {
    const top: RoofNode = { ...vault, at: [0, 4000, 0], yaw: 0, size: [10_000, 3000, 10_000] };
    const walls = ([[0, -5000, 0], [0, 5000, 0], [-5000, 0, 90], [5000, 0, 90]] as const).map(([x, z, yaw], at): WorldNode => ({ id: `wall-${at}`, kind: "wall", at: [x, 0, z], yaw, size: [10_000, 4000, 400], material: "rock", openings: [] }));
    const chapel = [{ ...hall, size: [10_000, 4000, 10_000] } as WorldNode, top, ...walls];
    const space = buildWorldSpace(chapel, EMPTY_RUNTIME);
    const lookAt = (z: number, camera: Vector3) => {
      const cutaway = new Cutaway(new PartStates());
      cutaway.show(chapel, (key) => chapel.findIndex(({ id }) => id === key));
      for (let frame = 0; frame < 3; frame += 1) cutaway.update({ at: [0, 0, z], camera, distance: 20 }, space, 0.5);
      return [top, ...walls].map(({ id }) => cutaway.findTopLimit(id));
    };
    for (const [z, camera] of [[-10_000, [0, 14, -26]], [-10_000, [-16, 12, -10]], [-7500, [16, 12, -7.5]]] as const) expect(lookAt(z, new Vector3(...camera))).toEqual(Array(5).fill(Infinity));
    for (const height of [14, 28]) {
      const [roofTop, ...wallTops] = lookAt(-10_000, new Vector3(0, height, 12));
      expect(roofTop).toBe(-Infinity);
      for (const wallTop of wallTops) expect(wallTop).toBeGreaterThan(0);
    }
  });

  /// Відкрите склепіння не робить відкритою стіну, що стоїть на дорозі погляду.
  it("стіна між камерою під склепінням і героєм і далі зрізається", () => {
    const wall: WorldNode = { id: "wall", kind: "wall", at: [0, 0, 3000], yaw: 0, size: [8000, 3500, 400], material: "rock", openings: [] };
    const divided = [...cave, wall];
    const cutaway = new Cutaway(new PartStates());
    cutaway.show(divided, (key) => divided.findIndex(({ id }) => id === key));
    const space = buildWorldSpace(divided, EMPTY_RUNTIME);
    for (let frame = 0; frame < 3; frame += 1) cutaway.update({ at: [0, 0, 0], camera: new Vector3(0, 2.4, 6), distance: 6.5 }, space, 0.5);
    expect(cutaway.findTopLimit("wall")).toBeLessThan(3000);
    expect([vault, column].map(({ id }) => cutaway.findTopLimit(id))).toEqual([Infinity, Infinity]);
  });

  it("льох і склеп під дахом чи помостом відкриваються як раніше: правило лише для склепінь", () => {
    const lid: WorldNode = { id: "lid", kind: "slab", at: [0, 5000, 0], yaw: 0, size: [24_000, 300, 18_000], material: "planks", holes: [] };
    const attic: RoofNode = { ...vault, id: "attic", shape: "gable", material: "planks" };
    for (const cover of [lid, attic]) {
      const cellar = [cover, { ...column, at: [0, 0, 2000] } satisfies PropNode, hall];
      const space = buildWorldSpace(cellar, EMPTY_RUNTIME);
      const findLimits = (camera: Vector3) => {
        const cutaway = new Cutaway(new PartStates());
        cutaway.show(cellar, (key) => cellar.findIndex(({ id }) => id === key));
        for (let frame = 0; frame < 3; frame += 1) cutaway.update({ at: [0, 0, 0], camera, distance: camera.length() }, space, 0.5);
        return [cover, column].map(({ id }) => cutaway.findTopLimit(id));
      };
      expect(findLimits(new Vector3(0, 1.7, 4))[1], cover.id).toBeLessThan(5000);
      expect(findLimits(new Vector3(0, 14, 10))[0], cover.id).toBe(-Infinity);
    }
  });
});

/// Прохід у скелі закриває стіна. Ціла серед зрізаної скелі, вона стояла б плитою й показувала б гравцеві, де таємні двері.
describe("стіна, що закриває прохід у скелі", () => {
  const blind = nodes.find((node): node is WallNode => node.id === "salt-west-wall")!;
  const [secret] = blind.openings;
  const shown = projectWorldForPlayer({ settings: DEFAULT_WORLD_SETTINGS, nodes }, EMPTY_RUNTIME).document.nodes;
  const beside = [-1, 1].map((side) => {
    const end = rotateFlat(side * (blind.size[0] / 2 + 600), 0, blind.yaw);
    return [(blind.at[0] + end.x) / 1000, (blind.at[2] + end.z) / 1000] as const;
  });
  const WHOLE_TOP = blind.at[1] + blind.size[1];
  const WEST: Vec3Mm = [-20_000, SALT_UPPER_MM, -22_000];
  const VIEWS = [...SPOTS, CAMP, WEST, [-6000, SALT_UPPER_MM, -22_000] satisfies Vec3Mm].flatMap((at) => QUARTERS.flatMap((yaw) => [16, 48].map((distance) => ({ at, yaw, distance }))));

  function lookAtWall(list: readonly WorldNode[], { at, yaw, distance }: (typeof VIEWS)[number], { runtime = EMPTY_RUNTIME, isWhole = false }: { runtime?: WorldRuntime; isWhole?: boolean } = {}) {
    const { rig } = aimCamera(at, yaw, distance);
    const [states, rock] = [new PartStates(), new RockCut()];
    const cutaway = new Cutaway(states);
    rock.show(list, true);
    rock.update(at, rig.camera.position, ground, isWhole);
    cutaway.isFaceless = (node) => rock.isCutBehind(node, ground);
    cutaway.findRockAround = (wall) => rock.findRockAround(wall, ground);
    cutaway.isWhole = isWhole;
    cutaway.show(list, (key) => list.findIndex(({ id }) => id === key), runtime);
    for (let frame = 0; frame < 3; frame += 1) cutaway.update({ at, camera: rig.camera.position, distance, isVacant: true }, space, 0.5);
    const sides = beside.map(([x, z]) => { const height = ground.findHeight(x, z)!; return { height: height * 1000, top: rock.findTop(x, z, height, ground) * 1000 }; });
    const drawn = (states.texture.image.data as Float32Array)[list.findIndex(({ id }) => id === blind.id) * 4 + 1];
    return {
      top: Math.min(WHOLE_TOP, cutaway.findTopLimit(blind.id)),
      followsRock: drawn === ROCK_CUT,
      rockTop: Math.min(...sides.map(({ top }) => top)),
      solidTop: rock.findCutTop(blind.at[0] / 1000, blind.at[2] / 1000) * 1000,
      isCut: sides.some(({ height, top }) => top < height - 300),
    };
  }

  it("гравцеві й майстрові згори стіна скінчується там, де скінчилася б суцільна скеля: ні плити, ні щілини", () => {
    const views = VIEWS.map((view) => ({ view, player: lookAtWall(shown, view), master: lookAtWall(nodes, view) }));
    expect(views.filter(({ player }) => player.isCut).length).toBeGreaterThan(20);
    expect(views.filter(({ player }) => !player.followsRock || Math.abs(player.top - Math.min(WHOLE_TOP, player.solidTop)) > 1)).toEqual([]);
    expect(views.filter(({ player, master }) => player.top !== master.top || player.followsRock !== master.followsRock)).toEqual([]);
  }, 60_000);

  it("кожна точка такої стіни зрізана похилою площиною скелі, а зріз пофарбовано каменем", () => {
    const material = createWorldMaterial(createSharedUniforms(), "solid");
    new RockCut().hideLining(material);
    const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader } as unknown as WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, null as unknown as WebGLRenderer);
    expect(shader.fragmentShader).toContain("part.y=findCutTop(vWorld)");
    expect(shader.vertexShader.indexOf("cut=clamp(findCutTop(")).toBeGreaterThan(shader.vertexShader.indexOf("float cut=texelFetch(uParts"));
    expect(shader.fragmentShader.indexOf("findCutTop(vWorld)")).toBeLessThan(shader.fragmentShader.indexOf("vWorld.y>part.y"));
    expect(shader.fragmentShader).toContain(`bool isRock=(vKind.x==${findLayerIndex("rock")}||vKind.x==${findLayerIndex("salt")})`);
  });

  it("на поверхні стіни збираються без зрізу скелі, а під землею він додається один раз і старі програми звільняються", () => {
    const [rock, walls] = [new RockCut(), createWorldMaterial(createSharedUniforms(), "solid")];
    let released = 0;
    walls.addEventListener("dispose", () => { released += 1; });
    rock.hideLining(walls);
    const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader } as unknown as WebGLProgramParametersWithUniforms;
    walls.onBeforeCompile(shader, null as unknown as WebGLRenderer);
    for (const text of [shader.vertexShader, shader.fragmentShader]) expect(text.replace(/#ifdef HAS_ROCK_CUT\n(?:#ifdef[^]*?#endif|(?!#endif)[^])*?\n#endif/g, "")).not.toContain("findCutTop");
    rock.show([], false);
    expect([walls.defines, released]).toEqual([{ STANDARD: "" }, 0]);
    rock.show([], true);
    rock.show([], false);
    rock.show([], true);
    expect([walls.defines, released]).toEqual([{ STANDARD: "", HAS_ROCK_CUT: "" }, 1]);
    const late = createWorldMaterial(createSharedUniforms(), "solid");
    rock.hideLining(late);
    expect(late.defines).toHaveProperty("HAS_ROCK_CUT");
  });

  it("із відчиненими дверима проріз над цілою скелею має верх, а над зрізаною опускається з нею", () => {
    const runtime = { ...EMPTY_RUNTIME, openings: { [buildOpeningKey(blind.id, secret.id)]: "open" as const } };
    const views = VIEWS.map((view) => lookAtWall(nodes, view, { runtime }));
    expect(views.filter(({ isCut, top, rockTop }) => isCut && top > rockTop + 1)).toEqual([]);
    expect(views.filter(({ isCut, top }) => !isCut && top === WHOLE_TOP).length).toBeGreaterThan(0);
  }, 60_000);

  it("очима героя скеля ціла, і стіна сягає стелі", () => {
    expect(lookAtWall(shown, { at: WEST, yaw: 90, distance: 16 }, { isWhole: true }).top).toBe(WHOLE_TOP);
  });

  it("перегородку посеред рівної зали скеля не опускає", () => {
    const { rock } = cutFrom([0, 0, 2000], 0, 48);
    expect(rock.findRockAround({ ...blind, at: [0, 0, 2000], size: [4000, 3000, 300] }, ground)).toBeNull();
    expect(rock.findRockAround(blind, ground)).not.toBeNull();
  });
});
