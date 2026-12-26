// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { Group, Vector2, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorkshopDialog } from "@/components/games/hero-workshop/WorkshopDialog";
import { CameraRig, type Outlook } from "@/components/games/world3d/camera-rig";
import type { PointerTool, WorldContext } from "@/components/games/world3d/session/world-extension";
import type { WorldSession } from "@/components/games/world3d/session/world-session";
import { startTrial, stopTrial, useModelTrial } from "@/components/games/hero-workshop/model-trial";
import { ModelTrialCard } from "@/components/games/world3d/workshop/import/ModelTrialCard";
import { saveWorldQuality } from "@/components/games/world-client";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import type { WorldDocument } from "@/rules/world3d/nodes";
import type { WorldSnapshot } from "@/rules/world3d/protocol";

const MODEL_SIZE = vi.hoisted(() => ({ x: 1.8, y: 1.8, z: 0.4 }));
const stores = vi.hoisted(() => [] as { finish: () => void; fail: () => void; lose: () => void; dispose: ReturnType<typeof vi.fn>; url: string }[]);
const figures = vi.hoisted(() => [] as { gear: unknown; root: Group; setAlert: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> }[]);
vi.mock("@/components/games/world3d/assets/model-loader", () => {
  class ModelMissing extends Error {}
  return { ModelMissing,
  ModelStore: class {
    dispose = vi.fn();
    constructor(_: unknown, private readonly buildUrl: (asset: object, level: number) => string) {}
    load(asset: object, level: number) {
      const { promise, resolve, reject } = Promise.withResolvers<object>();
      stores.push({ finish: () => resolve({ size: MODEL_SIZE }), fail: () => reject(new Error("мережа")), lose: () => reject(new ModelMissing("404")), dispose: this.dispose, url: this.buildUrl(asset, level) });
      return promise;
    }
  },
  };
});
vi.mock("@/components/games/world3d/actors/model-figure", async () => {
  const { Group } = await import("three");
  return { FIRST_LEVEL: 2, ModelFigure: function ModelFigure(_: unknown, { gear }: { gear: unknown }) {
    const body = new Group();
    const root = new Group().add(body);
    /// Справжнє тіло саме стає на місце у світі.
    const figure = { gear, root, update: vi.fn(({ spot, yaw }: { spot: Vector3; yaw: number }) => { body.position.copy(spot); body.rotation.y = yaw; }), play: vi.fn(() => 0.5), setAlert: vi.fn(), dispose: vi.fn(() => void root.removeFromParent()) };
    figures.push(figure);
    return figure;
  } };
});
import { findStanding, openModelTrial, relight } from "@/components/games/world3d/workshop/import/open-model-trial";

const KNIGHT = { asset: { assetId: 5, version: 2 }, name: "Лицар", isLiving: true, hasHands: true };
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 5)));
const WORLD = { settings: { hour: 19, weather: "rain", isUnderground: true }, nodes: [] } as unknown as WorldDocument;
const SNAPSHOT = { runtime: { doors: {} } } as unknown as WorldSnapshot;

/// Node має власний localStorage без файла; тестам потрібен звичайний.
const shelf = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (key: string) => shelf.get(key) ?? null, setItem: (key: string, value: string) => void shelf.set(key, value) });

beforeEach(() => {
  [stores.length, figures.length] = [0, 0];
  KNIGHT.asset = { assetId: 5, version: 2 };
  useModelTrial.setState({ isRoomOpen: false, playerRoomId: null, trial: null, status: "loading" });
});
const opened: { dispose(): void }[] = [];
afterEach(() => {
  cleanup();
  opened.splice(0).forEach((stand) => stand.dispose());
});

const aimRig = (look: Partial<Outlook>) => {
  const rig = new CameraRig();
  rig.look({ target: new Vector3(0, 0.9, 0), yaw: 0, distance: 14, ...look }, true);
  return rig;
};
/// Плоска земля без стін; окремий тест ставить стіну сам.
const OPEN_FIELD = { cutaway: { isPointHidden: () => false, findTopLimit: () => null }, rock: { skip: <Place,>(from: Place) => from }, world: { ground: null }, space: { findSurfaceNear: () => ({ y: 0 }), isBodyClear: () => true, findRayHit: () => null } };

function openStand(target = new Vector3(1, 0.9, 2), yaw = 0) {
  const scene = new Group();
  const show = vi.fn();
  const overlay = document.createElement("div");
  overlay.getBoundingClientRect = () => new DOMRect(0, 0, 760, 600);
  Object.defineProperties(overlay, { clientWidth: { value: 760 }, clientHeight: { value: 600 } });
  const rig = aimRig({ target, yaw });
  rig.resize(760 / 600);
  const lookAt = vi.fn(([x, y, z]: number[], { distance, yaw, isInstant }: { distance: number; yaw: number; isInstant: boolean }) => rig.look({ target: new Vector3(x / 1000, y / 1000 + 0.9, z / 1000), distance, yaw }, isInstant));
  const context = {
    overlay,
    stage: { ...OPEN_FIELD, scene, show, rig, quality: "high", settle: async () => {}, shared: { uWind: { value: new Vector2() } }, lamps: { refreshShadows: vi.fn() } },
    crew: { list: () => [{ spot: new Vector3(1, 0, 2), radius: 0.4, figure: { height: 1.8 } }] }, navigator: { mode: "free", setMode: vi.fn(), lookAt }, isCalm: false, wake: vi.fn(),
  };
  const stand = openModelTrial(context as unknown as WorldContext);
  opened.push(stand);
  stand.showWorld!(SNAPSHOT, WORLD);
  return { stand, scene, show, context };
}

/// Де модель намальовано, а не де для неї знайшли місце.
const findDrawnSpot = ({ stand }: { stand: ReturnType<typeof openModelTrial> }) => {
  stand.update!(0.016);
  return figures.at(-1)!.root.children[0].getWorldPosition(new Vector3());
};

describe("пробна фігура", () => {
  it("вантажиться лише після дії автора й стає поруч, а не в чужому тілі", async () => {
    const { stand, scene, context } = openStand();
    expect([stores.length, scene.children.length]).toEqual([0, 0]);
    await startTrial(KNIGHT);
    expect(stores[0].url).toBe("/api/world-assets/5/2/2.glb");
    stores[0].finish();
    await settle();
    expect(useModelTrial.getState().status).toBe("ready");
    const { x, y, z } = findDrawnSpot({ stand });
    expect(Math.hypot(x - 1, z - 2)).toBeGreaterThanOrEqual(1.2);
    expect(context.navigator.lookAt).toHaveBeenCalledOnce();
    expect(context.navigator.lookAt.mock.calls[0][0].map(Math.round)).toEqual([x, y, z].map((metres) => Math.round(metres * 1000)));
  });

  it("повернута фігура стоїть на знайденому місці й через кілька кадрів, а повторна примірка старої не лишає", async () => {
    const { stand, scene, context } = openStand(new Vector3(12, 0.9, -7), 2);
    const findPlace = () => new Vector3(...(context.navigator.lookAt.mock.lastCall![0] as [number, number, number])).divideScalar(1000);
    await startTrial(KNIGHT);
    stores[0].finish();
    await settle();
    for (let frame = 0; frame < 3; frame += 1) expect(findDrawnSpot({ stand }).distanceTo(findPlace())).toBeLessThan(0.001);
    expect(figures[0].root.children[0].rotation.y).not.toBe(0);
    stopTrial();
    expect(scene.children).toEqual([]);
    await startTrial({ ...KNIGHT, asset: { assetId: 6, version: 1 } });
    stores[1].finish();
    await settle();
    for (let frame = 0; frame < 3; frame += 1) expect(findDrawnSpot({ stand }).distanceTo(findPlace())).toBeLessThan(0.001);
    expect(scene.children.flatMap(({ children }) => children)).toEqual([figures[1].root]);
  });

  it.each([260, 150])("усю фігуру видно поза смугою примірки навіть у випаді, коли над смугою лишилось %i px", async (free) => {
    const { context, stand } = openStand();
    const room = document.createElement("div");
    const strip = document.createElement("div");
    strip.setAttribute("data-hud", "");
    room.append(context.overlay, strip);
    strip.getBoundingClientRect = () => new DOMRect(0, free, 760, 600 - free);
    await startTrial(KNIGHT);
    expect(context.navigator.lookAt).not.toHaveBeenCalled();
    stores[0].finish();
    await settle();
    const { rig } = context.stage;
    rig.look({}, true);
    rig.update(0);
    const spot = findDrawnSpot({ stand });
    const yaw = figures[0].root.children[0].rotation.y;
    const strikeStep = spot.clone().add(new Vector3(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(1.2));
    const rows = [spot, spot.clone().setY(MODEL_SIZE.y), strikeStep].map((point) => point.project(rig.camera)).map(({ y }) => ((1 - y) / 2) * 600);
    expect(Math.min(...rows)).toBeGreaterThan(0);
    expect(Math.max(...rows)).toBeLessThan(free);
  });

  it("зміна графіки відкриває світ заново, а фігура лишається на місці", async () => {
    const first = openStand();
    await startTrial(KNIGHT);
    stores[0].finish();
    await settle();
    const before = findDrawnSpot(first);
    first.stand.dispose();
    const second = openStand(new Vector3(30, 0.9, 30));
    stores[1].finish();
    await settle();
    expect(findDrawnSpot(second).distanceTo(before)).toBe(0);
  });

  it("сонце й лампа міняють лише намальоване, «Закрити» повертає світ і звільняє модель", async () => {
    const { scene, show } = openStand();
    await startTrial(KNIGHT);
    stores[0].finish();
    await settle();
    useModelTrial.setState(({ trial }) => ({ trial: { ...trial!, light: "sun" } }));
    expect(show.mock.lastCall?.[0].settings).toMatchObject({ hour: 12, isUnderground: false });
    useModelTrial.setState(({ trial }) => ({ trial: { ...trial!, light: "lamp" } }));
    expect(show.mock.lastCall?.[0]).toMatchObject({ settings: { hour: 0 }, nodes: [{ kind: "light" }] });
    stopTrial();
    expect(show).toHaveBeenLastCalledWith(WORLD, SNAPSHOT.runtime);
    expect(figures[0].dispose).toHaveBeenCalledOnce();
    expect(stores[0].dispose).toHaveBeenCalledOnce();
    expect(scene.children).toEqual([]);
  });

  it("меч дістають лише моделі з кистями; удар грає на кожен дотик", async () => {
    const { stand } = openStand();
    await startTrial({ ...KNIGHT, hasHands: false });
    stores[0].finish();
    await settle();
    expect(figures[0].gear).toBeNull();
    await startTrial({ ...KNIGHT, asset: { assetId: 6, version: 1 } });
    stores[1].finish();
    await settle();
    expect(figures[1].gear).toEqual({ main: "sword", off: null });
    useModelTrial.setState(({ trial }) => ({ trial: { ...trial!, isArmed: true, strikes: 1 } }));
    expect(figures[1].setAlert).toHaveBeenLastCalledWith(true);
    expect(figures[1].play.mock.calls).toEqual([["slash"]]);
    expect([stand.update!(0.1), stand.update!(5), stand.update!(0.1)]).toEqual([true, true, false]);
  });

  it("закрита до кінця завантаження фігура не зʼявляється, збій каже правду", async () => {
    const { scene } = openStand();
    await startTrial(KNIGHT);
    stopTrial();
    stores[0].finish();
    await settle();
    expect([scene.children.length, figures.length]).toEqual([0, 0]);
    await startTrial(KNIGHT);
    stores[1].fail();
    await settle();
    expect(useModelTrial.getState().status).toBe("failed");
  });

  it("зниклий файл не сплутано з поганим звʼязком", async () => {
    openStand();
    render(<ModelTrialCard session={{ takeTool: vi.fn() } as unknown as WorldSession} quality="high" onQuality={vi.fn()} />);
    await act(() => startTrial(KNIGHT));
    stores[0].lose();
    await settle();
    expect(screen.getAllByText(/Файла цієї моделі вже немає/)).not.toHaveLength(0);
    expect(screen.queryByText(/звʼязок/)).toBeNull();
  });

  it("вихід із 3D прибирає все", async () => {
    const { stand, scene } = openStand();
    await startTrial(KNIGHT);
    stores[0].finish();
    await settle();
    stand.dispose();
    expect(figures[0].dispose).toHaveBeenCalledOnce();
    expect(stores[0].dispose).toHaveBeenCalledOnce();
    expect(scene.children).toEqual([]);
    await startTrial({ ...KNIGHT, asset: { assetId: 9, version: 1 } });
    expect(stores).toHaveLength(1);
  });

  type Field = Parameters<typeof findStanding>[0];
  const BODY = { radius: 400, height: 1800 };
  const field = (space: object = {}, look: Partial<Outlook> = {}) => ({ ...OPEN_FIELD, space: { ...OPEN_FIELD.space, ...space }, rig: aimRig(look) }) as unknown as Field;
  /// Чи проходить пряма від камери до фігури повз коло навколо сусіда.
  const passes = ({ place: [x, , z], yaw }: ReturnType<typeof findStanding>, spot: Vector3, radius: number) =>
    Array.from({ length: 50 }, (_, step) => step / 10).every((far) => Math.hypot(x / 1000 + Math.sin(yaw) * far - spot.x, z / 1000 + Math.cos(yaw) * far - spot.z) > radius);

  it("у тісноті місце шукають далі, а без вільного — стають де дивляться", () => {
    const { place: [x, y] } = findStanding(field({ findSurfaceNear: () => ({ y: 300 }), isBodyClear: ([at]: readonly number[]) => at > 2000 }), [], BODY);
    expect(x).toBeGreaterThan(2000);
    expect(y).toBe(300);
    expect(findStanding(field({ findSurfaceNear: () => ({ y: 300 }), isBodyClear: () => false }, { target: new Vector3(0.01, 0.9, 0.02) }), [], BODY).place).toEqual([10, 300, 20]);
  });

  it("велика істота поруч: фігура не стоїть у її тілі й не ховається за нею", () => {
    const ogre = { spot: new Vector3(0, 0, 1.6), radius: 1.5, height: 5 };
    const standing = findStanding(field(), [ogre], BODY);
    expect(Math.hypot(standing.place[0] / 1000, standing.place[2] / 1000 - 1.6)).toBeGreaterThanOrEqual(1.5 + 0.4);
    expect(passes(standing, ogre.spot, ogre.radius)).toBe(true);
  });

  it("герой просто перед фігурою: його імʼя її не закриває, а в тісноті вона все одно стає поруч", () => {
    const hero = { spot: new Vector3(0, 0, 1.6), radius: 0.4, height: 1.8 };
    expect(passes(findStanding(field(), [hero], BODY), hero.spot, 0.9)).toBe(true);
    const isBodyClear = ([x, , z]: readonly number[]) => Math.hypot(x, z) < 100;
    const crowd = Array.from({ length: 8 }, (_, turn) => ({ ...hero, spot: new Vector3(Math.sin(turn * Math.PI / 4) * 1.6, 0, Math.cos(turn * Math.PI / 4) * 1.6) }));
    expect(findStanding(field({ isBodyClear }), crowd, BODY)).toEqual({ place: [0, 0, 0], yaw: 0 });
  });

  it("стіна перед камерою: камера обходить її, а не показує стіну", () => {
    const WALL_Z = 3000;
    const findRayHit = ([, , from]: number[], [, , to]: number[]) => (from > WALL_Z && to < WALL_Z ? { share: (from - WALL_Z) / (from - to) } : null);
    const isBodyClear = ([x, , z]: readonly number[]) => Math.hypot(x, z) < 1600;
    const { place, yaw } = findStanding(field({ findRayHit, isBodyClear }), [], BODY);
    expect(yaw).not.toBe(0);
    expect(place[2] + Math.cos(yaw) * 7000 * Math.cos(0.82)).toBeLessThan(WALL_Z);
  });

  it("світло примірки не чіпає самого документа", () => {
    const before = JSON.stringify(WORLD);
    relight(WORLD, "lamp", [0, 0, 0], 0);
    relight(WORLD, "sun", [0, 0, 0], 0);
    expect(JSON.stringify(WORLD)).toBe(before);
  });
});

describe("картка примірки", () => {
  const takeTool = vi.fn();
  const session = { takeTool } as unknown as WorldSession;
  /// Світло, меч і графіка сховані за дотиком: смуга не закриває фігури.
  const openSettings = () => fireEvent.click(screen.getByRole("button", { name: /Лицар/ }));
  beforeEach(() => { takeTool.mockClear(); saveWorldQuality("high"); });

  it("каже полиці, що кімната відкрита; без моделі нічого не показує", () => {
    const card = render(<ModelTrialCard session={session} playerRoomId={5} quality="high" onQuality={vi.fn()} />);
    expect(useModelTrial.getState()).toMatchObject({ isRoomOpen: true, playerRoomId: 5 });
    expect(card.container.textContent).toBe("");
    expect(takeTool).not.toHaveBeenCalled();
    card.unmount();
    expect(useModelTrial.getState()).toMatchObject({ isRoomOpen: false, playerRoomId: null });
  });

  it("поки модель у світі, дотик не веде героя, а камера слухається", async () => {
    render(<ModelTrialCard session={session} quality="high" onQuality={vi.fn()} />);
    await act(() => startTrial(KNIGHT));
    const tool = takeTool.mock.lastCall![0] as PointerTool;
    const press = (code: string) => tool.press(code, new KeyboardEvent("keydown"));
    expect([tool.tap({} as never), press("Enter"), press("ArrowUp"), press("KeyW")]).toEqual([true, true, true, false]);
    act(stopTrial);
    expect(takeTool).toHaveBeenLastCalledWith(null);
  });

  it("збалансована графіка діє лише під час примірки й не стає вибором людини", async () => {
    const onQuality = vi.fn();
    render(<ModelTrialCard session={session} quality="high" onQuality={onQuality} />);
    await act(() => startTrial(KNIGHT));
    expect(screen.queryByLabelText("Збалансована графіка")).toBeNull();
    openSettings();
    fireEvent.click(screen.getByLabelText("Збалансована графіка"));
    expect(onQuality).toHaveBeenLastCalledWith("light");
    fireEvent.click(screen.getByRole("button", { name: "Закрити примірку" }));
    expect(onQuality).toHaveBeenLastCalledWith("high");
  });

  it("меч і удар пропонує лише тим, хто вміє; вибір цілі закриває примірку", async () => {
    render(<ModelTrialCard session={session} quality="high" onQuality={vi.fn()} />);
    await act(() => startTrial({ ...KNIGHT, isLiving: false, hasHands: false }));
    openSettings();
    expect([screen.queryByLabelText("Меч у руці"), screen.queryByRole("button", { name: "Удар" })]).toEqual([null, null]);
    await act(() => startTrial(KNIGHT));
    expect(screen.getByLabelText("Меч у руці")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Удар" }).disabled).toBe(true);
    act(() => useMapTargetingStore.setState({ targeting: { picks: [] } as never }));
    expect(useModelTrial.getState().trial).toBeNull();
    act(() => useMapTargetingStore.setState({ targeting: null }));
  });
});

it("примірка закриває майстерню над майстернею й не лишає зайвих записів в історії", async () => {
  const waitForHistory = () => act(() => new Promise((resolve) => setTimeout(resolve, 80)));
  const go = History.prototype.go;
  const slow = vi.spyOn(window.history, "go").mockImplementation((delta?: number) => void setTimeout(() => go.call(window.history, delta), 0));
  window.history.pushState({ room: true }, "");
  const Workshop = () => <p>Майстер</p>;
  const loadWorkshop = async () => Workshop;
  const Room = () => {
    const [isLower, setLower] = useState(true);
    const [isUpper, setUpper] = useState(false);
    const shell = { portraitUrl: null, loadWorkshop, workshop: {} };
    return <><button onClick={() => setUpper(true)}>Вище</button><WorkshopDialog title="Нижня" {...shell} isOpen={isLower} onOpenChange={setLower} /><WorkshopDialog title="Верхня" {...shell} isOpen={isUpper} onOpenChange={setUpper} /></>;
  };
  render(<Room />);
  await waitForHistory();
  fireEvent.click(screen.getByText("Вище"));
  await waitForHistory();
  expect(screen.getAllByText("Майстер")).toHaveLength(2);
  let started: Promise<void> | undefined;
  act(() => void (started = startTrial(KNIGHT)));
  for (let step = 0; step < 5; step += 1) await waitForHistory();
  await started;
  expect(screen.queryAllByText("Майстер")).toHaveLength(0);
  expect((window.history.state as { room?: true } | null)?.room).toBe(true);
  expect(useModelTrial.getState().trial?.name).toBe("Лицар");
  slow.mockRestore();
});
