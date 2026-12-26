// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { findGraphics } from "@/components/games/world3d/graphics-presets";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { EffectPlayer } from "@/components/games/world3d/effects/effect-cue";
import { WorldSession, type SessionProps } from "@/components/games/world3d/session/world-session";
import type { StandingZone } from "@/rules/world3d/spells/zone-looks";

const { sendWorldCommand, buildStub, steps, noteStep, screen } = vi.hoisted(() => {
  /// Полотно, фігурки й звук тут не важать: відповідають на будь-який виклик і нічого не роблять.
  const buildStub = (): never => new Proxy(function stub() {}, {
    get: (_, key) => (key === "then" ? undefined : key === Symbol.toPrimitive ? () => 0 : buildStub()),
    apply: () => buildStub(), construct: () => buildStub(),
  }) as never;
  const steps: string[] = [];
  const noteStep = (step: string) => {
    steps.push(step);
    setTimeout(() => steps.push("сторінка дихає"));
  };
  return { sendWorldCommand: vi.fn(), buildStub, steps, noteStep, screen: { settle: vi.fn(), isErased: false, zones: [] as StandingZone[], redraw: vi.fn(), showUnderlay: vi.fn(), setQuality: (_scale: number, _thrift: number) => {} } };
});
vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<typeof import("@/components/games/world-client")>()), sendWorldCommand, readWorldSnapshot: () => new Promise(() => {}) }));
vi.mock("@/components/games/world3d/world-stage", () => ({
  WorldStage: class {
    renderer = { getContext: () => ({ isContextLost: () => false }) };
    rig = buildStub(); shared = buildStub(); space = buildStub(); cutaway = buildStub(); lamps = buildStub();
    prepare = async () => true;
    scene = { children: [] }; settlePart = async () => {};
    settle = () => screen.settle();
    show = () => noteStep("сцена");
    resize = () => screen.isErased; render = screen.redraw; showUnderlay = screen.showUnderlay; save() {} dispose() {}
  },
}));
vi.mock("@/components/games/world3d/actors/actor-crew", () => ({ ActorCrew: buildStub(), toVec3Mm: buildStub() }));
vi.mock("@/components/games/world3d/actors/hero-figure", () => ({ loadHeroAssets: async () => ({}), forgetHeroAssets: () => {} }));
vi.mock("@/components/games/world3d/session/world-navigator", () => ({ WorldNavigator: buildStub(), findSpotMm: buildStub() }));
vi.mock("@/components/games/world3d/session/world-picker", () => ({ WorldPicker: buildStub() }));
vi.mock("@/components/games/world3d/session/world-aim", () => ({ WorldAim: buildStub() }));
vi.mock("@/components/games/world3d/session/world-hands", () => ({ WorldHands: buildStub() }));
vi.mock("@/components/games/world3d/session/world-input", () => ({ WorldInput: buildStub() }));
vi.mock("@/components/games/world3d/session/world-loop", () => ({
  WorldLoop: class {
    constructor({ onScale }: { onScale: typeof screen.setQuality }) { screen.setQuality = onScale; }
    wake() {} stop() {}
  },
}));
vi.mock("@/components/games/world3d/session/extensions", () => ({ openExtensions: ({ effects }: { effects: EffectPlayer }) => (noteStep("доповнення"), [{ showWorld: () => effects.standZones(screen.zones), dispose() {} }]) }));
vi.mock("@/components/games/world3d/effects/open-effects", () => ({ openEffects: () => (noteStep("ефекти"), buildStub()) }));
vi.mock("@/components/games/world3d/sound/open-sound", () => ({ openSound: () => (noteStep("звук"), buildStub()) }));

beforeEach(() => {
  steps.length = 0;
  screen.zones = [];
  screen.settle.mockReset().mockImplementation(async () => noteStep("шейдери"));
  sendWorldCommand.mockReset().mockResolvedValue({ ok: false });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await new Promise((resolve) => setTimeout(resolve));
});

const HERO_TAKEN_OFF = { geometryKey: "млин", document: { nodes: [] }, runtime: {}, actors: [], turn: null, loot: { items: [], requests: [] } };
const buildProps = (isReturning?: boolean) => {
  const view = { myUserId: 7, myRole: "PLAYER", members: [{ userId: 7, role: "PLAYER", heroId: 5, persId: null, lifeState: { kind: "up" } }], creatures: [], combat: null };
  return { host: document.createElement("div"), overlay: document.createElement("div"), view, world: { sessionId: 1, sceneId: 2 }, snapshot: HERO_TAKEN_OFF, hud: createWorldHudStore(), graphics: findGraphics("high"), isAuto: true, onFail: vi.fn(), isReturning } as unknown as SessionProps;
};
const enterWorld = async (isReturning?: boolean) => {
  const props = buildProps(isReturning);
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

it("звук, доповнення, сцена й шейдери — окремі кроки, між якими сторінка відповідає", async () => {
  await enterWorld();
  expect(steps.slice(0, 7)).toEqual(["звук", "сторінка дихає", "доповнення", "сторінка дихає", "сцена", "сторінка дихає", "шейдери"]);
});

it.each([false, true])("перший кадр чекає останніх шейдерів і під час входу, і після зміни графіки чи втрати відеокарти", async (isReturning) => {
  let finishShaders = () => {};
  const shaders = new Promise<void>((resolve) => { finishShaders = resolve; });
  screen.settle.mockReturnValue(shaders);
  screen.redraw.mockClear();
  const opening = WorldSession.open(buildProps(isReturning), () => true);
  await vi.waitFor(() => expect(steps.slice(-2)).toEqual(["сцена", "сторінка дихає"]));
  await new Promise((resolve) => setTimeout(resolve));
  expect(screen.redraw).not.toHaveBeenCalled();
  finishShaders();
  const session = await opening;
  expect(screen.redraw).toHaveBeenCalledOnce();
  session!.dispose();
});

it("вхід, скасований між кроками, сцену вже не складає й прибирає полотно", async () => {
  const props = buildProps();
  const isCurrent = vi.fn(() => !steps.includes("сторінка дихає"));
  expect(await WorldSession.open(props, isCurrent)).toBeNull();
  expect(steps).toEqual(["звук", "сторінка дихає"]);
  expect(props.host.querySelector("canvas")).toBeNull();
});

it("крок якості полотна не стирає, тож зайвого кадру немає; стерте полотно малюємо негайно", async () => {
  const props = buildProps();
  for (const side of ["clientWidth", "clientHeight"]) Object.defineProperty(props.host, side, { value: 100 });
  screen.isErased = true;
  const session = await WorldSession.open(props, () => true);
  screen.redraw.mockClear();
  screen.isErased = false;
  screen.setQuality(0.55, 0);
  expect(screen.redraw).not.toHaveBeenCalled();
  screen.isErased = true;
  screen.setQuality(0.55, 0);
  expect(screen.redraw).toHaveBeenCalledOnce();
  session!.dispose();
});

it("ефекти складаємо вже після першого кадру, а вхід, покинутий одразу по ньому, їх не везе", async () => {
  screen.redraw.mockReset().mockImplementation(() => void steps.push("кадр"));
  const session = await WorldSession.open(buildProps(), () => true);
  expect(steps).toContain("кадр");
  expect(steps).not.toContain("ефекти");
  await vi.waitFor(() => expect(steps).toContain("ефекти"));
  session!.dispose();
  steps.length = 0;
  (await WorldSession.open(buildProps(), () => true))!.dispose();
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(steps).not.toContain("ефекти");
});

it("зона вже стоїть при вході: ефекти складаємо зі світом, до шейдерів і першого кадру", async () => {
  screen.zones = [{ id: 4 } as StandingZone];
  screen.redraw.mockReset().mockImplementation(() => void steps.push("кадр"));
  await enterWorld();
  expect(steps.filter((step) => step !== "сторінка дихає")).toEqual(["звук", "доповнення", "сцена", "ефекти", "шейдери", "кадр"]);
});

it("картинку мапи просить лише після першого кадру", async () => {
  screen.redraw.mockClear();
  screen.showUnderlay.mockClear();
  const props = buildProps();
  Object.assign(props, { snapshot: { ...HERO_TAKEN_OFF, underlayUrl: "https://media.test/map.webp" } });
  (await WorldSession.open(props, () => true))!.dispose();
  expect(screen.showUnderlay.mock.calls).toEqual([["https://media.test/map.webp"]]);
  expect(screen.redraw.mock.invocationCallOrder[0]).toBeLessThan(screen.showUnderlay.mock.invocationCallOrder[0]);
});
