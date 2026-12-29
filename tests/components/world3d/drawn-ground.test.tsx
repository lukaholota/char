// @vitest-environment jsdom
import { DataArrayTexture, Group, Mesh, MeshBasicMaterial, DoubleSide, PerspectiveCamera, Raycaster, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActorCrew } from "@/components/games/world3d/actors/actor-crew";
import type { WorldPerson } from "@/components/games/world3d/actors/people";
import { drawStairs } from "@/components/games/world3d/build-structures";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listParts, type TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { findStairStep } from "@/components/games/world3d/stair-steps";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { EMPTY_RUNTIME, type RoofNode, type SlabNode, type StairsNode, type WorldNode } from "@/rules/world3d/nodes";
import type { WorldActorView } from "@/rules/world3d/protocol";
import { buildStairParts } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { findMoveDurationMs } from "@/rules/world3d/turn";
import { placeLocal, toRadians, type Vec3Mm } from "@/rules/world3d/units";
import { readFigure } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.mock("@/components/games/world3d/actors/portrait-image", async (load) => ({ ...(await load<object>()), paintPortrait: () => new Promise(() => undefined) }));
vi.setConfig({ testTimeout: 120_000 });
afterEach(() => vi.unstubAllGlobals());

const MILL = buildMillWorld().nodes;
const MILL_STAIRS = MILL.find((node): node is StairsNode => node.id === "mill-stairs")!;
/// Без землі під маршем і галереї над ним крайні кроки ступали б у порожнечу.
const YARD: SlabNode = { id: "yard", kind: "slab", at: [-10_650, 0, -5000], yaw: 0, size: [6000, 200, 12_000], material: "planks", holes: [] };
const MILL_FLOORS = [YARD, MILL.find((node): node is SlabNode => node.id === "mill-gallery")!];
const findFloorTop = (z: number) => MILL_FLOORS[z * 1000 > MILL_STAIRS.at[2] ? 0 : 1].at[1] / 1000;
const HEWN: StairsNode = { id: "hewn", kind: "stairs", at: [500, 0, -300], yaw: 40, size: [1800, 3000, 2600], material: "rock", turn: "left", isSolid: true };
const ROOF: RoofNode = { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [9000, 1000, 6000], shape: "gable", material: "thatch" };
const LOOK = { ...DEFAULT_APPEARANCE, model: "bard" as const };
const [FOOT_REACH, SOLE_MISS, LANDING_MISS, BODY_JOLT, STEP] = [0.02, 0.025, 0.02, 0.04, 1 / 60];
const SOLE_LIFT = 0.022;

/// Промінь згори на справжню намальовану сітку.
function drawTops(node: StairsNode) {
  const writer = new MeshWriter();
  writer.at(node.at[0] / 1000, node.at[1] / 1000, node.at[2] / 1000, () => drawStairs(writer, { ...node, rail: undefined }), toRadians(node.yaw));
  const mesh = new Mesh(writer.build(), new MeshBasicMaterial({ side: DoubleSide }));
  const ray = new Raycaster();
  return (x: number, z: number) => {
    ray.set(new Vector3(x, 50, z), new Vector3(0, -1, 0));
    return ray.intersectObject(mesh)[0]?.point.y ?? findFloorTop(z);
  };
}

/// Точка маршу: along — від низу до верху, across — упоперек, обидва в частках.
function placeOnFlight(node: StairsNode, along: number, across = 0, turn = 0): Vec3Mm {
  const { from, yaw, width, rise, run } = buildStairParts(node).flights[turn];
  return placeLocal(node.at, node.yaw, placeLocal(from, yaw, [across * width, along * rise, along * run]));
}

describe("намальована сходинка", () => {
  it.each([["дощані сходи млина", MILL_STAIRS], ["витесані сходи з поворотом", HEWN]])("%s: верх під точкою — той, що видно", (_, node) => {
    const findTop = drawTops(node);
    const misses = buildStairParts(node).flights.flatMap((__, turn) => Array.from({ length: 200 }, (___, at) => {
      const [x, , z] = placeOnFlight(node, (at + 0.5) / 200, ((at % 7) - 3) / 8, turn);
      return Math.abs(findStairStep(node, x, z)!.top / 1000 - findTop(x / 1000, z / 1000));
    }));
    /// Вищерблене ребро й стик сходинок — єдині місця, де нога може не знайти каменю.
    expect(misses.filter((miss) => miss > FOOT_REACH).length / misses.length).toBeLessThan(node.isSolid ? 0.25 : 0.01);
  });
});

async function openCrew(view: Partial<WorldActorView>, nodes: WorldNode[], findRoofTop = () => 0) {
  vi.stubGlobal("fetch", readFigure);
  const kit = new HeroKit("/world3d/figures", [3], true);
  await kit.load(listParts(buildLookFromRecipe(LOOK)));
  const stage = {
    lamps: { refreshAround: () => {} },
    waters: { follow: () => {} }, scene: new Group(), settle: async () => {}, shared: {}, quality: "light", thrift: 0, nodes,
    cutaway: { isWhole: true, isPointHidden: () => false }, space: buildWorldSpace(nodes, EMPTY_RUNTIME), world: { findRoofTop },
  } as unknown as WorldStage;
  const crew = new ActorCrew({ stage, overlay: document.createElement("div"), isCalm: false, wake: () => {} });
  const actorView = { key: "pers:1", at: [0, 0, 0], facing: 0, supportId: nodes[0].id, revision: 1, size: "MEDIUM", mode: "walk", look: LOOK, move: null, ...view } as unknown as WorldActorView;
  const person = { name: "Герой", tone: "own", isDown: false, isFighting: false, health: null, conditions: [] } as unknown as WorldPerson;
  crew.show([actorView], new Map([["pers:1", person]]), null);
  crew.giveHeroAssets(kit);
  await vi.waitFor(() => expect((crew.find("pers:1")!.figure as unknown as { hero?: TailoredHero }).hero).toBeTruthy(), 90_000);
  const actor = crew.find("pers:1")!;
  const { hero } = actor.figure as unknown as { hero: TailoredHero };
  const camera = new PerspectiveCamera();
  camera.position.set(-10.65, 3, 2);
  const show = () => {
    const isMoving = crew.update(STEP, camera, 0, { width: 100, height: 100 }, new Vector3());
    actor.figure.root.updateMatrixWorld(true);
    actor.place.updateMatrixWorld(true);
    return isMoving;
  };
  const find = (bone: string) => hero.rig.findSpot(bone).clone().applyMatrix4(hero.root.matrixWorld);
  const findSoles = () => ["ball_l", "ball_r"].map((name) => find(name).add(new Vector3(0, -hero.rig.findRest(name).y - SOLE_LIFT, 0)));
  return { actor, show, find, findSoles };
}

const listRingEdge = ({ radius, place }: { radius: number; place: Group }) =>
  Array.from({ length: 16 }, (_, turn) => new Vector3(Math.sin(turn * Math.PI / 8), 0, Math.cos(turn * Math.PI / 8)).multiplyScalar(radius * 1.1).setY(0.035).applyMatrix4(place.matrixWorld));

describe("герой на сходах млина", () => {
  const findTop = drawTops(MILL_STAIRS);

  it("стоїть обома стопами на сходинках, і кільце під ним не тоне", async () => {
    const { actor, show, findSoles } = await openCrew({ at: placeOnFlight(MILL_STAIRS, 0.43) }, [MILL_STAIRS, ...MILL_FLOORS]);
    for (let frame = 0; frame < 90; frame += 1) show();
    for (const sole of findSoles()) expect(Math.abs(sole.y - findTop(sole.x, sole.z))).toBeLessThan(FOOT_REACH);
    for (const edge of listRingEdge(actor)) expect(edge.y - findTop(edge.x, edge.z)).toBeGreaterThan(-0.005);
  });

  /// Сам схил і біг дають тазу понад 7 см за кадр, тож поштовх — це зміна його швидкості між кадрами.
  it.each([["угору", 0.02, 0.98], ["донизу", 0.98, 0.02]])("іде %s: опорна стопа на сходинці, тіло не смикає", async (_, from, to) => {
    const points = [placeOnFlight(MILL_STAIRS, from), placeOnFlight(MILL_STAIRS, to)];
    const length = Math.hypot(...points[1].map((value, axis) => value - points[0][axis]));
    const { show, find, findSoles } = await openCrew({ at: points[1], move: { points, durationMs: findMoveDurationMs(length, "walk"), ageMs: 0, mode: "walk" } }, [MILL_STAIRS, ...MILL_FLOORS]);
    let [pelvis, soles] = [find("pelvis"), findSoles()];
    const [misses, landings, rises]: number[][] = [[], [], []];
    for (let frame = 0; show(); frame += 1) {
      const [nowPelvis, nowSoles] = [find("pelvis"), findSoles()];
      if (frame > 10) {
        rises.push(nowPelvis.y - pelvis.y);
        nowSoles.forEach((sole, side) => {
          const miss = Math.abs(sole.y - findTop(sole.x, sole.z));
          if (sole.distanceTo(soles[side]) < 0.003) misses.push(miss);
          if (Math.hypot(sole.x - soles[side].x, sole.z - soles[side].z) < 0.01) landings.push(miss);
        });
      }
      [pelvis, soles] = [nowPelvis, nowSoles];
    }
    const jolts = rises.slice(1).map((rise, at) => Math.abs(rise - rises[at]));
    expect(misses.length).toBeGreaterThan(4);
    expect(Math.max(...misses)).toBeLessThan(SOLE_MISS);
    expect(landings.reduce((sum, miss) => sum + miss, 0) / landings.length).toBeLessThan(LANDING_MISS);
    expect(Math.max(...jolts)).toBeLessThan(BODY_JOLT);
  });
});

describe("герой на даху", () => {
  const [STRAW, STRAW_LIP] = [0.19, 0.05];
  const move = { points: [[-3000, 4000, 0], [3000, 4000, 0]], durationMs: 4000, ageMs: 0, mode: "walk" } as unknown as WorldActorView["move"];

  it.each([["стоїть", null], ["іде", move]])("%s: стопи, тіло й кільце піднято на товщину соломи", async (_, way) => {
    const [bare, straw] = await Promise.all([0, STRAW].map(async (rise) => {
      const { actor, show, find, findSoles } = await openCrew({ at: [way ? 3000 : 2000, 4000, 0], move: way }, [ROOF], () => rise);
      for (let frame = 0; frame < 90; frame += 1) show();
      return [find("pelvis"), ...findSoles(), actor.place.position].map(({ y }) => y);
    }));
    straw.forEach((y, at) => expect(y - bare[at]).toBeCloseTo(STRAW, 2));
  });

  it.each([["посеред схилу", 1500], ["біля звису", 2900]])("кільце лежить на схилі: %s", async (_, z) => {
    const space = buildWorldSpace([ROOF], EMPTY_RUNTIME);
    const [{ y }] = space.listSurfaces(0, z);
    const { actor, show } = await openCrew({ at: [0, y, z], supportId: ROOF.id }, [ROOF], () => STRAW);
    for (let frame = 0; frame < 90; frame += 1) show();
    const heights = listRingEdge(actor).flatMap((edge) => space.listSurfaces(edge.x * 1000, edge.z * 1000).slice(0, 1).map((surface) => edge.y - surface.y / 1000 - STRAW));
    expect(heights.length).toBeGreaterThan(6);
    for (const height of heights) expect(Math.abs(height - 0.035 - STRAW_LIP)).toBeLessThan(0.02);
  });
});

const LEDGE = [11_000, 17_000] as const;

it("на кромці урвища кільце не ховається в рівну землю", async () => {
  const nodes = buildMillWorld().nodes.filter(({ kind }) => kind === "terrain");
  const [{ y, supportId }] = buildWorldSpace(nodes, EMPTY_RUNTIME).listSurfaces(...LEDGE);
  const { actor, show } = await openCrew({ at: [LEDGE[0], y, LEDGE[1]], supportId }, nodes);
  for (let frame = 0; frame < 90; frame += 1) show();
  for (const edge of listRingEdge(actor)) expect(edge.y).toBeGreaterThan(y / 1000);
});
