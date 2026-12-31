// @vitest-environment jsdom
import { expect, it } from "vitest";
import { EMPTY_RUNTIME, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { readGround } from "@/components/games/world3d/build-terrain";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { Cutaway } from "@/components/games/world3d/cutaway";
import { PartStates } from "@/components/games/world3d/part-states";
import { WorldNavigator } from "@/components/games/world3d/session/world-navigator";
import type { ActorCrew } from "@/components/games/world3d/actors/actor-crew";
import type { WorldStage } from "@/components/games/world3d/world-stage";

const house: WorldNode = { id: "house", kind: "zone", use: "interior", at: [20_000, 0, 0], yaw: 0, size: [8000, 6000, 8000] } as WorldNode;
const yard: WorldNode = { id: "yard", kind: "block", at: [0, -300, 0], yaw: 0, size: [80_000, 300, 80_000], material: "stone", shape: "box" };
const ROOF: [number, number, number] = [22_000, 6000, 2000];

function openCamera(isMaster: boolean) {
  const rig = new CameraRig();
  const nodes = [yard, house];
  const cutaway = new Cutaway(new PartStates());
  cutaway.show(nodes, () => 0);
  const stage = { rig, nodes, cutaway, isMaster, space: buildWorldSpace(nodes, EMPTY_RUNTIME), world: { ground: readGround(nodes), isUnderground: false } } as unknown as WorldStage;
  const crew = { find: () => null, list: () => [], listLeaders: () => [], hiddenKey: null } as unknown as ActorCrew;
  const navigator = new WorldNavigator({ stage, crew, storageKey: "test", onMode: () => undefined, onLevel: () => undefined });
  navigator.lookAt([0, 0, 0], { distance: 40, isInstant: true });
  return { navigator, rig };
}

it("майстер наближається на дах — камера летить у середину будинку, а не в двір поруч", () => {
  const { navigator, rig } = openCamera(true);
  navigator.zoom(0.8, ROOF);
  expect([rig.want.target.x, rig.want.target.z, rig.want.distance]).toEqual([20, 0, 32]);
});

it("долетівши до будинку, курсор повз нього камеру вже не відносить, доки не віддалили", () => {
  const { navigator, rig } = openCamera(true);
  navigator.zoom(0.8, ROOF);
  navigator.zoom(0.8, [30_000, 0, 12_000]);
  expect([rig.want.target.x, rig.want.target.z]).toEqual([20, 0]);
  navigator.zoom(1.25, null);
  navigator.zoom(0.8, [30_000, 0, 12_000]);
  expect(rig.want.target.x).toBeGreaterThan(20);
});

it("зблизька курсор повз стіни не виносить камеру з будинку", () => {
  const { navigator, rig } = openCamera(true);
  navigator.lookAt([20_000, 0, 0], { distance: 12, isInstant: true });
  navigator.zoom(0.8, [30_000, 0, 12_000]);
  expect([rig.want.target.x, rig.want.target.z]).toEqual([20, 0]);
});

it("гравцеві будинок камеру не перехоплює: наближення йде під курсор", () => {
  const { navigator, rig } = openCamera(false);
  navigator.zoom(0.8, ROOF);
  expect(rig.want.target.x).toBeGreaterThan(3);
  expect(rig.want.target.x).toBeLessThan(7);
});

it("майстрів клік по даху заводить погляд у дім, а повз нього чи зблизька — ні", () => {
  const { navigator, rig } = openCamera(true);
  expect(navigator.lookInto([35_000, 0, 20_000])).toBe(false);
  expect(navigator.lookInto(ROOF)).toBe(true);
  expect([rig.want.target.x, rig.want.target.z, rig.want.distance]).toEqual([20, 0, 14]);
  expect(navigator.lookInto(ROOF)).toBe(false);
});

it("клік гравця по даху камеру не переносить", () => {
  expect(openCamera(false).navigator.lookInto(ROOF)).toBe(false);
});
