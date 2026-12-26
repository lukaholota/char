import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createRoofBend, createRoofTop } from "@/components/games/world3d/bend-roof";
import { drawRoof, findRoofSite } from "@/components/games/world3d/build-roofs";
import { drawBlock, drawWall } from "@/components/games/world3d/build-structures";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { findLayerIndex, type SurfaceLayer } from "@/components/games/world3d/surface-layers";
import { findWallSite, listFramePosts, listNeighbours } from "@/components/games/world3d/wall-site";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { findStepTop, listWallSteps } from "@/rules/world3d/broken-top";
import { EMPTY_RUNTIME, type BlockNode, type RoofNode, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";
import { findFlatDistanceMm, placeLocal } from "@/rules/world3d/units";
import { buildTestSlab, buildTestWall } from "../../rules/world3d/edit/helpers";

const LONG = 8000;
const DOOR = { id: "door", kind: "door" as const, at: 0, width: 1200, height: 2100, sill: 0 };
const ROOF: RoofNode = { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [9000, 2500, 6000], material: "shingle", shape: "gable" };
const buildSide = (patch: Partial<WallNode> = {}) => buildTestWall("side", { size: [LONG, 3000, 300], ...patch });

function readFaces(wall: WallNode, { others = [], ground = 0, isLight = false }: { others?: readonly WorldNode[]; ground?: number | null; isLight?: boolean } = {}) {
  const writer = new MeshWriter(isLight);
  drawWall(writer, wall, EMPTY_RUNTIME, () => 1, findWallSite(wall, ground, listNeighbours([wall, ...others])), new Map());
  return listFaces(writer);
}

/// Трикутники сітки: середина й шар кожного.
function listFaces(writer: MeshWriter) {
  const geometry = writer.build();
  const [position, meta, index] = [geometry.getAttribute("position"), geometry.getAttribute("meta"), geometry.getIndex()];
  return Array.from({ length: (index?.count ?? position.count) / 3 }, (_, face) => {
    const corners = [0, 1, 2].map((corner) => index?.getX(face * 3 + corner) ?? face * 3 + corner);
    const middle = corners.reduce((sum, corner) => sum.add(new Vector3().fromBufferAttribute(position, corner)), new Vector3()).divideScalar(3);
    return { x: middle.x, y: middle.y, z: middle.z, layer: meta.getX(corners[0]) };
  });
}
type Face = ReturnType<typeof readFaces>[number];
const isLaid = (layer: SurfaceLayer, side: 1 | -1) => (face: Face) => face.layer === findLayerIndex(layer) && face.z * side > 0.16 && face.y > 0 && face.y < 0.5;

const groupNear = (faces: readonly Face[]) => [...faces].sort((a, b) => a.x - b.x).reduce<Face[][]>((spots, face) => {
  const last = spots.at(-1);
  if (last && face.x - last.at(-1)!.x < 0.4) last.push(face);
  else spots.push([face]);
  return spots;
}, []);

describe("цоколь стіни", () => {
  it.each(["timber", "plaster", "planks", "fieldstone"] as const)("%s: камінь лежить уздовж усієї стіни, а біля дверей — прохід", (material) => {
    const stones = readFaces(buildSide({ material, openings: [DOOR], trim: material === "plaster" ? "timber" : undefined })).filter(isLaid("hewn", 1)).map(({ x }) => x);
    expect(stones.some((x) => Math.abs(x) < DOOR.width / 2000 + 0.2)).toBe(false);
    for (let at = -3.5; at <= 3.5; at += 0.5) if (Math.abs(at) > 1.1) expect(stones.some((x) => Math.abs(x - at) < 0.5), `${at} м`).toBe(true);
  });

  it("з боку підлоги, під дахом і на висоті каменю немає", () => {
    const wall = buildSide({ material: "timber" });
    const floor = buildTestSlab("floor", { at: [0, 0, 3000] });
    expect(readFaces(wall, { others: [floor] }).filter(isLaid("hewn", 1))).toEqual([]);
    expect(readFaces(wall, { others: [floor] }).filter(isLaid("hewn", -1)).length).toBeGreaterThan(0);
    expect(readFaces(wall, { others: [{ ...ROOF, size: [12000, 2500, 12000] }] }).filter(isLaid("hewn", 1))).toEqual([]);
    expect(readFaces(wall, { ground: -4000 }).filter(isLaid("hewn", 1))).toEqual([]);
  });

  it.each([["timber", 0], ["plaster", 0], ["fieldstone", 0.25]] as const)("%s: на камінній брилі стіна власного цоколя не кладе, навіть якщо брил дві", (material, pilasters) => {
    const wall = buildSide({ material });
    const layFooting = (id: string, x: number, wide: number, changes: Partial<BlockNode> = {}): BlockNode => ({ id, kind: "block", shape: "box", at: [x, -600, 0], yaw: 0, size: [wide, 600, 500], material: "ashlar", ...changes });
    const countStones = (others: readonly WorldNode[]) => readFaces(wall, { others, ground: -500 }).filter(isLaid("hewn", 1)).length;
    const most = readFaces(wall).filter(isLaid("hewn", 1)).length * pilasters;
    expect(readFaces(wall).filter(isLaid("hewn", 1)).length).toBeGreaterThan(20);
    expect(countStones([layFooting("whole", 0, LONG + 200)])).toBeLessThanOrEqual(most);
    expect(countStones([layFooting("left", -LONG / 4, LONG / 2), layFooting("right", LONG / 4, LONG / 2, { at: [LONG / 4, -900, 0], size: [LONG / 2, 900, 500] })])).toBeLessThanOrEqual(most);
    expect(findWallSite(wall, 0, listNeighbours([wall, layFooting("low", 0, LONG, { at: [0, -900, 0] }), layFooting("wood", 0, LONG, { material: "planks" })])).isFooted).toBe(false);
  });

  it("довга низька брила — мур із каменів з усіх боків, а верх лишається рівним; куб і дошка гладкі", () => {
    const readBlock = (patch: Partial<BlockNode>, isLight = false) => {
      const writer = new MeshWriter(isLight);
      drawBlock(writer, { id: "footing", kind: "block", shape: "box", at: [0, 0, 0], yaw: 0, size: [6000, 850, 500], material: "fieldstone", ...patch });
      return listFaces(writer);
    };
    const stones = readBlock({}).filter(({ layer }) => layer === findLayerIndex("hewn"));
    for (let at = -2.75; at <= 2.75; at += 0.5) for (const side of [-1, 1]) expect(stones.some(({ x, z }) => Math.abs(x - at) < 0.5 && z * side > 0.25), `${at} м`).toBe(true);
    for (const side of [-1, 1]) expect(stones.some(({ x }) => x * side > 3)).toBe(true);
    expect(Math.max(...stones.map(({ y }) => y))).toBeLessThanOrEqual(0.85);
    expect(readBlock({}, true).length).toBeLessThan(readBlock({}).length * 0.7);
    for (const patch of [{ size: [600, 600, 600] }, { size: [6000, 2000, 500] }, { material: "planks" }] as Partial<BlockNode>[]) expect(readBlock(patch).length).toBeLessThan(60);
  });

  it("та сама стіна завжди однакова, а зсунута лишається собою", () => {
    const wall = buildSide({ openings: [DOOR] });
    expect(readFaces(wall)).toEqual(readFaces(wall));
    expect(readFaces({ ...wall, at: [5000, 0, 9000] })).toEqual(readFaces(wall));
  });

  it("вільна стіна вісім метрів, одягнена з обох боків, у легкому профілі не важча за 2400 трикутників", () => {
    for (const material of ["timber", "fieldstone", "plaster"] as const) expect(readFaces(buildSide({ material }), { isLight: true }).length, material).toBeLessThan(2400);
  });
});

describe("стіна з боку кімнати", () => {
  const floor = buildTestSlab("floor", { at: [0, 60, 3150], size: [LONG, 200, 6000] });
  const ceiling = buildTestSlab("ceiling", { at: [0, 3200, 3150], size: [LONG, 200, 6000], material: "planks" });
  const findRoom = (patch: Partial<WallNode> = {}, others: readonly WorldNode[] = [floor, ceiling]) => findWallSite(buildSide(patch), 0, listNeighbours(others)).rooms ?? [];

  it("камінь закриває 60–80 % стику з підлогою і лишає прохід у дверях", () => {
    const wall = buildSide({ material: "fieldstone", openings: [DOOR] });
    const stones = readFaces(wall, { others: [floor] }).filter(isLaid("hewn", 1)).map(({ x }) => x);
    expect(stones.some((x) => Math.abs(x) < DOOR.width / 2000 + 0.05)).toBe(false);
    const spots = Array.from({ length: 140 }, (_, at) => -3.5 + at * 0.05).filter((at) => Math.abs(at) > 0.8);
    const covered = spots.filter((at) => stones.some((x) => Math.abs(x - at) < 0.15)).length / spots.length;
    expect(covered).toBeGreaterThan(0.6);
    expect(covered).toBeLessThan(0.95);
  });

  it("кожен поверх високої стіни має свій стик, а без підлоги його немає", () => {
    expect(findRoom()).toMatchObject([{ side: 1, floors: [60] }]);
    expect(findRoom({ size: [LONG, 6400, 300] })[0].floors).toEqual([60, 3200]);
    expect(findRoom({}, [])).toEqual([]);
  });

  it("без перекриття зі стіни не стирчать обрубки балок", () => {
    const inside = readFaces(buildSide({ material: "plaster", trim: "timber" }), { others: [floor, ceiling] }).filter(({ y, z }) => y > 2 && z > 0);
    expect(inside.length).toBeGreaterThan(0);
    for (const { z } of inside) expect(z).toBeLessThan(0.3);
  });
});

describe("облуплений тиньк", () => {
  it("пляма торкається каменю, рогу чи верху стіни, а не висить посередині", () => {
    let patches = 0;
    for (let index = 0; index < 24; index += 1) {
      const wall = { ...buildSide({ material: "plaster" }), id: `plaster-${index}` };
      const laths = readFaces(wall).filter(({ layer, z }) => layer === findLayerIndex("darkwood") && z > 0.1);
      for (const spot of groupNear(laths)) {
        patches += 1;
        const [low, high, reach] = [Math.min(...spot.map(({ y }) => y)), Math.max(...spot.map(({ y }) => y)), Math.max(...spot.map(({ x }) => Math.abs(x)))];
        expect(low < 0.75 || high > 2.2 || reach > LONG / 2000 - 0.7, `${wall.id}: ${low.toFixed(2)}–${high.toFixed(2)}, ${reach.toFixed(2)}`).toBe(true);
      }
    }
    expect(patches).toBeGreaterThan(10);
  });
});

describe("стійки фахверку", () => {
  it("щит, трофей і гак корчми висять на стійках, а не на розкосах", () => {
    const nodes = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Таверна")!.build();
    const posts = nodes.flatMap((node) => node.kind === "wall" && node.trim === "timber" ? listFramePosts(node).map((x) => placeLocal(node.at, node.yaw, [x, 0, 0])) : []);
    const hung = nodes.filter((node) => node.kind === "prop" && ["wallShield", "wallTrophy", "lanternHook"].includes(node.model));
    expect(hung).toHaveLength(3);
    const isOnPost = ({ at }: WorldNode) => posts.some((post) => findFlatDistanceMm(post, at) < 700 && Math.min(Math.abs(post[0] - at[0]), Math.abs(post[2] - at[2])) < 20);
    expect(hung.filter((thing) => !isOnPost(thing))).toEqual([]);
  });
});

describe("руїна на картинці", () => {
  it.each(["fieldstone", "timber", "plaster"] as const)("%s: стіна не вища за свій щабель, крім розхитаного верху", (material) => {
    const wall = buildSide({ material, top: "broken", trim: material === "plaster" ? "timber" : undefined });
    const steps = listWallSteps(wall);
    const isNearEdge = (x: number) => steps.some(({ from, to }) => Math.min(Math.abs(x * 1000 - from), Math.abs(x * 1000 - to)) < 450);
    for (const { x, y } of readFaces(wall)) if (!isNearEdge(x) && Math.abs(x) < LONG / 2000) expect(y).toBeLessThan(findStepTop(steps, x * 1000) / 1000 + 0.45);
  });

  it("з фахверку над щаблями стирчить лоза, якої рівна стіна не має", () => {
    const countStaves = (top: WallNode["top"]) => {
      const wall = buildSide({ material: "plaster", top });
      const steps = listWallSteps(wall);
      return readFaces(wall).filter(({ x, y, layer }) => layer === findLayerIndex("darkwood") && y > (top === "broken" ? findStepTop(steps, x * 1000) / 1000 : 3)).length;
    };
    expect(countStaves("broken")).toBeGreaterThan(50);
    expect(countStaves(undefined)).toBe(0);
  });
});

describe("стіна вежі", () => {
  const readProud = (patch: Partial<WallNode>) => readFaces(buildSide({ material: "fieldstone", size: [LONG, 6000, 600], ...patch })).filter(({ z }) => z > 0.34);

  it("має пояс між поверхами, а під зубцями — ще й консолі", () => {
    expect(readProud({}).some(({ y }) => Math.abs(y - 2.95) < 0.15)).toBe(true);
    const countCornice = (top: WallNode["top"]) => readProud({ top }).filter(({ y, z }) => z > 0.42 && Math.abs(y - 5.45) < 0.4).length;
    expect(countCornice("crenels")).toBeGreaterThan(countCornice(undefined) + 100);
  });

  it("пояс не перетинає вікна", () => {
    const window = { id: "window", kind: "window" as const, at: 0, width: 1200, height: 1400, sill: 2300 };
    const belt = readProud({ openings: [window] }).filter(({ x, y, z }) => Math.abs(y - 2.95) < 0.05 && z > 0.36 && Math.abs(x) < 0.55);
    expect(belt).toEqual([]);
  });
});

describe("просілий дах", () => {
  const drop = (x: number, joints: readonly number[] = []) => { const point = new Vector3(x, 2.5, 0); createRoofBend(ROOF, joints).sag(point); return 2.5 - point.y; };

  it.each([["shingle", 0.015, 0.025], ["thatch", 0.025, 0.036]] as const)("гребінь (%s) просідає на око помітно, а торці на місці", (material, least, most) => {
    const { sag } = createRoofBend({ ...ROOF, material });
    const measure = (x: number) => { const point = new Vector3(x, 2.5, 0); sag(point); return 2.5 - point.y; };
    expect(measure(0) / 9).toBeGreaterThan(least);
    expect(measure(0) / 9).toBeLessThan(most);
    for (const end of [-4.5, 4.5]) expect(measure(end)).toBeCloseTo(0);
  });

  it("щипець внутрішньої стіни тримає гребінь", () => {
    const inner = buildSide({ at: [1500, 0, 0], yaw: 90, size: [6000, 3000, 300], gable: 2500 });
    const { joints } = findRoofSite(ROOF, listNeighbours([ROOF, inner]));
    expect(joints.map(Math.round)).toEqual([1500]);
    expect(drop(1.5, joints)).toBeCloseTo(0);
    expect(findRoofSite(ROOF, listNeighbours([ROOF, { ...inner, gable: undefined }])).joints).toEqual([]);
  });

  it.each([["shingle", "gable", false], ["shingle", "gable", true], ["thatch", "gable", false], ["thatch", "gable", true], ["slate", "hip", false], ["thatch", "hip", false]] as const)("фігурка стає на намальований гребінь: %s, %s, грубо %s", (material, shape, isLight) => {
    const roof: RoofNode = { ...ROOF, material, shape, at: [4000, 3000, -2000], yaw: 90 };
    const writer = new MeshWriter(isLight);
    const site = findRoofSite(roof, listNeighbours([roof]));
    drawRoof(writer, roof, site);
    const geometry = writer.build();
    const drawn = new Mesh(geometry.index ? geometry.toNonIndexed() : geometry, new MeshBasicMaterial({ side: DoubleSide }));
    const findTop = createRoofTop(roof, site.joints);
    const half = shape === "hip" ? 1200 : 4000;
    const misses = Array.from({ length: 41 }, (_, index) => {
      const x = -half + (index / 40) * half * 2;
      const [hit] = new Raycaster(new Vector3(x / 1000, 9, 0.001), new Vector3(0, -1, 0)).intersectObject(drawn);
      const world = placeLocal(roof.at, roof.yaw, [x, 0, 1]);
      const [surface] = buildWorldSpace([roof], EMPTY_RUNTIME).listAllSurfaces(world[0], world[2]).sort((left, right) => right.y - left.y);
      return hit.point.y - (surface.y / 1000 - 3 + findTop(world[0], world[2]));
    });
    const sorted = misses.map(Math.abs).sort((left, right) => left - right);
    /// Кілька променів влучають у жердини, що стирчать над валком: стопа стоїть на соломі поруч.
    expect(sorted[36]).toBeLessThan(0.05);
  });

  it("світ каже, наскільки намальований гребінь вищий за правила: ґонт просів, солома товща", () => {
    const shared = createSharedUniforms();
    const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
    world.show([ROOF, { ...ROOF, id: "straw", material: "thatch", at: [20000, 3000, 0] }, buildSide()], EMPTY_RUNTIME);
    expect(world.findRoofTop("roof", 2000, 0)).toBeCloseTo(-0.025, 3);
    expect(world.findRoofTop("straw", 22000, 0)).toBeGreaterThan(0.1);
    expect([world.findRoofTop("side", 0, 0), world.findRoofTop("nobody", 0, 0)]).toEqual([0, 0]);
    world.dispose();
  });

  it("поза дахом і на склепінні намальованої різниці немає", () => {
    expect(createRoofTop(ROOF, [])(9000, 0)).toBe(0);
    expect(createRoofTop({ ...ROOF, shape: "vault" }, [])(0, 0)).toBe(0);
  });

  it("хвиля живе лише на звисі", () => {
    const { sag, wave } = createRoofBend(ROOF);
    const bend = (move: typeof sag, y: number) => { const point = new Vector3(1, y, 1); move(point); return point.y; };
    expect(bend(wave, 0)).not.toBeCloseTo(bend(sag, 0), 3);
    expect(bend(wave, 1.8)).toBeCloseTo(bend(sag, 1.8));
  });
});
