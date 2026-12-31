// @vitest-environment jsdom
import { Vector3 } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { CameraRig } from "@/components/games/world3d/camera-rig";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import { WorldSession, type SessionProps } from "@/components/games/world3d/session/world-session";

const { buildStub, server, table } = vi.hoisted(() => {
  /// Полотно, фігурки й звук тут не важать: відповідають на будь-який виклик і нічого не роблять.
  const buildStub = (): never => new Proxy(function stub() {}, {
    get: (_, key) => (key === "then" ? undefined : key === Symbol.toPrimitive ? () => 0 : buildStub()),
    apply: () => buildStub(), construct: () => buildStub(),
  }) as never;
  return { buildStub, server: { snapshot: null as unknown }, table: { crew: [] as { key: string; spot: { x: number; y: number; z: number }; yaw: number; walk: null }[] } };
});
vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<typeof import("@/components/games/world-client")>()), sendWorldCommand: async () => ({ ok: false }), readWorldSnapshot: async () => server.snapshot }));
vi.mock("@/components/games/world3d/world-stage", () => ({
  WorldStage: class {
    renderer = { getContext: () => ({ isContextLost: () => false }) };
    rig = new CameraRig(); shared = buildStub(); lamps = buildStub(); nodes = []; world = { isUnderground: false, ground: readGround([]) };
    space = { zones: [], findRayHit: () => null, listSurfaces: () => [{ y: 0 }] };
    cutaway = { isWhole: false, isMoving: false };
    scene = { children: [] };
    prepare = async () => true; settle = async () => {}; settlePart = async () => {};
    show() {} resize() {} render() {} showUnderlay() {} save() {} dispose() {}
  },
}));
vi.mock("@/components/games/world3d/actors/actor-crew", () => ({
  toVec3Mm: buildStub(),
  ActorCrew: class {
    hiddenKey = null;
    list = () => table.crew; find = (key: string | null) => table.crew.find((actor) => actor.key === key) ?? null;
    listLeaders = () => []; showPeople() {} show() {} mark() {} update() { return false; } needsHeroAssets() { return false; } dispose() {}
  },
}));
vi.mock("@/components/games/world3d/session/world-picker", () => ({ WorldPicker: buildStub() }));
vi.mock("@/components/games/world3d/session/world-aim", () => ({ WorldAim: buildStub() }));
vi.mock("@/components/games/world3d/session/world-hands", () => ({ WorldHands: buildStub() }));
vi.mock("@/components/games/world3d/session/world-input", () => ({ WorldInput: class { readHeld = () => ({ right: 0, back: 0, turn: 0, rise: 0 }); dispose() {} } }));
vi.mock("@/components/games/world3d/session/world-loop", () => ({ WorldLoop: class { wake() {} stop() {} } }));
vi.mock("@/components/games/world3d/session/extensions", () => ({ openExtensions: () => [] }));
vi.mock("@/components/games/world3d/effects/open-effects", () => ({ openEffects: () => buildStub() }));
vi.mock("@/components/games/world3d/sound/open-sound", () => ({ openSound: () => buildStub() }));

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, text: string) => void kept.set(key, text), removeItem: (key: string) => void kept.delete(key) });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  table.crew = [{ key: "hero:5", spot: new Vector3(3, 0, 2), yaw: 0, walk: null }, { key: "creature:9", spot: new Vector3(-14, 0, -11), yaw: 0, walk: null }];
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const ACTORS = [{ key: "hero:5", at: [3000, 0, 2000] }, { key: "creature:9", at: [-14_000, 0, -11_000] }];
const buildSnapshot = (turnKey: string | null) => ({ geometryKey: "поле", document: { nodes: [], settings: {} }, runtime: {}, actors: ACTORS, turn: turnKey && { key: turnKey }, loot: { items: [], requests: [] } });
const buildView = (combat: unknown = null) => ({ myUserId: 7, myRole: "PLAYER", members: [{ userId: 7, role: "PLAYER", heroId: 5, persId: null, lifeState: { kind: "up" } }], creatures: [], combat }) as unknown as SessionProps["view"];

async function openSession() {
  server.snapshot = buildSnapshot(null);
  const props = { host: document.createElement("div"), overlay: document.createElement("div"), view: buildView(), world: { sessionId: 1, sceneId: 2 }, snapshot: server.snapshot, hud: createWorldHudStore(), graphics: findGraphics("high"), isAuto: true, onFail: vi.fn() } as unknown as SessionProps;
  const session = (await WorldSession.open(props, () => true))!;
  expect(props.onFail).not.toHaveBeenCalled();
  const run = (seconds: number) => { for (let left = seconds; left > 0; left -= 0.05) { session.navigator.update(0.05, { turn: 0, right: 0, back: 0 }); session.stage.rig.update(0.05); } };
  const readLook = () => { const { target, yaw, pitch, distance } = session.stage.rig.want; return [...target.toArray(), yaw, pitch, distance].map((value) => Math.round(value * 1000) / 1000); };
  return { session, run, readLook, hud: props.hud };
}

it("вхід у бій і кожна зміна ходу не зрушують погляду, який обрав гравець", async () => {
  const { session, run, readLook, hud } = await openSession();
  session.navigator.pan(200, -90, 600);
  session.navigator.turn(1.2, -0.3);
  session.navigator.zoom(0.6, [5000, 0, 5000]);
  run(0.5);
  const chosen = readLook();
  for (const turnKey of ["creature:9", "hero:5", "creature:9", null]) {
    server.snapshot = buildSnapshot(turnKey);
    session.showPeople(buildView(turnKey && { round: 1, currentId: null, combatants: [] }));
    await session.sync.refresh();
    run(0.5);
    expect(hud.getState().turn?.key ?? null).toBe(turnKey);
    expect(readLook()).toEqual(chosen);
    expect(session.navigator.mode).toBe("free");
  }
  session.dispose();
});

it("перезавантажена сцена відкривається там само: фокус, поворот, нахил, відстань", async () => {
  const first = await openSession();
  const start = first.readLook();
  first.session.navigator.pan(-160, 120, 600);
  first.session.navigator.turn(-0.9, 0.25);
  first.session.navigator.zoom(1.7, null);
  first.run(2);
  const chosen = first.readLook();
  first.session.dispose();
  const second = await openSession();
  expect(chosen).not.toEqual(start);
  expect(second.readLook()).toEqual(chosen);
  second.session.dispose();
});

it("закриття світу зберігає останній жест рівно один раз і не лишає слухачів сторінки", async () => {
  const added = [vi.spyOn(window, "addEventListener"), vi.spyOn(document, "addEventListener")];
  const first = await openSession();
  first.run(0.1);
  first.session.navigator.turn(0.9, -0.2);
  const chosen = first.readLook();
  const save = vi.spyOn(localStorage, "setItem");
  first.session.dispose();
  expect(save).toHaveBeenCalledTimes(1);

  const listeners = added.flatMap(({ mock }) => mock.calls as [string, unknown, AddEventListenerOptions?][]).filter(([type]) => type === "pagehide" || type === "visibilitychange");
  expect(listeners.map(([type]) => type)).toEqual(expect.arrayContaining(["pagehide", "visibilitychange"]));
  expect(listeners.filter(([, , options]) => !options?.signal?.aborted)).toEqual([]);

  first.session.navigator.turn(1, 0);
  first.session.dispose();
  window.dispatchEvent(new Event("pagehide"));
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  expect(save).toHaveBeenCalledTimes(1);
  const second = await openSession();
  expect(second.readLook()).toEqual(chosen);
  second.session.dispose();
});
