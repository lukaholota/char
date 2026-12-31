// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import type { CameraMode } from "@/components/games/world3d/session/world-hud-store";
import { WorldNavigator } from "@/components/games/world3d/session/world-navigator";

const SCREEN = { width: 900, height: 600 };
const STILL = { turn: 0, right: 0, back: 0 };
const WALK = {};

function openCamera(storageKey = "погляд") {
  const hero = { key: "hero:5", spot: new Vector3(4, 0, -2), yaw: 1, walk: null as object | null, view: { size: "medium" }, person: { conditions: [] } };
  const rig = new CameraRig();
  rig.resize(SCREEN.width / SCREEN.height);
  const stage = { rig, cutaway: { isWhole: false }, space: { zones: [], findRayHit: () => null, findWaterTop: () => undefined, listSurfaces: () => [{ y: 0 }] }, nodes: [], world: { ground: readGround([]) } };
  const crew = { listLeaders: () => [], hiddenKey: null, list: () => [hero], find: (key: string | null) => (key === hero.key ? hero : null) };
  const navigator = new WorldNavigator({ stage, crew, storageKey, onMode: () => {}, onLevel: () => {} } as unknown as ConstructorParameters<typeof WorldNavigator>[0]);
  opened.push(navigator);
  const run = (seconds: number) => { for (let left = seconds; left > 0; left -= 0.05) { navigator.update(0.05, STILL); rig.update(0.05); } };
  const readView = () => ({ yaw: rig.want.yaw, pitch: rig.want.pitch, distance: rig.want.distance });
  const readWhole = () => [...rig.want.target.toArray(), rig.want.yaw, rig.want.pitch, rig.want.distance].map((value) => Math.round(value * 1000) / 1000);
  return { navigator, rig, hero, run, readView, readWhole };
}

const opened: WorldNavigator[] = [];
afterEach(() => { opened.splice(0).forEach((navigator) => navigator.dispose()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => void kept.set(key, text) });
});

describe("наближення", () => {
  const findPixel = (rig: CameraRig, [x, y, z]: readonly number[]) => {
    const spot = new Vector3(x, y, z).divideScalar(1000).project(rig.camera);
    return [(spot.x * SCREEN.width) / 2, (spot.y * SCREEN.height) / 2];
  };
  const GROUND = [[6000, 0, 3000], [-7000, 0, -4000], [2000, 0, -9000]] as const;

  it.each(GROUND)("точка землі під курсором (%i, %i, %i) лишається під ним і зблизька, і здалеку", (...point) => {
    for (const factor of [0.6, 1.6]) {
      const { navigator, rig, run } = openCamera();
      navigator.lookAt([0, 0, 0], { isInstant: true });
      run(1);
      const before = findPixel(rig, point);
      navigator.zoom(factor, [...point]);
      run(2);
      expect(rig.now.distance).toBeCloseTo(24 * factor, 2);
      const after = findPixel(rig, point);
      expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(20);
    }
  });

  it("нахил сягає від погляду вгору на 69° до 85° згори, відстань — своїх меж", () => {
    const { navigator, rig } = openCamera();
    const toDegrees = () => (rig.want.pitch * 180) / Math.PI;
    navigator.turn(0, -9);
    expect(toDegrees()).toBeCloseTo(-68.75, 1);
    navigator.turn(0, 9);
    expect(toDegrees()).toBeCloseTo(85, 1);
    navigator.zoom(0.001, null);
    expect(rig.want.distance).toBe(3.2);
    navigator.zoom(1000, null);
    expect(rig.want.distance).toBe(78);
  });
});

it("зміна режиму «вільно → поверх → слідувати → вільно» не скидає повороту, нахилу й відстані", () => {
  const { navigator, hero, run, readView } = openCamera();
  navigator.turn(1.3, -0.35);
  navigator.zoom(0.5, null);
  const chosen = readView();
  for (const mode of ["level", "follow", "free", "follow", "level", "free"] satisfies CameraMode[]) {
    navigator.setMode(mode, hero.key);
    run(0.3);
    expect([mode, readView()]).toEqual([mode, chosen]);
  }
});

describe("вихід зі «Згори»", () => {
  it.each(["free", "level", "follow"] satisfies CameraMode[])("у режим «%s» повертає нахил, який лишив гравець", (mode) => {
    const { navigator, rig, hero, run } = openCamera();
    navigator.turn(0, -0.35);
    const chosen = rig.want.pitch;
    navigator.setMode("top", null);
    navigator.setMode("top", null);
    run(1);
    expect(rig.want.pitch).toBe(1.484);
    navigator.setMode(mode, hero.key);
    expect(rig.want.pitch).toBe(chosen);
  });

  it("жест нахилу веде камеру від нахилу гравця", () => {
    const { navigator, rig } = openCamera();
    navigator.turn(0, -0.35);
    navigator.setMode("top", null);
    navigator.turn(0, -0.1);
    expect(navigator.mode).toBe("free");
    expect(rig.want.pitch).toBeCloseTo(0.37);
  });

  it("сцена, відкрита вже згори, виходить у типовий нахил", () => {
    const first = openCamera();
    first.navigator.setMode("top", null);
    first.run(2);
    const { navigator, rig } = openCamera();
    navigator.restore();
    expect(rig.want.pitch).toBe(1.484);
    navigator.setMode("top", null);
    navigator.setMode("free", null);
    expect(rig.want.pitch).toBe(0.82);
  });
});

describe("вихід з «Очима героя»", () => {
  it("«слідувати → вільно → згори → очима → …»: повертаються поворот, нахил і відстань гравця, кадр — на герої", () => {
    for (const mode of ["free", "follow", "level", "top"] satisfies CameraMode[]) {
      const { navigator, rig, hero, run, readView } = openCamera();
      navigator.turn(1.3, -0.35);
      navigator.zoom(0.5, null);
      const chosen = readView();
      for (const step of ["follow", "free", "top", "eyes"] satisfies CameraMode[]) { navigator.setMode(step, hero.key); run(0.3); }
      expect(rig.isInEyes).toBe(true);
      navigator.turn(0.8, 0.3);
      navigator.zoom(1.5, null);
      run(0.3);
      navigator.setMode(mode, hero.key);
      run(1);
      expect([mode, rig.isInEyes, readView()]).toEqual([mode, false, { ...chosen, pitch: mode === "top" ? 1.484 : chosen.pitch }]);
      expect(rig.want.target.distanceTo(hero.spot.clone().setY(0.9))).toBeLessThan(0.001);
      if (mode === "top") { navigator.setMode("free", null); expect(readView()).toEqual(chosen); }
    }
  });

  it("героя прибрали зі сцени: погляд гравця теж повертається", () => {
    const { navigator, hero, run, readView } = openCamera();
    navigator.turn(-0.9, 0.2);
    const chosen = readView();
    navigator.setMode("eyes", hero.key);
    run(0.3);
    hero.key = "hero:6";
    run(0.3);
    expect([navigator.mode, readView()]).toEqual(["free", chosen]);
  });
});

describe("рух камери за героєм не забирає керування", () => {
  it("«Слідувати»: поворот, нахил і відстань гравця лишаються, а ціль далі їде за героєм", () => {
    const { navigator, rig, hero, run, readView } = openCamera();
    navigator.setMode("follow", hero.key);
    hero.walk = WALK;
    run(0.5);
    navigator.turn(0.9, 0.2);
    navigator.zoom(0.7, [9000, 0, 9000]);
    const chosen = readView();
    for (let step = 0; step < 20; step += 1) { hero.spot.x += 0.4; run(0.05); }
    expect(navigator.mode).toBe("follow");
    expect(readView()).toEqual(chosen);
    expect(rig.want.target.x).toBeCloseTo(hero.spot.x);
  });

  const startWalk = () => {
    const camera = openCamera();
    camera.navigator.lookAt([4000, 0, -2000], { isInstant: true });
    camera.hero.walk = WALK;
    camera.navigator.attend(camera.hero.key, [40_000, 0, -2000]);
    for (let step = 0; step < 10; step += 1) { camera.hero.spot.x += 0.4; camera.run(0.05); }
    return camera;
  };

  it("автоперехід веде ціль за героєм, а поворот і відстань гравця не чіпає", () => {
    const { navigator, rig, hero, run, readView } = startWalk();
    navigator.turn(-0.8, 0.15);
    navigator.zoom(0.6, null);
    const [chosen, from] = [readView(), rig.want.target.x];
    for (let step = 0; step < 20; step += 1) { hero.spot.x += 0.4; run(0.05); }
    expect(readView()).toEqual(chosen);
    expect(rig.want.target.x).toBeGreaterThan(from + 6);
  });

  it("гравець відсунув карту під час автопереходу: далі камера за героєм не тягнеться, навіть коли той дійшов", () => {
    const { navigator, hero, run, readWhole } = startWalk();
    navigator.pan(120, 40, SCREEN.height);
    const chosen = readWhole();
    for (let step = 0; step < 20; step += 1) { hero.spot.x += 0.4; run(0.05); }
    hero.walk = null;
    run(0.5);
    expect(readWhole()).toEqual(chosen);
  });
});

it("після перезавантаження повертаються фокус, поворот, нахил і відстань", () => {
  const { navigator, run, readWhole } = openCamera();
  navigator.lookAt([7000, 0, -3000]);
  navigator.turn(1.1, -0.4);
  navigator.zoom(0.45, [9000, 0, 1000]);
  run(2);
  const reopened = openCamera();
  expect(reopened.readWhole()).not.toEqual(readWhole());
  expect(reopened.navigator.restore()).toBe(true);
  expect(reopened.readWhole()).toEqual(readWhole());
  expect(reopened.rig.now.distance).toBeCloseTo(reopened.rig.want.distance);
  expect(openCamera("інша сцена").navigator.restore()).toBe(false);
});

describe("край мапи", () => {
  const REACH = 90;

  it.each([[1, 0], [-1, 0], [0, 1], [0, -1]])("клавіші, рука й віддалення в бік (%i, %i) не ведуть точку погляду далі від краю й не міняють її висоти", (x, z) => {
    const { navigator, rig, run } = openCamera();
    navigator.lookAt([x * 80_000, 0, z * 80_000], { yaw: 0, isInstant: true });
    const { y } = rig.want.target;
    const isHeld = () => {
      run(0.1);
      const { target } = rig.want;
      expect(Math.max(Math.abs(target.x), Math.abs(target.z))).toBeLessThanOrEqual(REACH);
      expect(target.y).toBe(y);
    };
    for (let step = 0; step < 60; step += 1) { navigator.update(0.05, { turn: 0, right: x, back: z }); isHeld(); }
    for (let step = 0; step < 20; step += 1) { navigator.pan(-x * 200, -z * 200, SCREEN.height); isHeld(); }
    for (const factor of [0.5, 0.5, 2, 2, 2, 0.4, 3]) { navigator.zoom(factor, [-x * 60_000, 0, -z * 60_000]); isHeld(); }
    navigator.pan(x * 100, z * 100, SCREEN.height);
    expect(Math.max(Math.abs(rig.want.target.x), Math.abs(rig.want.target.z))).toBeLessThan(REACH);
  });

  it("точку погляду, що стоїть за краєм разом із героєм, перший рух не смикає назад", () => {
    const { navigator, rig } = openCamera();
    navigator.lookAt([120_000, 0, 0], { yaw: 0, isInstant: true });
    navigator.update(0.05, { turn: 0, right: -1, back: 0 });
    expect(rig.want.target.x).toBeGreaterThan(118);
    expect(rig.want.target.x).toBeLessThan(120);
    navigator.update(0.05, { turn: 0, right: 1, back: 0 });
    navigator.update(0.05, { turn: 0, right: 1, back: 0 });
    expect(rig.want.target.x).toBeLessThan(120);
  });
});

describe("жест перед самим виходом", () => {
  const SAVED = "[7,0.9,-3,2,0.5,11]";
  const leavePage = { pagehide: () => window.dispatchEvent(new Event("pagehide")), "сховану вкладку": () => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
  } };

  it.each(Object.entries(leavePage))("не губиться через %s", (_, leave) => {
    const { navigator, run, readWhole } = openCamera();
    run(0.1);
    navigator.turn(0.7, -0.2);
    navigator.zoom(0.5, null);
    leave();
    const reopened = openCamera();
    expect(reopened.navigator.restore()).toBe(true);
    expect(reopened.readWhole()).toEqual(readWhole());
  });

  it("не губиться, коли гравець просто вийшов зі світу, а закритий світ уже нічого не пише", () => {
    const { navigator, run, readWhole } = openCamera();
    run(0.1);
    navigator.turn(0.7, -0.2);
    const chosen = readWhole();
    navigator.dispose();
    navigator.turn(1, 0);
    Object.values(leavePage).forEach((leave) => leave());
    const reopened = openCamera();
    expect(reopened.navigator.restore()).toBe(true);
    expect(reopened.readWhole()).toEqual(chosen);
  });

  it("сторінку сховано, поки світ вантажиться: збережений погляд цілий", () => {
    localStorage.setItem("погляд", SAVED);
    openCamera();
    Object.values(leavePage).forEach((leave) => leave());
    expect(localStorage.getItem("погляд")).toBe(SAVED);
  });
});
