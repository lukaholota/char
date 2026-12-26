// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import { WorldSession, type SessionProps } from "@/components/games/world3d/session/world-session";

const { sendWorldCommand, buildStub } = vi.hoisted(() => {
  /// Полотно, фігурки й звук тут не важать: відповідають на будь-який виклик і нічого не роблять.
  const buildStub = (): never => new Proxy(function stub() {}, {
    get: (_, key) => (key === "then" ? undefined : key === Symbol.toPrimitive ? () => 0 : buildStub()),
    apply: () => buildStub(), construct: () => buildStub(),
  }) as never;
  return { sendWorldCommand: vi.fn(), buildStub };
});
vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<typeof import("@/components/games/world-client")>()), sendWorldCommand, readWorldSnapshot: () => new Promise(() => {}) }));
vi.mock("@/components/games/world3d/world-stage", () => ({
  WorldStage: class {
    renderer = { getContext: () => ({ isContextLost: () => false }) };
    rig = buildStub(); shared = buildStub(); space = buildStub(); cutaway = buildStub(); lamps = buildStub();
    prepare = async () => true;
    settle = async () => {};
    show() {} render() {} resize() {} save() {} dispose() {}
  },
}));
vi.mock("@/components/games/world3d/actors/actor-crew", () => ({ ActorCrew: buildStub(), toVec3Mm: buildStub() }));
vi.mock("@/components/games/world3d/actors/hero-figure", () => ({ loadHeroAssets: async () => ({}), forgetHeroAssets: () => {} }));
vi.mock("@/components/games/world3d/session/world-navigator", () => ({ WorldNavigator: buildStub(), findSpotMm: buildStub() }));
vi.mock("@/components/games/world3d/session/world-picker", () => ({ WorldPicker: buildStub() }));
vi.mock("@/components/games/world3d/session/world-aim", () => ({ WorldAim: buildStub() }));
vi.mock("@/components/games/world3d/session/world-hands", () => ({ WorldHands: buildStub() }));
vi.mock("@/components/games/world3d/session/world-input", () => ({ WorldInput: buildStub() }));
vi.mock("@/components/games/world3d/session/world-loop", () => ({ WorldLoop: buildStub() }));
vi.mock("@/components/games/world3d/session/extensions", () => ({ openExtensions: () => [] }));
vi.mock("@/components/games/world3d/effects/open-effects", () => ({ openEffects: () => buildStub() }));
vi.mock("@/components/games/world3d/sound/open-sound", () => ({ openSound: () => buildStub() }));

beforeEach(() => {
  sendWorldCommand.mockReset().mockResolvedValue({ ok: false });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(() => vi.unstubAllGlobals());

const HERO_TAKEN_OFF = { geometryKey: "млин", document: { nodes: [] }, runtime: {}, actors: [], turn: null, loot: { items: [], requests: [] } };
const enterWorld = async (isReturning?: boolean) => {
  const view = { myUserId: 7, myRole: "PLAYER", members: [{ userId: 7, role: "PLAYER", heroId: 5, persId: null, lifeState: { kind: "up" } }], creatures: [], combat: null };
  const props = { host: document.createElement("div"), overlay: document.createElement("div"), view, world: { sessionId: 1, sceneId: 2 }, snapshot: HERO_TAKEN_OFF, hud: createWorldHudStore(), graphics: findGraphics("high"), isAuto: true, onFail: vi.fn(), isReturning } as unknown as SessionProps;
  const session = await WorldSession.open(props, () => true);
  session!.dispose();
  expect(props.onFail).not.toHaveBeenCalled();
  return sendWorldCommand.mock.calls.map(([, command]) => command.kind);
};

it("перший вхід сам ставить героя біля входу", async () => {
  expect(await enterWorld()).toEqual(["enter"]);
});

it("герой, знятий майстром, після зміни графіки не повертається", async () => {
  expect(await enterWorld(true)).toEqual([]);
});
