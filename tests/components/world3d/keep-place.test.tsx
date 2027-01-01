// @vitest-environment jsdom
import { Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { rememberPlace, restorePlace } from "@/components/games/world3d/keep-place";
import { createWorldHudStore, type CameraMode, type WorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import { WorldNavigator } from "@/components/games/world3d/session/world-navigator";
import type { WorldSession } from "@/components/games/world3d/session/world-session";

const HERO = { key: "hero:5", spot: new Vector3(4, 3, -2), yaw: 1, view: { size: "MEDIUM" } };
const FRIEND = { key: "hero:6", spot: new Vector3(20, 0, 9), yaw: 0 };

/// Камера й навігатор справжні: саме вони мають прийняти збережене.
function openSession(hud: WorldHudStore, actors = [FRIEND, HERO]) {
  const crew = { listLeaders: () => [], hiddenKey: null as string | null, list: () => [...actors], find: (key: string | null) => actors.find((actor) => actor.key === key) ?? null };
  const stage = { rig: new CameraRig(), cutaway: { isWhole: false }, world: { isUnderground: false, ground: readGround([]) } };
  const navigator = new WorldNavigator({ stage, crew, storageKey: "k", onMode: (cameraMode) => hud.setState({ cameraMode }), onLevel: (levelMm) => hud.setState({ levelMm }) } as unknown as ConstructorParameters<typeof WorldNavigator>[0]);
  const hands = { select: vi.fn((selectedKey: string | null) => hud.setState({ selectedKey })) };
  const sync = { snapshot: { geometryKey: "нова", document: null }, document: { nodes: ["млин"] } };
  return { crew, stage, navigator, hands, sync, wake: vi.fn() } as unknown as WorldSession;
}

const rebuild = (mode: CameraMode, actors?: (typeof HERO)[]) => {
  const hud = createWorldHudStore();
  const before = openSession(hud);
  before.navigator.lookAt([4000, 3000, -2000]);
  before.navigator.setMode(mode, HERO.key);
  before.stage.rig.look({ yaw: 2.2, distance: 9.5 }, true);
  before.hands.select(HERO.key);
  const place = rememberPlace(before, hud);
  before.stage.rig.look({ target: new Vector3(), yaw: 0, distance: 50 }, true);
  const nextHud = createWorldHudStore();
  const next = openSession(nextHud, actors);
  restorePlace(place, next);
  return { place, next, hud: nextHud.getState() };
};

it.each(["free", "follow", "level", "top", "eyes"] as const)("режим «%s»: погляд, поверх, герой і режим ті самі", (mode) => {
  const { next, hud } = rebuild(mode);
  const { now } = next.stage.rig;
  expect(now.target.toArray()).toEqual([4, 3.9, -2]);
  expect([now.yaw, now.distance, now.pitch]).toEqual([2.2, 9.5, mode === "top" ? 1.484 : 0.82]);
  expect(hud).toMatchObject({ cameraMode: mode, levelMm: 3000, selectedKey: HERO.key });
  expect(next.crew.hiddenKey).toBe(mode === "eyes" ? HERO.key : null);
  expect(next.wake).toHaveBeenCalled();
});

it("нова графіка у «Згори» памʼятає нахил, до якого гравець повернеться", () => {
  const hud = createWorldHudStore();
  const before = openSession(hud);
  before.navigator.turn(0, -0.3);
  before.navigator.setMode("top", null);
  const next = openSession(createWorldHudStore());
  restorePlace(rememberPlace(before, hud), next);
  next.navigator.setMode("free", null);
  expect(next.stage.rig.want.pitch).toBeCloseTo(0.52);
});

it("нова графіка в «Очима героя» памʼятає погляд, до якого гравець повернеться", () => {
  const hud = createWorldHudStore();
  const before = openSession(hud);
  before.stage.rig.look({ yaw: 2.2, pitch: 0.5, distance: 9.5 }, true);
  before.navigator.setMode("eyes", HERO.key);
  const next = openSession(createWorldHudStore());
  restorePlace(rememberPlace(before, hud), next);
  next.navigator.setMode("free", HERO.key);
  expect(next.stage.rig.want).toMatchObject({ yaw: 2.2, pitch: 0.5, distance: 9.5 });
});

it("«Слідувати» їде за тим самим героєм, а не за першим у списку", () => {
  const { next } = rebuild("follow");
  HERO.spot.setX(6);
  Object.assign(next.stage, { space: { zones: [], findRayHit: () => null } });
  next.navigator.update(0.016, { turn: 0, right: 0, back: 0 });
  HERO.spot.setX(4);
  expect(next.stage.rig.want.target.x).toBe(6);
});

it.each([
  ["нікого не ведемо: розріз лишається там, куди дивиться людина", null, [9000, 100, -2000]],
  ["ведемо дальшого героя: розріз не перескакує на ближчого", FRIEND.key, [20000, 0, 9000]],
])("%s", (_, followedKey, focus) => {
  const hud = createWorldHudStore();
  const before = openSession(hud);
  before.navigator.lookAt([9000, 0, -2000], { distance: 34, isInstant: true });
  before.navigator.setMode("free", followedKey);
  const next = openSession(createWorldHudStore());
  restorePlace(rememberPlace(before, hud), next);
  for (const { stage, navigator } of [before, next]) {
    Object.assign(stage, { space: { zones: [], findRayHit: () => null } });
    navigator.update(0.016, { turn: 0, right: 0, back: 0 });
    expect(stage.focus).toEqual(focus);
  }
});

it("героя тим часом зняли: вибір порожній, камера вільна, місце те саме", () => {
  const { next, hud } = rebuild("follow", [FRIEND]);
  expect(hud).toMatchObject({ cameraMode: "free", selectedKey: null });
  expect(next.stage.rig.now.target.x).toBe(4);
});

it("наступний світ складається з останнього стану, а не з того, що був на вході", () => {
  expect(rebuild("free").place.snapshot).toMatchObject({ geometryKey: "нова", document: { nodes: ["млин"] } });
});

it("місце — лише дані: замикання в ньому тримало б старий світ після кожної перебудови", () => {
  expect(() => structuredClone(rebuild("free").place)).not.toThrow();
});
