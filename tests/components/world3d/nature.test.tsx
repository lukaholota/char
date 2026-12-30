import { readFileSync } from "node:fs";
import sharp from "sharp";
import { Box3, Mesh, PerspectiveCamera, Raycaster, ShaderLib, Vector3, type BufferGeometry, type InstancedMesh, type WebGLProgramParametersWithUniforms } from "three";
import { describe, expect, it } from "vitest";
import { drawRoof } from "@/components/games/world3d/build-roofs";
import { buildFarWoods, buildOutskirts } from "@/components/games/world3d/build-outskirts";
import { buildTerrainGeometry, readGround, type Ground } from "@/components/games/world3d/build-terrain";
import { buildCliffs } from "@/components/games/world3d/draw-cliffs";
import { EARTHEN_FLOCK, findFlock, growGrass, growGrassSteps, plantCover, type Plant } from "@/components/games/world3d/foliage";
import { fringeRims, isDrowned, strewTalus } from "@/components/games/world3d/talus";
import { buildCoverShapes } from "@/components/games/world3d/cover-species";
import { buildGroundMap } from "@/components/games/world3d/ground-map";
import { PROP_DRAWS } from "@/components/games/world3d/draw-props";
import { findStandInDraw } from "@/components/games/world3d/draw-stand-in";
import { createDice, MeshWriter, PART_MIDDLE } from "@/components/games/world3d/mesh-writer";
import { drawFlame, type Draw } from "@/components/games/world3d/prop-parts";
import { findLayerIndex } from "@/components/games/world3d/surface-layers";
import { findWallSite } from "@/components/games/world3d/wall-site";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { finishSteps } from "@/rules/world3d/movement/steps";
import { isTerrainDifficult } from "@/rules/world3d/solids";
import { BIOMES, EMPTY_RUNTIME, findBiomeCode, type Biome, type PropNode, type TerrainPaint, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildPropLight } from "@/rules/world3d/prop-lights";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { openWholePack } from "./open-packs";
import { YARD_NODES } from "../../fixtures/world3d/fireball-yard";

const OPEN_SKY = () => false;
const layGround = (findPaint: (x: number, z: number) => TerrainPaint, findHeight: (x: number, z: number) => number = () => 0) => {
  const nodes: WorldNode[] = [...buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight, findPaint })];
  const ground = readGround(nodes);
  ground.map = buildGroundMap(ground, nodes);
  return ground;
};
const plant = (...args: Parameters<typeof layGround>) => plantCover(layGround(...args), 24000, OPEN_SKY);
const layBiome = (biome: Biome | null, density: string, { seed = 0, paint = "grass" as TerrainPaint, spoil = (_index: number) => density } = {}) => {
  const nodes: WorldNode[] = buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => paint })
    .map((node) => ({ ...node, growth: { seed, biomes: findBiomeCode(biome).repeat(node.paint.length), density: Array.from({ length: node.paint.length }, (_, index) => spoil(index)).join("") } }));
  const ground = readGround(nodes);
  ground.map = buildGroundMap(ground, nodes);
  return ground;
};
const plantBiome = (...args: Parameters<typeof layBiome>) => plantCover(layBiome(...args), 24000, OPEN_SKY);
const isNear = (x: number, z: number, reach: number) => (spot: Plant) => Math.hypot(spot.x - x, spot.z - z) < reach;
const spotKey = ({ name, x, z, turn, size }: Plant) => [name, x, z, turn, size].join(":");

describe("рослини на землі", () => {
  it("серед скель кожен квадрат 10 × 10 м має щонайменше чотири види: сорок зерен", () => {
    const poor = Array.from({ length: 40 }, (_, index) => index + 1).flatMap((seed) => {
      const plants = plantBiome("rocky", "4", { seed, paint: "gravel" });
      return [-15, -5, 5].flatMap((x) => [-15, -5, 5].flatMap((z) => {
        const kinds = new Set(plants.filter((spot) => spot.x >= x && spot.x < x + 10 && spot.z >= z && spot.z < z + 10).map(({ name }) => name));
        return kinds.size < 4 ? [`зерно ${seed}, ${x}:${z}: ${[...kinds].join(", ")}`] : [];
      }));
    });
    expect(poor).toEqual([]);
  }, 60_000);

  it("щоразу ростуть однаково", () => {
    expect(plant(() => "meadow").map(spotKey).join()).toBe(plant(() => "meadow").map(spotKey).join());
  });

  it("дорога на віз має дві колії з горбиком між ними, а стежка й двір — жодної", () => {
    const findRutDepths = (isSoil: (x: number, z: number) => boolean) => {
      const { readTraits } = layGround((x, z) => (isSoil(x, z) ? "earth" : "grass")).map!;
      return [-0.75, 0.75].map((x) => readTraits(x, 0).hollow - readTraits(0, 0).hollow);
    };
    expect(Math.min(...findRutDepths((x) => Math.abs(x) < 2000))).toBeGreaterThan(0.2);
    expect(findRutDepths((x) => Math.abs(x) < 1000)).toEqual([0, 0]);
    expect(findRutDepths((x, z) => Math.hypot(x, z) < 6000)).toEqual([0, 0]);
  });

  it("правка стежки не пересаджує решту луки", () => {
    const before = plant(() => "meadow");
    const after = plant((x, z) => (Math.hypot(x, z) < 2000 ? "cobble" : "meadow"));
    const far = (plants: Plant[]) => plants.filter((spot) => !isNear(0, 0, 7)(spot) && Math.max(Math.abs(spot.x), Math.abs(spot.z)) < 16).map(spotKey);
    expect(far(before).length).toBeGreaterThan(500);
    expect(far(after)).toEqual(far(before));
    expect(after.filter(isNear(0, 0, 1.2)).length).toBeLessThan(before.filter(isNear(0, 0, 1.2)).length / 2);
  });

  it("стоять гуртами: чверть луки низька, а в гурті рослини вищі", () => {
    const LOW = 0.6, spots = plant(() => "meadow"), size = (list: Plant[]) => list.reduce((sum, one) => sum + one.size, 0) / list.length;
    const flocks = Array.from({ length: 6400 }, (_, index) => findFlock((index % 80) - 40, Math.floor(index / 80) - 40));
    const open = flocks.filter((flock) => flock < LOW).length / flocks.length;
    expect(open).toBeGreaterThan(0.2);
    expect(open).toBeLessThan(0.4);
    const [glade, heart] = [spots.filter(({ x, z }) => findFlock(x, z) < LOW), spots.filter(({ x, z }) => findFlock(x, z) > 0.9)];
    expect(size(heart)).toBeGreaterThan(size(glade) * 1.3);
  });

  it("посеред стежки трава не стоїть, хоч на луці та сама смуга заросла", () => {
    const listMiddle = (plants: Plant[]) => plants.filter(({ x, z, name }) => x > 0.25 && x < 1.75 && Math.abs(z) < 16 && !["stones", "clover"].includes(name));
    expect(listMiddle(plant(() => "meadow")).length).toBeGreaterThan(100);
    expect(listMiddle(plant((x) => (x >= 0 && x < 2000 ? "earth" : "meadow")))).toEqual([]);
  });

  it("обабіч стежки трава лише низька, а на галявині поруч — і висока", () => {
    const TALL = ["lush", "awn", "dry", "nettle", "daisy"];
    const plants = plant((x) => (x >= 0 && x < 2000 ? "earth" : "meadow")).filter(({ z }) => Math.abs(z) < 16);
    const [verge, lawn] = [plants.filter(({ x }) => x > -0.6 && x < 2.6), plants.filter(({ x }) => x < -1 && x > -8)];
    expect(verge.filter(({ name }) => TALL.includes(name))).toEqual([]);
    expect(verge.filter(({ name }) => name === "short").length).toBeGreaterThan(10);
    expect(lawn.filter(({ name }) => TALL.includes(name)).length).toBeGreaterThan(100);
  });

  it("у підземеллі саме лежить лише каміння, а намальована трава росте", () => {
    const material = createWorldMaterial(createSharedUniforms(), "solid");
    const sowSunless = (paint: TerrainPaint) => new Set([...finishSteps(growGrassSteps(layGround(() => paint), material, 24000, OPEN_SKY, undefined, OPEN_SKY, OPEN_SKY, true)).patches.keys()].map((key) => key.split(":")[0]));
    expect(sowSunless("gravel")).toEqual(new Set(["stones"]));
    expect(sowSunless("grass")).toContain("tuft");
  });

  it("коли трави мало, вона стоїть купами, а не рівномірно", () => {
    const found = new Map<string, number>();
    for (const { x, z } of plantCover(layGround(() => "meadow"), 600, OPEN_SKY)) {
      const cell = [Math.floor(x / 2), Math.floor(z / 2)].join();
      found.set(cell, (found.get(cell) ?? 0) + 1);
    }
    const counts = Array.from({ length: 256 }, (_, index) => found.get([(index % 16) - 8, Math.floor(index / 16) - 8].join()) ?? 0);
    const mean = counts.reduce((sum, count) => sum + count, 0) / counts.length;
    const spread = counts.reduce((sum, count) => sum + (count - mean) ** 2, 0) / counts.length;
    expect(mean).toBeGreaterThan(1);
    expect(spread / mean).toBeGreaterThan(2.5);
  });

  it("на ділянці десять на десять метрів є щонайменше чотири види", () => {
    const seen = new Set(plant(() => "meadow").filter(({ x, z }) => Math.abs(x) < 5 && Math.abs(z) < 5).map(({ name }) => name));
    expect(seen.size).toBeGreaterThanOrEqual(4);
  });

  it("темний верес зникає вдалині раніше за траву, а не лишається сам чорними жмутами", () => {
    const findFarthest = (plants: Plant[], ...names: string[]) => Math.max(...plants.filter(({ name }) => names.includes(name)).map(({ reach }) => reach));
    for (const paint of ["grass", "meadow", "autumn"] as const) expect(findFarthest(plant(() => paint), "heath"), paint).toBeLessThan(findFarthest(plant(() => paint), "short", "lush"));
  });

  it("не ростуть під накриттям і сходять нанівець на бруківці", () => {
    expect(plantCover(layGround(() => "meadow"), 24000, (x) => x > 0).every(({ x }) => x <= 0)).toBe(true);
    expect(plant(() => "cobble").length).toBeLessThan(plant(() => "meadow").length / 10);
  });

  it("здалеку пучки й кількість рослин простіші, а зблизька повертаються повними", () => {
    const shared = createSharedUniforms();
    const patches = growGrass(layGround(() => "meadow"), createWorldMaterial(shared, "solid"), 24000, OPEN_SKY);
    const countFrom = (height: number) => {
      const camera = new PerspectiveCamera();
      camera.position.set(0, height, 0);
      return patches.reduce((sum, mesh: InstancedMesh) => {
        mesh.onBeforeRender(null as never, null as never, camera, mesh.geometry, null as never, null as never);
        return sum + mesh.count * Math.min(mesh.geometry.getAttribute("position").count, mesh.geometry.drawRange.count);
      }, 0);
    };
    const near = countFrom(1);
    expect(countFrom(40)).toBeLessThan(near * 0.9);
    expect(countFrom(1)).toBe(near);
    patches.forEach((mesh) => mesh.dispose());
  });
});

describe("біоми й густота", () => {
  it("природна густота без біому нічого не міняє", () => {
    expect(plantBiome(null, "4").map(spotKey)).toEqual(plant(() => "grass").map(spotKey));
  });

  it("нуль лишає голу землю, найбільша — густішу", () => {
    expect(plantBiome("meadow", "0")).toHaveLength(0);
    expect(plantBiome("rocky", "8").length).toBeGreaterThan(plantBiome("rocky", "4").length * 1.6);
  });

  it("кожен біом має власний склад", () => {
    const leaders = BIOMES.map((biome) => {
      const counts = Map.groupBy(plantBiome(biome, "4"), ({ name }) => name);
      return [...counts].sort((left, right) => right[1].length - left[1].length).slice(0, 3).map(([name]) => name).sort().join();
    });
    expect(new Set(leaders).size).toBe(BIOMES.length);
  });

  it("плеса стоять лише на болоті, і росте в них тільки водяне", () => {
    const deepest = (biome: Biome | null) => { const { map } = layBiome(biome, "4"); return Math.max(...Array.from({ length: 900 }, (_, index) => map!.readTraits((index % 30) - 15, Math.floor(index / 30) - 15).pool)); };
    expect(deepest("marsh")).toBeGreaterThan(0.9);
    for (const biome of [null, ...BIOMES.filter((name) => name !== "marsh")]) expect(deepest(biome)).toBeLessThan(0.42);
    const { map } = layBiome("marsh", "4");
    const wading = new Set(plantBiome("marsh", "4").filter(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) < 15.5 && map!.readTraits(x, z).pool > 0.4).map(({ name }) => name));
    expect([...wading].sort()).toEqual(["hummock", "reed"]);
  });

  it("не засіває бруківку, а сід пересаджує", () => {
    expect(plantBiome("meadow", "4", { paint: "cobble" }).length).toBeLessThan(plantBiome("meadow", "4").length / 10);
    expect(plantBiome("meadow", "4", { seed: 7 }).map(spotKey)).not.toEqual(plantBiome("meadow", "4").map(spotKey));
  });

  it("правка густоти в кутку не пересаджує решту", () => {
    const far = (plants: Plant[]) => plants.filter(({ z }) => z > -13).map(spotKey);
    expect(far(plantBiome("meadow", "4", { spoil: (index) => (index < 64 ? "0" : "4") }))).toEqual(far(plantBiome("meadow", "4")));
  });
});

describe("витоптана земля", () => {
  const prop = (model: string, at: [number, number, number], extra: object = {}) => ({ id: model, kind: "prop", model, at, yaw: 0, scale: 1, ...extra }) as WorldNode;
  const lay = (...things: WorldNode[]) => {
    const nodes: WorldNode[] = [...buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => "grass" }), ...things];
    const ground = readGround(nodes);
    ground.map = buildGroundMap(ground, nodes);
    return { readBare: (x: number, z: number) => ground.map!.readTraits(x, z).bare, plants: plantCover(ground, 24000, OPEN_SKY) };
  };

  it.each(["campfire", "bedroll"])("%s стоїть на голій землі й несе пляму за собою", (model) => {
    const [here, moved] = [lay(prop(model, [2000, 0, 2000])), lay(prop(model, [-6000, 0, 2000]))];
    expect(here.plants.filter(isNear(2, 2, 0.5))).toEqual([]);
    expect(here.readBare(2, 2)).toBe(1);
    expect(here.readBare(-6, 2)).toBe(0);
    expect(moved.readBare(-6, 2)).toBe(1);
    expect(moved.readBare(2, 2)).toBe(0);
    expect(moved.plants.some(isNear(2, 2, 1))).toBe(true);
  });

  it.each(["sackPile", "saltSacks", "wheelbarrow", "mineCart"])("під вантажем (%s) трава рідшає, а ґрунт не оголюється", (model) => {
    const [loaded, wild] = [lay(prop(model, [2000, 0, 2000])), lay()];
    expect(loaded.readBare(2, 2)).toBeGreaterThan(0.2);
    expect(loaded.readBare(2, 2)).toBeLessThan(0.45);
    const [left, was] = [loaded, wild].map(({ plants }) => plants.filter(isNear(2, 2, 1)).length);
    expect(left).toBeGreaterThan(0);
    expect(left).toBeLessThan(was);
  });

  it("на оголеному ґрунті нічого не росте, навіть скраю плями", () => {
    const camp = lay(prop("campfire", [2000, 0, 2000]), prop("tent", [-3000, 0, -3000], { yaw: 60 }), prop("bedroll", [5000, 0, 2000]));
    expect(camp.plants.filter(({ x, z }) => camp.readBare(x, z) > 0.42)).toEqual([]);
    expect(camp.plants.some(({ name }) => name === "nettle")).toBe(false);
  });

  it("перед наметом витоптано, позад нього росте трава", () => {
    const { readBare } = lay(prop("tent", [0, 0, 0]));
    expect([readBare(0, -2.4), readBare(0, 2.4)]).toEqual([1, 0]);
  });

  it("пляма повертається й росте разом із річчю", () => {
    const turned = lay(prop("bedroll", [2000, 0, 2000], { yaw: 90 }));
    expect(turned.readBare(3.1, 2)).toBeGreaterThan(turned.readBare(2, 3.1));
    expect(lay(prop("campfire", [2000, 0, 2000], { scale: 2 })).readBare(4.6, 2)).toBeGreaterThan(lay(prop("campfire", [2000, 0, 2000])).readBare(4.6, 2));
  });

  it("річ на підлозі, помості чи ящику землі під собою не чіпає", () => {
    const floor = { id: "floor", kind: "slab", at: [2000, 100, 2000], yaw: 30, size: [4000, 100, 4000], material: "planks", holes: [] } as WorldNode;
    const deck = { id: "deck", kind: "block", at: [2000, 0, 2000], yaw: 0, size: [4000, 300, 4000], material: "planks", shape: "box" } as WorldNode;
    for (const [base, y] of [[floor, 100], [deck, 300]] as const) for (const [x, z] of [[2, 2], [3.8, 2], [4.4, 2]])
      expect(lay(base, prop("tent", [2000, y, 2000])).readBare(x, z)).toBe(lay(base).readBare(x, z));
    expect(lay(prop("bedroll", [2000, 800, 2000])).readBare(2, 2)).toBe(0);
  });

  it("під стіною досі росте смуга кропиви", () => {
    const wall = lay({ id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [12000, 3000, 300], material: "ashlar", openings: [] } as WorldNode);
    expect(wall.readBare(0, 0)).toBeGreaterThan(0.6);
    expect(wall.plants.some(({ name, x, z }) => name === "nettle" && Math.abs(x) < 6 && Math.abs(z) < 0.5)).toBe(true);
  });
});

describe("зелень на скелі", () => {
  const readRooted = (beside: "salt" | "gravel" | "grass") => {
    const nodes = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: (x) => (x < 0 ? "rock" : beside) });
    const map = buildGroundMap(readGround(nodes), nodes)!;
    const pixels = map.texture.image.data as Uint8Array;
    return (x: number) => {
      const at = map.columns * map.rows + Math.floor((0 - map.minZ) / map.step) * map.columns + Math.floor((x - map.minX) / map.step);
      return pixels.subarray(at * 4, at * 4 + 4).reduce((sum, share) => sum + share, 0) / 255;
    };
  };

  it.each(["salt", "gravel"] as const)("біля голої скелі поруч із %s зелені немає", (beside) => {
    expect([-6, -2, -0.6, 0.6, 1.6, 2.6].map(readRooted(beside))).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("на лузі зелень доходить до скелі й сходить нанівець на камені", () => {
    const read = readRooted("grass");
    expect(read(2.6)).toBeCloseTo(1, 1);
    expect(read(0.3)).toBeGreaterThan(read(-0.6));
    expect(read(-3)).toBe(0);
  });
});

describe("край стін", () => {
  const house: WorldNode = { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [12000, 3000, 400], material: "stone", openings: [{ id: "door", kind: "door", at: 0, width: 1400, height: 2100, sill: 0 }] };
  const terrain = buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => "grass" });
  const ground = readGround([...terrain, house]);
  const map = (ground.map = buildGroundMap(ground, [...terrain, house]))!;

  it("під стіною росте висока трава, а перед дверима витоптано", () => {
    expect(map.readTraits(4, 0.6).sheltered).toBeGreaterThan(0.3);
    expect(map.readTraits(4, 9).sheltered).toBe(0);
    expect(map.readTraits(0, 0.9).bare).toBeGreaterThan(map.readTraits(4, 0.9).bare + 0.3);
  });

  it("від порога тягнеться вузька стежка, а прохідність землі не змінюється", () => {
    const [onPath, beside] = [0, 2.4].map((x) => Math.max(...[-0.6, -0.3, 0, 0.3, 0.6].map((shift) => map.readTraits(x + shift, 3).bare)));
    expect(onPath).toBeGreaterThan(beside + 0.4);
    expect(map.readTraits(0, 6).bare).toBe(0);
    const isHard = (nodes: readonly WorldNode[]) => nodes.map((node) => node.kind === "terrain" && [0, 1500, 3000].map((z) => isTerrainDifficult(node, 0, z)));
    const fresh = buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => "grass" });
    expect(terrain).toEqual(fresh);
    expect(isHard(terrain)).toEqual([[false, false, false]]);
  });

  it("волога під стіною лише темнить землю: болотяних рослин вона не кличе", () => {
    const pixels = map.texture.image.data as Uint8Array;
    const cell = Math.floor((0.6 - map.minZ) / map.step) * map.columns + Math.floor((4 - map.minX) / map.step);
    expect(pixels[cell * 4 + 1]).toBeGreaterThan(80);
    expect(map.readTraits(4, 0.6).damp).toBe(0);
  });
});

describe("скелі", () => {
  it("зелень на камені сходить нанівець від краю луки, а не обривається по клітинці", () => {
    const { columns, rows, step, minX, minZ, texture } = layGround((x) => (x < 0 ? "grass" : "rock")).map!;
    const pixels = texture.image.data as Uint8Array;
    const findGreen = (x: number) => {
      const at = (columns * rows + Math.floor(-minZ / step) * columns + Math.floor((x - minX) / step)) * 4;
      return pixels.slice(at, at + 4).reduce((sum, share) => sum + share, 0);
    };
    const [meadow, inner, outer, open] = [-8, -0.6, 0.6, 8].map(findGreen);
    expect(meadow).toBeGreaterThan(250);
    expect(inner).toBeLessThan(meadow);
    expect(outer).toBeLessThan(inner);
    expect(outer).toBeGreaterThan(0);
    expect(open).toBe(0);
  });

  const layCliff = () => layGround(() => "grass", (x) => (x > 0 ? 5000 : 0));

  it("унизу лежить осип: до брили тулиться каміння й дрібнота, на рівному його немає", () => {
    expect(strewTalus(layGround(() => "grass"))).toEqual([]);
    const talus = strewTalus(layCliff());
    expect(strewTalus(layCliff())).toEqual(talus);
    const count = (name: string) => talus.filter((one) => one.name === name).length;
    expect(count("boulder")).toBeGreaterThan(3);
    expect(count("rubble")).toBeGreaterThan(count("boulder") * 2);
    expect(count("stones")).toBeGreaterThan(count("rubble"));
    expect(talus.every(({ x }) => Math.abs(x) < 4)).toBe(true);
  });

  it("під склепінням печери брила зі стіни не стирчить, а просто неба й дрібнота лежать, де лежали", () => {
    const [open, cave] = [layCliff(), layCliff()];
    const vault = { id: "vault", kind: "roof", shape: "vault", at: [0, 6000, -8000], yaw: 0, size: [12000, 2000, 16000], material: "rock" } as WorldNode;
    cave.vaults = readGround([vault]).vaults;
    const countPlants = (ground: Ground) => growGrass(ground, createWorldMaterial(createSharedUniforms(), "solid"), 24000, () => true).reduce((sum, { count }) => sum + count, 0);
    const boulders = strewTalus(open).filter(({ name }) => name === "boulder");
    const inside = boulders.filter(({ z }) => z <= 0).length;
    expect(inside).toBeGreaterThan(1);
    expect(boulders.length).toBeGreaterThan(inside);
    expect(countPlants(open) - countPlants(cave)).toBe(inside);
  });

  it("каміння, якого крізь воду не видно, не малюється, а решта лежить, де лежала", () => {
    const layPool = (level: number) => {
      const nodes: WorldNode[] = [...buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x) => (x > 0 ? 5000 : 0), findPaint: () => "grass" }), { id: "pool", kind: "water", at: [0, level, 0], yaw: 0, size: [32000, 4000, 32000], style: "still" }];
      const ground = readGround(nodes);
      ground.map = layCliff().map;
      return ground;
    };
    const listSpots = (ground: Ground) => new Set(growGrass(ground, createWorldMaterial(createSharedUniforms(), "solid"), 24000, OPEN_SKY).flatMap((mesh) => Array.from({ length: mesh.count }, (_, index) => mesh.instanceMatrix.array.slice(index * 16 + 12, index * 16 + 15).join())));
    const [shallow, deep] = [layPool(1000), layPool(3500)];
    expect(strewTalus(shallow).filter((stone) => isDrowned(shallow, stone))).toEqual([]);
    expect(strewTalus(deep).filter((stone) => !isDrowned(deep, stone)).every(({ y }) => y > 1)).toBe(true);
    const drowned = strewTalus(deep).filter((stone) => isDrowned(deep, stone)).length;
    expect(drowned).toBeGreaterThan(20);
    const [before, after] = [listSpots(shallow), listSpots(deep)];
    expect(before.size - after.size).toBeGreaterThanOrEqual(drowned);
    expect([...after].filter((spot) => !before.has(spot))).toEqual([]);
  });

  it("берег річки в прогалині земляний, а в гурті камʼяний", () => {
    const river: WorldNode = { id: "river", kind: "water", at: [0, -500, 0], yaw: 0, size: [8000, 1500, 32000], style: "river" };
    const nodes: WorldNode[] = [...buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x) => (Math.abs(x) < 4000 ? -2000 : 0), findPaint: () => "grass" }), river];
    const ground = readGround(nodes);
    ground.map = buildGroundMap(ground, nodes);
    const spots = buildCliffs(ground)!.getAttribute("position");
    const rocky = new Set(Array.from({ length: spots.count }, (_, index) => `${Math.sign(spots.getX(index))}:${Math.floor(spots.getZ(index) - 0.01)}`));
    const banks = [-4.5, 3.5].flatMap((x) => Array.from({ length: 30 }, (_, index) => ({ flock: findFlock(x + 0.5, index - 14.5), isRock: rocky.has(`${Math.sign(x)}:${index - 15}`) })));
    expect(banks.some(({ isRock }) => isRock)).toBe(true);
    expect(banks.filter(({ flock }) => flock < EARTHEN_FLOCK - 0.3).length).toBeGreaterThan(3);
    expect(banks.filter(({ flock, isRock }) => flock > EARTHEN_FLOCK + 0.3 && !isRock)).toEqual([]);
  });

  it("вбирають лише урвища", () => {
    expect(buildCliffs(layGround(() => "grass"))).toBeNull();
    const cliffs = buildCliffs(layGround(() => "grass", (x) => (x > 0 ? 6000 : 0)));
    expect(cliffs!.getAttribute("position").count).toBeGreaterThan(0);
  });

  it("брили не заступають проходу внизу, не стирчать над краєм і лишають міст вільним", () => {
    const layRidge = (bump = 0, extra: WorldNode[] = [], high = 6000) => {
      const nodes: WorldNode[] = [...buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x, z) => (x > 0 ? high + (z < -12000 ? bump : 0) : 0), findPaint: () => "grass" }), ...extra];
      const ground = readGround(nodes);
      ground.map = buildGroundMap(ground, nodes);
      const spots = buildCliffs(ground)!.getAttribute("position");
      return Array.from({ length: spots.count }, (_, index) => new Vector3().fromBufferAttribute(spots, index));
    };
    const spots = layRidge();
    expect(layRidge()).toEqual(spots);
    for (const low of [spots, layRidge(0, [], 2000)]) expect(low.filter(({ x, y }) => y > 0.1 && y < 2 && x < -1.1)).toEqual([]);
    expect(Math.max(...spots.map(({ y }) => y))).toBeLessThan(6.45);
    const listSouth = (all: Vector3[]) => all.filter(({ z }) => z > -4).map(({ x, y, z }) => [x, y, z].map((part) => part.toFixed(2)).join()).sort();
    expect(listSouth(layRidge(1500))).toEqual(listSouth(spots));
    const isOnDeck = ({ x, y, z }: Vector3) => Math.abs(z) < 1 && x < 0.7 && y > 5;
    const bridge: WorldNode = { id: "bridge", kind: "bridge", at: [-2600, 5000, 0], yaw: 90, size: [2000, 220, 6600], style: "planks", rise: 0 };
    expect(spots.some(isOnDeck)).toBe(true);
    expect(layRidge(0, [bridge]).filter(isOnDeck)).toEqual([]);
  });

  it("на різкому зламі має ребро, а не заокруглення", () => {
    const cliffs = buildCliffs(layGround(() => "grass", (x) => (x > 0 ? 6000 : 0)))!;
    const [spots, normals, index] = [cliffs.getAttribute("position"), cliffs.getAttribute("normal"), cliffs.getIndex()!];
    const byPlace = new Map<string, Vector3[]>();
    for (const corner of new Set(index.array)) {
      const key = [spots.getX(corner), spots.getY(corner), spots.getZ(corner)].map((value) => value.toFixed(3)).join();
      byPlace.set(key, [...(byPlace.get(key) ?? []), new Vector3().fromBufferAttribute(normals, corner)]);
    }
    const sharp = [...byPlace.values()].filter((here) => here.some((one) => here.some((other) => one.angleTo(other) > 0.7)));
    expect(sharp.length).toBeGreaterThan(byPlace.size * 0.1);
  });

  it("на кромці звисає трава, а на камʼяній кромці ні", () => {
    const layRim = (paint: TerrainPaint) => layGround(() => paint, (x) => (x > 0 ? 6000 : 0));
    const fringe = fringeRims(layRim("grass"));
    expect(fringe.length).toBeGreaterThan(100);
    for (const { x, y } of fringe) { expect(Math.abs(x)).toBeLessThan(1.6); expect(y).toBeGreaterThan(5.5); }
    expect(fringeRims(layRim("rock"))).toEqual([]);
  });
});

it("рівна земля лягає великими трикутниками, а з дрібними поруч зшита без щілин", () => {
  const count = (findHeight?: (x: number, z: number) => number, pitX?: number) => {
    const isDugOnPhone = pitX !== undefined;
    const plain = layGround(() => "grass", findHeight);
    const ground = isDugOnPhone ? readGround([...plain.terrains, { id: "cellar", kind: "cut", at: [pitX, -4000, 0], yaw: 0, size: [5000, 9000, 3000] }]) : plain;
    return ground.terrains.map((node) => {
      const geometry = buildTerrainGeometry(node, ground, isDugOnPhone);
      const [index, spots] = [[...geometry.getIndex()!.array], geometry.getAttribute("position")];
      const edges = new Map<string, number>();
      let [area, rim] = [0, 0];
      for (let first = 0; first < index.length; first += 3) {
        const [a, b, c] = index.slice(first, first + 3);
        area += ((spots.getZ(b) - spots.getZ(a)) * (spots.getX(c) - spots.getX(a)) - (spots.getX(b) - spots.getX(a)) * (spots.getZ(c) - spots.getZ(a))) / 2;
        for (const [from, to] of [[a, b], [b, c], [c, a]]) {
          const isRim = Math.abs(spots.getX(from) - spots.getX(to)) < 1e-6 && Math.abs(Math.abs(spots.getX(from)) - 16) < 1e-6 || Math.abs(spots.getZ(from) - spots.getZ(to)) < 1e-6 && Math.abs(Math.abs(spots.getZ(from)) - 16) < 1e-6;
          if (isRim) rim += 1;
          else edges.set([from, to].sort((left, right) => left - right).join(), (edges.get([from, to].sort((left, right) => left - right).join()) ?? 0) + 1);
        }
      }
      return { triangles: index.length / 3, area, rim, torn: [...edges.values()].filter((times) => times !== 2).length };
    });
  };
  const [flat] = count();
  const [hilly] = count((x, z) => Math.max(0, 1500 - Math.hypot(x, z) / 4));
  expect([flat.torn, hilly.torn]).toEqual([0, 0]);
  /// Сусідня ділянка може бути дрібною: на межі кожні пів метра своя вершина з обох боків.
  expect([flat.rim, hilly.rim]).toEqual([256, 256]);
  /// Рваний лише край ями: 16 м по пів метра.
  expect(count(undefined, 0)[0].torn).toBe(32);
  /// Яма за пів метра від межі: на самій межі лишаються цілі метри, як у неподіленого сусіда.
  const [beside] = count(undefined, 13_000);
  expect([beside.torn, beside.rim, beside.area]).toEqual([32, 128, 1009]);
  /// Яма виходить за межу: край не стягується й ями не закриває.
  const [open] = count(undefined, 14_000);
  expect([open.rim, open.area]).toEqual([126, 1010.5]);
  expect(flat.area).toBeCloseTo(1024, 3);
  expect(hilly.area).toBeCloseTo(1024, 3);
  expect(flat.triangles).toBeLessThan(2400);
  expect(hilly.triangles).toBeGreaterThan(flat.triangles + 300);
});

describe("далина за краєм карти", () => {
  const readSpots = (geometry: BufferGeometry | null) => {
    const spots = geometry!.getAttribute("position");
    return Array.from({ length: spots.count }, (_, index) => ({ x: spots.getX(index), y: spots.getY(index), z: spots.getZ(index) }));
  };
  const listRim = (half: number) => Array.from({ length: half * 8 }, (_, index) => index / 4 - half + 0.125).flatMap((along): [number, number][] => [[along, -half], [along, half], [-half, along], [half, along]]);
  const layRiver = () => {
    const nodes: WorldNode[] = [
      ...buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x) => (Math.abs(x) < 4000 ? -2000 : 0), findPaint: () => "grass" }),
      { id: "river", kind: "water", at: [0, -500, 0], yaw: 0, size: [8000, 1500, 32000], style: "river" },
    ];
    const ground = readGround(nodes);
    ground.map = buildGroundMap(ground, nodes);
    return ground;
  };

  it("трава сходить нанівець за дюжину метрів від краю й не краде рослин у карти", () => {
    const plants = plant(() => "grass");
    const beyond = plants.map(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) - 16).filter((far) => far > 0);
    expect(Math.max(...beyond)).toBeLessThan(12.5);
    const [near, middle, far] = [0, 4, 8].map((from) => beyond.filter((away) => away >= from && away < from + 4).length / (32 + 2 * from + 4));
    expect(near).toBeGreaterThan(middle * 1.4);
    expect(middle).toBeGreaterThan(far * 1.4);
  });

  it("річка тече долиною до обрію, а обабіч стають пагорби", () => {
    const far = readSpots(buildOutskirts(layRiver())).filter(({ z }) => z > 150);
    const valley = far.filter(({ x }) => Math.abs(x) < 20);
    expect(valley.length).toBeGreaterThan(0);
    expect(Math.max(...valley.map(({ y }) => y))).toBeLessThan(0);
    expect(Math.max(...far.map(({ y }) => y))).toBeGreaterThan(8);
  });

  it.each([1000, 1600, 3000])("крізь урвище, що сягає краю карти, не видно неба: схил завширшки %i мм", (run) => {
    const holes: string[] = [];
    for (const turn of [0, 25, 90, 160, 205])
      for (const shift of [0, 500, 1000]) {
        const [sin, cos] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
        const findDepth = (x: number, z: number) => Math.min(1, Math.max(0, (x * cos + z * sin - shift) / run)) * -9000;
        const ground = layGround(() => "grass", findDepth);
        const meshes = [...ground.terrains.map((node) => buildTerrainGeometry(node, ground, true)), buildOutskirts(ground)!, buildCliffs(ground, ground.terrains, "light")!].map((geometry) => new Mesh(geometry));
        for (const [x, z] of listRim(16).filter(([x, z]) => [[0.3, 0], [0, 0.3]].some(([dx, dz]) => findDepth((x + dx) * 1000, (z + dz) * 1000) !== findDepth((x - dx) * 1000, (z - dz) * 1000))))
          for (const yaw of [0.4, 3.5]) {
            const way = new Vector3(Math.sin(yaw), 0.8, Math.cos(yaw)).normalize();
            const at = new Vector3(x, (ground.findHeight(x, z) ?? 0) - 0.1, z);
            const ray = new Raycaster(at.clone().addScaledVector(way, 40), way.clone().negate());
            if (!meshes.some((mesh) => ray.intersectObject(mesh).length)) holes.push(`${turn}° ${shift} мм: ${x}, ${z}`);
          }
      }
    expect(holes).toEqual([]);
  }, 60_000);

  it.each([
    { name: "двір далеко за краєм", at: [160, 0, 60] },
    { name: "двір на обрії", at: [225, 0, 140] },
    { name: "двір на розі", at: [-70, -2, -90] },
    { name: "двір впритул до краю", at: [36, 0, 4] },
    { name: "двір наполовину на рельєфі", at: [20, 1, -10] },
  ])("$name: ні земля, ні трави, ні ліс не заходять у споруду", ({ at: [x, y, z] }) => {
    const hill = (hillX: number) => 1500 + hillX / 20;
    const terrain = buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: hill, findPaint: () => "grass" });
    const yard = YARD_NODES.map((node) => ({ ...node, at: [node.at[0] + x * 1000, node.at[1] + y * 1000, node.at[2] + z * 1000] }) as WorldNode);
    const layLand = (nodes: WorldNode[]) => { const ground = readGround(nodes); ground.map = buildGroundMap(ground, nodes); return ground; };
    const ground = layLand([...terrain, ...yard]);
    const floor = y - 3.3;
    const isInYard = (spot: { x: number; z: number }, margin = 0) => Math.abs(spot.x - x) < 20 + margin && Math.abs(spot.z - z) < 20 + margin;
    const isBeyond = (spot: { x: number; z: number }) => Math.max(Math.abs(spot.x), Math.abs(spot.z)) > 16.31;
    const land = new Mesh(buildOutskirts(ground)!);
    const grid = Array.from({ length: 21 * 21 }, (_, index) => ({ x: x - 20 + (index % 21) * 2, z: z - 20 + Math.floor(index / 21) * 2 })).filter(isBeyond);
    const heights = grid.map((spot) => new Raycaster(new Vector3(spot.x + 0.001, 90, spot.z + 0.001), new Vector3(0, -1, 0)).intersectObject(land)[0]?.point.y);
    expect(heights.filter((height) => height === undefined || height > floor)).toEqual([]);
    expect(plantCover(ground, 24000, OPEN_SKY).filter((spot) => isBeyond(spot) && isInYard(spot) && spot.y > floor)).toEqual([]);
    expect(readSpots(buildFarWoods(ground)).filter((spot) => isInYard(spot, 1))).toEqual([]);
    const isAway = (spot: { x: number; z: number }) => !isInYard(spot, 230);
    const wild = readSpots(buildOutskirts(layLand([...terrain])));
    const found = new Set(readSpots(buildOutskirts(ground)).map(({ x: spotX, y: spotY, z: spotZ }) => [spotX, spotY, spotZ].join()));
    expect(wild.filter((spot) => isAway(spot) && !found.has([spot.x, spot.y, spot.z].join()))).toEqual([]);
  });

  it("ліс щоразу той самий, стоїть далеко й не росте серед піску", () => {
    const woods = readSpots(buildFarWoods(layGround(() => "grass")));
    expect(woods).toEqual(readSpots(buildFarWoods(layGround(() => "grass"))));
    expect(woods.every(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) > 16 + 11)).toBe(true);
    expect(buildFarWoods(layGround(() => "sand"))).toBeNull();
  });
});

describe("ями під будівлями", () => {
  it("земляні стінки не стирчать над ґрунтом, навіть на схилі", () => {
    const findSlope = (x: number) => x / 4;
    const terrain = buildTerrainTiles({ corner: [-16000, 0, -16000], tiles: [1, 1], side: 32, cell: 1000, findHeight: findSlope, findPaint: () => "grass" });
    const pit: WorldNode = { id: "cellar", kind: "cut", at: [0, -4000, 0], yaw: 0, size: [6000, 9000, 4000] };
    const shared = createSharedUniforms();
    const solid = createWorldMaterial(shared, "solid");
    const world = new WorldMesh({ solid, terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
    world.show([...terrain, pit], EMPTY_RUNTIME);
    const meshes: Mesh[] = [];
    const isOnMap = ({ geometry }: Mesh) => { geometry.computeBoundingBox(); return geometry.getAttribute("position").count > 0 && geometry.boundingBox!.max.x < 16; };
    world.root.traverse((item) => { if (item instanceof Mesh && item.material === solid && isOnMap(item)) meshes.push(item); });
    expect(meshes).toHaveLength(1);
    const walls = meshes[0].geometry.getAttribute("position");
    const spots = Array.from({ length: walls.count }, (_, index) => ({ x: walls.getX(index), y: walls.getY(index) }));
    expect(Math.max(...spots.map(({ y }) => y))).toBeGreaterThan(0.5);
    expect(spots.every(({ x, y }) => y <= x / 4 + 0.01)).toBe(true);
  });
});

describe("плющ", () => {
  const findIvySides = (node: WallNode, ground: number | null, covers: WorldNode[]) => findWallSite(node, ground, { covers, walls: [] } as never).ivySides;
  const wall = { id: "wall", kind: "wall", at: [0, 0, 3000], yaw: 0, size: [8000, 3000, 400], material: "brick", openings: [] } as const satisfies WorldNode;
  const roof = { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 90, size: [7000, 2500, 9000], material: "slate", shape: "gable" } as const satisfies WorldNode;

  it("росте лише з боку, де над стіною небо", () => {
    expect(findIvySides({ ...wall, openings: [] }, 0, [])).toEqual([1, -1]);
    expect(findIvySides({ ...wall, openings: [] }, 0, [roof])).toEqual([1]);
  });

  it("не чіпляється за дерево, низькі стінки й стіни, що не стоять на землі", () => {
    expect(findIvySides({ ...wall, openings: [], material: "timber" }, 0, [])).toEqual([]);
    expect(findIvySides({ ...wall, openings: [], size: [8000, 1200, 400] }, 0, [])).toEqual([]);
    expect(findIvySides({ ...wall, openings: [] }, -2000, [])).toEqual([]);
    expect(findIvySides({ ...wall, openings: [] }, null, [])).toEqual([]);
  });
});

describe("предмети", () => {
  const packs = ["decor", "structures"].flatMap((folder) => {
    const { packs: listed } = JSON.parse(readFileSync(`public/world3d/${folder}/manifest.json`, "utf8")) as { packs: object };
    return Object.keys(listed).map((name) => openWholePack(`public/world3d/${folder}`, name));
  });
  const packed = new Map(packs.flatMap((models) => [...models]));

  it.each(Object.keys(WORLD_PROPS) as PropModel[])("%s має скінченну геометрію: з пакета або намальовану кодом", (model) => {
    const ready = packed.get(model);
    const draw = PROP_DRAWS[model];
    if (!ready && !draw) throw new Error(`«${model}» немає ні в маніфестах, ні в малюнках кодом`);
    const spots = ready ? ready.levels.map((geometry) => geometry!.getAttribute("position").array) : [drawAlone(draw!)];
    expect(spots).toHaveLength(ready ? 3 : 1);
    for (const array of spots) {
      expect(array.length).toBeGreaterThan(0);
      expect(array.every(Number.isFinite)).toBe(true);
    }
  });

  /// Скеля чи кристал виступають над своєю основою, тож допуск — третина сторони, а для дрібного — 17 см.
  it.each((Object.keys(WORLD_PROPS) as PropModel[]).filter((model) => packed.has(model)))("%s: модель пакета такого ж розміру, як тіло", (model) => {
    const sides = packed.get(model)!.size.toArray().map((side) => side * 1000);
    WORLD_PROPS[model].size.forEach((side, axis) => expect(Math.abs(sides[axis] - side), `${"xyz"[axis]}: модель ${Math.round(sides[axis])}, тіло ${side}`).toBeLessThan(Math.max(170, side * 0.36)));
  });

  const measureStandIn = (model: PropModel) => {
    const writer = new MeshWriter();
    findStandInDraw(model)(writer, createDice(7), null, "green");
    const array = writer.build().getAttribute("position").array;
    const sides = (axis: number) => Array.from({ length: array.length / 3 }, (_, index) => array[index * 3 + axis]);
    const [across, high] = [sides(0), sides(1)];
    const atTop = across.filter((_, index) => high[index] > Math.max(...high) / 2);
    return { topWidth: Math.max(...atTop) - Math.min(...atTop), sides: [0, 1, 2].map((axis) => (array.length ? Math.max(...sides(axis)) - Math.min(...sides(axis)) : 0)), high };
  };

  it.each((Object.keys(WORLD_PROPS) as PropModel[]).filter((model) => packed.has(model)))("%s: замінник не більший за сам предмет", (model) => {
    measureStandIn(model).sides.forEach((side, axis) => expect(side * 1000).toBeLessThanOrEqual(WORLD_PROPS[model].size[axis] + 1));
  });

  it.each(["candelabra", "stalagmite", "stalactite", "crystalCluster", "chair"] as const)("%s до завантаження — тіло на всю висоту, а не диск із жердиною", (model) => {
    const { sides, topWidth } = measureStandIn(model);
    expect(sides[1] * 1000).toBeGreaterThan(WORLD_PROPS[model].size[1] * 0.9);
    expect(topWidth / sides[0]).toBeGreaterThan(0.2);
  });

  it.each([["повний", false], ["грубий", true]] as const)("кільце криниці (%s профіль) — кладка без просвітів і без зламаних нормалей", (_name, isLight) => {
    const writer = new MeshWriter(isLight);
    PROP_DRAWS.well!(writer, createDice(7), null, "green");
    const well = new Mesh(writer.build());
    const { position, normal } = well.geometry.attributes;
    for (let index = 0; index < position.count; index += 1) expect(new Vector3().fromBufferAttribute(normal, index).length()).toBeCloseTo(1, 1);
    const reaches = Array.from({ length: 240 }, (_, index) => {
      const [angle, y] = [(index / 240) * Math.PI * 2, 0.06 + ((index * 7) % 60) / 80];
      const ray = new Raycaster(new Vector3(Math.sin(angle) * 3, y, Math.cos(angle) * 3), new Vector3(-Math.sin(angle), 0, -Math.cos(angle)));
      return 3 - ray.intersectObject(well)[0].distance;
    });
    expect(Math.min(...reaches)).toBeGreaterThan(0.74);
    expect(Math.max(...reaches) - Math.min(...reaches)).toBeGreaterThan(0.03);
    expect(position.count / 3).toBeLessThan(isLight ? 6000 : 12_000);
  });

  it("твердий предмет показує, куди не пройти, а те, що висить угорі, не малюється", () => {
    expect(measureStandIn("chest").sides[0]).toBeCloseTo(0.9, 2);
    expect(measureStandIn("lectern").sides[0]).toBeCloseTo(0.67, 2);
    expect(measureStandIn("chandelier").high).toEqual([]);
    expect(measureStandIn("ruin-vault-edge").high).toEqual([]);
  });

  it("замінник клітки — ґрати тих самих меж, що й модель, і не дорожчі за 200 трикутників", () => {
    const { sides, high } = measureStandIn("cage");
    packed.get("cage")!.size.toArray().forEach((side, axis) => expect(Math.abs(sides[axis] - side), "xyz"[axis]).toBeLessThan(0.04));
    expect(high.length / 3).toBeGreaterThan(100);
    expect(high.length / 3).toBeLessThanOrEqual(200);
  });

  it("бочка й глек до завантаження — тіло на всю висоту, а не диск із жердиною", () => {
    for (const model of ["barrel", "jug"] as const) {
      const { sides, topWidth } = measureStandIn(model);
      expect(topWidth / sides[0], model).toBeGreaterThan(0.95);
    }
  });

  it("вітер хилить вершечок полумʼя, а основа стоїть на дровах", () => {
    const writer = new MeshWriter();
    drawFlame(writer, createDice(7), 0.46);
    const { position, meta } = writer.build().attributes;
    const sways = Array.from({ length: position.count }, (_, index) => ({ y: position.getY(index), sway: meta.getZ(index) }));
    expect(Math.max(...sways.filter(({ y }) => y < 0.01).map(({ sway }) => sway))).toBe(0);
    expect(Math.max(...sways.map(({ sway }) => sway))).toBeCloseTo(0.46, 2);
  });

  it.each(["oak", "pine", "cart", "fence", "boulder"] as const)("%s у легкому профілі має той самий обрис із меншої кількості трикутників", (model) => {
    const [high, light] = [false, true].map((isLight) => {
      const writer = new MeshWriter(isLight);
      PROP_DRAWS[model]!(writer, createDice(7), null, "green");
      const geometry = writer.build();
      geometry.computeBoundingBox();
      return { count: geometry.index?.count ?? geometry.getAttribute("position").count, size: geometry.boundingBox!.getSize(new Vector3()).toArray() };
    });
    expect(light.count).toBeLessThan(high.count * 0.85);
    light.size.forEach((side, axis) => expect(side / high.size[axis]).toBeCloseTo(1, 0.6));
  });

  it.each([false, true])("ялина тримає конус: голого стовбура між ярусами немає (легкий профіль: %s)", (isLight) => {
    const gaps = Array.from({ length: 16 }, (_, seed) => {
      const writer = new MeshWriter(isLight);
      PROP_DRAWS.pine!(writer, createDice(seed), null, "green");
      const { array } = writer.build().getAttribute("position");
      const points = Array.from({ length: array.length / 3 }, (_, index) => ({ y: array[index * 3 + 1], out: Math.hypot(array[index * 3], array[index * 3 + 2]) }));
      const top = Math.max(...points.map(({ y }) => y));
      const tips = points.filter(({ y, out }) => y > 1.2 && y < top - 0.6 && out > (1 - y / top) * 1.1).map(({ y }) => y).sort((low, high) => low - high);
      return Math.max(...tips.slice(1).map((y, index) => y - tips[index]));
    });
    expect(Math.max(...gaps)).toBeLessThan(0.4);
  });

  it.each(["mushrooms", "stump", "firewood"] as const)("%s не малює порожніх трикутників", (model) => {
    const array = drawAlone(PROP_DRAWS[model]!);
    const areas = Array.from({ length: array.length / 9 }, (_, index) => {
      const [a, b, c] = [0, 3, 6].map((shift) => new Vector3().fromArray(array, index * 9 + shift));
      return b.sub(a).cross(c.sub(a)).length();
    });
    expect(Math.min(...areas)).toBeGreaterThan(0);
  });

  it.each([false, true])("малий валун легший за великий, а обрис той самий (легкий профіль: %s)", (isLight) => {
    const uniforms = createSharedUniforms();
    const drawBoulder = (scale: number) => {
      const world = new WorldMesh({ solid: createWorldMaterial(uniforms, "solid"), terrain: createWorldMaterial(uniforms, "terrain"), shadows: createShadowMaterials(uniforms) }, isLight);
      world.show([{ id: "rock", kind: "prop", model: "boulder", at: [0, 0, 0], yaw: 0, scale }], EMPTY_RUNTIME);
      let count = 0;
      world.root.traverse((item) => { if (item instanceof Mesh) count += (item.geometry.getIndex()?.count ?? item.geometry.getAttribute("position").count) / 3; });
      return { count, size: new Box3().setFromObject(world.root).getSize(new Vector3()).divideScalar(scale) };
    };
    const [small, big] = [drawBoulder(0.5), drawBoulder(0.75)];
    expect(small.count).toBeLessThan(big.count * 0.62);
    expect(small.size.distanceTo(big.size)).toBeLessThan(big.size.length() * 0.06);
  });
});

function drawAlone(draw: Draw) {
  const writer = new MeshWriter();
  draw(writer, createDice(7), null, "green");
  return writer.build().getAttribute("position").array;
}

describe("дах", () => {
  const drawShape = (shape: "gable" | "hip", material: "thatch" | "shingle", size: [number, number, number]) => {
    const writer = new MeshWriter();
    drawRoof(writer, { id: "roof", kind: "roof", at: [0, 0, 0], yaw: 0, size, material, shape });
    const { array } = writer.build().getAttribute("position");
    return Array.from({ length: array.length / 3 }, (_, index) => [array[index * 3], array[index * 3 + 1], array[index * 3 + 2]]);
  };

  it.each([["thatch", 8000, 5000], ["shingle", 5000, 8000], ["thatch", 5000, 5000]] as const)("вальма (%s, %i×%i) не виступає за чотири схили", (material, width, depth) => {
    const [halfX, halfZ, run] = [width / 2000, depth / 2000, Math.min(width, depth) / 2000];
    const outside = drawShape("hip", material, [width, 2500, depth]).filter(([x, y, z]) => (Math.min(halfX - Math.abs(x), halfZ - Math.abs(z)) / run) * 2.5 < y - 0.75);
    expect(outside).toEqual([]);
  });

  it("двосхилий дах має щипець на торці", () => {
    expect(drawShape("gable", "shingle", [8000, 2500, 5000]).some(([x, y]) => Math.abs(x) > 3.9 && y > 2.2)).toBe(true);
  });

  it("мох ґонту густіший під сусіднім рядом, ніж на вільному краї дощечки", () => {
    const writer = new MeshWriter();
    drawRoof(writer, { id: "roof", kind: "roof", at: [0, 0, 0], yaw: 0, size: [8000, 2500, 5000], material: "shingle", shape: "gable" });
    const { array } = writer.build().getAttribute("meta");
    const grown = Array.from({ length: array.length / 4 }, (_, index) => -array[index * 4 + 3]).filter((moss) => moss > 1);
    expect(grown.length).toBeGreaterThan(100);
    const [lip, , tucked] = grown;
    expect(tucked - 1).toBeGreaterThan((lip - 1) * 3);
  });
});

it("16-бітні позначки вершин тримають найбільший номер частини й бік каменю", () => {
  const writer = new MeshWriter();
  const findParts = () => { const meta = writer.build().getAttribute("meta"); return [...new Set(Array.from({ length: meta.count }, (_, vertex) => meta.getY(vertex) + PART_MIDDLE))]; };
  for (const part of [0, 2049, 4095]) { writer.part = part; writer.use({ layer: "hewn" }).box([0, 0, 0], [1, 1, 1], 0); }
  expect(findParts()).toEqual([0, 2049, 4095]);
  expect(writer.build().getAttribute("meta").array.BYTES_PER_ELEMENT).toBe(2);
});

describe("полумʼя", () => {
  const LIT = (["chandelier", "candlestick", "candelabra", "oilLamp", "altar", "brazier", "campfire", "hearth"] as const);
  const shared = createSharedUniforms();
  const readGlowing = (nodes: WorldNode[]) => {
    const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
    world.show(nodes, EMPTY_RUNTIME);
    const triangles: number[] = [];
    world.root.traverse((item) => {
      if (!(item instanceof Mesh)) return;
      const [meta, index] = [item.geometry.getAttribute("meta"), item.geometry.getIndex()];
      if (!meta) return;
      const corners = Array.from({ length: index?.count ?? meta.count }, (_, at) => { const vertex = index ? index.getX(at) : at; return meta.getX(vertex) === findLayerIndex("wax") && meta.getW(vertex) > 0.9 ? 1 : 0; });
      for (let at = 0; at < corners.length; at += 3) triangles.push(corners[at] + corners[at + 1] + corners[at + 2]);
    });
    return triangles;
  };

  /// Тінь прибирає вершини полумʼя: трикутник, спільний зі свічкою, витягся б через усю кімнату.
  it.each(LIT)("%s: полумʼя не ділить трикутників зі свічкою чи дровами", (model) => {
    const prop = { id: model, kind: "prop", model, at: [0, 0, 0], yaw: 0, scale: 1 } as PropNode;
    const corners = new Set(readGlowing([prop, buildPropLight(prop, "light")!]));
    expect(corners).toContain(3);
    expect(corners.has(1) || corners.has(2)).toBe(false);
  });
  it("світні гриби не малюють під сяйвом другої, невидимої шапки", () => {
    const prop = { id: "caps", kind: "prop", model: "mushrooms", at: [0, 0, 0], yaw: 0, scale: 1 } as PropNode;
    const light = buildPropLight(prop, "light", true)!;
    const [lit, dark] = [light, { ...light, isOff: true }].map((node) => readGlowing([prop, node]).length);
    expect(lit).toBeGreaterThan(dark);
    expect(lit).toBeLessThan(dark * 1.3);
  });
  it.each(["lantern", "torch", "candle"] as const)("світло «%s»: те саме, а згасле нічого не світить", (style) => {
    const light = { id: style, kind: "light", at: [0, 2000, 0], yaw: 0, style, color: 0xffa04e, power: 30, reach: 6000 } as WorldNode;
    expect(new Set(readGlowing([light]))).toEqual(new Set([0, 3]));
    expect(readGlowing([{ ...light, isOff: true } as WorldNode]).every((corners) => corners === 0)).toBe(true);
  });
});

describe("трава на вітрі", () => {
  it.each([false, true])("вершечки трави, квітів і папороті хиляться помітно, а корінь стоїть (легкий профіль: %s)", (isLight) => {
    const shapes = buildCoverShapes(isLight);
    for (const name of ["tuft", "clump", "bloom", "rosette"] as const) {
      const { position, meta } = shapes[name].attributes;
      const spots = Array.from({ length: position.count }, (_, at) => ({ up: position.getY(at), sway: meta.getZ(at) }));
      expect(spots.filter(({ up }) => up <= 0.03).every(({ sway }) => sway === 0), name).toBe(true);
      expect(Math.max(...spots.map(({ sway }) => sway)), name).toBeGreaterThan(0.45);
    }
  });
});

describe("дерева на обрії", () => {
  it.each(["high", "light", "ultra"])("листяне дерево має рваний край і короткий стовбур, а не овал на паличці (%s)", async (profile) => {
    const { data, info: { width, height: side } } = await sharp(`public/world3d/environment/${profile}/plants.webp`).extractChannel("alpha").raw().toBuffer({ resolveWithObject: true });
    const [high, wide] = [side / 2, side / 4];
    const measureOutline = (left: number) => {
      const isLeaf = (x: number, y: number) => data[y * width + left + x] > 128;
      const rows = Array.from({ length: high }, (_, y) => Array.from({ length: wide }, (_, x) => isLeaf(x, y)));
      const area = rows.flat().filter(Boolean).length;
      const edges = rows.flatMap((row, y) => row.map((leaf, x) => Number(x > 0 && leaf !== row[x - 1]) + Number(y > 0 && leaf !== rows[y - 1][x]))).reduce((sum, edge) => sum + edge, 0);
      const pole = [...rows].reverse().findIndex((row) => row.filter(Boolean).length > wide / 4) / high;
      return { ragged: edges / Math.sqrt(area), pole };
    };
    const [fir, leafy] = [measureOutline(side / 2), measureOutline((side * 3) / 4)];
    expect(leafy.ragged / fir.ragged).toBeGreaterThan(0.62);
    expect(leafy.pole).toBeLessThan(0.22);
  });
});

describe("каміння", () => {
  it("верхні грані скель дивляться вгору", () => {
    const { crag, ledge, rubble } = buildCoverShapes(false);
    for (const { attributes: { position, normal } } of [crag, ledge, rubble]) {
      const top = Array.from({ length: position.count }, (_, at) => at).reduce((best, at) => (position.getY(at) > position.getY(best) ? at : best));
      expect(normal.getY(top)).toBeGreaterThan(0.5);
      expect(Math.min(...Array.from({ length: normal.count }, (_, at) => normal.getY(at)))).toBeGreaterThan(-0.01);
    }
  });
});

it("темні кущі згори світлішають лише там, де рослина має відтінок виду, і ще до того, як three на нього помножить", () => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  createWorldMaterial(createSharedUniforms(), "solid").onBeforeCompile(shader as WebGLProgramParametersWithUniforms, null as never);
  const tinted = [...shader.fragmentShader.matchAll(/#ifdef USE_COLOR\n([^]*?)#endif/g)];
  expect(tinted).toHaveLength(2);
  expect(tinted[0][1]).toContain("soil/=mix(vec3(1.),min(vColor.rgb,1.),steep);");
  expect(tinted[1][1]).toContain("isLeaf&&vSoil<0");
  expect(tinted[1].index).toBeLessThan(shader.fragmentShader.indexOf("#include <color_fragment>"));
  expect(shader.fragmentShader.replace(/#ifdef USE_COLOR\n[^]*?#endif/g, "")).not.toContain("vColor");
});

it("біля самого ока стелиться все, що сягає очей: трава, папороть, рогіз і кущі", () => {
  const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
  createWorldMaterial(createSharedUniforms(), "solid").onBeforeCompile(shader as WebGLProgramParametersWithUniforms, null as never);
  const [, low] = shader.vertexShader.match(/if\(([^)]*)\) transformed\.y\*=mix/)!;
  for (const layer of ["cover", "ferns", "thatch", "twigs"] as const) expect(low.split("||")).toContain(`vKind.x==${findLayerIndex(layer)}`);
});
