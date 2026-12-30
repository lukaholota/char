// @vitest-environment jsdom
import { Vector3 } from "three";
import { expect, it } from "vitest";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { readGround } from "@/components/games/world3d/build-terrain";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { WorldNavigator } from "@/components/games/world3d/session/world-navigator";
import type { ActorCrew } from "@/components/games/world3d/actors/actor-crew";
import type { WorldStage } from "@/components/games/world3d/world-stage";

const block = (id: string, x: number, topMm: number, width: number): WorldNode =>
  ({ id, kind: "block", at: [x, topMm - 300, 0], yaw: 0, size: [width, 300, 40_000], material: "stone", shape: "box" });

/// Дно тягнеться від −20 до 0 м, ціла земля — від 0 до 20 м.
const besidePit = (floorMm: number) => [block("floor", -10_000, floorMm, 20_000), block("ground", 10_000, 0, 20_000)];

function openCamera(nodes: WorldNode[]) {
  const rig = new CameraRig();
  const stage = { rig, nodes, space: buildWorldSpace(nodes, EMPTY_RUNTIME), world: { ground: readGround(nodes) }, cutaway: {} } as unknown as WorldStage;
  const crew = { find: () => null, list: () => [], listLeaders: () => [], hiddenKey: null } as unknown as ActorCrew;
  const navigator = new WorldNavigator({ stage, crew, storageKey: "test", onMode: () => undefined, onLevel: () => undefined });
  const glideTo = (x: number, z = 0) => {
    rig.look({ target: rig.want.target.clone().setX(x).setZ(z) }, true);
    navigator.pan(0, 0, 800);
    return rig.want.target.y;
  };
  return { navigator, glideTo, rig };
}

it("погляд, що спустився в урвище, над цілою землею піднімається назад", () => {
  const { navigator, glideTo } = openCamera([...besidePit(-10_000), block("tower", 10_000, 6000, 20_000)]);
  navigator.lookAt([10_000, 0, 0], { isInstant: true });
  expect(glideTo(-5)).toBeCloseTo(-9.1);
  expect(glideTo(10)).toBeCloseTo(0.9);
});

it("за стіною погребу погляд лишається на його підлозі, а далеко від нього виходить на землю", () => {
  const { navigator, glideTo } = openCamera(besidePit(-3000));
  navigator.lookAt([-5000, -3000, 0], { isInstant: true });
  expect(glideTo(2)).toBeCloseTo(-2.1);
  expect(glideTo(8)).toBeCloseTo(0.9);
});

it("печера: погляд виходить надвір разом із ходом, що піднімається", () => {
  const ramp = Array.from({ length: 10 }, (_, step) => block(`step-${step}`, step * 1000 + 500, -4500 + step * 500, 1000));
  const rock = block("rock", -10_000, 3000, 20_000);
  const nodes = [block("floor", -10_000, -5000, 20_000), rock, ...ramp, block("yard", 20_000, 0, 20_000)];
  const { navigator, glideTo } = openCamera(nodes);
  navigator.lookAt([-5000, -5000, 0], { isInstant: true });
  const heights = Array.from({ length: 33 }, (_, step) => glideTo(-4 + step * 0.5));
  expect(heights[0]).toBeCloseTo(-4.1);
  expect(heights.at(-1)).toBeCloseTo(0.9);
  expect(heights).toEqual([...heights].sort((left, right) => left - right));
});

it("міст над водою: погляд тримається настилу, з краю спускається на дно й на березі повертається", () => {
  const bed = block("bed", 0, -6000, 8000);
  const banks = [block("west", -14_000, 0, 20_000), block("east", 14_000, 0, 20_000)];
  const bridge = { ...block("bridge", 0, 200, 8000), size: [8000, 300, 2000] } as WorldNode;
  const { navigator, glideTo } = openCamera([bed, ...banks, bridge]);
  navigator.lookAt([-8000, 0, 0], { isInstant: true });
  expect(glideTo(0)).toBeCloseTo(1.1);
  expect(glideTo(8)).toBeCloseTo(0.9);
  expect(glideTo(0, 5)).toBeCloseTo(-5.1);
  expect(glideTo(8, 5)).toBeCloseTo(0.9);
});

it("порожнеча поза рельєфом висоти погляду не міняє", () => {
  const { navigator, glideTo } = openCamera(besidePit(-3000));
  navigator.lookAt([-5000, -3000, 0], { isInstant: true });
  expect(glideTo(-60)).toBeCloseTo(-2.1);
  navigator.lookAt([5000, 0, 0], { isInstant: true });
  expect(glideTo(60)).toBeCloseTo(0.9);
});

it.each([[1.31, [54_864, 35_273]], [2, [20_000, 40_000]], [0.6, [24_000, 24_000]]] as const)("погляд згори вміщає всю мапу за пропорцій кадру %s, північ угорі", (aspect, [width, depth]) => {
  const { navigator, rig } = openCamera(besidePit(0));
  rig.resize(aspect);
  navigator.lookOver({ center: [3000, -2000], size: [width, depth], y: 0, shownTo: "gm" });
  rig.update(1);
  const corners = [-1, 1].flatMap((side) => [-1, 1].map((end) => new Vector3((3000 + (side * width) / 2) / 1000, 0, (-2000 + (end * depth) / 2) / 1000).project(rig.camera)));
  expect(Math.max(...corners.flatMap(({ x, y }) => [Math.abs(x), Math.abs(y)]))).toBeLessThan(1);
  expect(Math.max(...corners.flatMap(({ x, y }) => [Math.abs(x), Math.abs(y)]))).toBeGreaterThan(0.7);
  expect(corners[0].y).toBeGreaterThan(corners[1].y);
  expect(corners[0].x).toBeLessThan(corners[2].x);
});

it("майстер, зазирнувши в хату на підклітті, дивиться на її підлогу, а не на землю під нею", () => {
  const room = { id: "room", kind: "zone", use: "interior", at: [10_000, 1500, 0], yaw: 0, size: [8000, 3000, 8000] } as WorldNode;
  const { navigator, glideTo, rig } = openCamera([block("ground", 0, 0, 40_000), block("floor", 10_000, 1800, 8000), room]);
  navigator.lookAt([-5000, 0, 0], { distance: 12, isInstant: true });
  expect(glideTo(10)).toBeCloseTo(0.9);
  navigator["props"].stage.isMaster = true;
  navigator.lookAt([-5000, 0, 0], { isInstant: true });
  navigator.update(0.016, { right: 0, back: 0, turn: 0 });
  expect([rig.want.distance, glideTo(10), glideTo(-5)].map((value) => Math.round(value * 10) / 10)).toEqual([12, 2.7, 0.9]);
});

it("на рівному «вище» все одно піднімає камеру на 10 футів, а «нижче» повертає її на землю", () => {
  const { navigator, rig } = openCamera([block("ground", 0, 0, 40_000)]);
  navigator.lookAt([0, 0, 0], { isInstant: true });
  const press = (direction: 1 | -1) => {
    navigator.stepLevel(direction);
    return Math.round(rig.want.target.y * 1000);
  };
  expect([press(-1), press(1), press(1), press(-1), press(-1)]).toEqual([900, 3948, 6996, 3948, 900]);
});

it("камера каже про край лише раз, доки її знову не відвели", () => {
  const { rig } = openCamera([block("ground", 0, 0, 40_000)]);
  const hits: number[] = [];
  rig.onEdge = (reach) => hits.push(reach);
  rig.now.yaw = 0;
  [200, 5, -10, 200].forEach((meters) => rig.slide(meters, 0));
  expect([rig.want.target.x, ...hits]).toEqual([90, 90, 90]);
  rig.reach = 300;
  [-10, 400].forEach((meters) => rig.slide(meters, 0));
  expect([rig.want.target.x, ...hits.slice(1)]).toEqual([300, 90, 300]);
});
