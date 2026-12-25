// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, expect, it, vi } from "vitest";
import type { CrewActor } from "@/components/games/world3d/actors/actor-crew";
import { frameDuel } from "@/components/games/world3d/actors/frame-duel";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import type { WorldContext } from "@/components/games/world3d/session/world-extension";
import type { MapTargeting } from "@/lib/components/game/map-targeting";

type Duel = Parameters<typeof frameDuel>[0];
const PHONE = { width: 390, height: 600 };
const STRIP = { top: 480, bottom: 592, left: 8, right: 326 };
const place = (element: Element, { left, top, right, bottom }: typeof STRIP) => {
  element.getBoundingClientRect = () => ({ left, top, right, bottom, width: right - left, height: bottom - top }) as DOMRect;
};
const stand = (key: string, target: object, x: number, z: number, [radius, height] = [0.4, 1.8]) => ({ key, person: { target }, spot: new Vector3(x, 0, z), radius, figure: { height } }) as unknown as CrewActor;
const AIM = { roll: { title: "Удар" }, picks: [{ creatureId: 7 }] } as unknown as MapTargeting;
const aimAnew = () => ({ ...AIM, roll: { title: "Удар" } }) as unknown as MapTargeting;
const OGRE = [0.7, 2.7];
const toDegrees = (yaw: number) => Math.round((yaw * 180) / Math.PI);

/// `isWalled` — чи стоїть глуха стіна між точкою погляду й точкою тіла.
function openField(goblin: [number, number], mode = "free", { size, pitch, isWalled = () => false }: { size?: number[]; pitch?: number; isWalled?: (eye: Vector3, point: Vector3) => boolean } = {}) {
  document.body.innerHTML = '<div id="room"><div id="overlay"></div><div id="strip" data-hud></div></div>';
  const overlay = document.getElementById("overlay")!;
  Object.defineProperties(overlay, { clientWidth: { value: PHONE.width }, clientHeight: { value: PHONE.height } });
  place(overlay, { left: 0, top: 0, right: PHONE.width, bottom: PHONE.height });
  place(document.getElementById("strip")!, STRIP);
  const rig = new CameraRig();
  rig.resize(PHONE.width / PHONE.height);
  rig.look({ target: new Vector3(0, 0.9, 0), yaw: 0, distance: 12, pitch }, true);
  rig.update(1);
  const goblinActor = stand("creature:7", { creatureId: 7 }, ...goblin, size);
  const hero = stand("hero:1", { persId: 5 }, 0, 0);
  const wake = vi.fn();
  type Point = readonly [number, number, number];
  const toMeters = (point: Point) => new Vector3(...point).divideScalar(1000);
  const space = { findRayHit: (from: Point, to: Point) => (isWalled(toMeters(from), toMeters(to)) ? { share: 0.2 } : null) };
  const stage = { rig, space, cutaway: { findTopLimit: () => null }, rock: { skip: (from: Point) => from }, world: { ground: {} } };
  const context = { stage, overlay, crew: { list: () => [hero, goblinActor, stand("creature:8", { creatureId: 8 }, 40, 40)] }, navigator: { mode }, findOwnKey: () => "hero:1", wake } as unknown as Duel & WorldContext;
  const settle = () => { for (let frame = 0; frame < 200; frame += 1) rig.update(0.05); };
  const findFeet = ({ spot }: CrewActor) => { const { x, y } = spot.clone().project(rig.camera); return { x: ((x + 1) / 2) * PHONE.width, y: ((1 - y) / 2) * PHONE.height }; };
  return { context, rig, settle, findFeet, hero, goblin: goblinActor, wake };
}

afterEach(() => document.body.replaceChildren());

it("ціль під смугою: камера рівно веде обох у вільну частину, а сама відразу не стрибає", () => {
  const { context, rig, settle, findFeet, hero, goblin, wake } = openField([0, 4]);
  expect(findFeet(goblin).y).toBeGreaterThan(STRIP.top);
  const before = rig.camera.position.clone();
  frameDuel(context, AIM);
  expect(rig.camera.position.distanceTo(before)).toBe(0);
  expect(wake).toHaveBeenCalled();
  settle();
  expect(rig.want.distance).toBe(12);
  for (const actor of [hero, goblin]) {
    expect(findFeet(actor).y).toBeLessThan(STRIP.top);
    expect(findFeet(actor).y).toBeGreaterThan(0);
  }
});

it.each(["free", "follow"])("обох видно — камера стоїть, де стояла (%s)", (mode) => {
  const { context, rig, settle } = openField([1.5, -1], mode);
  frameDuel(context, AIM);
  settle();
  expect(rig.want.target.toArray()).toEqual([0, 0.9, 0]);
  expect(rig.want.distance).toBe(12);
});

it("задалеко, щоб улізли обоє, — камера відходить", () => {
  const { context, rig, settle, findFeet, hero, goblin } = openField([9, 4]);
  frameDuel(context, AIM);
  settle();
  expect(rig.want.distance).toBeGreaterThan(12);
  for (const actor of [hero, goblin]) {
    const { x, y } = findFeet(actor);
    expect(x > 0 && x < PHONE.width && y > 0 && y < STRIP.top).toBe(true);
  }
});

it("камера їде за героєм — не відпускає його, лише відходить; очима героя не чіпає", () => {
  const followed = openField([0, 3.4], "follow");
  frameDuel(followed.context, AIM);
  expect(followed.rig.want.target.toArray()).toEqual([0, 0.9, 0]);
  expect(followed.rig.want.distance).toBeGreaterThan(12);
  const eyes = openField([0, 3.4], "eyes");
  frameDuel(eyes.context, AIM);
  expect(eyes.wake).not.toHaveBeenCalled();
});

/// Погляд низько, огр стоїть просто між камерою й героєм.
const openOgre = (mode = "free", isWalled?: (eye: Vector3, point: Vector3) => boolean, spot: [number, number] = [0, 2]) => openField(spot, mode, { size: OGRE, pitch: 0.5, isWalled });

it.each([["зліва", -0.25], ["справа", 0.25]])("огр заступив героя трохи %s: камера плавно обходить обох на найменший кут", (_, side) => {
  const { context, rig, settle, findFeet, hero, goblin } = openOgre("free", undefined, [side, 2]);
  const findGap = () => Math.abs(findFeet(hero).x - findFeet(goblin).x);
  const [before, narrow] = [rig.camera.position.clone(), findGap()];
  frameDuel(context, aimAnew());
  expect(rig.camera.position.distanceTo(before)).toBe(0);
  settle();
  expect(Math.abs(toDegrees(rig.now.yaw))).toBe(30);
  const halfOgre = Math.abs(goblin.spot.clone().addScaledVector(new Vector3().setFromMatrixColumn(rig.camera.matrixWorld, 0), OGRE[0]).project(rig.camera).x - goblin.spot.clone().project(rig.camera).x) * (PHONE.width / 2);
  expect(narrow).toBeLessThan(halfOgre);
  expect(findGap()).toBeGreaterThan(halfOgre);
  for (const actor of [hero, goblin]) {
    expect(findFeet(actor).y).toBeLessThan(STRIP.top);
    expect(findFeet(actor).x > 0 && findFeet(actor).x < PHONE.width).toBe(true);
  }
});

it("глуха стіна з одного боку — обходимо з іншого, навіть якщо вона ховає лише огра", () => {
  const all = openOgre("free", (eye) => eye.x > 1);
  frameDuel(all.context, aimAnew());
  expect(toDegrees(all.rig.want.yaw)).toBe(-30);
  const ogreOnly = openOgre("free", (eye, point) => eye.x > 1 && point.z > 1);
  frameDuel(ogreOnly.context, aimAnew());
  expect(toDegrees(ogreOnly.rig.want.yaw)).toBe(-30);
  const near = openOgre("free", (eye) => Math.abs(eye.x) > 1 && Math.abs(eye.x) < 7);
  frameDuel(near.context, aimAnew());
  expect(toDegrees(near.rig.want.yaw)).toBe(60);
});

it.each([["ліворуч", 6], ["праворуч", -6]])("обхід на прямий кут зсуває кадр уже по-новому: обоє цілком у вільній частині (були %s)", (_, x) => {
  const { context, rig, settle, hero, goblin } = openField([0, 5], "free", { size: OGRE, pitch: 0.2, isWalled: (eye) => eye.z > 6 });
  rig.look({ target: new Vector3(x, 0.9, 0) }, true);
  frameDuel(context, aimAnew());
  expect(Math.abs(toDegrees(rig.want.yaw))).toBe(90);
  settle();
  const xs = [hero, goblin].map(({ spot }) => ((spot.clone().project(rig.camera).x + 1) / 2) * PHONE.width);
  expect(Math.min(...xs)).toBeGreaterThanOrEqual(15.9);
  expect(Math.max(...xs)).toBeLessThanOrEqual(PHONE.width - 15.9);
  expect(rig.want.distance).toBe(12);
});

it("стіни з усіх боків — усе лишається, як було без обходу", () => {
  const { context, rig } = openOgre("free", (eye) => Math.abs(eye.x) > 1);
  const same = openOgre();
  const roll = aimAnew();
  frameDuel(same.context, roll);
  same.rig.look({ target: new Vector3(0, 0.9, 0), yaw: 0, distance: 12 }, true);
  frameDuel(same.context, roll);
  frameDuel(context, aimAnew());
  expect(rig.want.yaw).toBe(0);
  expect(rig.want.distance).toBe(same.rig.want.distance);
  expect(rig.want.target.distanceTo(same.rig.want.target)).toBeLessThan(1e-9);
});

it.each([["огр просто за героєм", 0, -1.1], ["огр поруч", 1.6, 0], ["огр попереду, але збоку", 1.4, 2]])("нікого не закрито, повороту нема зовсім: %s", (_, x, z) => {
  const { context, rig, settle } = openOgre("free", undefined, [x, z]);
  frameDuel(context, aimAnew());
  settle();
  expect(rig.want.yaw).toBe(0);
  expect(rig.now.yaw).toBe(0);
});

it("людина повернула камеру сама — той самий вибір її не чіпає, а новий кидок знову обходить", () => {
  const { context, rig } = openOgre();
  const aim = aimAnew();
  frameDuel(context, aim);
  expect(toDegrees(rig.want.yaw)).toBe(30);
  rig.look({ target: new Vector3(0, 0.9, 1), yaw: 0 }, true);
  frameDuel(context, { ...aim, picks: [...aim.picks] });
  expect(rig.want.yaw).toBe(0);
  frameDuel(context, aimAnew());
  expect(toDegrees(rig.want.yaw)).toBe(30);
});

it("камера їде за героєм — обходить навколо нього; очима героя не обертається", () => {
  const followed = openOgre("follow");
  frameDuel(followed.context, aimAnew());
  expect(toDegrees(followed.rig.want.yaw)).toBe(30);
  expect(followed.rig.want.target.distanceTo(new Vector3(0, 0.9, 0))).toBeLessThan(1e-9);
  const eyes = openOgre("eyes");
  frameDuel(eyes.context, aimAnew());
  expect(eyes.rig.want.yaw).toBe(0);
});
