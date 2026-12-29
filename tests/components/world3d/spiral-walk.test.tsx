// @vitest-environment jsdom
import { DataArrayTexture, Group, PerspectiveCamera, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActorCrew } from "@/components/games/world3d/actors/actor-crew";
import type { ActorRing } from "@/components/games/world3d/actors/actor-ring";
import type { WorldPerson } from "@/components/games/world3d/actors/people";
import { findRim } from "@/components/games/world3d/actors/ring-field";
import { HeroKit } from "@/components/games/world3d/hero/hero-kit";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { listParts, type TailoredHero } from "@/components/games/world3d/hero/tailored-hero";
import type { WorldStage } from "@/components/games/world3d/world-stage";
import { findActorBody } from "@/rules/world3d/actor-body";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { addStairs, buildStairs } from "@/rules/world3d/edit/stairs";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import type { WorldActorView } from "@/rules/world3d/protocol";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildSpiral } from "@/rules/world3d/spiral";
import { findDragMm, findMoveDurationMs } from "@/rules/world3d/turn";
import { placeLocal, roundVec, type Vec3Mm } from "@/rules/world3d/units";
import { readFigure } from "./hero-bench";

vi.mock("@/components/games/world3d/hero/hero-textures", () => {
  const load = async () => new DataArrayTexture();
  return { loadClothLayers: load, readGrain: load, buildGrain: (texture: never) => texture, loadHeadShape: load, loadHeadTone: load, loadSkinMaps: load };
});
vi.mock("@/components/games/world3d/actors/portrait-image", async (load) => ({ ...(await load<object>()), paintPortrait: () => new Promise(() => undefined) }));
vi.setConfig({ testTimeout: 60_000 });
afterEach(() => vi.unstubAllGlobals());

const LOOK = { ...DEFAULT_APPEARANCE, model: "bard" as const };
const [STEP, SOLE_LIFT, DEGREES] = [1 / 60, 0.022, 180 / Math.PI];
/// Напрям ходи міряють за стільки кадрів до і після.
const AROUND = 6;
/// Метри на кадр, градуси й частка обода; межі — виміряне на трьох гвинтах із запасом.
const LIMIT = { held: 0.03, slip: 0.065, jolt: 0.035, side: 0.01, lag: 12, ring: 0.07 };
type Plan = { turn: "spiralLeft" | "spiralRight"; width: number; rise: number };

const buildSlab = (id: string, at: Vec3Mm): WorldNode => ({ id, kind: "slab", at, yaw: 30, size: [9000, 300, 9000], material: "planks", holes: [] });
function buildTower({ turn, width, rise }: Plan) {
  const stairs = buildStairs({ at: [0, 0, 0], yaw: 30, width, rise, turn, material: "timber", hasRail: false }, "stairs");
  const { put } = addStairs([buildSlab("upper", [0, rise, 0])], stairs, () => "rail");
  const { side, exitYaw } = buildSpiral(stairs);
  return { stairs, nodes: [buildSlab("floor", [0, 0, 0]), ...(put as WorldNode[])], foot: roundVec(placeLocal([0, 0, 0], 30, [side * 3000, 0, -2500])), head: roundVec(placeLocal([0, 0, 0], 30 + exitYaw, [0, rise, 3000])) };
}

async function openCrew(view: Partial<WorldActorView>, nodes: WorldNode[]) {
  vi.stubGlobal("fetch", readFigure);
  const kit = new HeroKit("/world3d/figures", [3], true);
  await kit.load(listParts(buildLookFromRecipe(LOOK)));
  const space = buildWorldSpace(nodes, EMPTY_RUNTIME);
  const stage = {
    lamps: { refreshAround: () => {} },
    waters: { follow: () => {} }, scene: new Group(), settle: async () => {}, shared: {}, quality: "light", thrift: 0, nodes,
    cutaway: { isWhole: true, isPointHidden: () => false }, space, world: { findRoofTop: () => 0 },
  } as unknown as WorldStage;
  const crew = new ActorCrew({ stage, overlay: document.createElement("div"), isCalm: false, wake: () => {} });
  const actorView = { key: "pers:1", at: [0, 0, 0], facing: 0, supportId: "stairs", revision: 1, size: "MEDIUM", mode: "walk", look: LOOK, move: null, ...view } as unknown as WorldActorView;
  crew.show([actorView], new Map([["pers:1", { name: "Герой", tone: "own", isDown: false, isFighting: false, health: null, conditions: [] } as unknown as WorldPerson]]), null);
  crew.giveHeroAssets(kit);
  await vi.waitFor(() => expect((crew.find("pers:1")!.figure as unknown as { hero?: TailoredHero }).hero).toBeTruthy(), { timeout: 20_000 });
  const actor = crew.find("pers:1")!;
  const { hero } = actor.figure as unknown as { hero: TailoredHero };
  const camera = new PerspectiveCamera();
  camera.position.set(0, 3, 6);
  const show = () => {
    const isMoving = crew.update(STEP, camera, 0, { width: 100, height: 100 }, new Vector3());
    actor.figure.root.updateMatrixWorld(true);
    actor.place.updateMatrixWorld(true);
    return isMoving;
  };
  const find = (bone: string) => hero.rig.findSpot(bone).clone().applyMatrix4(hero.root.matrixWorld);
  const findSoles = () => ["ball_l", "ball_r"].map((name) => find(name).add(new Vector3(0, -hero.rig.findRest(name).y - SOLE_LIFT, 0)));
  /// Фізична поверхня правил, найближча до підошви: незалежна від формули ходи.
  const findTop = ({ x, y, z }: Vector3) => space.listSurfaces(x * 1000, z * 1000).map((surface) => surface.y / 1000).reduce((best, top) => (Math.abs(top - y) < Math.abs(best - y) ? top : best), Infinity);
  const findYaw = () => {
    const ahead = new Vector3(0, 0, 1).transformDirection(hero.root.matrixWorld);
    return Math.atan2(ahead.x, ahead.z);
  };
  return { actor, camera, stage, show, find, findSoles, findTop, findYaw };
}

const listSinks = ({ ring, place }: { ring: ActorRing; place: Group }, findTop: (spot: Vector3) => number) => {
  const [base] = ring.hoops;
  return Array.from(base.heights, (height, at) => new Vector3(findRim(base, at).x, 0.035 + height, findRim(base, at).z).applyMatrix4(place.matrixWorld))
    .map((spot) => findTop(spot) - spot.y)
    .filter((sink) => sink < 0.5);
};
const findShare = (list: number[], share: number) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))] ?? NaN;
const turnShortly = (turn: number) => Math.atan2(Math.sin(turn), Math.cos(turn));

/// Веде справжнього героя гвинтом і міряє, поки під ним сходи: held — на скільки стопа, що стоїть, не дістає намальованого верху, slip — на скільки вона зʼїжджає, jolt — ривок таза вгору-вниз, side — убік, lag — кут між тілом і тим, куди воно йде, step — поворот за крок, ring — на скільки кожна точка кільця тоне в сходах. Метри й градуси.
async function walk(plan: Plan, isDown: boolean) {
  const { nodes, foot, head } = buildTower(plan);
  const path = findWorldPath(buildWorldSpace(nodes), { from: isDown ? head : foot, goal: isDown ? foot : head, body: findActorBody("MEDIUM"), mode: "walk" });
  if (!path.ok) throw new Error(path.reason);
  const { points, lengthMm } = path.path;
  const { actor, show, find, findSoles, findTop, findYaw } = await openCrew({ at: points.at(-1)!, supportId: isDown ? "floor" : "upper", move: { points, durationMs: findMoveDurationMs(lengthMm + findDragMm({ points, mode: "walk" }, nodes), "walk"), ageMs: 0, mode: "walk" } as never }, nodes);
  const seen = { held: [] as number[], slip: [] as number[], jolt: [] as number[], side: [] as number[], lag: [] as number[], step: [] as number[], ring: [] as number[] };
  const trail: { spot: Vector3; yaw: number; isOnStairs: boolean }[] = [];
  let [pelvis, soles] = [find("pelvis"), findSoles()];
  let speed: Vector3 | null = null, landed: { side: number; angle: number } | null = null;
  const wasHeld = [false, false];
  for (let frame = 0; show(); frame += 1) {
    const [nowPelvis, nowSoles] = [find("pelvis"), findSoles()];
    const nowSpeed = nowPelvis.clone().sub(pelvis);
    trail.push({ spot: actor.spot.clone(), yaw: findYaw(), isOnStairs: frame > 10 && actor.supportId === "stairs" });
    if (speed && frame > 10 && actor.supportId === "stairs") {
      seen.jolt.push(Math.abs(nowSpeed.y - speed.y));
      seen.side.push(Math.hypot(nowSpeed.x - speed.x, nowSpeed.z - speed.z));
      nowSoles.forEach((sole, side) => {
        const [gap, moved] = [Math.abs(sole.y - findTop(sole)), sole.distanceTo(soles[side])];
        const isHeld = moved < 0.004;
        if (isHeld) seen.held.push(gap);
        if (gap < 0.02) seen.slip.push(Math.hypot(sole.x - soles[side].x, sole.z - soles[side].z));
        if (isHeld && !wasHeld[side] && landed?.side !== side) {
          const angle = Math.atan2(sole.x, sole.z);
          if (landed) seen.step.push(Math.abs(turnShortly(angle - landed.angle)) * DEGREES);
          landed = { side, angle };
        }
        wasHeld[side] = isHeld;
      });
      seen.ring.push(...listSinks(actor, findTop));
    }
    [pelvis, soles, speed] = [nowPelvis, nowSoles, nowSpeed];
  }
  trail.slice(AROUND, -AROUND).forEach(({ yaw, isOnStairs }, at) => {
    const way = trail[at + 2 * AROUND].spot.clone().sub(trail[at].spot);
    if (isOnStairs) seen.lag.push(Math.abs(turnShortly(Math.atan2(way.x, way.z) - yaw)) * DEGREES);
  });
  return seen;
}

const PLANS: Plan[] = [{ turn: "spiralLeft", width: 750, rise: 3000 }, { turn: "spiralRight", width: 1200, rise: 4500 }];

/// Герой заходить на гвинт схованим і зʼявляється посеред нього: на скільки таз відходить від свого місця в першому видимому кадрі й на скільки потім смикається.
async function comeIntoSight(distance: number, thrift: number) {
  const { nodes, foot, head } = buildTower(PLANS[0]);
  const path = findWorldPath(buildWorldSpace(nodes), { from: foot, goal: head, body: findActorBody("MEDIUM"), mode: "walk" });
  if (!path.ok) throw new Error(path.reason);
  const { points, lengthMm } = path.path;
  const durationMs = findMoveDurationMs(lengthMm + findDragMm({ points, mode: "walk" }, nodes), "walk");
  const { actor, camera, stage, show, find } = await openCrew({ at: points.at(-1)!, supportId: "upper", move: { points, durationMs, ageMs: 0, mode: "walk" } as never }, nodes);
  camera.position.set(0, 3, distance);
  Object.assign(stage, { thrift });
  const showFrame = () => { show(); return find("pelvis").sub(actor.spot); };
  for (let frame = 0; frame < 10; frame += 1) showFrame();
  stage.cutaway.isPointHidden = () => true;
  while (actor.spot.y < 1.5) showFrame();
  stage.cutaway.isPointHidden = () => false;
  return Array.from({ length: 40 }, showFrame);
}

describe("хода гвинтовими сходами", () => {
  it.each([[6, 0], [20, 0], [40, 0], [20, 1], [40, 1]])("схований герой зʼявляється одразу на своєму місці й у позі: камера за %d м, ощадливість %d", async (distance, thrift) => {
    const offsets = await comeIntoSight(distance, thrift);
    const height = findShare(offsets.map(({ y }) => y), 0.5);
    expect(Math.hypot(offsets[0].x, offsets[0].z)).toBeLessThan(0.12);
    expect(Math.abs(offsets[0].y - height)).toBeLessThan(0.08);
  });

  it.each(PLANS.flatMap((plan) => [false, true].map((isDown) => ({ ...plan, isDown }))))("стопи стоять на клинах, тіло дивиться вздовж витка: $turn $width×$rise, донизу $isDown", async ({ isDown, ...plan }) => {
    const { held, slip, jolt, side, lag, step, ring } = await walk(plan, isDown);
    expect(held.length).toBeGreaterThan(100);
    expect(findShare(held, 0.95)).toBeLessThan(LIMIT.held);
    expect(findShare(slip, 0.95)).toBeLessThan(LIMIT.slip);
    expect(findShare(jolt, 0.95)).toBeLessThan(LIMIT.jolt);
    expect(findShare(side, 0.95)).toBeLessThan(LIMIT.side);
    expect(findShare(lag, 0.95)).toBeLessThan(LIMIT.lag);
    expect(findShare(step, 0.5)).toBeGreaterThan(10);
    expect(findShare(step, 0.5)).toBeLessThan(30);
    expect(ring.filter((sink) => sink > 0.03).length / ring.length).toBeLessThan(LIMIT.ring);
  });
});
