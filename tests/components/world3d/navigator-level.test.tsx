import { expect, it } from "vitest";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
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
  const stage = { rig, nodes, space: buildWorldSpace(nodes, EMPTY_RUNTIME) } as unknown as WorldStage;
  const crew = { find: () => null, hiddenKey: null } as unknown as ActorCrew;
  const navigator = new WorldNavigator({ stage, crew, storageKey: "test", onMode: () => undefined, onLevel: () => undefined });
  const glideTo = (x: number, z = 0) => {
    rig.look({ target: rig.want.target.clone().setX(x).setZ(z) }, true);
    navigator.pan(0, 0, 800);
    return rig.want.target.y;
  };
  return { navigator, glideTo };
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
