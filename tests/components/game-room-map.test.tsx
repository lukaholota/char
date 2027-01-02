// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { TokenPosition } from "@/rules/game-map";
import { SPOTLIGHT_MARK as SPOTLIGHT } from "@/rules/token-conditions";
import type { MapCreatureView } from "@/rules/game-map-creatures";
import type { SceneObjectView } from "@/rules/game-objects";
import type { GameSessionMemberView, GameSessionView } from "@/server/db/game-sessions";
import { setMapCreatureBorderColorAction } from "@/lib/actions/game-creature-border-color";

vi.mock("@/components/games/terrain-textures", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/components/games/terrain-textures")>()), loadTiles: () => new Promise(() => {}) }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), info: vi.fn() }) }));
import { toast } from "sonner";

const asWall = (points: TokenPosition[]) => ({ id: 900, kind: "wall" as const, isOpen: false, lock: "none" as const, isCurtained: false, points });
const openMenu = (trigger: HTMLElement) => {
  fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "touch" });
  fireEvent.click(trigger, { detail: 1 });
};

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
const mocks = vi.hoisted(() => ({ replace: vi.fn(), moveGameTokenAction: vi.fn(), moveMapCreatureAction: vi.fn(), removeMapCreaturesAction: vi.fn(), setMapCreatureSizeAction: vi.fn(), setCreatureNameModeAction: vi.fn(), changeMapCreatureHitPointsAction: vi.fn(), changeMapCreatureConditionsAction: vi.fn(), changeHeroConditionsAction: vi.fn(), transformHeroTokenAction: vi.fn(), transformMapCreatureAction: vi.fn(), refresh: vi.fn(), changeSceneFogAction: vi.fn(), changeSceneGridAction: vi.fn(), saveSceneAreaAction: vi.fn(), removeSceneAreasAction: vi.fn(), saveSceneDrawingsAction: vi.fn(), removeSceneDrawingsAction: vi.fn(), changeSceneDrawingsAction: vi.fn(), listAreaSpellsAction: vi.fn(), addSceneObjectAction: vi.fn(), changeSceneObjectAction: vi.fn(), removeSceneObjectsAction: vi.fn(), editSceneWallsAction: vi.fn(), editSceneTerrainAction: vi.fn(), changeSceneOpeningAction: vi.fn(), setSceneLightingAction: vi.fn(), saveSceneLightAction: vi.fn(), removeSceneLightsAction: vi.fn(), setHeroTokenLightAction: vi.fn(), setMapCreatureLightAction: vi.fn(), setHeroTokenElevationAction: vi.fn(async () => ({ ok: true, value: null })), setMapCreatureElevationAction: vi.fn(async () => ({ ok: true, value: null })), setHeroDarkvisionAction: vi.fn(), setDarkvisionLookAction: vi.fn(), moveMapTokensAction: vi.fn(), setSceneAmbienceAction: vi.fn(), duplicateMapCreatureAction: vi.fn(), setMapCreatureControllerAction: vi.fn(), setMapGroupAction: vi.fn(async () => ({ ok: true, value: null })), changeSceneObjectsAction: vi.fn(async () => ({ ok: true, value: null })), measureTrackDuration: vi.fn(async () => 42) }));
vi.mock("@/lib/actions/game-token-images", () => ({ listTokenImagesAction: async () => ({ ok: true, value: ["token-images/1/chest"] }) }));
vi.mock("@/lib/actions/game-image-library", () => ({ listImageLibraryAction: async () => ({ ok: true, value: { folders: [], images: [{ imageKey: "token-images/1/chest", folderId: null }] } }), createImageFolderAction: vi.fn(), moveLibraryImageAction: vi.fn(), uploadImageToLibraryAction: vi.fn() }));
vi.mock("@/lib/actions/game-creature-border-color", () => ({ setMapCreatureBorderColorAction: vi.fn(async () => ({ ok: true, value: null })) }));
vi.mock("@/lib/actions/game-user-sounds", () => ({ listOwnSoundsAction: async () => ({ ok: true, value: [{ key: "own:0b6f3c1e-8a2d-4c4e-9f00-1234567890ab", name: "Сміх корчмаря" }] }), uploadOwnSoundAction: vi.fn(), deleteOwnSoundAction: vi.fn() }));
vi.mock("@/lib/actions/game-sessions", () => ({
  moveGameTokenAction: mocks.moveGameTokenAction,
  moveMapCreatureAction: mocks.moveMapCreatureAction,
  moveMapTokensAction: mocks.moveMapTokensAction,
  removeMapCreaturesAction: mocks.removeMapCreaturesAction,
  duplicateMapCreatureAction: mocks.duplicateMapCreatureAction,
  setMapCreatureControllerAction: mocks.setMapCreatureControllerAction,
  setMapCreatureSizeAction: mocks.setMapCreatureSizeAction,
  setCreatureNameModeAction: mocks.setCreatureNameModeAction,
  changeMapCreatureHitPointsAction: mocks.changeMapCreatureHitPointsAction,
  changeMapCreatureConditionsAction: mocks.changeMapCreatureConditionsAction,
  changeHeroConditionsAction: mocks.changeHeroConditionsAction,
  transformHeroTokenAction: mocks.transformHeroTokenAction,
  transformMapCreatureAction: mocks.transformMapCreatureAction,
  addMapCreaturesAction: vi.fn(),
  listObjectLibraryAction: async () => ({ ok: true, value: [{ slug: "barrel", category: "storage", widthCells: 1 }, { slug: "table-long", category: "tables", widthCells: 3 }] }),
}));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useNoAiHref: () => (href: string) => href, useModeRouter: () => ({ refresh: mocks.refresh, replace: mocks.replace }), useNoAiMode: () => ({ enabled: false }) }));
vi.mock("@/hooks/useCreatureStatblock", () => ({ useCreatureStatblock: () => ({ creature: null, loreGroup: null }) }));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));
vi.mock("@/lib/components/game/scene-sounds", async (importOriginal) => ({ ...(await importOriginal<object>()), measureTrackDuration: mocks.measureTrackDuration }));
vi.mock("@/lib/actions/game-scene-tools", () => ({
  changeSceneFogAction: mocks.changeSceneFogAction,
  changeSceneGridAction: mocks.changeSceneGridAction,
  saveSceneAreaAction: mocks.saveSceneAreaAction,
  removeSceneAreasAction: mocks.removeSceneAreasAction,
  saveSceneDrawingsAction: mocks.saveSceneDrawingsAction,
  removeSceneDrawingsAction: mocks.removeSceneDrawingsAction,
  changeSceneDrawingsAction: mocks.changeSceneDrawingsAction,
  addSceneObjectAction: mocks.addSceneObjectAction,
  changeSceneObjectAction: mocks.changeSceneObjectAction,
  removeSceneObjectsAction: mocks.removeSceneObjectsAction,
  editSceneWallsAction: mocks.editSceneWallsAction,
  editSceneTerrainAction: mocks.editSceneTerrainAction,
  changeSceneOpeningAction: mocks.changeSceneOpeningAction,
  setSceneLightingAction: mocks.setSceneLightingAction,
  saveSceneLightAction: mocks.saveSceneLightAction,
  removeSceneLightsAction: mocks.removeSceneLightsAction,
  setHeroTokenElevationAction: mocks.setHeroTokenElevationAction,
  setMapCreatureElevationAction: mocks.setMapCreatureElevationAction,
  setHeroTokenLightAction: mocks.setHeroTokenLightAction,
  setMapCreatureLightAction: mocks.setMapCreatureLightAction,
  setHeroDarkvisionAction: mocks.setHeroDarkvisionAction,
  setDarkvisionLookAction: mocks.setDarkvisionLookAction,
  setMapGroupAction: mocks.setMapGroupAction,
  changeSceneObjectsAction: mocks.changeSceneObjectsAction,
}));
vi.mock("@/lib/actions/game-scene-atmosphere", () => ({ setSceneAtmosphereAction: vi.fn(), setSceneAmbienceAction: mocks.setSceneAmbienceAction, changeSceneFloorsAction: vi.fn(), addFloorPlanAction: vi.fn() }));
vi.mock("@/lib/actions/game-area-spells", () => ({ listAreaSpellsAction: mocks.listAreaSpellsAction }));

import { CombatTurnProvider } from "@/components/games/combat-turn";
import { HeroTokenSlotContext, MapHintSlotContext, resetRoomTabs, showRoomTab, ToolPanelSlotContext, useRoomTabStore } from "@/components/games/room-tabs";
import { ConfirmDialogHost } from "@/components/ui/confirm-dialog";
import { GameRoomMap, SceneSwitch } from "@/components/games/GameRoomMap";
import { useAreaCastStore } from "@/lib/components/game/area-cast";
import { openRoomRoll } from "@/lib/components/game/open-room-roll";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import { resetOptimisticValues } from "@/components/games/optimistic-values";
import { resetMapHistory } from "@/components/games/map-history";
import { resetLiveSession, showMapPing, useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { DEFAULT_ATMOSPHERE } from "@/rules/game-atmosphere";
import { DEFAULT_LIGHT_LOOK } from "@/rules/game-lighting";

class WideCartImage {
  naturalWidth = 1280;
  naturalHeight = 600;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_url: string) {
    queueMicrotask(() => this.onload?.());
  }
}

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.clearAllMocks();
  useGameSessionStore.setState({ ruler: { isSnapped: false, isShared: false, isKept: true } });
  vi.stubGlobal("Image", WideCartImage);
  mocks.moveGameTokenAction.mockResolvedValue({ ok: true, value: null });
  mocks.moveMapCreatureAction.mockResolvedValue({ ok: true, value: null });
  mocks.moveMapTokensAction.mockResolvedValue({ ok: true, value: null });
  mocks.removeMapCreaturesAction.mockResolvedValue({ ok: true, value: null });
  mocks.setMapCreatureSizeAction.mockResolvedValue({ ok: true, value: null });
  mocks.setCreatureNameModeAction.mockResolvedValue({ ok: true, value: null });
  mocks.changeMapCreatureHitPointsAction.mockResolvedValue({ ok: true, value: null });
  mocks.changeMapCreatureConditionsAction.mockResolvedValue({ ok: true, value: null });
  mocks.changeHeroConditionsAction.mockResolvedValue({ ok: true, value: null });
  mocks.transformHeroTokenAction.mockResolvedValue({ ok: true, value: null });
  mocks.transformMapCreatureAction.mockResolvedValue({ ok: true, value: null });
  mocks.changeSceneFogAction.mockResolvedValue({ ok: true, value: null });
  mocks.changeSceneGridAction.mockResolvedValue({ ok: true, value: null });
  mocks.saveSceneAreaAction.mockResolvedValue({ ok: true, value: { id: 40 } });
  mocks.removeSceneAreasAction.mockResolvedValue({ ok: true, value: null });
  mocks.saveSceneDrawingsAction.mockResolvedValue({ ok: true, value: { ids: [501] } });
  mocks.removeSceneDrawingsAction.mockResolvedValue({ ok: true, value: null });
  mocks.changeSceneDrawingsAction.mockResolvedValue({ ok: true, value: null });
  mocks.addSceneObjectAction.mockResolvedValue({ ok: true, value: { id: 301 } });
  mocks.changeSceneObjectAction.mockResolvedValue({ ok: true, value: null });
  mocks.removeSceneObjectsAction.mockResolvedValue({ ok: true, value: null });
  mocks.editSceneWallsAction.mockResolvedValue({ ok: true, value: { ids: [601] } });
  mocks.editSceneTerrainAction.mockResolvedValue({ ok: true, value: { revision: 1 } });
  mocks.changeSceneOpeningAction.mockResolvedValue({ ok: true, value: null });
  mocks.setSceneLightingAction.mockResolvedValue({ ok: true, value: null });
  mocks.saveSceneLightAction.mockResolvedValue({ ok: true, value: { id: 701 } });
  mocks.setDarkvisionLookAction.mockResolvedValue({ ok: true, value: null });
  mocks.listAreaSpellsAction.mockResolvedValue({ ok: true, value: { ruleset: "RULES_2014", spells: [{ name: "Вогняна куля", shape: "circle", sizeFeet: 20, isKnown: true }, { name: "Пекучі долоні", shape: "cone", sizeFeet: 15, isKnown: false }] } });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetOptimisticValues();
  resetMapHistory();
  useMapTargetingStore.setState({ targeting: null });
});

const member = (userId: number, role: "GM" | "PLAYER", persName: string | null, token: GameSessionMemberView["token"] = null): GameSessionMemberView => ({
  heroId: userId, heroSlot: 0, isCutout: false,
  userId, name: `Гравець ${userId}`, role, persId: persName ? userId * 10 : null, persName, avatarUrl: null, isOnline: true, token, tokenTransform: { rotation: 0, scale: 100 }, conditions: { conditions: [], exhaustionLevel: 0 }, lifeState: { kind: "up" }, light: { brightFeet: 0, dimFeet: 0 }, darkvisionFeet: 0, floor: null, elevationFeet: 0, beastForm: null, heroState: null, lasting: null,
});

function buildView(overrides: Partial<GameSessionView> = {}): GameSessionView {
  return {
    id: 7, name: "Печера", isArchived: false, myUserId: 2, myRole: "PLAYER", myPersId: 20, myPersIds: [20], inviteToken: null, mapImageUrl: "https://media.test/games/7/map/a.webp",
    members: [member(1, "GM", null), member(2, "PLAYER", "Арвен"), member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 })],
    creatures: [],
    creatureNameMode: "short",
    combat: null,
    grid: null,
    fog: null,
    areas: [],
    drawings: [],
    objects: [], mapGroups: [],
    walls: [],
    lighting: "off", darkvisionLook: "grey", houseRules: { attunementLimit: null, magicSystem: null, damageTypes: [], isDamageConfirmedByGm: true, isAttackTrayShown: true, isDamageAutoRolled: true, isMoveGridOutsideCombat: false, isRollInstant: true, isTrayClosedAfterRoll: false, isCriticalTotalDoubled: false }, lights: [], atmosphere: DEFAULT_ATMOSPHERE, ambience: [], floors: [], shownFloor: null,
    viewedSceneId: 1,
    activeSceneId: null,
    scenes: [],
    ...overrides,
  };
}

const goblin = (id: number, badge: number, token: MapCreatureView["token"] = null): MapCreatureView => ({
  id, creatureKey: "goblin", ruleset: "RULES_2014", label: `Гоблін ${badge}`, statblockName: null, customName: null, badge, borderColor: null, imageUrl: null, isRoundImage: false, tokenSize: "medium", token, tokenTransform: { rotation: 0, scale: 100 }, hitPoints: null, isDown: false, conditions: { conditions: [], exhaustionLevel: 0 }, light: { brightFeet: 0, dimFeet: 0 }, elevationFeet: 0, controllerHeroId: null,
});
const gmView = (overrides: Partial<GameSessionView> = {}) => buildView({ myUserId: 1, myRole: "GM", myPersId: null, myPersIds: [], ...overrides });

function drag(token: HTMLElement, from: { clientX: number; clientY: number }, to: { clientX: number; clientY: number }) {
  fireEvent.pointerDown(token, { button: 0, ...from, pointerId: 1 });
  fireEvent.pointerMove(token, { ...to, pointerId: 1 });
  fireEvent.pointerUp(token, { ...to, pointerId: 1 });
}

function tap(token: HTMLElement) {
  fireEvent.pointerDown(token, { button: 0, clientX: 200, clientY: 100, pointerId: 1 });
  fireEvent.pointerUp(token, { clientX: 200, clientY: 100, pointerId: 1 });
}

/// Свій токен на мапі перший дотик лише вибирає, картку відкриває другий.
function tapTwice(token: HTMLElement) {
  tap(token);
  tap(token);
}

const onMap = (px: number) => `${px}px`;

const openPlaceTool = () => fireEvent.click(screen.getByRole("button", { name: /^Розмістити/ }));

function placeMap() {
  const map = screen.getByRole("img", { name: "Мапа сцени" }).parentElement!;
  map.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 200, right: 400, bottom: 200, x: 0, y: 0, toJSON: () => null });
  map.parentElement!.getBoundingClientRect = map.getBoundingClientRect;
  return map;
}

function openViewTool() {
  fireEvent.click(screen.getByRole("button", { name: "Вигляд" }));
}

describe("мапа кімнати", () => {
  it("гравець тягне свій токен на мапу, а чужий токен не рухається", async () => {
    render(<GameRoomMap view={buildView()} />);
    const map = placeMap();
    expect(within(map).queryByRole("button")).toBeNull();

    const myToken = screen.getByRole("button", { name: /Токен «Арвен»/ });
    fireEvent.pointerDown(myToken, { button: 0, clientX: 10, clientY: 300, pointerId: 1 });
    fireEvent.pointerMove(myToken, { clientX: 100, clientY: 150, pointerId: 1 });
    fireEvent.pointerUp(myToken, { clientX: 100, clientY: 150, pointerId: 1 });

    expect(mocks.moveGameTokenAction).toHaveBeenCalledWith(7, 1, 2, { x: 0.25, y: 0.75 }, null);
    expect(within(map).getByRole("button", { name: /Токен «Арвен»/ })).toBeTruthy();
  });

  it("герой у звіриній формі стоїть на мапі звіром, а імʼя каже, хто це", () => {
    const bear = { ...member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 }), beastForm: { name: "Бурий ведмідь", imageUrl: "/images/creatures/2014/brown-bear.webp" } };
    render(<GameRoomMap view={gmView({ members: [member(1, "GM", null), member(2, "PLAYER", "Арвен"), bear] })} />);
    const token = within(placeMap()).getByRole("button", { name: /Токен «Торин» у формі «Бурий ведмідь»/ });

    expect(token.parentElement!.parentElement!.querySelector("img")?.getAttribute("src")).toBe("/images/creatures/2014/brown-bear.webp");
  });

  it("дотик без руху нічого не надсилає, а витягнутий за межі токен повертається в ряд", () => {
    render(<GameRoomMap view={buildView({ myUserId: 3, myPersId: 30, myPersIds: [30] })} />);
    const map = placeMap();
    const token = within(map).getByRole("button", { name: /Токен «Торин»/ });
    fireEvent.pointerDown(token, { button: 0, clientX: 200, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(token, { clientX: 201, clientY: 100, pointerId: 1 });
    expect(mocks.moveGameTokenAction).not.toHaveBeenCalled();

    fireEvent.pointerDown(token, { button: 0, clientX: 200, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(token, { clientX: 200, clientY: 260, pointerId: 1 });
    fireEvent.pointerUp(token, { clientX: 200, clientY: 260, pointerId: 1 });
    expect(mocks.moveGameTokenAction).toHaveBeenCalledWith(7, 1, 3, null, undefined);
    expect(within(map).queryByRole("button")).toBeNull();
  });

  it("під час перетягування підказує, що токен зійде з мапи, а на весь екран мапа відкривається з тими самими токенами", () => {
    render(<GameRoomMap view={buildView({ myUserId: 3, myPersId: 30, myPersIds: [30] })} />);
    const token = within(placeMap()).getByRole("button", { name: /Токен «Торин»/ });
    fireEvent.pointerDown(token, { button: 0, clientX: 200, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(token, { clientX: 200, clientY: 150, pointerId: 1 });
    expect(screen.queryByText("Прибрати з мапи")).toBeNull();
    fireEvent.pointerMove(token, { clientX: 200, clientY: 260, pointerId: 1 });
    expect(screen.getByText("Прибрати з мапи")).toBeTruthy();
    fireEvent.pointerCancel(token, { pointerId: 1 });

    fireEvent.click(screen.getByRole("button", { name: "Мапа на весь екран" }));
    const dialog = screen.getByRole("dialog", { name: "Печера" });
    expect(within(dialog).getByRole("img", { name: "Мапа сцени" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: /Токен «Торин»/ })).toBeTruthy();
  });

  it("якщо новий стан кімнати перемонтував токен посеред руху, відпускання поза ним усе одно кладе істоту, а копія не зависає", () => {
    const { rerender } = render(<GameRoomMap view={gmView({ creatures: [goblin(5, 1, { x: 0.25, y: 0.25 })] })} />);
    const token = within(placeMap()).getByRole("button", { name: /Токен «Гоблін 1»/ });
    fireEvent.pointerDown(token, { button: 0, clientX: 100, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(token, { clientX: 150, clientY: 80, pointerId: 1 });

    rerender(<GameRoomMap view={gmView({ creatures: [goblin(5, 1, null)] })} />);
    fireEvent.pointerMove(document.body, { clientX: 200, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(document.body, { clientX: 200, clientY: 100, pointerId: 1 });

    expect(mocks.moveMapCreatureAction).toHaveBeenCalledWith(7, 5, { x: 0.5, y: 0.5 }, null);
    expect(document.querySelector(".fixed.z-\\[10000\\]")).toBeNull();
  });

  it("стан кімнати, прочитаний до збереження ходу, не повертає істоту на старе місце, а пізніший стан — правда", async () => {
    const findLeft = () => within(placeMap()).getByRole("button", { name: /Токен «Гоблін 1»/ }).closest<HTMLElement>("[style*='left']")!.style.left;
    const showServerView = (token: MapCreatureView["token"]) => {
      const view = gmView({ creatures: [goblin(5, 1, token)] });
      act(() => useGameSessionLiveStore.setState({ view }));
      rerender(<GameRoomMap view={view} />);
    };
    const { rerender } = render(<GameRoomMap view={gmView({ creatures: [goblin(5, 1, { x: 0.25, y: 0.25 })] })} />);
    drag(within(placeMap()).getByRole("button", { name: /Токен «Гоблін 1»/ }), { clientX: 100, clientY: 50 }, { clientX: 200, clientY: 100 });
    await act(async () => undefined);

    showServerView({ x: 0.25, y: 0.25 });
    expect(findLeft()).toBe("50%");

    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 3001);
    showServerView({ x: 0.75, y: 0.5 });
    clock.mockRestore();
    expect(findLeft()).toBe("75%");
  });

  it("майстер рухає будь-який токен; без мапи гравець бачить порожній стан, а майстер підказку", () => {
    const { rerender } = render(<GameRoomMap view={buildView({ myUserId: 1, myRole: "GM", myPersId: null, myPersIds: [] })} />);
    expect(screen.getAllByRole("button", { name: /^Токен/ })).toHaveLength(1);
    expect(screen.queryByRole("group", { name: "Ваш герой поза мапою" })).toBeNull();

    rerender(<GameRoomMap view={buildView({ mapImageUrl: null, viewedSceneId: null })} />);
    expect(screen.queryAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Підсвітити «Арвен»"]);
    expect(screen.getByText("Майстер ще не показав мапу")).toBeTruthy();
    rerender(<GameRoomMap view={buildView({ mapImageUrl: null, myUserId: 1, myRole: "GM", myPersId: null, myPersIds: [] })} />);
    expect(screen.getByText(/У цій сцені ще немає мапи/)).toBeTruthy();
    rerender(<GameRoomMap view={buildView({ mapImageUrl: null, viewedSceneId: null, myUserId: 1, myRole: "GM", myPersId: null, myPersIds: [] })} />);
    expect(screen.getByText(/Відкрийте або додайте сцену/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Додати сцену" })).toBeTruthy();
  });

  it("на компʼютері панель інструмента відкривається в бічній колонці, а показ вкладки героя її прибирає", () => {
    const slot = document.createElement("div");
    document.body.append(slot);
    render(
      <ToolPanelSlotContext.Provider value={slot}>
        <GameRoomMap view={gmView()} />
      </ToolPanelSlotContext.Provider>,
    );
    openViewTool();
    expect(within(slot).getByRole("region", { name: "Вигляд" })).toBeTruthy();
    expect(screen.getAllByRole("region", { name: "Вигляд" })).toHaveLength(1);

    act(() => showRoomTab("hero"));
    expect(slot.childElementCount).toBe(0);
    expect(screen.getByRole("button", { name: "Вигляд", pressed: false })).toBeTruthy();
    slot.remove();
  });

  it("на компʼютері вкладка героя закриває вибір цілі, повертає витрачене раз і показує лист", () => {
    const slot = document.createElement("div");
    document.body.append(slot);
    const giveBack = vi.fn();
    render(
      <ToolPanelSlotContext.Provider value={slot}>
        <GameRoomMap view={gmView()} />
      </ToolPanelSlotContext.Provider>,
    );
    act(() => useMapTargetingStore.setState({ targeting: { sessionId: 7, blessing: { title: "Благословення" }, maxPicks: 3, picks: [], spending: { giveBack } } }));
    expect(within(slot).getByRole("region", { name: "Благословення" })).toBeTruthy();

    act(() => showRoomTab("hero"));
    expect(useMapTargetingStore.getState().targeting).toBeNull();
    expect(slot.childElementCount).toBe(0);
    expect(giveBack).toHaveBeenCalledTimes(1);
    slot.remove();
  });

  it("на компʼютері «Вигляд» у бічній колонці не ховає портрети з мапи, а куток біля них тягне їхній розмір", () => {
    const slot = document.createElement("div");
    document.body.append(slot);
    window.matchMedia = ((query: string) => ({ matches: query === "(orientation: landscape)" })) as unknown as typeof window.matchMedia;
    useGameSessionStore.setState({ portraitScale: 100 });
    render(
      <ToolPanelSlotContext.Provider value={slot}>
        <GameRoomMap view={gmView({ id: 12 })} />
      </ToolPanelSlotContext.Provider>,
    );
    openViewTool();
    const party = screen.getByRole("list", { name: "Герої" });
    expect(party.closest(".hidden")).toBeNull();

    const handle = screen.getByRole("slider", { name: "Розмір портретів" });
    fireEvent.pointerDown(handle, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: -24, clientY: -24, pointerId: 1 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(useGameSessionStore.getState().portraitScale).toBe(80);
    expect(within(slot).getByText("80%")).toBeTruthy();
    fireEvent.pointerMove(handle, { clientX: 400, clientY: 400, pointerId: 1 });
    expect(useGameSessionStore.getState().portraitScale).toBe(80);

    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(handle.getAttribute("aria-valuenow")).toBe("70");
    useGameSessionStore.setState({ portraitScale: 100 });
    slot.remove();
  });

  it("майстер бачить, що відкрита сцена ще не показана гравцям", () => {
    render(<GameRoomMap view={buildView({ myUserId: 1, myRole: "GM", myPersId: null, myPersIds: [], viewedSceneId: 2, activeSceneId: 1 })} />);
    expect(screen.getByText("Лише для вас")).toBeTruthy();
  });

  it.each([
    ["партія пішла без «Показати гравцям», а майстер лишився на відкритій сцені", 1, [2, 2], "Гравці не тут"],
    ["один гравець пішов з відкритої сцени", 1, [1, 2], "Тут частина партії"],
    ["уся партія в сцені, яку майстер не відкривав", 2, [2, 2], "Усі гравці тут"],
    ["усі дивляться відкриту сцену", 1, [1, 1], null],
  ])("%s: підпис біля сцени", (_, viewedSceneId, seen, hint) => {
    const { members } = buildView();
    const players = members.slice(1).map((player, index) => ({ ...player, sceneId: seen[index] }));
    render(<GameRoomMap view={buildView({ myUserId: 1, myRole: "GM", myPersId: null, myPersIds: [], viewedSceneId, activeSceneId: 1, members: [members[0], ...players] })} />);
    const hints = ["Гравці не тут", "Тут частина партії", "Усі гравці тут", "Лише для вас"].filter((text) => screen.queryByText(text));
    expect(hints).toEqual(hint ? [hint] : []);
  });

  it("на телефоні широку мапу можна повернути горизонтально, і токен падає туди, куди його тягнуть", () => {
    window.matchMedia = ((query: string) => ({ matches: query === "(orientation: portrait)" })) as unknown as typeof window.matchMedia;
    render(<GameRoomMap view={buildView({ myUserId: 3, myPersId: 30, myPersIds: [30] })} />);
    fireEvent.click(screen.getByRole("button", { name: "Мапа на весь екран" }));
    const dialog = screen.getByRole("dialog", { name: "Печера" });
    const image = within(dialog).getByRole("img", { name: "Мапа сцени" });
    Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 800 }, naturalHeight: { value: 400 } });
    fireEvent.load(image);

    const turnButton = within(dialog).getByRole("button", { name: "Повернути мапу горизонтально" });
    fireEvent.click(turnButton);
    expect(turnButton.getAttribute("aria-pressed")).toBe("true");
    expect(dialog.className).toContain("portrait:rotate-90");

    image.parentElement!.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 400, right: 200, bottom: 400, x: 0, y: 0, toJSON: () => null });
    image.parentElement!.parentElement!.getBoundingClientRect = image.parentElement!.getBoundingClientRect;
    const token = within(image.parentElement!).getByRole("button", { name: /Токен «Торин»/ });
    fireEvent.pointerDown(token, { button: 0, clientX: 100, clientY: 200, pointerId: 1 });
    fireEvent.pointerMove(token, { clientX: 150, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(token, { clientX: 150, clientY: 100, pointerId: 1 });
    expect(mocks.moveGameTokenAction).toHaveBeenCalledWith(7, 1, 3, { x: 0.25, y: 0.25 }, null);

    fireEvent.click(within(dialog).getByRole("button", { name: "Згорнути мапу" }));
    fireEvent.click(screen.getByRole("button", { name: "Мапа на весь екран" }));
    expect(screen.getByRole("dialog", { name: "Печера" }).className).not.toContain("portrait:rotate-90");
  });

  it("поза боєм портрети героїв без майстра лежать на мапі; стрілка виносить їх у ряд над мапою, вимикач у «Вигляді» ховає — вибір памʼятається для кімнати", () => {
    const stored = new Map<string, string>();
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) } });
    const findParty = () => screen.getByRole("list", { name: "Герої" });
    const isInRowAboveMap = () => findParty().closest('[class*="row-start-1"]') !== null;
    const findHiddenWrap = () => findParty().closest(".hidden")?.className;
    const turnScreen = (orientation: "landscape" | "portrait") => (window.matchMedia = ((query: string) => ({ matches: query === `(orientation: ${orientation})` })) as unknown as typeof window.matchMedia);
    turnScreen("landscape");
    const { unmount } = render(<GameRoomMap view={gmView()} />);
    expect(within(findParty()).getAllByRole("listitem").map((item) => item.textContent)).toEqual(["ААрвен", "ТТорин"]);
    expect(isInRowAboveMap()).toBe(false);
    expect(findHiddenWrap()).toBeUndefined();

    openViewTool();
    expect(findHiddenWrap()).not.toContain("[@container(min-width:40rem)]:block");
    fireEvent.click(screen.getByRole("button", { name: "Закрити інструмент" }));

    fireEvent.click(screen.getByRole("button", { name: "Винести портрети в ряд над мапою" }));
    expect(isInRowAboveMap()).toBe(true);
    expect(screen.getByRole("button", { name: "Покласти портрети на мапу" })).toBeTruthy();
    unmount();
    render(<GameRoomMap view={gmView()} />);
    expect(isInRowAboveMap()).toBe(true);

    openViewTool();
    expect(findHiddenWrap()).toContain("[@container(min-width:40rem)]:block");
    fireEvent.click(screen.getByRole("switch", { name: "Портрети героїв поза боєм" }));
    expect(screen.queryByRole("list", { name: "Герої" })).toBeNull();

    cleanup();
    render(<GameRoomMap view={gmView()} />);
    expect(screen.queryByRole("list", { name: "Герої" })).toBeNull();
    cleanup();
    render(<GameRoomMap view={gmView({ id: 8 })} />);
    expect(isInRowAboveMap()).toBe(false);

    cleanup();
    turnScreen("portrait");
    render(<GameRoomMap view={gmView({ id: 9 })} />);
    expect(isInRowAboveMap()).toBe(true);
  });

  it("портрет героя підсвічує той самий знак, що й токен: гравець — лише свого героя, майстер — будь-кого", () => {
    render(<GameRoomMap view={buildView({ id: 11 })} />);
    const party = screen.getByRole("list", { name: "Герої" });
    expect(within(party).queryByRole("button", { name: "Підсвітити «Торин»" })).toBeNull();
    fireEvent.click(within(party).getByRole("button", { name: "Підсвітити «Арвен»" }));
    expect(mocks.changeHeroConditionsAction).toHaveBeenCalledWith(11, 2, { kind: "toggle", condition: SPOTLIGHT, isActive: true });
    expect(within(party).getByRole("button", { name: "Підсвітити «Арвен»" }).getAttribute("aria-pressed")).toBe("true");

    cleanup();
    render(<GameRoomMap view={gmView({ id: 11 })} />);
    const map = placeMap();
    fireEvent.click(within(screen.getByRole("list", { name: "Герої" })).getByRole("button", { name: "Підсвітити «Торин»" }));
    expect(mocks.changeHeroConditionsAction).toHaveBeenCalledWith(11, 3, { kind: "toggle", condition: SPOTLIGHT, isActive: true });
    expect(within(map).getByText("Підсвічено")).toBeTruthy();
  });

  it("повзунок зменшує лише токени на мапі, ховає дрібні імена й памʼятає розмір для кімнати", () => {
    const stored = new Map<string, string>();
    Object.defineProperty(window, "localStorage", { configurable: true, value: { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) } });
    const { unmount } = render(<GameRoomMap view={gmView()} />);
    const map = placeMap();
    const readAvatarSize = (scope: HTMLElement, name: RegExp) => within(scope).getByRole("button", { name }).parentElement!.style.width;
    expect(readAvatarSize(map, /Токен «Торин»/)).toBe(onMap(44));

    openViewTool();
    fireEvent.change(screen.getByRole("slider", { name: "Розмір токенів" }), { target: { value: "0.6" } });
    expect(readAvatarSize(map, /Токен «Торин»/)).toBe(onMap(26));
    expect(within(map).queryByText("Торин")).toBeNull();

    unmount();
    render(<GameRoomMap view={gmView()} />);
    expect(readAvatarSize(placeMap(), /Токен «Торин»/)).toBe(onMap(26));
    cleanup();
    render(<GameRoomMap view={gmView({ id: 8 })} />);
    expect(readAvatarSize(placeMap(), /Токен «Торин»/)).toBe(onMap(44));
  });

  it("майстер ставить істоту з ряду на мапу, відкриває статблок з панелі токена і прибирає її — з картки або витягнувши за мапу", async () => {
    render(<GameRoomMap view={gmView({ creatures: [goblin(51, 1), goblin(52, 2, { x: 0.5, y: 0.5 }), goblin(53, 3, { x: 0.25, y: 0.25 })] })} />);
    const map = placeMap();
    expect(screen.queryByRole("list", { name: "Істоти поза мапою" })).toBeNull();
    openPlaceTool();
    const tray = screen.getByRole("list", { name: "Істоти поза мапою" });
    drag(within(tray).getByRole("button", { name: /«Гоблін 1»/ }), { clientX: 10, clientY: 300 }, { clientX: 100, clientY: 150 });
    expect(mocks.moveMapCreatureAction).toHaveBeenCalledWith(7, 51, { x: 0.25, y: 0.75 }, null);

    const placed = within(map).getByRole("button", { name: /Токен «Гоблін 2»/ });
    fireEvent.pointerDown(placed, { button: 0, clientX: 200, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(placed, { clientX: 201, clientY: 100, pointerId: 1 });
    expect(screen.queryByRole("dialog", { name: "Гоблін 2" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Статблок і стани" }));
    const statblock = screen.getByRole("dialog", { name: "Гоблін 2" });
    expect(within(statblock).getByRole("radiogroup", { name: "Колір обводки" })).toBeTruthy();
    fireEvent.click(within(statblock).getByRole("button", { name: "Прибрати з мапи" }));
    expect(mocks.removeMapCreaturesAction).toHaveBeenCalledWith(7, 52);
    expect(within(map).queryByRole("button", { name: /«Гоблін 2»/ })).toBeNull();

    drag(within(map).getByRole("button", { name: /«Гоблін 3»/ }), { clientX: 100, clientY: 50 }, { clientX: 100, clientY: 260 });
    expect(mocks.removeMapCreaturesAction).toHaveBeenCalledWith(7, 53);
    expect(mocks.moveMapCreatureAction).toHaveBeenCalledTimes(1);
  });

  it("майстер копіює істоту на іншу карту з меню статблока — лише на карти з мапою, крім відкритої", async () => {
    mocks.duplicateMapCreatureAction.mockResolvedValue({ ok: true, value: { id: 99 } });
    const scenes = [{ id: 1, name: "Печера", hasMap: true, isActive: true }, { id: 2, name: "Таверна", hasMap: true, isActive: false }, { id: 3, name: "Без мапи", hasMap: false, isActive: false }];
    render(<GameRoomMap view={gmView({ scenes, creatures: [goblin(52, 2, { x: 0.5, y: 0.5 })] })} />);
    tap(within(placeMap()).getByRole("button", { name: /Токен «Гоблін 2»/ }));
    fireEvent.click(screen.getByRole("button", { name: "Статблок і стани" }));
    const picker = within(screen.getByRole("dialog", { name: "Гоблін 2" })).getByRole("combobox", { name: "Копіювати на іншу карту" });
    expect(within(picker).getAllByRole("option").map((option) => option.textContent)).toEqual(["Оберіть карту…", "Таверна"]);
    fireEvent.change(picker, { target: { value: "2" } });
    expect(mocks.duplicateMapCreatureAction).toHaveBeenCalledWith(7, 52, 1, 2);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("«Гоблін 2» тепер і на карті «Таверна»"));
  });

  it("майстер передає істоту герою вибором «Керує»; гравець тягне свою істоту й міняє їй хіти, а чужу лише відкриває", async () => {
    mocks.setMapCreatureControllerAction.mockResolvedValue({ ok: true, value: null });
    const { unmount } = render(<GameRoomMap view={gmView({ creatures: [goblin(52, 2, { x: 0.5, y: 0.5 })] })} />);
    tap(within(placeMap()).getByRole("button", { name: /Токен «Гоблін 2»/ }));
    fireEvent.click(screen.getByRole("button", { name: "Статблок і стани" }));
    const picker = within(screen.getByRole("dialog", { name: "Гоблін 2" })).getByRole("combobox", { name: "Керує" });
    expect(within(picker).getAllByRole("option").map((option) => option.textContent)).toEqual(["Майстер", "Арвен", "Торин"]);
    fireEvent.change(picker, { target: { value: "2" } });
    expect(mocks.setMapCreatureControllerAction).toHaveBeenCalledWith(7, 52, 2);
    unmount();

    const familiar = { ...goblin(52, 2, { x: 0.5, y: 0.5 }), controllerHeroId: 2, hitPoints: { current: 4, max: 7 } };
    render(<GameRoomMap view={buildView({ creatures: [familiar, goblin(53, 3, { x: 0.25, y: 0.25 })] })} />);
    const map = placeMap();
    drag(within(map).getByRole("button", { name: /Токен «Гоблін 2».*Ваша істота/ }), { clientX: 200, clientY: 100 }, { clientX: 100, clientY: 150 });
    expect(mocks.moveMapCreatureAction).toHaveBeenCalledWith(7, 52, expect.objectContaining({ x: expect.any(Number) }), null);
    drag(within(map).getByRole("button", { name: /Токен «Гоблін 3»/ }), { clientX: 100, clientY: 50 }, { clientX: 150, clientY: 150 });
    expect(mocks.moveMapCreatureAction).toHaveBeenCalledTimes(1);

    tap(within(map).getByRole("button", { name: /Токен «Гоблін 2»/ }));
    const card = screen.getByRole("dialog", { name: "Гоблін 2" });
    expect(within(card).queryByRole("combobox", { name: "Керує" })).toBeNull();
    expect(within(card).queryByRole("button", { name: "Прибрати з мапи" })).toBeNull();
    expect(within(card).getByLabelText("Лікування")).toBeTruthy();
  });

  it("майстер обводить мишею героя й істот рамкою, тягне одну — уся група переїжджає одним запитом; дотик по мапі знімає вибір", () => {
    render(<GameRoomMap view={gmView({ creatures: [goblin(55, 1, { x: 0.25, y: 0.25 }), goblin(56, 2, { x: 0.5, y: 0.5 }), goblin(57, 3, { x: 0.9, y: 0.9 })] })} />);
    const map = placeMap();
    const viewport = map.parentElement!;
    fireEvent.pointerDown(viewport, { button: 0, clientX: 50, clientY: 25, pointerId: 2, pointerType: "mouse" });
    fireEvent.pointerMove(viewport, { clientX: 150, clientY: 70, pointerId: 2, pointerType: "mouse" });
    fireEvent.pointerMove(viewport, { clientX: 250, clientY: 125, pointerId: 2, pointerType: "mouse" });
    fireEvent.pointerUp(viewport, { clientX: 250, clientY: 125, pointerId: 2, pointerType: "mouse" });
    expect(screen.getByRole("region", { name: "Вибрано: 3" })).toBeTruthy();

    drag(within(map).getByRole("button", { name: /«Гоблін 1»/ }), { clientX: 100, clientY: 50 }, { clientX: 140, clientY: 70 });
    expect(mocks.moveMapTokensAction).toHaveBeenCalledWith(7, 1, { heroes: [{ id: 3, at: { x: 0.6, y: 0.6 } }], creatures: [{ id: 55, at: { x: 0.35, y: 0.35 } }, { id: 56, at: { x: 0.6, y: 0.6 } }] });
    expect(mocks.moveMapCreatureAction).not.toHaveBeenCalled();
    expect(mocks.moveGameTokenAction).not.toHaveBeenCalled();

    fireEvent.pointerDown(viewport, { button: 0, clientX: 380, clientY: 20, pointerId: 3, pointerType: "mouse" });
    fireEvent.pointerUp(viewport, { clientX: 380, clientY: 20, pointerId: 3, pointerType: "mouse" });
    expect(screen.queryByRole("region", { name: /Вибрано/ })).toBeNull();
  });

  it("під час перетягування група їде слідом, а панель групи змінює розмір і підсвітку всім одразу й скасовується одним кроком", () => {
    render(<GameRoomMap view={gmView({ creatures: [goblin(55, 1, { x: 0.25, y: 0.25 }), goblin(56, 2, { x: 0.5, y: 0.5 })] })} />);
    const map = placeMap();
    const viewport = map.parentElement!;
    fireEvent.pointerDown(viewport, { button: 0, clientX: 50, clientY: 25, pointerId: 2, pointerType: "mouse" });
    fireEvent.pointerMove(viewport, { clientX: 250, clientY: 125, pointerId: 2, pointerType: "mouse" });
    fireEvent.pointerUp(viewport, { clientX: 250, clientY: 125, pointerId: 2, pointerType: "mouse" });
    const panel = within(screen.getByRole("region", { name: "Вибрано: 3" }));

    const follower = within(map).getByRole("button", { name: /«Гоблін 2»/ });
    fireEvent.pointerDown(within(map).getByRole("button", { name: /«Гоблін 1»/ }), { button: 0, clientX: 100, clientY: 50, pointerId: 1 });
    fireEvent.pointerMove(within(map).getByRole("button", { name: /«Гоблін 1»/ }), { clientX: 140, clientY: 70, pointerId: 1 });
    const followerSlot = follower.closest<HTMLElement>("[style*='left']")!;
    expect(followerSlot.style.left).toContain("var(--group-dx, 0)");
    expect(Number(followerSlot.parentElement!.style.getPropertyValue("--group-dx"))).toBeCloseTo(0.1);
    fireEvent.pointerUp(within(map).getByRole("button", { name: /«Гоблін 1»/ }), { clientX: 140, clientY: 70, pointerId: 1 });
    expect(followerSlot.parentElement!.style.getPropertyValue("--group-dx")).toBe("");

    const groupSize = panel.getByRole("slider", { name: "Розмір" });
    fireEvent.change(groupSize, { target: { value: "300" } });
    expect(mocks.transformMapCreatureAction).not.toHaveBeenCalled();
    fireEvent.pointerUp(groupSize);
    expect(mocks.transformHeroTokenAction).toHaveBeenCalledWith(7, 1, 3, { rotation: 0, scale: 300 });
    expect(mocks.transformMapCreatureAction).toHaveBeenCalledWith(7, 55, { rotation: 0, scale: 300 });
    expect(mocks.transformMapCreatureAction).toHaveBeenCalledWith(7, 56, { rotation: 0, scale: 300 });
    expect(groupSize.getAttribute("aria-valuetext")).toBe("300%");
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(mocks.transformHeroTokenAction).toHaveBeenLastCalledWith(7, 1, 3, { rotation: 0, scale: 100 });
    expect(mocks.transformMapCreatureAction).toHaveBeenCalledTimes(4);
    expect(mocks.transformMapCreatureAction).toHaveBeenLastCalledWith(7, 56, { rotation: 0, scale: 100 });

    fireEvent.click(within(panel.getByRole("group", { name: "Підсвітка" })).getByRole("button", { name: "Полумʼя" }));
    expect(mocks.changeHeroConditionsAction).toHaveBeenCalledWith(7, 3, { kind: "toggle", condition: "spotlit-fire", isActive: true });
    expect(mocks.changeMapCreatureConditionsAction).toHaveBeenCalledWith(7, 55, { kind: "toggle", condition: "spotlit-fire", isActive: true });
    expect(mocks.changeMapCreatureConditionsAction).toHaveBeenCalledWith(7, 56, { kind: "toggle", condition: "spotlit-fire", isActive: true });
    expect(within(panel.getByRole("group", { name: "Підсвітка" })).getByRole("button", { name: "Полумʼя" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("сталу групу істот вибирає один натиск і тягне разом; дотик до вибраної групи бере одного; «Розгрупувати» шле дію й скасовується", async () => {
    render(<GameRoomMap view={gmView({ creatures: [goblin(55, 1, { x: 0.25, y: 0.25 }), goblin(56, 2, { x: 0.5, y: 0.5 }), goblin(57, 3, { x: 0.9, y: 0.9 })], mapGroups: [["creature-55", "creature-56"]] })} />);
    const map = placeMap();
    const firstGoblin = () => within(map).getByRole("button", { name: /«Гоблін 1»/ });

    drag(firstGoblin(), { clientX: 100, clientY: 50 }, { clientX: 140, clientY: 70 });
    expect(screen.getByRole("region", { name: "Група: 2" })).toBeTruthy();
    expect(mocks.moveMapTokensAction).toHaveBeenCalledWith(7, 1, expect.objectContaining({ creatures: [{ id: 55, at: { x: 0.35, y: 0.35 } }, { id: 56, at: { x: 0.6, y: 0.6 } }] }));

    tap(firstGoblin());
    expect(screen.queryByRole("region", { name: /Група|Вибрано/ })).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Гоблін 1" })).toBeNull();

    fireEvent.pointerDown(map.parentElement!, { button: 0, clientX: 380, clientY: 20, pointerId: 3, pointerType: "mouse" });
    fireEvent.pointerUp(map.parentElement!, { clientX: 380, clientY: 20, pointerId: 3, pointerType: "mouse" });
    tap(within(map).getByRole("button", { name: /«Гоблін 2»/ }));
    const panel = within(screen.getByRole("region", { name: "Група: 2" }));
    await act(async () => void fireEvent.click(panel.getByRole("button", { name: "Розгрупувати" })));
    expect(mocks.setMapGroupAction).toHaveBeenLastCalledWith(7, 1, ["creature-55", "creature-56"], false);
    expect(screen.getByRole("region", { name: "Вибрано: 2" })).toBeTruthy();
    await act(async () => void fireEvent.keyDown(window, { key: "z", ctrlKey: true }));
    expect(mocks.setMapGroupAction).toHaveBeenLastCalledWith(7, 1, ["creature-55", "creature-56"], true);
    expect(screen.getByRole("region", { name: "Група: 2" })).toBeTruthy();

    const sent = mocks.setMapGroupAction.mock.calls.length;
    await act(async () => void fireEvent.keyDown(window, { key: "g", code: "KeyG", ctrlKey: true }));
    await act(async () => void fireEvent.keyDown(window, { key: "g", code: "KeyG", repeat: true }));
    expect(mocks.setMapGroupAction).toHaveBeenCalledTimes(sent);
    await act(async () => void fireEvent.keyDown(window, { key: "п", code: "KeyG" }));
    expect(mocks.setMapGroupAction).toHaveBeenLastCalledWith(7, 1, ["creature-55", "creature-56"], false);
    expect(screen.getByRole("region", { name: "Вибрано: 2" })).toBeTruthy();
    await act(async () => void fireEvent.keyDown(window, { key: "g", code: "KeyG" }));
    expect(mocks.setMapGroupAction).toHaveBeenLastCalledWith(7, 1, ["creature-55", "creature-56"], true);
  });

  it("ручки групи на мапі крутять кожен токен на місці й збільшують наживо, а зберігають після відпускання", () => {
    render(<GameRoomMap view={gmView({ creatures: [goblin(55, 1, { x: 0.25, y: 0.25 }), goblin(56, 2, { x: 0.5, y: 0.5 })], mapGroups: [["creature-55", "creature-56"]] })} />);
    const map = placeMap();
    tap(within(map).getByRole("button", { name: /«Гоблін 1»/ }));
    const handles = within(screen.getByRole("group", { name: "Ручки групи" }));

    fireEvent.keyDown(handles.getByRole("button", { name: /^Повернути/ }), { key: "ArrowRight" });
    expect(mocks.transformMapCreatureAction).toHaveBeenCalledWith(7, 55, { rotation: 15, scale: 100 });
    expect(mocks.transformMapCreatureAction).toHaveBeenCalledWith(7, 56, { rotation: 15, scale: 100 });

    const scaleHandle = handles.getByRole("button", { name: /^Розмір/ });
    const findGoblinWidth = () => Number(within(map).getByRole("button", { name: /«Гоблін 1»/ }).closest<HTMLElement>("[style*='width']")!.style.width.match(/[\d.]+/)![0]);
    const startWidth = findGoblinWidth();
    fireEvent.pointerDown(scaleHandle, { button: 0, clientX: 10, clientY: 10, pointerId: 4 });
    fireEvent.pointerMove(scaleHandle, { clientX: 20, clientY: 20, pointerId: 4 });
    fireEvent.pointerMove(scaleHandle, { clientX: 30, clientY: 30, pointerId: 4 });
    expect(mocks.transformMapCreatureAction).toHaveBeenCalledTimes(2);
    expect(findGoblinWidth()).toBeCloseTo(startWidth * 3);
    fireEvent.pointerUp(scaleHandle, { clientX: 30, clientY: 30, pointerId: 4 });
    expect(mocks.transformMapCreatureAction).toHaveBeenLastCalledWith(7, 56, { rotation: 15, scale: 300 });
    expect(mocks.transformMapCreatureAction).toHaveBeenCalledTimes(4);
  });

  it("гравець не рухає істот і не має ряду майстра, але дотиком відкриває статблок без кнопки «прибрати»", () => {
    render(<GameRoomMap view={buildView({ creatures: [goblin(52, 2, { x: 0.5, y: 0.5 })] })} />);
    const map = placeMap();
    expect(screen.queryByRole("button", { name: "Додати істот" })).toBeNull();
    const placed = within(map).getByRole("button", { name: /Токен «Гоблін 2»/ });
    drag(placed, { clientX: 200, clientY: 100 }, { clientX: 100, clientY: 260 });
    expect(mocks.moveMapCreatureAction).not.toHaveBeenCalled();
    expect(mocks.removeMapCreaturesAction).not.toHaveBeenCalled();

    fireEvent.click(placed);
    const statblock = screen.getByRole("dialog", { name: "Гоблін 2" });
    expect(within(statblock).getByText("Завантаження статблоку…")).toBeTruthy();
    expect(within(statblock).queryByRole("button", { name: "Прибрати з мапи" })).toBeNull();
  });

  it("майстер обирає розмір кожної істоти й показ імен істот для всіх, а розмір зі статблоку множиться на повзунок", async () => {
    const dragon = { ...goblin(61, 1, { x: 0.5, y: 0.5 }), label: "Дракон", badge: null, tokenSize: "huge" as const };
    render(<GameRoomMap view={gmView({ id: 9, creatures: [dragon, goblin(62, 2, { x: 0.25, y: 0.25 })] })} />);
    const map = placeMap();
    const readSize = (name: RegExp) => within(map).getByRole("button", { name, hidden: true }).parentElement!.style.width;
    expect([readSize(/«Дракон»/), readSize(/«Гоблін 2»/)]).toEqual([onMap(88), onMap(44)]);

    tapTwice(within(map).getByRole("button", { name: /«Гоблін 2»/ }));
    const statblock = screen.getByRole("dialog", { name: "Гоблін 2" });
    fireEvent.click(within(statblock).getByRole("button", { name: "Крихітний" }));
    expect(mocks.setMapCreatureSizeAction).toHaveBeenCalledWith(9, 62, "tiny");
    expect(readSize(/«Гоблін 2»/)).toBe(onMap(11));

    fireEvent.keyDown(statblock, { key: "Escape" });
    openViewTool();
    fireEvent.click(within(screen.getByRole("group", { name: "Імена істот" })).getByRole("button", { name: "2 рядки" }));
    expect(mocks.setCreatureNameModeAction).toHaveBeenCalledWith(9, "wrap");
    expect(within(map).queryByText("Дракон")).toBeNull();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Підписи істот на мапі" })).getByRole("radio", { name: "Усі" }));
    expect(within(map).getByText("Дракон").className).toContain("line-clamp-2");
    useGameSessionStore.setState({ creatureLabels: "named" });
  });

  it("гравець бачить картку істоти без статблоку, а майстер — справжній статблок і що бачать гравці", () => {
    const shadow = { ...goblin(71, 1, { x: 0.5, y: 0.5 }), label: "Тінь", badge: null };
    render(<GameRoomMap view={buildView({ creatures: [{ ...shadow, creatureKey: null }] })} />);
    fireEvent.click(within(placeMap()).getByRole("button", { name: /«Тінь»/ }));
    const playerDialog = within(screen.getByRole("dialog", { name: "Тінь" }));
    expect(playerDialog.queryByText("Завантаження статблоку…")).toBeNull();
    expect(playerDialog.queryByLabelText("Що бачать гравці")).toBeNull();
    expect(screen.queryByRole("group", { name: "Розмір на мапі" })).toBeNull();
    cleanup();

    render(<GameRoomMap view={gmView({ creatures: [{ ...shadow, statblockName: "Гоблін", customName: "Тінь" }] })} />);
    tapTwice(within(placeMap()).getByRole("button", { name: /«Тінь»/ }));
    const dialog = within(screen.getByRole("dialog", { name: "Тінь" }));
    expect((dialog.getByLabelText("Що бачать гравці") as HTMLInputElement).value).toBe("Тінь");
    expect(dialog.getByText("Гравці бачать «Тінь» і картинку, статблок — ніколи.")).toBeTruthy();
    expect(dialog.getByRole("button", { name: "Повернути справжню назву" })).toBeTruthy();
  });

  it("майстер відкриває статблок істоти з черги бою", () => {
    const shade = goblin(91, 1, { x: 0.5, y: 0.5 });
    const combat = { sceneId: 1, round: 1, currentId: 1, combatants: [{ id: 1, initiative: 14, hero: null, creature: shade }] };
    render(
      <CombatTurnProvider combat={combat}>
        <GameRoomMap view={gmView({ combat, creatures: [shade] })} />
      </CombatTurnProvider>,
    );
    placeMap();
    fireEvent.click(within(screen.getByRole("list", { name: "Черга ходів" })).getByRole("button", { name: "Статблок «Гоблін 1»" }));
    expect(within(screen.getByRole("dialog", { name: "Гоблін 1" })).getByRole("button", { name: "Прибрати з мапи" })).toBeTruthy();
  });

  it("токен героя, чий зараз хід, підсвічено для всіх, а токен того, хто чекає, — ні", () => {
    const combat = { sceneId: 1, round: 1, currentId: 1, combatants: [{ id: 1, initiative: 15, hero: { persId: 30, userId: 3, name: "Торин", avatarUrl: null }, creature: null }] };
    render(
      <CombatTurnProvider combat={combat}>
        <GameRoomMap view={buildView({ combat, members: [member(1, "GM", null), member(2, "PLAYER", "Арвен", { x: 0.2, y: 0.2 }), member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 })] })} />
      </CombatTurnProvider>,
    );
    const map = placeMap();
    expect(within(map).getByText("Т").className).toContain("token-turn-ring");
    expect(within(map).getByText("А").className).not.toContain("token-turn-ring");
  });

  it("обрана аура замінює рамку ходу на токені", () => {
    const combat = { sceneId: 1, round: 1, currentId: 1, combatants: [{ id: 1, initiative: 15, hero: { persId: 30, userId: 3, name: "Торин", avatarUrl: null }, creature: null }] };
    render(
      <CombatTurnProvider combat={combat}>
        <GameRoomMap view={buildView({ combat, members: [member(1, "GM", null), { ...member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 }), conditions: { conditions: ["spotlit-arcane"], exhaustionLevel: 0 } }] })} />
      </CombatTurnProvider>,
    );
    const map = placeMap();
    expect(within(map).getByText("Т").className).not.toContain("token-turn-ring");
    expect(map.querySelector(".token-aura-arcane")).not.toBeNull();
  });

  it("майстер бачить хіти під токеном і б'є істоту в діалозі: шкода одразу видна, на нулі токен повалений", async () => {
    const wounded = { ...goblin(81, 1, { x: 0.5, y: 0.5 }), hitPoints: { current: 7, max: 10 } };
    render(<GameRoomMap view={gmView({ id: 9, creatures: [wounded] })} />);
    const map = placeMap();
    expect(within(map).getByRole("button", { name: /«Гоблін 1», хіти 7 з 10/ })).toBeTruthy();
    tapTwice(within(map).getByRole("button", { name: /«Гоблін 1»/ }));

    const statblock = screen.getByRole("dialog", { name: "Гоблін 1" });
    const hitPoints = within(statblock).getByRole("region", { name: "Хіти" });
    const currentField = () => within(hitPoints).getByLabelText<HTMLInputElement>("Поточні хіти");
    const applyButton = within(hitPoints).getByRole("button", { name: "Застосувати" });
    expect([currentField().value, within(hitPoints).getByLabelText<HTMLInputElement>("Максимум хітів").value]).toEqual(["7", "10"]);
    expect(applyButton.hasAttribute("disabled")).toBe(true);

    fireEvent.change(within(hitPoints).getByLabelText("Шкода"), { target: { value: "4" } });
    fireEvent.click(applyButton);
    expect(mocks.changeMapCreatureHitPointsAction).toHaveBeenCalledWith(9, 81, { kind: "damage", amount: 4 });
    await waitFor(() => expect(currentField().value).toBe("3"));

    fireEvent.change(within(hitPoints).getByLabelText("Шкода"), { target: { value: "50" } });
    fireEvent.submit(currentField().form!);
    await waitFor(() => expect(currentField().value).toBe("0"));
    expect(within(statblock).getAllByText("Повалений")).toHaveLength(2);
    expect(mocks.changeMapCreatureHitPointsAction).toHaveBeenLastCalledWith(9, 81, { kind: "damage", amount: 50 });
    expect(within(map).getByRole("button", { name: /хіти 0 з 10, повалений/, hidden: true })).toBeTruthy();

    fireEvent.change(within(hitPoints).getByLabelText("Лікування"), { target: { value: "6" } });
    fireEvent.click(applyButton);
    expect(mocks.changeMapCreatureHitPointsAction).toHaveBeenLastCalledWith(9, 81, { kind: "heal", amount: 6 });
    await waitFor(() => expect(currentField().value).toBe("6"));

    fireEvent.change(currentField(), { target: { value: "9" } });
    fireEvent.submit(currentField().form!);
    expect(mocks.changeMapCreatureHitPointsAction).toHaveBeenLastCalledWith(9, 81, { kind: "heal", amount: 3 });
    await waitFor(() => expect(currentField().value).toBe("9"));
  });

  it("помилка сервера повертає хіти назад і показує причину; без хітів у статблоку їх лише задають", async () => {
    mocks.changeMapCreatureHitPointsAction.mockResolvedValue({ ok: false, error: "Це може зробити лише майстер" });
    render(<GameRoomMap view={gmView({ id: 9, creatures: [{ ...goblin(82, 1, { x: 0.5, y: 0.5 }), hitPoints: { current: 7, max: 10 } }] })} />);
    tapTwice(within(placeMap()).getByRole("button", { name: /«Гоблін 1»/ }));
    const hitPoints = within(screen.getByRole("dialog", { name: "Гоблін 1" })).getByRole("region", { name: "Хіти" });
    fireEvent.change(within(hitPoints).getByLabelText("Шкода"), { target: { value: "4" } });
    fireEvent.click(within(hitPoints).getByRole("button", { name: "Застосувати" }));
    await waitFor(() => expect(mocks.changeMapCreatureHitPointsAction).toHaveBeenCalled());
    await waitFor(() => expect(within(hitPoints).getByLabelText<HTMLInputElement>("Поточні хіти").value).toBe("7"));
    cleanup();

    render(<GameRoomMap view={gmView({ id: 9, creatures: [goblin(83, 1, { x: 0.5, y: 0.5 })] })} />);
    tapTwice(within(placeMap()).getByRole("button", { name: /«Гоблін 1»/ }));
    const unset = within(screen.getByRole("dialog", { name: "Гоблін 1" })).getByRole("region", { name: "Хіти" });
    expect(within(unset).getByText(/не задано/)).toBeTruthy();
    expect(within(unset).getByLabelText("Шкода").hasAttribute("disabled")).toBe(true);
    fireEvent.change(within(unset).getByLabelText("Максимум хітів"), { target: { value: "12" } });
    fireEvent.click(within(unset).getByRole("button", { name: "Застосувати" }));
    expect(mocks.changeMapCreatureHitPointsAction).toHaveBeenLastCalledWith(9, 83, { kind: "set_max", amount: 12 });
    await waitFor(() => expect(within(unset).getByLabelText<HTMLInputElement>("Поточні хіти").value).toBe("12"));
  });

  it("гравець не бачить ні хітів, ні блоку хітів, але бачить повалену істоту", () => {
    const down = { ...goblin(84, 1, { x: 0.5, y: 0.5 }), isDown: true };
    render(<GameRoomMap view={buildView({ creatures: [down] })} />);
    const token = within(placeMap()).getByRole("button", { name: /Токен «Гоблін 1», повалений/ });
    expect(token.getAttribute("aria-label")).not.toMatch(/хіти/);
    fireEvent.click(token);
    const statblock = screen.getByRole("dialog", { name: "Гоблін 1" });
    expect(within(statblock).getByText("Повалений")).toBeTruthy();
    expect(within(statblock).queryByRole("region", { name: "Хіти" })).toBeNull();
  });

  it("«Створити 3D» стоїть поруч із назвою сцени лише в майстра, що будує світи, і лише на відкритій 2D-сцені з мапою", () => {
    const flat = { id: 1, name: "Льох", folder: "", hasMap: true, isWorld: false, isActive: true };
    const findEntry = (overrides: Partial<GameSessionView>) => {
      cleanup();
      render(<SceneSwitch view={gmView({ canBuildWorlds: true, viewedSceneId: 1, scenes: [flat, { ...flat, id: 2, isWorld: true }], ...overrides })} />);
      return screen.queryByRole("button", { name: "Створити 3D із цієї сцени" });
    };
    expect(findEntry({})).not.toBeNull();
    expect(findEntry({ canBuildWorlds: false })).toBeNull();
    expect(findEntry({ myRole: "PLAYER" })).toBeNull();
    expect(findEntry({ isArchived: true })).toBeNull();
    expect(findEntry({ viewedSceneId: 2 })).toBeNull();
    expect(findEntry({ viewedSceneId: null })).toBeNull();
    expect(findEntry({ scenes: [{ ...flat, hasMap: false }] })).toBeNull();
  });
});

describe("обʼєкти на мапі", () => {
  const loadMap = () => {
    const image = screen.getByRole("img", { name: "Мапа сцени" });
    Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 800 }, naturalHeight: { value: 400 } });
    fireEvent.load(image);
    return placeMap();
  };
  const chest = (overrides: Partial<SceneObjectView> = {}): SceneObjectView => ({ id: 31, imageKey: "token-images/1/chest", imageUrl: "https://media.test/chest.webp", name: "Скриня", at: { x: 0.5, y: 0.5 }, widthCells: 1, rotation: 0, isHidden: false, sortOrder: 0, floor: null, aspect: 1, ...overrides });

  it("без інструмента обʼєкт — лише картинка під токенами, і дотик по істоті над ним її вибирає", () => {
    render(<GameRoomMap view={gmView({ objects: [chest()], creatures: [goblin(52, 2, { x: 0.5, y: 0.5 })] })} />);
    const map = loadMap();
    const object = within(map).getByRole("img", { name: "Скриня" });
    expect(object.closest(".pointer-events-none")).not.toBeNull();
    expect(within(map).queryByRole("button", { name: /Скриня/ })).toBeNull();
    tapTwice(within(map).getByRole("button", { name: /«Гоблін 2»/ }));
    expect(screen.getByRole("dialog", { name: "Гоблін 2" })).toBeTruthy();
  });

  it("майстер з інструментом тягне обʼєкт, ховає його й прибирає, а скасування повертає", async () => {
    render(<GameRoomMap view={gmView({ objects: [chest()] })} />);
    const map = loadMap();
    fireEvent.click(screen.getByRole("button", { name: "Обʼєкти" }));
    const object = within(map).getByRole("button", { name: "Скриня" });
    drag(object, { clientX: 200, clientY: 100 }, { clientX: 100, clientY: 150 });
    expect(mocks.changeSceneObjectAction).toHaveBeenLastCalledWith(7, 1, 31, expect.objectContaining({ at: { x: 0.25, y: 0.75 } }));

    tap(within(map).getByRole("button", { name: "Скриня" }));
    const panel = screen.getByRole("region", { name: "Скриня" });
    fireEvent.click(within(panel).getByRole("switch", { name: "Сховати від гравців" }));
    expect(mocks.changeSceneObjectAction).toHaveBeenLastCalledWith(7, 1, 31, expect.objectContaining({ isHidden: true }));
    expect(within(map).getByRole("button", { name: "Скриня, схований" })).toBeTruthy();

    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Видалити" })));
    expect(mocks.removeSceneObjectsAction).toHaveBeenCalledWith(7, 1, [31]);
    expect(within(map).queryByRole("button", { name: /Скриня/ })).toBeNull();
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Скасувати" })[0]));
    expect(mocks.addSceneObjectAction).toHaveBeenCalledWith(7, 1, "token-images/1/chest", expect.objectContaining({ at: { x: 0.25, y: 0.75 }, isHidden: true }));
  });

  it("сталу групу обʼєктів бере один натиск, а ручки рамки повертають і збільшують її навколо середини одним кроком скасування", async () => {
    render(<GameRoomMap view={gmView({ objects: [chest({ id: 61, at: { x: 0.25, y: 0.5 } }), chest({ id: 62, name: "Бочка", at: { x: 0.75, y: 0.5 } })], mapGroups: [["object-61", "object-62"]] })} />);
    const map = loadMap();
    fireEvent.click(screen.getByRole("button", { name: "Обʼєкти" }));
    tap(within(map).getByRole("button", { name: "Скриня" }));
    const panel = within(screen.getByRole("region", { name: "Група: 2" }));
    const handles = within(screen.getByRole("group", { name: "Ручки групи" }));

    await act(async () => void fireEvent.keyDown(handles.getByRole("button", { name: /^Повернути/ }), { key: "ArrowRight" }));
    const [, , turned] = mocks.changeSceneObjectsAction.mock.lastCall!;
    expect(turned).toEqual([expect.objectContaining({ id: 61, placement: expect.objectContaining({ rotation: 15 }) }), expect.objectContaining({ id: 62, placement: expect.objectContaining({ rotation: 15 }) })]);
    expect(turned[0].placement.at.x + turned[1].placement.at.x).toBeCloseTo(1);
    expect(panel.getByText("15°")).toBeTruthy();

    const scaleHandle = handles.getByRole("button", { name: /^Розмір/ });
    fireEvent.pointerDown(scaleHandle, { button: 0, clientX: 10, clientY: 10, pointerId: 4 });
    fireEvent.pointerMove(scaleHandle, { clientX: 20, clientY: 20, pointerId: 4 });
    expect(mocks.changeSceneObjectsAction).toHaveBeenCalledTimes(1);
    await act(async () => void fireEvent.pointerUp(scaleHandle, { clientX: 20, clientY: 20, pointerId: 4 }));
    expect(mocks.changeSceneObjectsAction).toHaveBeenCalledTimes(2);
    expect(panel.getByText("200%")).toBeTruthy();

    await act(async () => void fireEvent.keyDown(window, { key: "z", ctrlKey: true }));
    expect(mocks.changeSceneObjectsAction).toHaveBeenLastCalledWith(7, 1, [expect.objectContaining({ id: 61 }), expect.objectContaining({ id: 62 })]);
    expect(mocks.changeSceneObjectsAction.mock.lastCall![2][0].placement.widthCells).toBe(turned[0].placement.widthCells);
  });

  it("в інструменті «Поверхи» майстер тягне план показаного поверху, а решта обʼєктів не ловить дотиків", () => {
    const plan = chest({ id: 41, name: "План горища", floor: 1 });
    render(<GameRoomMap view={gmView({ objects: [plan, chest()], floors: [{ id: 1, name: "Горище" }], shownFloor: 1 })} />);
    const map = loadMap();
    fireEvent.click(screen.getByRole("button", { name: "Поверхи" }));
    expect(within(map).queryByRole("button", { name: "Скриня" })).toBeNull();
    expect(within(map).getByRole("img", { name: "Скриня" }).closest(".pointer-events-none")).not.toBeNull();
    drag(within(map).getByRole("button", { name: "План горища" }), { clientX: 200, clientY: 100 }, { clientX: 100, clientY: 150 });
    expect(mocks.changeSceneObjectAction).toHaveBeenLastCalledWith(7, 1, 41, expect.objectContaining({ at: { x: 0.25, y: 0.75 }, floor: 1 }));
  });

  it("вибраний обʼєкт видаляє клавіша Delete, але не під час введення назви", async () => {
    render(<GameRoomMap view={gmView({ objects: [chest({ id: 32 })] })} />);
    const map = loadMap();
    fireEvent.click(screen.getByRole("button", { name: "Обʼєкти" }));
    fireEvent.keyDown(window, { key: "Delete" });
    expect(mocks.removeSceneObjectsAction).not.toHaveBeenCalled();

    tap(within(map).getByRole("button", { name: "Скриня" }));
    fireEvent.keyDown(within(screen.getByRole("region", { name: "Скриня" })).getByRole("textbox"), { key: "Backspace" });
    expect(mocks.removeSceneObjectsAction).not.toHaveBeenCalled();
    await act(async () => fireEvent.keyDown(window, { key: "Delete" }));
    expect(mocks.removeSceneObjectsAction).toHaveBeenCalledWith(7, 1, [32]);
    expect(within(map).queryByRole("button", { name: /Скриня/ })).toBeNull();
  });

  it("майстер ставить картинку з бібліотеки в центр мапи з її пропорціями; гравець інструмента не має", async () => {
    render(<GameRoomMap view={gmView()} />);
    loadMap();
    fireEvent.click(screen.getByRole("button", { name: "Обʼєкти" }));
    const tile = await screen.findByRole("button", { name: "Поставити зображення 1" });
    await act(async () => fireEvent.click(tile));
    expect(mocks.addSceneObjectAction).toHaveBeenCalledWith(7, 1, "token-images/1/chest", { at: { x: 0.5, y: 0.5 }, widthCells: 1, heightScale: 1, rotation: 0, name: null, isHidden: false, sortOrder: 0, floor: null, aspect: 2.133 });
    cleanup();
    render(<GameRoomMap view={buildView()} />);
    expect(screen.queryByRole("button", { name: "Обʼєкти" })).toBeNull();
  });

  it("гравець на пласкій мапі керує гучністю заклинань і не має кнопок для всієї сцени", async () => {
    render(<GameRoomMap view={buildView()} />);
    fireEvent.click(screen.getByRole("button", { name: "Звуки" }));
    expect(await screen.findByRole("switch", { name: "Чути заклинання" })).toBeTruthy();
    expect(screen.getByRole("slider", { name: /Заклинання/ })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Фон сцени" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Музика й ефекти сцени" })).toBeNull();
  });

  it("майстер ставить свій трек на сцену й керує ним: пауза, режим кінця, гучність", async () => {
    mocks.setSceneAmbienceAction.mockResolvedValue({ ok: true, value: null });
    const key = "own:0b6f3c1e-8a2d-4c4e-9f00-1234567890ab";
    render(<GameRoomMap view={gmView()} />);
    fireEvent.click(screen.getByRole("button", { name: "Звуки" }));
    const own = await screen.findByRole("region", { name: "Мої звуки" });
    expect(await within(own).findByText("Сміх корчмаря")).toBeTruthy();
    await act(async () => fireEvent.click(within(own).getByRole("button", { name: "Грати для всіх: Сміх корчмаря" })));
    expect(mocks.setSceneAmbienceAction).toHaveBeenLastCalledWith(7, 1, [{ key, volume: 60, track: { onEnd: "loop", startedAt: expect.any(Number), pausedAt: null, duration: 42 } }]);
    expect(within(own).getByRole("button", { name: "Зупинити для всіх: Сміх корчмаря" })).toBeTruthy();

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Пауза: Сміх корчмаря" })));
    expect(mocks.setSceneAmbienceAction).toHaveBeenLastCalledWith(7, 1, [{ key, volume: 60, track: expect.objectContaining({ onEnd: "loop", startedAt: null, pausedAt: expect.any(Number) }) }]);
    expect(screen.getByRole("button", { name: "Грати: Сміх корчмаря" })).toBeTruthy();

    const endMode = screen.getByRole("button", { name: /^Після кінця: Повтор/ });
    await waitFor(() => expect((endMode as HTMLButtonElement).disabled).toBe(false));
    await act(async () => fireEvent.click(endMode));
    expect(mocks.setSceneAmbienceAction).toHaveBeenLastCalledWith(7, 1, [expect.objectContaining({ track: expect.objectContaining({ onEnd: "next", duration: 42 }) })]);

    const volume = screen.getByRole("slider", { name: "Гучність для всіх: Сміх корчмаря" });
    fireEvent.change(volume, { target: { value: "30" } });
    expect(mocks.setSceneAmbienceAction).toHaveBeenCalledTimes(3);
    await act(async () => fireEvent.pointerUp(volume));
    expect(mocks.setSceneAmbienceAction).toHaveBeenLastCalledWith(7, 1, [expect.objectContaining({ volume: 30 })]);
  });

  it("короткий свій звук грає один раз, а та сама кнопка його зупиняє", async () => {
    mocks.setSceneAmbienceAction.mockResolvedValue({ ok: true, value: null });
    mocks.measureTrackDuration.mockResolvedValueOnce(12);
    render(<GameRoomMap view={gmView()} />);
    fireEvent.click(screen.getByRole("button", { name: "Звуки" }));
    const play = await screen.findByRole("button", { name: "Грати для всіх: Сміх корчмаря" });
    await act(async () => fireEvent.click(play));
    expect(mocks.setSceneAmbienceAction).toHaveBeenLastCalledWith(7, 1, [expect.objectContaining({ track: expect.objectContaining({ onEnd: "stop", startedAt: expect.any(Number) }) })]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Зупинити для всіх: Сміх корчмаря" })));
    expect(mocks.setSceneAmbienceAction).toHaveBeenLastCalledWith(7, 1, [expect.objectContaining({ track: expect.objectContaining({ startedAt: null, pausedAt: null }) })]);
    expect(screen.getByRole("button", { name: /^Після кінця: Один раз/ })).toBeTruthy();
  });

  it("майстер ставить фон сцени й міняє гучність для всіх повзунком, що шле зміну лише після відпускання", async () => {
    mocks.setSceneAmbienceAction.mockResolvedValue({ ok: true, value: null });
    render(<GameRoomMap view={gmView()} />);
    fireEvent.click(screen.getByRole("button", { name: "Звуки" }));
    const ambience = screen.getByRole("region", { name: "Фон сцени" });
    await act(async () => fireEvent.click(within(ambience).getByRole("button", { name: "Печера" })));
    expect(mocks.setSceneAmbienceAction).toHaveBeenLastCalledWith(7, 1, [{ key: "cave", volume: 60 }]);

    const volume = within(ambience).getByRole("slider", { name: "Гучність для всіх: Печера" });
    fireEvent.change(volume, { target: { value: "85" } });
    fireEvent.change(volume, { target: { value: "35" } });
    expect(mocks.setSceneAmbienceAction).toHaveBeenCalledTimes(1);
    await act(async () => fireEvent.pointerUp(volume));
    expect(mocks.setSceneAmbienceAction).toHaveBeenCalledTimes(2);
    expect(mocks.setSceneAmbienceAction).toHaveBeenLastCalledWith(7, 1, [{ key: "cave", volume: 35 }]);
  });

  it("з набору обʼєкт стає з шириною з каталогу", async () => {
    render(<GameRoomMap view={gmView()} />);
    loadMap();
    fireEvent.click(screen.getByRole("button", { name: "Обʼєкти" }));
    fireEvent.click(screen.getByRole("radio", { name: "Набір" }));
    fireEvent.change(await screen.findByRole("combobox", { name: "Категорія обʼєктів" }), { target: { value: "tables" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Поставити: Столи, 1" })));
    expect(mocks.addSceneObjectAction).toHaveBeenCalledWith(7, 1, "library/objects/table-long", expect.objectContaining({ at: { x: 0.5, y: 0.5 }, widthCells: 3 }));
  });

  it("обʼєкт із набору можна одразу перетягнути на потрібне місце мапи", async () => {
    render(<GameRoomMap view={gmView()} />);
    loadMap();
    placeMap();
    fireEvent.click(screen.getByRole("button", { name: "Обʼєкти" }));
    fireEvent.click(screen.getByRole("radio", { name: "Набір" }));
    fireEvent.change(await screen.findByRole("combobox", { name: "Категорія обʼєктів" }), { target: { value: "tables" } });
    await act(async () => drag(screen.getByRole("button", { name: "Поставити: Столи, 1" }), { clientX: 500, clientY: 500 }, { clientX: 100, clientY: 50 }));
    expect(mocks.addSceneObjectAction).toHaveBeenCalledTimes(1);
    expect(mocks.addSceneObjectAction).toHaveBeenCalledWith(7, 1, "library/objects/table-long", expect.objectContaining({ at: { x: 0.25, y: 0.25 }, widthCells: 3 }));
  });
});

describe("стани й ціль на мапі", () => {
  const placedGoblin = (id: number, conditions: MapCreatureView["conditions"]) => ({ ...goblin(id, 1, { x: 0.5, y: 0.5 }), conditions });

  afterEach(() => useGameSessionStore.setState({ targetCreatureBySession: {} }));

  it("під токеном видно два стани та «+N», а повний список читає скрінрідер", () => {
    const conditions = { conditions: ["blinded", "prone"], exhaustionLevel: 3 } as MapCreatureView["conditions"];
    render(<GameRoomMap view={buildView({ creatures: [placedGoblin(91, conditions)] })} />);
    const map = placeMap();
    expect(within(map).getByText("Зс")).toBeTruthy();
    expect(within(map).getByText("По")).toBeTruthy();
    expect(within(map).getByText("+1")).toBeTruthy();
    expect(within(map).getByText("Стани: Засліплений, Повалений, Виснажений 3")).toBeTruthy();
  });

  it("майстер перемикає стани й виснаження в статблоку одразу, а гравець бачить лише список", async () => {
    render(<GameRoomMap view={gmView({ id: 9, creatures: [placedGoblin(92, { conditions: ["poisoned"], exhaustionLevel: 0 })] })} />);
    tapTwice(within(placeMap()).getByRole("button", { name: /«Гоблін 1»/ }));
    const conditions = within(screen.getByRole("dialog", { name: "Гоблін 1" })).getByRole("region", { name: "Стани" });
    const isPressed = (name: string) => within(conditions).getByRole("button", { name }).getAttribute("aria-pressed");
    expect(isPressed("Отруєний")).toBe("true");

    fireEvent.click(within(conditions).getByRole("button", { name: "Отруєний" }));
    expect(mocks.changeMapCreatureConditionsAction).toHaveBeenCalledWith(9, 92, { kind: "toggle", condition: "poisoned", isActive: false });
    fireEvent.click(within(conditions).getByRole("button", { name: "Скований" }));
    expect(mocks.changeMapCreatureConditionsAction).toHaveBeenLastCalledWith(9, 92, { kind: "toggle", condition: "restrained", isActive: true });
    fireEvent.click(within(conditions).getByRole("button", { name: "Рівень 4" }));
    expect(mocks.changeMapCreatureConditionsAction).toHaveBeenLastCalledWith(9, 92, { kind: "exhaustion", level: 4 });
    expect([isPressed("Отруєний"), isPressed("Скований"), isPressed("Рівень 4")]).toEqual(["false", "true", "true"]);
    await act(async () => {});
    expect([isPressed("Отруєний"), isPressed("Скований")]).toEqual(["false", "true"]);
    cleanup();
    resetOptimisticValues();

    render(<GameRoomMap view={buildView({ creatures: [placedGoblin(92, { conditions: ["poisoned"], exhaustionLevel: 0 })] })} />);
    fireEvent.click(within(placeMap()).getByRole("button", { name: /«Гоблін 1»/ }));
    const readOnly = within(screen.getByRole("dialog", { name: "Гоблін 1" })).getByRole("region", { name: "Стани" });
    expect(within(readOnly).getByText("Отруєний")).toBeTruthy();
    expect(within(readOnly).queryByRole("button")).toBeNull();
  });

  it("якщо сервер відмовив, стан повертається до збереженого", async () => {
    mocks.changeMapCreatureConditionsAction.mockResolvedValueOnce({ ok: false, error: "Істоти вже немає" });
    render(<GameRoomMap view={gmView({ id: 9, creatures: [placedGoblin(94, { conditions: [], exhaustionLevel: 0 })] })} />);
    tapTwice(within(placeMap()).getByRole("button", { name: /«Гоблін 1»/ }));
    const conditions = within(screen.getByRole("dialog", { name: "Гоблін 1" })).getByRole("region", { name: "Стани" });
    fireEvent.click(within(conditions).getByRole("button", { name: "Наляканий" }));
    expect(within(conditions).getByRole("button", { name: "Наляканий" }).getAttribute("aria-pressed")).toBe("true");
    await act(async () => {});
    expect(within(conditions).getByRole("button", { name: "Наляканий" }).getAttribute("aria-pressed")).toBe("false");
  });

  it("учасник з героєм ставить і знімає ціль зі статблоку; токен цілі підписано", () => {
    render(<GameRoomMap view={buildView({ creatures: [placedGoblin(93, { conditions: [], exhaustionLevel: 0 })] })} />);
    const map = placeMap();
    fireEvent.click(within(map).getByRole("button", { name: /«Гоблін 1»/ }));
    const statblock = screen.getByRole("dialog", { name: "Гоблін 1" });
    expect(within(statblock).getByText(/з аркуша «Арвен» підуть по цій істоті/)).toBeTruthy();
    fireEvent.click(within(statblock).getByRole("button", { name: "Обрати ціллю" }));
    expect(useGameSessionStore.getState().targetCreatureBySession).toEqual({ 7: 93 });
    expect(within(statblock).getByRole("button", { name: "Зняти ціль" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(map).getByRole("button", { name: /, ціль/, hidden: true })).toBeTruthy();

    fireEvent.click(within(statblock).getByRole("button", { name: "Зняти ціль" }));
    expect(useGameSessionStore.getState().targetCreatureBySession).toEqual({});
  });

  it("майстру без героя ціль не пропонується: кидати по ній нема з чого", () => {
    render(<GameRoomMap view={gmView({ creatures: [placedGoblin(95, { conditions: [], exhaustionLevel: 0 })] })} />);
    tapTwice(within(placeMap()).getByRole("button", { name: /«Гоблін 1»/ }));
    expect(within(screen.getByRole("dialog", { name: "Гоблін 1" })).queryByRole("button", { name: "Обрати ціллю" })).toBeNull();
  });

  it("гравець міняє стани лише свого героя дотиком, а чужого героя не чіпає", () => {
    render(<GameRoomMap view={buildView({ members: [member(1, "GM", null), member(2, "PLAYER", "Арвен", { x: 0.2, y: 0.2 }), member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 })] })} />);
    const map = placeMap();
    expect(within(map).queryByRole("button", { name: /Токен «Торин»/ })).toBeNull();

    tapTwice(within(map).getByRole("button", { name: /Токен «Арвен»/ }));
    const dialog = screen.getByRole("dialog", { name: "Арвен: стани" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Невидимий" }));
    expect(mocks.changeHeroConditionsAction).toHaveBeenCalledWith(7, 2, { kind: "toggle", condition: "invisible", isActive: true });
  });

  it("майстер відкриває стани будь-якого героя, а позначки героя видно всім", () => {
    const withMark = { ...member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 }), conditions: { conditions: ["frightened"], exhaustionLevel: 0 } } as GameSessionMemberView;
    render(<GameRoomMap view={gmView({ members: [member(1, "GM", null), withMark] })} />);
    const map = placeMap();
    expect(within(map).getByText("Стани: Наляканий")).toBeTruthy();
    tapTwice(within(map).getByRole("button", { name: /Токен «Торин»/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Торин: стани" })).getByRole("button", { name: "Наляканий" }));
    expect(mocks.changeHeroConditionsAction).toHaveBeenCalledWith(7, 3, { kind: "toggle", condition: "frightened", isActive: false });
  });

  it("майстер відкриває лист героя гравця з токена в бічній панелі, не покидаючи стіл", () => {
    render(<GameRoomMap view={gmView({ members: [member(1, "GM", null), member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 })] })} />);
    tapTwice(within(placeMap()).getByRole("button", { name: /Токен «Торин»/ }));
    const dialog = screen.getByRole("dialog", { name: "Торин: стани" });
    expect(within(dialog).queryByRole("link", { name: "Відкрити лист персонажа" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Відкрити лист персонажа" }));
    expect(screen.queryByRole("dialog", { name: "Торин: стани" })).toBeNull();
    expect(useRoomTabStore.getState().tab).toBe("hero");
  });

  it("власний герой відкриває лист у вкладці кімнати, без переходу зі столу", () => {
    render(<GameRoomMap view={buildView({ members: [member(1, "GM", null), member(2, "PLAYER", "Арвен", { x: 0.2, y: 0.2 })] })} />);
    tapTwice(within(placeMap()).getByRole("button", { name: /Токен «Арвен»/ }));
    const dialog = screen.getByRole("dialog", { name: "Арвен: стани" });
    expect(within(dialog).queryByRole("link", { name: "Відкрити лист персонажа" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Відкрити лист персонажа" }));
    expect(screen.queryByRole("dialog", { name: "Арвен: стани" })).toBeNull();
    expect(useRoomTabStore.getState().tab).toBe("hero");
  });

  it("герой без тями показує кидки смерті, загиблий — що загинув, і це бачать усі", () => {
    const dying = { ...member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 }), lifeState: { kind: "dying", successes: 1, failures: 2 } } as GameSessionMemberView;
    const dead = { ...member(4, "PLAYER", "Гімлі", { x: 0.2, y: 0.2 }), lifeState: { kind: "dead" } } as GameSessionMemberView;
    render(<GameRoomMap view={gmView({ members: [member(1, "GM", null), dying, dead] })} />);
    const map = placeMap();
    expect(within(map).getByRole("button", { name: /^Токен «Торин», без тями, кидки смерті: успіхів 1 з 3, провалів 2 з 3\./ })).toBeTruthy();
    expect(within(map).getByRole("button", { name: /^Токен «Гімлі», загинув\./ })).toBeTruthy();
    cleanup();

    render(<GameRoomMap view={buildView({ members: [member(1, "GM", null), member(2, "PLAYER", "Арвен"), dying] })} />);
    expect(within(placeMap()).getByText("без тями, кидки смерті: успіхів 1 з 3, провалів 2 з 3")).toBeTruthy();
  });
});

describe("інструменти мапи на весь екран", () => {
  const grid = { columns: 20, offsetX: 0, offsetY: 0, isVisible: true, opacity: 0.35 };
  const rect = { left: 0, top: 0, width: 400, height: 200, right: 400, bottom: 200, x: 0, y: 0, toJSON: () => null };

  function openFullscreen(view: GameSessionView) {
    window.matchMedia = ((query: string) => ({ matches: query === "(orientation: landscape)" })) as unknown as typeof window.matchMedia;
    render(<GameRoomMap view={view} />);
    fireEvent.click(screen.getByRole("button", { name: "Мапа на весь екран" }));
    const dialog = screen.getByRole("dialog", { name: "Печера" });
    const image = within(dialog).getByRole("img", { name: "Мапа сцени" });
    Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 800 }, naturalHeight: { value: 400 } });
    fireEvent.load(image);
    const board = image.parentElement!;
    board.getBoundingClientRect = () => rect;
    board.parentElement!.getBoundingClientRect = () => rect;
    return { dialog, viewport: board.parentElement!, board };
  }

  it("гравець міряє відстань лінійкою по прямій або клітинками, а туман і сітка йому недоступні", () => {
    const { dialog, viewport } = openFullscreen(buildView({ grid }));
    const tools = within(dialog).getByRole("toolbar", { name: "Інструменти мапи" });
    expect(within(tools).queryByRole("button", { name: "Туман" })).toBeNull();
    expect(within(tools).queryByRole("button", { name: "Сітка" })).toBeNull();

    fireEvent.click(within(tools).getByRole("button", { name: "Лінійка" }));
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(viewport, { clientX: 70, clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(viewport, { clientX: 70, clientY: 50, pointerId: 1 });
    const panel = within(within(dialog).getByRole("region", { name: "Лінійка" }));
    expect(panel.getByText("18 фт")).toBeTruthy();

    fireEvent.click(panel.getByRole("switch", { name: "Привʼязувати до центру клітинки" }));
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(viewport, { clientX: 70, clientY: 50, pointerId: 1 });
    fireEvent.pointerUp(viewport, { clientX: 70, clientY: 50, pointerId: 1 });
    expect(panel.getByText("15 фт")).toBeTruthy();
  });

  it("права кнопка при натиснутій лівій ставить поворот лінійки, дотик до вільного місця її прибирає", () => {
    const { dialog, viewport, board } = openFullscreen(buildView({ grid: { ...grid, scale: { distance: 3.5, unit: "km" } } }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Лінійка" }));
    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(viewport, { clientX: 50, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(viewport, { button: 2, buttons: 3, clientX: 50, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(viewport, { button: -1, buttons: 1, clientX: 50, clientY: 70, pointerId: 1 });
    fireEvent.pointerUp(viewport, { clientX: 50, clientY: 70, pointerId: 1 });
    expect(within(board).getByText("7 км")).toBeTruthy();
    expect(within(board).getByText("17,5 км")).toBeTruthy();

    fireEvent.pointerDown(viewport, { button: 0, clientX: 200, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(viewport, { clientX: 200, clientY: 100, pointerId: 1 });
    expect(within(board).queryByText("17,5 км")).toBeNull();
  });

  it("лінійку бачать інші, лише коли автор це ввімкнув, а вимкнена зникає і в них", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      const { dialog, viewport } = openFullscreen(buildView({ grid }));
      const sent = () => fetchMock.mock.calls.filter(([url]) => url === "/api/game-sessions/7/ruler").map(([, init]) => JSON.parse(init.body));
      fireEvent.click(within(dialog).getByRole("button", { name: "Лінійка" }));
      fireEvent.pointerDown(viewport, { button: 0, clientX: 100, clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(viewport, { clientX: 200, clientY: 100, pointerId: 1 });
      fireEvent.pointerUp(viewport, { clientX: 200, clientY: 100, pointerId: 1 });
      expect(sent()).toEqual([]);

      fireEvent.click(within(dialog).getByRole("switch", { name: "Показувати всім на сцені" }));
      expect(sent()).toEqual([{ points: [{ x: 0.25, y: 0.5 }, { x: 0.5, y: 0.5 }], isSnapped: false }]);
      fireEvent.click(within(dialog).getByRole("switch", { name: "Показувати всім на сцені" }));
      await waitFor(() => expect(sent().at(-1)).toBeNull());
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("права кнопка миші тягне наближену мапу, а лінійка лишається ввімкненою й нічого не міряє", () => {
    const { dialog, viewport, board } = openFullscreen(buildView({ grid }));
    Object.defineProperties(board, { offsetWidth: { value: 400 }, offsetHeight: { value: 200 } });
    Object.defineProperties(viewport, { clientWidth: { value: 400 }, clientHeight: { value: 200 } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Лінійка" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Наблизити" }));
    const before = board.style.transform;

    fireEvent.pointerDown(viewport, { button: 2, clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(viewport, { clientX: 60, clientY: 80, pointerId: 1 });
    fireEvent.pointerUp(viewport, { clientX: 60, clientY: 80, pointerId: 1 });

    expect(board.style.transform).not.toBe(before);
    expect(within(dialog).getByRole("region", { name: "Лінійка" }).textContent).not.toContain("фт");
    expect(fireEvent.contextMenu(viewport)).toBe(false);
  });

  it("утримання на порожньому місці мапи показує всім точку з іменем і саме згасає; рух або інструмент пінга не дають", () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      resetLiveSession(7);
      const { dialog, viewport, board } = openFullscreen(buildView({ grid }));
      const hold = (move?: { clientX: number; clientY: number }) => {
        fireEvent.pointerDown(viewport, { button: 0, clientX: 100, clientY: 50, pointerId: 1 });
        if (move) fireEvent.pointerMove(viewport, { ...move, pointerId: 1 });
        act(() => void vi.advanceTimersByTime(500));
        fireEvent.pointerUp(viewport, { clientX: 100, clientY: 50, pointerId: 1 });
      };

      hold();
      expect(fetchMock).toHaveBeenCalledWith("/api/game-sessions/7/ping", expect.objectContaining({ method: "POST", body: JSON.stringify({ x: 0.25, y: 0.25 }) }));
      expect(within(board).getByText("Арвен")).toBeTruthy();
      act(() => showMapPing(7, { userId: 1, at: { x: 0.5, y: 0.5 } }));
      expect(within(board).getByText("Майстер")).toBeTruthy();
      act(() => void vi.advanceTimersByTime(3000));
      expect(within(board).queryByText("Арвен")).toBeNull();
      expect(within(board).queryByText("Майстер")).toBeNull();

      hold({ clientX: 140, clientY: 50 });
      fireEvent.click(within(dialog).getByRole("button", { name: "Лінійка" }));
      hold();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      resetLiveSession(null);
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it("поки майстер налаштовує сітку, лінії видно на мапі, а розмір написано в клітинках і футах", () => {
    const { dialog, board } = openFullscreen(gmView({ grid: { ...grid, isVisible: false, opacity: 0.35 } }));
    const gridLines = () => board.querySelectorAll("path.stroke-white").length;
    expect(gridLines()).toBe(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Сітка" }));
    expect(gridLines()).toBe(1);
    expect(within(dialog).getByText("20 × 10")).toBeTruthy();
    expect(within(dialog).getByText("100 × 50 фт")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Закрити інструмент" }));
    expect(gridLines()).toBe(0);
  });

  it("майстер міняє непрозорість ліній повзунком, і лінії на мапі стають яскравішими", () => {
    const { dialog, board } = openFullscreen(gmView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Сітка" }));
    fireEvent.change(within(dialog).getByRole("slider", { name: /Непрозорість/ }), { target: { value: "0.8" } });
    expect(board.querySelector("path.stroke-white")?.getAttribute("stroke-opacity")).toBe("0.8");
  });

  it("майстер підганяє сітку під намальовану: обводить квадрат клітинок, а свої лінії ховає", () => {
    const { dialog, viewport } = openFullscreen(gmView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Сітка" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Підігнати під намальовану сітку" }));
    expect(within(dialog).getByRole("group", { name: "Клітинок у квадраті" }).textContent).toContain("3 × 3");

    fireEvent.pointerDown(viewport, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(viewport, { clientX: 55, clientY: 55, pointerId: 1 });
    fireEvent.pointerUp(viewport, { clientX: 55, clientY: 55, pointerId: 1 });

    expect(within(dialog).getByText(/Сітку підігнано/)).toBeTruthy();
    expect((within(dialog).getByRole("spinbutton", { name: "Клітинок по ширині" }) as HTMLInputElement).value).toBe("26.67");
    expect(within(dialog).getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  it("натиск на токен виходить із сітки, а під лінійкою токени стоять, доки її не вимкнеш", () => {
    const { dialog, board } = openFullscreen(gmView({ grid, creatures: [goblin(71, 1, { x: 0.25, y: 0.25 })] }));
    const blockedLayers = () => board.querySelectorAll(String.raw`.\[\&\>\*\]\:\!pointer-events-none`).length;
    const toolButton = (name: string) => within(dialog).getByRole("button", { name });
    fireEvent.click(toolButton("Сітка"));
    expect(blockedLayers()).toBe(0);
    fireEvent.pointerDown(within(board).getByRole("button", { name: /«Гоблін 1»/, hidden: true }), { button: 0, pointerId: 1 });
    expect(toolButton("Сітка").getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(toolButton("Лінійка"));
    expect(blockedLayers()).toBe(2);
    expect(within(dialog).queryByText(/токени не рухаються/)).toBeNull();
    fireEvent.click(toolButton("Лінійка"));
    expect(blockedLayers()).toBe(0);
    expect(toolButton("Лінійка").getAttribute("aria-pressed")).toBe("false");
  });

  it("гравець не бачить істоту в тумані, але бачить героїв; майстер бачить усіх", () => {
    const fogged = { fog: { areas: [] }, creatures: [goblin(71, 1, { x: 0.25, y: 0.25 })] };
    render(<GameRoomMap view={buildView(fogged)} />);
    expect(screen.queryByRole("button", { name: /«Гоблін 1»/, hidden: true })).toBeNull();
    expect(screen.getByTitle("Торин")).toBeTruthy();
    cleanup();
    render(<GameRoomMap view={gmView(fogged)} />);
    expect(screen.getByRole("button", { name: /«Гоблін 1»/, hidden: true })).toBeTruthy();
  });

  it("гравець обирає заклинання, бачить, хто в зоні, і показує область усім", async () => {
    const { dialog } = openFullscreen(buildView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Область" }));
    fireEvent.click(await within(dialog).findByRole("button", { name: /Вогняна куля/ }));
    const panel = within(dialog).getByRole("region", { name: "Вогняна куля" });
    expect(within(panel).getByText("Торин")).toBeTruthy();

    fireEvent.click(within(panel).getByRole("button", { name: "Розмір: більше" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Показати всім" }));
    expect(mocks.saveSceneAreaAction).toHaveBeenCalledWith(7, 1, null, { shape: "circle", sizeFeet: 25, label: "Вогняна куля", origin: { x: 0.5, y: 0.5 }, angle: 0 });
    expect(await within(panel).findByRole("button", { name: "Готово" })).toBeTruthy();
  });

  it("каст при відкритій повноекранній мапі дає «Накласти» в ній, а зона й цілі ті самі, що на дошці кімнати", () => {
    const view = buildView({ grid });
    window.matchMedia = ((query: string) => ({ matches: query === "(orientation: landscape)" })) as unknown as typeof window.matchMedia;
    render(<GameRoomMap view={view} />);
    const roomImage = screen.getByRole("img", { name: "Мапа сцени" });
    Object.defineProperties(roomImage, { complete: { value: true }, naturalWidth: { value: 800 }, naturalHeight: { value: 400 } });
    fireEvent.load(roomImage);
    placeMap();
    fireEvent.click(screen.getByRole("button", { name: "Мапа на весь екран" }));
    const dialog = screen.getByRole("dialog", { name: "Печера" });
    const image = within(dialog).getByRole("img", { name: "Мапа сцени" });
    Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 800 }, naturalHeight: { value: 400 } });
    fireEvent.load(image);
    image.parentElement!.getBoundingClientRect = () => rect;
    image.parentElement!.parentElement!.getBoundingClientRect = () => rect;

    const roll = { title: "Вогняна куля", actions: [], targetSave: { abilityName: "Спритності", dc: 15, spell: { engName: "Fireball", level: 3, ruleset: "RULES_2014" as const } } };
    act(() => useAreaCastStore.setState({ cast: { sessionId: 7, roll, area: { name: "Вогняна куля", shape: "circle", sizeFeet: 20 }, isPlaced: false } }));

    expect(within(dialog).getByRole("button", { name: "Накласти (1)" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: /Торин/, pressed: true }));
    expect(within(dialog).getByRole("button", { name: "Накласти" })).toBeTruthy();
    const roomPanel = screen.getAllByRole("region", { name: "Вогняна куля", hidden: true }).find((region) => !dialog.contains(region))!;
    expect(within(roomPanel).getByRole("button", { name: /Торин/, pressed: false, hidden: true })).toBeTruthy();
    act(() => useAreaCastStore.setState({ cast: null }));
  });

  function swipe(viewport: HTMLElement, points: Array<[number, number]>) {
    const [first, ...rest] = points;
    fireEvent.pointerDown(viewport, { button: 0, clientX: first[0], clientY: first[1], pointerId: 1 });
    for (const [clientX, clientY] of rest) fireEvent.pointerMove(viewport, { clientX, clientY, pointerId: 1 });
    const last = points[points.length - 1];
    fireEvent.pointerUp(viewport, { clientX: last[0], clientY: last[1], pointerId: 1 });
  }

  it("майстер скасовує «Сховати все» кнопкою біля мапи й клавішами Ctrl+Z", () => {
    const { dialog } = openFullscreen(gmView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Туман" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Сховати все" }));
    expect(mocks.changeSceneFogAction).toHaveBeenLastCalledWith(7, 1, { kind: "cover" });

    fireEvent.click(within(dialog).getByRole("button", { name: "Скасувати останню дію (Ctrl+Z)" }));
    expect(mocks.changeSceneFogAction).toHaveBeenLastCalledWith(7, 1, { kind: "set", fog: null });
    expect(within(dialog).queryByRole("button", { name: "Скасувати останню дію (Ctrl+Z)" })).toBeNull();

    fireEvent.click(within(dialog).getByRole("button", { name: "Сховати все" }));
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(mocks.changeSceneFogAction).toHaveBeenLastCalledWith(7, 1, { kind: "set", fog: null });
    expect(mocks.changeSceneFogAction).toHaveBeenCalledTimes(4);
  });

  it("у 3D-сцені Ctrl+Z лишається редакторові світу", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    render(<GameRoomMap view={gmView({ world: { isOpen: true, hasFullEffects: true } })} />);
    const isPassedOn = fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(isPassedOn).toBe(true);
  });

  it("Ctrl+Z скасовує й на українській розкладці", () => {
    const { dialog } = openFullscreen(gmView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Туман" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Сховати все" }));
    fireEvent.keyDown(window, { key: "я", code: "KeyZ", ctrlKey: true });
    expect(mocks.changeSceneFogAction).toHaveBeenLastCalledWith(7, 1, { kind: "set", fog: null });
  });

  it("майстер повторює скасоване кнопкою й клавішами, а нова правка стирає повтор", () => {
    const { dialog } = openFullscreen(gmView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Туман" }));
    const panel = within(dialog).getByRole("region", { name: "Туман війни" });
    expect((within(panel).getByRole("button", { name: "Повторити" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(dialog).getByRole("button", { name: "Сховати все" }));
    fireEvent.click(within(panel).getByRole("button", { name: "Скасувати" }));

    fireEvent.click(within(dialog).getByRole("button", { name: "Повторити скасовану дію (Ctrl+Shift+Z)" }));
    expect(mocks.changeSceneFogAction).toHaveBeenLastCalledWith(7, 1, { kind: "set", fog: expect.anything() });
    expect(within(dialog).queryByRole("button", { name: "Повторити скасовану дію (Ctrl+Shift+Z)" })).toBeNull();

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    fireEvent.keyDown(window, { key: "y", ctrlKey: true });
    expect(mocks.changeSceneFogAction).toHaveBeenLastCalledWith(7, 1, { kind: "set", fog: expect.anything() });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    fireEvent.keyDown(window, { key: "Z", ctrlKey: true, shiftKey: true });
    expect(mocks.changeSceneFogAction).toHaveBeenLastCalledWith(7, 1, { kind: "set", fog: expect.anything() });
    expect(mocks.changeSceneFogAction).toHaveBeenCalledTimes(7);

    fireEvent.click(within(panel).getByRole("button", { name: "Скасувати" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Сховати все" }));
    expect((within(panel).getByRole("button", { name: "Повторити" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("круглий пензель туману веде лінію за пальцем, не прив'язану до клітинок", () => {
    const { dialog, viewport } = openFullscreen(gmView({ grid, fog: { areas: [] } }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Туман" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Пензель" }));
    swipe(viewport, [[40, 40], [80, 70], [130, 50]]);
    const [, , change] = mocks.changeSceneFogAction.mock.lastCall!;
    expect(change.kind).toBe("area");
    expect(change.area.points.length).toBeGreaterThanOrEqual(2);
    expect(change.area.points[0]).toEqual({ x: 0.1, y: 0.2 });
  });

  it("дотик без руху по токену з туманом вибирає токен і закриває туман, нічого не ховаючи", () => {
    const { dialog, viewport, board } = openFullscreen(gmView({ grid, fog: { areas: [] }, creatures: [goblin(64, 4, { x: 0.5, y: 0.5 })] }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Туман" }));
    within(board).getByRole("button", { name: /«Гоблін 4»/ }).getBoundingClientRect = () => ({ ...rect, left: 190, top: 90, right: 210, bottom: 110, width: 20, height: 20 });
    swipe(viewport, [[200, 100]]);
    expect(mocks.changeSceneFogAction).not.toHaveBeenCalled();
    expect(within(dialog).queryByRole("region", { name: "Туман війни" })).toBeNull();
    expect(within(dialog).getByRole("region", { name: "Гоблін 4" })).toBeTruthy();
  });

  it("гравець малює олівцем лінію для всіх і скасовує її", async () => {
    const { dialog, viewport, board } = openFullscreen(buildView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Малювання" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Блакитний" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Товста" }));
    swipe(viewport, [[40, 40], [120, 40], [200, 60]]);

    expect(mocks.saveSceneDrawingsAction).toHaveBeenCalledWith(7, 1, [expect.objectContaining({ color: "#38bdf8", width: "bold" })]);
    expect(board.querySelectorAll("path[stroke=\"#38bdf8\"]")).toHaveLength(1);
    await act(async () => {});

    fireEvent.click(within(within(dialog).getByRole("region", { name: "Малювання" })).getByRole("button", { name: "Скасувати" }));
    await act(async () => {});
    expect(mocks.removeSceneDrawingsAction).toHaveBeenCalledWith(7, 1, [501]);
    expect(board.querySelectorAll("path[stroke=\"#38bdf8\"]")).toHaveLength(0);
  });

  it("текст пишуть у панелі й ставлять дотиком на мапу", async () => {
    const { dialog, viewport, board } = openFullscreen(buildView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Текст" }));
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Текст для мапи" }), { target: { value: "Тут дракон" } });
    fireEvent.click(within(dialog).getByRole("radio", { name: "Вʼязь" }));
    swipe(viewport, [[100, 50]]);

    expect(mocks.saveSceneDrawingsAction).toHaveBeenCalledWith(7, 1, [expect.objectContaining({ shape: "text", label: { text: "Тут дракон", font: "ornate", effect: "outline" } })]);
    expect(board.querySelector("text")?.textContent).toBe("Тут дракон");
    expect((within(dialog).getByRole("textbox", { name: "Текст для мапи" }) as HTMLTextAreaElement).value).toBe("");
    await act(async () => {});
  });

  it("дотик без тексту запамʼятовує місце, а наступний ставить написане туди", async () => {
    const { dialog, viewport, board } = openFullscreen(buildView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Текст" }));
    const words = within(dialog).getByRole("textbox", { name: "Текст для мапи" });
    swipe(viewport, [[100, 50]]);
    expect(mocks.saveSceneDrawingsAction).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(words);
    fireEvent.change(words, { target: { value: "Брама" } });
    expect(board.querySelector("text")?.textContent).toBe("Брама");

    swipe(viewport, [[300, 150]]);
    const [[placed]] = mocks.saveSceneDrawingsAction.mock.lastCall!.slice(2);
    expect(placed).toMatchObject({ shape: "text", label: { text: "Брама" } });
    expect(placed.points[0]).toEqual({ x: 0.25, y: 0.25 });
    expect((words as HTMLTextAreaElement).value).toBe("");
    await act(async () => {});
  });

  it("в інструменті «Текст» свій напис тягнуть і відкривають дотиком, а дотик повз нього знімає вибір", async () => {
    const sign = { id: 9, userId: 2, shape: "text" as const, isFilled: false, fillOpacity: 1, color: "#ffffff", width: "thin" as const, label: { text: "Брама", font: "plain" as const, effect: "outline" as const }, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1, points: [{ x: 0.4, y: 0.4 }, { x: 0.4, y: 0.6 }] };
    const { dialog, viewport, board } = openFullscreen(buildView({ grid, drawings: [sign] }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Текст" }));
    const text = within(board).getByRole("button", { name: "Текст «Брама»" });
    fireEvent.pointerDown(text, { button: 0, clientX: 180, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 220, clientY: 120, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 220, clientY: 120, pointerId: 1 });
    const [[moved]] = mocks.changeSceneDrawingsAction.mock.lastCall!.slice(2);
    expect(moved.id).toBe(9);
    expect(moved.stroke.points[0].x).toBeCloseTo(0.5, 5);
    expect(moved.stroke.points[0].y).toBeCloseTo(0.5, 5);
    expect(within(dialog).getByRole("button", { name: "Поворот: більше" })).toBeTruthy();
    await act(async () => {});

    swipe(viewport, [[40, 180]]);
    expect(mocks.saveSceneDrawingsAction).not.toHaveBeenCalled();
    expect(within(dialog).queryByRole("button", { name: "Поворот: більше" })).toBeNull();
  });

  it("гравець торкається своєї лінії, змінює її в панелі й видаляє клавішею; чужа не вибирається", async () => {
    const drawings = [
      { id: 9, userId: 2, shape: "line" as const, isFilled: false, fillOpacity: 1, color: "sky", width: "bold" as const, label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1, points: [{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }] },
      { id: 10, userId: 3, shape: "line" as const, isFilled: false, fillOpacity: 1, color: "red", width: "thin" as const, label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1, points: [{ x: 0.1, y: 0.2 }, { x: 0.9, y: 0.2 }] },
    ];
    const { dialog, viewport } = openFullscreen(buildView({ grid, drawings }));
    swipe(viewport, [[200, 40]]);
    expect(within(dialog).queryByRole("region", { name: "Лінія" })).toBeNull();
    swipe(viewport, [[200, 100]]);
    const panel = within(within(dialog).getByRole("region", { name: "Лінія" }));
    fireEvent.click(panel.getByRole("button", { name: "Поворот: більше" }));
    expect(mocks.changeSceneDrawingsAction).toHaveBeenCalledWith(7, 1, [{ id: 9, stroke: expect.objectContaining({ rotation: 15, points: drawings[0].points }) }]);
    await act(async () => {});
    fireEvent.keyDown(window, { key: "Delete" });
    expect(mocks.removeSceneDrawingsAction).toHaveBeenCalledWith(7, 1, [9]);
    await act(async () => {});
  });

  it("майстер торкається тексту й змінює його слова, розмір і шар", async () => {
    const sign = { id: 9, userId: 2, shape: "text" as const, isFilled: false, fillOpacity: 1, color: "#ffffff", width: "thin" as const, label: { text: "Брама", font: "plain" as const, effect: "outline" as const }, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1, points: [{ x: 0.4, y: 0.4 }, { x: 0.4, y: 0.6 }] };
    const { dialog, viewport } = openFullscreen(gmView({ grid, drawings: [sign] }));
    swipe(viewport, [[180, 110]]);
    const panel = within(within(dialog).getByRole("region", { name: "Текст" }));
    const words = panel.getByRole("textbox", { name: "Текст для мапи" });
    fireEvent.change(words, { target: { value: "Стара брама" } });
    expect(mocks.changeSceneDrawingsAction).not.toHaveBeenCalled();
    fireEvent.blur(words);
    expect(mocks.changeSceneDrawingsAction).toHaveBeenLastCalledWith(7, 1, [{ id: 9, stroke: expect.objectContaining({ label: { ...sign.label, text: "Стара брама" } }) }]);
    await act(async () => {});
    const size = panel.getByRole("slider", { name: /Розмір/ });
    fireEvent.change(size, { target: { value: "50" } });
    fireEvent.pointerUp(size);
    const [[resized]] = mocks.changeSceneDrawingsAction.mock.lastCall!.slice(2);
    expect(resized.stroke.points[1].y - resized.stroke.points[0].y).toBeCloseTo(0.1, 2);
    await act(async () => {});
    fireEvent.click(panel.getByRole("button", { name: "Наперед" }));
    await act(async () => {});
    fireEvent.click(panel.getByRole("button", { name: "Копія" }));
    expect(mocks.saveSceneDrawingsAction).toHaveBeenCalledWith(7, 1, [expect.objectContaining({ label: { ...sign.label, text: "Стара брама" } })]);
    await act(async () => {});
  });

  it("повторена лінія зберігається наново, і наступне скасування прибирає вже її", async () => {
    const { dialog, viewport, board } = openFullscreen(buildView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Малювання" }));
    swipe(viewport, [[40, 40], [120, 40], [200, 60]]);
    await act(async () => {});
    const panel = within(within(dialog).getByRole("region", { name: "Малювання" }));
    fireEvent.click(panel.getByRole("button", { name: "Скасувати" }));
    await act(async () => {});

    mocks.saveSceneDrawingsAction.mockResolvedValueOnce({ ok: true, value: { ids: [502] } });
    fireEvent.click(panel.getByRole("button", { name: "Повторити" }));
    await act(async () => {});
    expect(mocks.saveSceneDrawingsAction).toHaveBeenCalledTimes(2);
    expect(board.querySelectorAll("path[stroke=\"#ef4444\"]")).toHaveLength(1);

    fireEvent.click(panel.getByRole("button", { name: "Скасувати" }));
    await act(async () => {});
    expect(mocks.removeSceneDrawingsAction).toHaveBeenLastCalledWith(7, 1, [502]);
  });

  it("повтор стирання знову прибирає повернуті лінії", async () => {
    const drawings = [{ id: 9, userId: 2, shape: "line" as const, isFilled: false, fillOpacity: 1, color: "sky", width: "bold" as const, label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1, points: [{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }] }];
    mocks.saveSceneDrawingsAction.mockResolvedValueOnce({ ok: true, value: { ids: [601] } });
    const { dialog } = openFullscreen(buildView({ grid, drawings }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Малювання" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Стерти мої" }));
    const panel = within(within(dialog).getByRole("region", { name: "Малювання" }));
    fireEvent.click(panel.getByRole("button", { name: "Скасувати" }));
    await act(async () => {});
    fireEvent.click(panel.getByRole("button", { name: "Повторити" }));
    await act(async () => {});
    expect(mocks.removeSceneDrawingsAction).toHaveBeenLastCalledWith(7, 1, [601]);
  });

  it("гравець стирає лише свої лінії, а майстер — усі; в архіві олівця немає", () => {
    const drawings = [
      { id: 9, userId: 2, shape: "line" as const, isFilled: false, fillOpacity: 1, color: "sky", width: "bold" as const, label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1, points: [{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }] },
      { id: 10, userId: 3, shape: "line" as const, isFilled: false, fillOpacity: 1, color: "red", width: "thin" as const, label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1, points: [{ x: 0.1, y: 0.2 }, { x: 0.9, y: 0.2 }] },
    ];
    const { dialog } = openFullscreen(buildView({ grid, drawings }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Малювання" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Стерти мої" }));
    expect(mocks.removeSceneDrawingsAction).toHaveBeenCalledWith(7, 1, "all");
    expect((within(dialog).getByRole("button", { name: "Стерти мої" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();

    const gm = openFullscreen(gmView({ grid, drawings }));
    fireEvent.click(within(gm.dialog).getByRole("button", { name: "Малювання" }));
    fireEvent.click(within(gm.dialog).getByRole("button", { name: "Стерти все" }));
    expect(mocks.removeSceneDrawingsAction).toHaveBeenLastCalledWith(7, 1, "all");
    cleanup();

    openFullscreen(buildView({ grid, drawings, isArchived: true }));
    expect(screen.queryByRole("button", { name: "Малювання" })).toBeNull();
  });

  it("скасоване «Стерти все» повертає 120 ліній запитами по 50", async () => {
    const drawings = Array.from({ length: 120 }, (_, index) => ({ id: index + 1, userId: 2, shape: "line" as const, isFilled: false, fillOpacity: 1, color: "red", width: "thin" as const, label: null, rotation: 0, sortOrder: 0, isHidden: false, widthScale: 1, points: [{ x: 0.1, y: 0.5 }, { x: 0.9, y: 0.5 }] }));
    const { dialog } = openFullscreen(gmView({ grid, drawings }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Малювання" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Стерти все" }));
    fireEvent.click(within(within(dialog).getByRole("region", { name: "Малювання" })).getByRole("button", { name: "Скасувати" }));
    await act(async () => {});
    await act(async () => {});

    expect(mocks.saveSceneDrawingsAction.mock.calls.map(([, , strokes]) => strokes.length)).toEqual([50, 50, 20]);
  });
  it("стіна місцевості росте від точки, де майстер почав тягнути, а чернетка лежить під сіткою", async () => {
    const { dialog, viewport, board } = openFullscreen(gmView({ grid, viewedSceneId: 90 }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Місцевість" }));
    fireEvent.click(within(dialog).getByRole("radio", { name: "Стіна" }));
    const readCorners = () => [...board.querySelectorAll<HTMLElement>("span.bg-amber-100")].map(({ style }) => [style.left, style.top]);

    fireEvent.pointerDown(viewport, { button: 0, clientX: 40, clientY: 40, pointerId: 1 });
    expect(readCorners()).toEqual([["10%", "20%"]]);
    fireEvent.pointerMove(viewport, { clientX: 200, clientY: 40, pointerId: 1 });
    expect(readCorners()).toEqual([["10%", "20%"], ["50%", "20%"]]);
    const draft = board.querySelector("[data-terrain-draft]")!;
    const gridLines = board.querySelector("path.stroke-white")!;
    expect(draft.compareDocumentPosition(gridLines) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.pointerUp(viewport, { clientX: 200, clientY: 40, pointerId: 1 });
    await act(async () => {});
    expect(readCorners()).toEqual([]);
    expect(mocks.editSceneTerrainAction).toHaveBeenCalledTimes(1);
    expect(mocks.editSceneTerrainAction).toHaveBeenLastCalledWith(7, 90, { removedIds: [], put: [expect.objectContaining({ kind: "wall", points: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.2 }] })] });
  });

  it("істот і НІПів майстер додає з «Розмістити»; кнопка рахує тих, хто чекає", () => {
    const { dialog } = openFullscreen(gmView({ grid, creatures: [goblin(51, 1), goblin(52, 2, { x: 0.5, y: 0.5 })] }));
    expect(within(dialog).queryByRole("button", { name: "Додати істот" })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: /^Розмістити\s*, чекають поза мапою:\s*1$/ }));
    expect(within(dialog).getByRole("button", { name: "Додати істот" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "НІП" })).toBeTruthy();
    expect(within(dialog).getByRole("list", { name: "Істоти поза мапою" })).toBeTruthy();
  });

  it("«Розмістити» рахує героя, який бачить цю мапу без токена; героя з іншої мапи — ні", () => {
    const onScene = (sceneId: number) => ({ ...member(2, "PLAYER", "Арвен"), sceneId });
    const { dialog } = openFullscreen(gmView({ grid, members: [member(1, "GM", null), onScene(1), { ...onScene(2), heroId: 3, userId: 3 }] }));
    expect(within(dialog).getByRole("button", { name: /^Розмістити\s*, чекають поза мапою:\s*1$/ })).toBeTruthy();
  });

  it("гравець ставить свого героя з кута мапи; чужих там не видно", () => {
    render(<GameRoomMap view={buildView()} />);
    const tray = within(screen.getByRole("group", { name: "Ваш герой поза мапою" }));
    expect(tray.getAllByRole("button")).toHaveLength(1);
  });

  it("майстер обводить кімнату рамкою й врізає двері; скасування повертає цілу стіну, а гравець інструмента не має", async () => {
    const { dialog, viewport, board } = openFullscreen(gmView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Стіни" }));
    const panel = within(within(dialog).getByRole("region", { name: "Стіни" }));
    fireEvent.click(panel.getByRole("radio", { name: "Кімната" }));
    swipe(viewport, [[40, 40], [120, 80], [200, 120]]);
    await act(async () => {});
    const room = { kind: "wall", isOpen: false, lock: "none", isCurtained: false, points: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.2 }, { x: 0.5, y: 0.6 }, { x: 0.1, y: 0.6 }, { x: 0.1, y: 0.2 }] };
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, { removedIds: [], added: [room] });

    mocks.editSceneWallsAction.mockResolvedValueOnce({ ok: true, value: { ids: [602, 603, 604] } });
    fireEvent.click(panel.getByRole("radio", { name: "Двері" }));
    swipe(viewport, [[80, 40]]);
    swipe(viewport, [[120, 40]]);
    await act(async () => {});
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, { removedIds: [601], added: [expect.objectContaining({ kind: "wall" }), expect.objectContaining({ kind: "wall" }), { kind: "door", isOpen: false, lock: "none", isCurtained: false, points: [{ x: 0.2, y: 0.2 }, { x: 0.3, y: 0.2 }] }] });
    expect(board.querySelectorAll("path.stroke-sky-300")).toHaveLength(1);

    mocks.editSceneWallsAction.mockResolvedValueOnce({ ok: true, value: { ids: [605] } });
    fireEvent.click(panel.getByRole("button", { name: "Скасувати" }));
    await act(async () => {});
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, { removedIds: [602, 603, 604], added: [room] });
    expect(board.querySelectorAll("path.stroke-sky-300")).toHaveLength(0);

    cleanup();
    const player = openFullscreen(buildView({ grid }));
    expect(within(player.dialog).queryByRole("button", { name: "Стіни" })).toBeNull();
  });

  it("протягнутий палець малює стіну й двері одним рухом, як лінію", async () => {
    const { dialog, viewport } = openFullscreen(gmView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Стіни" }));
    const panel = within(within(dialog).getByRole("region", { name: "Стіни" }));
    mocks.editSceneWallsAction.mockResolvedValueOnce({ ok: true, value: { ids: [801] } });
    swipe(viewport, [[40, 40], [120, 40], [200, 40]]);
    await act(async () => {});
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, { removedIds: [], added: [{ kind: "wall", isOpen: false, lock: "none", isCurtained: false, points: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.2 }] }] });
    expect(panel.queryByRole("button", { name: "Завершити стіну" })).toBeNull();

    mocks.editSceneWallsAction.mockResolvedValueOnce({ ok: true, value: { ids: [802, 803, 804] } });
    fireEvent.click(panel.getByRole("radio", { name: "Двері" }));
    swipe(viewport, [[80, 40], [120, 40]]);
    await act(async () => {});
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, { removedIds: [801], added: [expect.objectContaining({ kind: "wall" }), expect.objectContaining({ kind: "wall" }), { kind: "door", isOpen: false, lock: "none", isCurtained: false, points: [{ x: 0.2, y: 0.2 }, { x: 0.3, y: 0.2 }] }] });
  });

  it("поки стіна малюється, Ctrl+Z прибирає її останній кут, а не попередню правку", async () => {
    const { dialog, viewport } = openFullscreen(gmView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Туман" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Сховати все" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Стіни" }));
    const panel = within(within(dialog).getByRole("region", { name: "Стіни" }));
    swipe(viewport, [[40, 40]]);
    swipe(viewport, [[200, 40]]);
    swipe(viewport, [[200, 120]]);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    mocks.editSceneWallsAction.mockResolvedValueOnce({ ok: true, value: { ids: [701] } });
    fireEvent.click(panel.getByRole("button", { name: "Завершити стіну" }));
    await act(async () => {});
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, { removedIds: [], added: [{ kind: "wall", isOpen: false, lock: "none", isCurtained: false, points: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.2 }] }] });
    expect(mocks.changeSceneFogAction).toHaveBeenCalledTimes(1);

    mocks.editSceneWallsAction.mockResolvedValueOnce({ ok: true, value: { ids: [] } });
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await act(async () => {});
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, { removedIds: [701], added: [] });
  });

  it("стіна зберігається без «Готово»: при зміні інструмента, режиму й Enter; повторний дотик в останній кут її не завершує", async () => {
    const { dialog, viewport } = openFullscreen(gmView({ grid }));
    const openWalls = () => fireEvent.click(within(dialog).getByRole("button", { name: "Стіни" }));
    const corner = { x: 0.1, y: 0.2 };
    const wallTo = (...points: TokenPosition[]) => ({ removedIds: [], added: [{ kind: "wall", isOpen: false, lock: "none", isCurtained: false, points: [corner, ...points] }] });
    openWalls();
    swipe(viewport, [[40, 40]]);
    swipe(viewport, [[200, 40]]);
    fireEvent.click(within(dialog).getByRole("button", { name: "Світло" }));
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, wallTo({ x: 0.5, y: 0.2 }));

    openWalls();
    swipe(viewport, [[40, 40]]);
    swipe(viewport, [[40, 120]]);
    fireEvent.click(within(within(dialog).getByRole("region", { name: "Стіни" })).getByRole("radio", { name: "Кімната" }));
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, wallTo({ x: 0.1, y: 0.6 }));

    fireEvent.click(within(within(dialog).getByRole("region", { name: "Стіни" })).getByRole("radio", { name: "Стіна" }));
    swipe(viewport, [[40, 40]]);
    swipe(viewport, [[120, 120]]);
    swipe(viewport, [[120, 120]]);
    expect(mocks.editSceneWallsAction).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(window, { key: "Enter" });
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, wallTo({ x: 0.3, y: 0.6 }));
    expect(mocks.editSceneWallsAction).toHaveBeenCalledTimes(3);
    await act(async () => {});
  });

  it("Delete прибирає вибрану в «Правці» стіну", async () => {
    const wall = { id: 5, kind: "wall" as const, isOpen: false, lock: "none" as const, isCurtained: false, points: [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.2 }] };
    const { dialog, viewport } = openFullscreen(gmView({ grid, walls: [wall] }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Стіни" }));
    fireEvent.click(within(within(dialog).getByRole("region", { name: "Стіни" })).getByRole("radio", { name: "Правка" }));
    fireEvent.keyDown(window, { key: "Delete" });
    expect(mocks.editSceneWallsAction).not.toHaveBeenCalled();
    swipe(viewport, [[120, 40]]);
    mocks.editSceneWallsAction.mockResolvedValueOnce({ ok: true, value: { ids: [] } });
    fireEvent.keyDown(window, { key: "Delete" });
    expect(mocks.editSceneWallsAction).toHaveBeenLastCalledWith(7, 1, { removedIds: [5], added: [] });
    await act(async () => {});
  });

  it("Ctrl+Z повертає двері, хіти, стани й сітку, як були до правки майстра", async () => {
    const door = { id: 9, kind: "door" as const, isOpen: false, lock: "none" as const, isCurtained: false, points: [{ x: 0.2, y: 0.2 }, { x: 0.3, y: 0.2 }] };
    const wounded = { ...goblin(81, 1, { x: 0.5, y: 0.5 }), hitPoints: { current: 7, max: 10 }, conditions: { conditions: ["poisoned" as const], exhaustionLevel: 2 } };
    const { dialog } = openFullscreen(gmView({ grid, walls: [door], creatures: [wounded] }));
    const undo = () => act(async () => void fireEvent.keyDown(window, { key: "z", ctrlKey: true }));

    openMenu(within(dialog).getByRole("button", { name: "Звичайні двері, зачинені" }));
    await act(async () => fireEvent.click(await screen.findByRole("menuitem", { name: "Відчинити двері" })));
    await undo();
    expect(mocks.changeSceneOpeningAction).toHaveBeenLastCalledWith(7, 1, 9, { isOpen: false });

    fireEvent.click(within(dialog).getByRole("button", { name: "Сітка" }));
    fireEvent.change(within(dialog).getByRole("slider", { name: /Непрозорість/ }), { target: { value: "0.6" } });
    fireEvent.change(within(dialog).getByRole("slider", { name: /Непрозорість/ }), { target: { value: "0.8" } });
    await act(() => new Promise((resolve) => setTimeout(resolve, 500)));
    expect(mocks.changeSceneGridAction).toHaveBeenCalledTimes(1);
    await undo();
    expect(mocks.changeSceneGridAction).toHaveBeenLastCalledWith(7, 1, grid);
    fireEvent.click(within(dialog).getByRole("button", { name: "Закрити інструмент" }));

    tapTwice(within(dialog).getByRole("button", { name: /«Гоблін 1»/ }));
    const statblock = screen.getByRole("dialog", { name: "Гоблін 1" });
    const hitPoints = within(statblock).getByRole("region", { name: "Хіти" });
    fireEvent.change(within(hitPoints).getByLabelText("Шкода"), { target: { value: "50" } });
    await act(async () => fireEvent.click(within(hitPoints).getByRole("button", { name: "Застосувати" })));
    await undo();
    expect(mocks.changeMapCreatureHitPointsAction).toHaveBeenLastCalledWith(7, 81, { kind: "heal", amount: 7 });

    const conditions = within(statblock).getByRole("region", { name: "Стани" });
    await act(async () => fireEvent.click(within(conditions).getByRole("button", { name: "Отруєний" })));
    await act(async () => fireEvent.click(within(conditions).getByRole("button", { name: "Рівень 4" })));
    await undo();
    expect(mocks.changeMapCreatureConditionsAction).toHaveBeenLastCalledWith(7, 81, { kind: "exhaustion", level: 2 });
    await undo();
    expect(mocks.changeMapCreatureConditionsAction).toHaveBeenLastCalledWith(7, 81, { kind: "toggle", condition: "poisoned", isActive: true });
    await act(async () => void fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true }));
    expect(mocks.changeMapCreatureConditionsAction).toHaveBeenLastCalledWith(7, 81, { kind: "toggle", condition: "poisoned", isActive: false });
  });

  it("майстер відчиняє двері й міняє їхній вид через меню значка, а вікно — зачиняє штору", async () => {
    const door = { id: 9, kind: "door" as const, isOpen: false, lock: "none" as const, isCurtained: false, points: [{ x: 0.2, y: 0.2 }, { x: 0.3, y: 0.2 }] };
    const window = { ...door, id: 10, kind: "window" as const, points: [{ x: 0.6, y: 0.2 }, { x: 0.7, y: 0.2 }] };
    const { dialog } = openFullscreen(gmView({ grid, walls: [door, window] }));
    openMenu(within(dialog).getByRole("button", { name: "Звичайні двері, зачинені" }));
    await act(async () => fireEvent.click(await screen.findByRole("menuitem", { name: "Відчинити двері" })));
    expect(mocks.changeSceneOpeningAction).toHaveBeenCalledWith(7, 1, 9, { isOpen: true });

    openMenu(within(dialog).getByRole("button", { name: "Звичайні двері, відчинені" }));
    await act(async () => fireEvent.click(await screen.findByRole("menuitemradio", { name: /Секретні/ })));
    expect(mocks.changeSceneOpeningAction).toHaveBeenLastCalledWith(7, 1, 9, { lock: "secret" });
    expect(within(dialog).getByRole("button", { name: "Секретні двері, відчинені" })).toBeTruthy();

    openMenu(within(dialog).getByRole("button", { name: "Вікно, зачинене" }));
    await act(async () => fireEvent.click(await screen.findByRole("menuitem", { name: "Засунути штору" })));
    expect(mocks.changeSceneOpeningAction).toHaveBeenLastCalledWith(7, 1, 10, { isCurtained: true });
    expect(within(dialog).getByRole("button", { name: "Вікно, зачинене, за шторою" })).toBeTruthy();
  });

  it("гравець відчиняє звичайні двері дотиком, у замкнені не проходить, а значків вікон не бачить", async () => {
    const door = { id: 9, kind: "door" as const, isOpen: false, lock: "none" as const, isCurtained: false, points: [{ x: 0.2, y: 0.2 }, { x: 0.3, y: 0.2 }] };
    const locked = { ...door, id: 11, lock: "locked" as const, points: [{ x: 0.2, y: 0.6 }, { x: 0.3, y: 0.6 }] };
    const window = { ...door, id: 10, kind: "window" as const, points: [{ x: 0.6, y: 0.2 }, { x: 0.7, y: 0.2 }] };
    const { dialog } = openFullscreen(buildView({ grid, walls: [door, locked, window] }));
    expect(within(dialog).queryByRole("button", { name: /Вікно/ })).toBeNull();

    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Звичайні двері, зачинені" })));
    expect(mocks.changeSceneOpeningAction).toHaveBeenCalledWith(7, 1, 9, { isOpen: true });
    expect(within(dialog).getByRole("button", { name: "Звичайні двері, відчинені" })).toBeTruthy();

    mocks.changeSceneOpeningAction.mockClear();
    fireEvent.click(within(dialog).getByRole("button", { name: "Замкнені двері, зачинені" }));
    expect(toast).toHaveBeenCalledWith("Двері замкнені — відімкнути може майстер");
    expect(mocks.changeSceneOpeningAction).not.toHaveBeenCalled();
  });

  it("у темряві гравець бачить гобліна лише в світлі й без стіни між ним і героєм, а майстер бачить завжди", () => {
    const farGoblin = goblin(5, 1, { x: 0.875, y: 0.55 });
    const torch = { id: 1, at: { x: 0.875, y: 0.55 }, brightFeet: 20, dimFeet: 20, isOn: true, look: DEFAULT_LIGHT_LOOK };
    const wall = [{ x: 0.7, y: 0 }, { x: 0.7, y: 1 }];
    const members = [member(1, "GM", null), member(2, "PLAYER", "Арвен", { x: 0.5, y: 0.5 })];
    const isGoblinShown = (view: GameSessionView) => {
      const { dialog } = openFullscreen(view);
      const isShown = dialog.querySelector('[title="Гоблін 1"]') !== null;
      cleanup();
      return isShown;
    };

    expect(isGoblinShown(buildView({ grid, lighting: "dark", creatures: [farGoblin], members }))).toBe(false);
    expect(isGoblinShown(buildView({ grid, lighting: "dark", creatures: [farGoblin], members, lights: [torch] }))).toBe(true);
    expect(isGoblinShown(buildView({ grid, lighting: "dark", creatures: [farGoblin], members, lights: [torch], walls: [asWall(wall)] }))).toBe(false);
    expect(isGoblinShown(buildView({ grid, lighting: "off", creatures: [farGoblin], members, walls: [asWall(wall)] }))).toBe(true);
    expect(isGoblinShown(gmView({ grid, lighting: "dark", creatures: [farGoblin], members }))).toBe(true);
  });

  it("токен показує вогник лише коли несе світло в освітленій сцені", () => {
    const hero = { ...member(2, "PLAYER", "Арвен", { x: 0.5, y: 0.5 }), light: { brightFeet: 20, dimFeet: 20 } };
    const view = buildView({ grid, members: [hero], lighting: "dark" });
    const { dialog } = openFullscreen(view);
    expect(within(dialog).getByRole("img", { name: "Несе джерело світла" })).toBeTruthy();
    cleanup();
    const unlit = openFullscreen({ ...view, lighting: "off" }).dialog;
    expect(within(unlit).queryByRole("img", { name: "Несе джерело світла" })).toBeNull();
  });

  it("у темряві чи тумані гравець отримує мапу лише крізь маску видимого, а майстер — звичайну картинку", () => {
    const members = [member(1, "GM", null), member(2, "PLAYER", "Арвен", { x: 0.5, y: 0.5 })];
    const findMaskedMap = (dialog: HTMLElement) => dialog.querySelector('canvas[data-map-raster="seen"]');
    const findMaskSource = (dialog: HTMLElement) => findMaskedMap(dialog)?.nextElementSibling?.querySelector("svg");
    const isPlainMapShown = (dialog: HTMLElement) => !within(dialog).getByRole("img", { name: "Мапа сцени" }).classList.contains("invisible");

    const dark = openFullscreen(buildView({ grid, lighting: "dark", members })).dialog;
    expect(isPlainMapShown(dark)).toBe(false);
    expect(findMaskSource(dark)?.querySelector("svg > rect[mask]")?.getAttribute("mask")).toMatch(/^url\(#/);
    cleanup();

    const fogged = openFullscreen(buildView({ grid, fog: { areas: [] }, members })).dialog;
    expect(isPlainMapShown(fogged)).toBe(false);
    expect(findMaskSource(fogged)?.querySelector("svg > g[mask]")?.getAttribute("mask")).toMatch(/^url\(#/);
    cleanup();

    const gm = openFullscreen(gmView({ grid, lighting: "dark", fog: { areas: [] }, members })).dialog;
    expect(isPlainMapShown(gm)).toBe(true);
    expect(findMaskedMap(gm)).toBeNull();
  });

  it("гравець без героя на мапі в темряві бачить підказку, а не мапу", () => {
    const { dialog } = openFullscreen(buildView({ grid, lighting: "dark", members: [member(1, "GM", null), member(2, "PLAYER", "Арвен")] }));
    expect(within(dialog).getByText("Поставте героя на мапу, щоб бачити")).toBeTruthy();
  });

  describe("зір кожного героя", () => {
    const farGoblin = goblin(5, 1, { x: 0.875, y: 0.55 });
    const seeingHeroes = () => [member(1, "GM", null), member(2, "PLAYER", "Арвен", { x: 0.1, y: 0.55 }), { ...member(3, "PLAYER", "Торин", { x: 0.8, y: 0.55 }), darkvisionFeet: 60 }];
    const darkScene = { grid, lighting: "dark" as const, creatures: [farGoblin] };
    const isGoblinShown = (dialog: HTMLElement) => dialog.querySelector('[title="Гоблін 1"]') !== null;

    it("гравець бачить лише очима свого героя, а глядач без героя — очима партії", () => {
      expect(isGoblinShown(openFullscreen(buildView({ ...darkScene, members: seeingHeroes() })).dialog)).toBe(false);
      cleanup();
      expect(isGoblinShown(openFullscreen(buildView({ ...darkScene, myUserId: 4, myPersId: null, myPersIds: [], members: seeingHeroes() })).dialog)).toBe(true);
    });

    it("майстер дивиться очима вибраного героя через Ctrl+L, рамка вибору зникає, а повторне Ctrl+L повертає повний огляд", () => {
      const { dialog } = openFullscreen(gmView({ ...darkScene, members: seeingHeroes() }));
      expect(isGoblinShown(dialog)).toBe(true);

      tap(within(dialog).getByRole("button", { name: /Токен «Арвен»/ }));
      expect(within(dialog).getByRole("button", { name: /^Повернути: тягніть/ })).toBeTruthy();
      fireEvent.keyDown(window, { code: "KeyL", ctrlKey: true });
      expect(isGoblinShown(dialog)).toBe(false);
      expect(within(dialog).queryByRole("button", { name: /^Повернути: тягніть/ })).toBeNull();

      fireEvent.click(within(dialog).getByRole("button", { name: "Світло" }));
      expect(within(dialog).getByRole("button", { name: /Вийти з погляду: Арвен/ }).getAttribute("aria-pressed")).toBe("true");
      fireEvent.keyDown(window, { code: "KeyL", ctrlKey: true });
      expect(isGoblinShown(dialog)).toBe(true);
    });

    it("кнопка з оком без вибраного героя вимкнена, а Ctrl+L підказує, що вибрати", () => {
      const { dialog } = openFullscreen(gmView({ ...darkScene, members: seeingHeroes() }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Світло" }));
      expect((within(within(dialog).getByRole("region", { name: "Світло" })).getByRole("button", { name: /^Очима героя/ }) as HTMLButtonElement).disabled).toBe(true);
      fireEvent.keyDown(window, { code: "KeyL", ctrlKey: true });
      expect(toast).toHaveBeenCalledWith("Виберіть героя на мапі, тоді — око або Ctrl+L");
    });

    it("у панелі «Світло» майстер вибирає героя й натискає око — бачить те, що бачить герой", () => {
      const { dialog } = openFullscreen(gmView({ ...darkScene, members: seeingHeroes() }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Світло" }));
      tap(within(dialog).getByRole("button", { name: /Токен «Арвен»/ }));
      fireEvent.click(within(dialog).getByRole("button", { name: /Очима: Арвен/ }));
      expect(isGoblinShown(dialog)).toBe(false);
      fireEvent.click(within(dialog).getByRole("button", { name: "Очима: Арвен · вийти" }));
      expect(isGoblinShown(dialog)).toBe(true);
      expect(within(dialog).queryByRole("button", { name: "Очима: Арвен · вийти" })).toBeNull();
    });

    it("рейка вмикає огляд вибраного героя і приховує інших героїв за стіною та поза світлом", () => {
      const heroAt = { x: 0.1, y: 0.55 };
      const farAt = { x: 0.8, y: 0.55 };
      const members = [...seeingHeroes(), member(4, "PLAYER", "Ліра", { x: 0.3, y: 0.55 }), member(5, "PLAYER", "Нія", { x: 0.4, y: 0.8 })];
      const lights = [heroAt, farAt, { x: 0.3, y: 0.55 }].map((at, index) => ({ id: index + 1, at, brightFeet: 5, dimFeet: 0, isOn: true, look: DEFAULT_LIGHT_LOOK }));
      const wall = asWall([{ x: 0.7, y: 0 }, { x: 0.7, y: 1 }]);
      const { dialog } = openFullscreen(gmView({ ...darkScene, members, lights, walls: [wall] }));
      const findHero = (name: string) => within(dialog).queryByRole("button", { name: new RegExp(`Токен «${name}»`) });
      const eye = within(within(dialog).getByRole("toolbar", { name: "Інструменти мапи" })).getByRole("button", { name: "Очима героя" });
      expect(findHero("Торин")).toBeTruthy();
      fireEvent.click(eye);
      fireEvent.click(within(screen.getByRole("dialog", { name: "Очима якого героя?" })).getByRole("button", { name: "Арвен" }));
      const activeEye = within(within(dialog).getByRole("toolbar", { name: "Інструменти мапи" })).getByRole("button", { name: "Очима героя" });
      expect(activeEye.getAttribute("aria-pressed")).toBe("true");
      expect(findHero("Арвен")).toBeTruthy();
      expect(findHero("Ліра")).toBeTruthy();
      expect(findHero("Торин")).toBeNull();
      expect(findHero("Нія")).toBeNull();
      fireEvent.click(activeEye);
      expect(findHero("Торин")).toBeTruthy();
      expect(findHero("Нія")).toBeTruthy();
    });

    it("темний зір фарбує сцену стилем кампанії, а майстер міняє стиль для всіх", async () => {
      const mine = [member(1, "GM", null), { ...member(2, "PLAYER", "Арвен", { x: 0.8, y: 0.55 }), darkvisionFeet: 60 }];
      const { dialog } = openFullscreen(buildView({ ...darkScene, darkvisionLook: "dim", members: mine }));
      expect(dialog.querySelector('[data-darkvision="dim"]')).not.toBeNull();
      cleanup();

      const gm = openFullscreen(gmView({ ...darkScene, members: mine })).dialog;
      fireEvent.click(within(gm).getByRole("button", { name: "Світло" }));
      expect(within(gm).getByRole("heading", { name: "Відтінок мапи" })).toBeTruthy();
      expect(within(gm).getByRole("heading", { name: "Вигляд темного зору" })).toBeTruthy();
      const darkvision = within(within(gm).getByRole("radiogroup", { name: "Вигляд темного зору" }));
      await act(async () => fireEvent.click(darkvision.getByRole("radio", { name: "Тепловізор" })));
      expect(mocks.setDarkvisionLookAction).toHaveBeenCalledWith(7, "heat");
      expect(darkvision.getByRole("radio", { name: "Тепловізор" }).getAttribute("aria-checked")).toBe("true");
    });
  });

  it("гравець не проводить героя крізь стіну, але обходить її й проходить відчинені двері; майстра стіни не спиняють", () => {
    const start = { x: 0.275, y: 0.55 };
    const wall = [{ x: 0.5, y: 0 }, { x: 0.5, y: 0.8 }];
    const members = [member(1, "GM", null), member(2, "PLAYER", "Арвен", start)];
    const walk = (view: GameSessionView, path: Array<[number, number]>) => {
      mocks.moveGameTokenAction.mockClear();
      const { dialog } = openFullscreen(view);
      const token = within(dialog).getByRole("button", { name: /Токен «Арвен»/ });
      fireEvent.pointerDown(token, { button: 0, clientX: 110, clientY: 110, pointerId: 1 });
      for (const [clientX, clientY] of path) fireEvent.pointerMove(token, { clientX, clientY, pointerId: 1 });
      const [clientX, clientY] = path.at(-1)!;
      fireEvent.pointerUp(token, { clientX, clientY, pointerId: 1 });
      cleanup();
      return mocks.moveGameTokenAction.mock.calls.at(-1)?.[3];
    };
    const throughWall: Array<[number, number]> = [[200, 110], [310, 110]];

    expect(walk(buildView({ grid, members, lighting: "bright", walls: [asWall(wall)] }), throughWall)).toEqual(start);
    expect(walk(buildView({ grid, members, lighting: "bright", walls: [asWall(wall)] }), [[110, 190], [310, 190], [310, 110]])).toEqual({ x: 0.775, y: 0.55 });
    expect(walk(buildView({ grid, members, lighting: "bright" }), throughWall)).toEqual({ x: 0.775, y: 0.55 });
    expect(walk(buildView({ grid, members, lighting: "off", walls: [asWall(wall)] }), throughWall)).toEqual({ x: 0.775, y: 0.55 });
    expect(walk(gmView({ grid, members, lighting: "bright", walls: [{ id: 3, kind: "wall", isOpen: false, lock: "none", isCurtained: false, points: wall }] }), throughWall)).toEqual({ x: 0.775, y: 0.55 });
  });

  it("поза боєм герой та істота стають туди, куди їх відпустили, а в бою чи за правилом кампанії — у центр клітинки; гравець може це змінити для себе", () => {
    const members = [member(1, "GM", null), member(2, "PLAYER", "Арвен", { x: 0.275, y: 0.55 })];
    const creatures = [goblin(5, 1, { x: 0.275, y: 0.55 })];
    const drop = (view: GameSessionView, name: RegExp, action: typeof mocks.moveGameTokenAction, argIndex: number) => {
      action.mockClear();
      const { dialog } = openFullscreen(view);
      const token = within(dialog).getByRole("button", { name });
      fireEvent.pointerDown(token, { button: 0, clientX: 110, clientY: 110, pointerId: 1 });
      fireEvent.pointerMove(token, { clientX: 203, clientY: 117, pointerId: 1 });
      fireEvent.pointerUp(token, { clientX: 203, clientY: 117, pointerId: 1 });
      cleanup();
      return action.mock.calls.at(-1)?.[argIndex];
    };
    const dropHero = (view: GameSessionView) => drop(view, /Токен «Арвен»/, mocks.moveGameTokenAction, 3);
    const dropGoblin = (view: GameSessionView) => drop(view, /Гоблін 1/, mocks.moveMapCreatureAction, 2);
    const combat = { sceneId: 1, round: 1, currentId: 1, combatants: [] };

    expect(dropHero(buildView({ grid, members }))).toEqual({ x: 0.5075, y: 0.585 });
    expect(dropHero(buildView({ grid, members, combat }))).toEqual({ x: 0.525, y: 0.55 });
    expect(dropGoblin(gmView({ grid, members, creatures }))).toEqual({ x: 0.5075, y: 0.585 });
    expect(dropGoblin(gmView({ grid, members, creatures, combat }))).toEqual({ x: 0.525, y: 0.55 });

    const gridRules = { ...buildView().houseRules, isMoveGridOutsideCombat: true };
    expect(dropHero(buildView({ grid, members, houseRules: gridRules }))).toEqual({ x: 0.525, y: 0.55 });
    useGameSessionStore.setState({ rollChoices: { isMoveGridOutsideCombat: false } });
    expect(dropHero(buildView({ grid, members, houseRules: gridRules }))).toEqual({ x: 0.5075, y: 0.585 });
    useGameSessionStore.setState({ rollChoices: {} });
  });

  it("гравець не розвідує, тягаючи героя: зір міняється лише після ходу", () => {
    const hiddenGoblin = goblin(5, 1, { x: 0.875, y: 0.3 });
    const wall = [{ x: 0.5, y: 0 }, { x: 0.5, y: 0.8 }];
    const members = [member(1, "GM", null), member(2, "PLAYER", "Арвен", { x: 0.275, y: 0.55 })];
    const { dialog } = openFullscreen(buildView({ grid, members, lighting: "dim", creatures: [hiddenGoblin], walls: [asWall(wall)] }));
    const isGoblinShown = () => dialog.querySelector('[title="Гоблін 1"]') !== null;
    const token = within(dialog).getByRole("button", { name: /Токен «Арвен»/ });

    fireEvent.pointerDown(token, { button: 0, clientX: 110, clientY: 110, pointerId: 1 });
    fireEvent.pointerMove(token, { clientX: 110, clientY: 190, pointerId: 1 });
    fireEvent.pointerMove(token, { clientX: 310, clientY: 190, pointerId: 1 });
    expect(isGoblinShown()).toBe(false);

    fireEvent.pointerUp(token, { clientX: 310, clientY: 190, pointerId: 1 });
    expect(isGoblinShown()).toBe(true);
  });

  it("майстер вмикає темряву й ставить смолоскип у центр видимої частини мапи", async () => {
    const { dialog } = openFullscreen(gmView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Світло" }));
    const panel = within(within(dialog).getByRole("region", { name: "Світло" }));
    fireEvent.click(panel.getByRole("radio", { name: "Темрява" }));
    expect(mocks.setSceneLightingAction).toHaveBeenLastCalledWith(7, 1, "dark");

    await act(async () => fireEvent.click(panel.getByRole("button", { name: /Смолоскип/ })));
    expect(mocks.saveSceneLightAction).toHaveBeenLastCalledWith(7, 1, null, { at: { x: 0.5, y: 0.5 }, brightFeet: 20, dimFeet: 20, isOn: true, look: DEFAULT_LIGHT_LOOK });
    expect(within(dialog).getByRole("button", { name: /Джерело світла 20\/20 фт/, pressed: true })).toBeTruthy();
    expect(panel.getByRole("group", { name: "Яскраве" })).toBeTruthy();
  });

  it("Delete прибирає вибране джерело світла, а без вибору нічого не чіпає", async () => {
    mocks.removeSceneLightsAction.mockResolvedValue({ ok: true, value: null });
    const light = { id: 701, at: { x: 0.5, y: 0.5 }, brightFeet: 20, dimFeet: 20, isOn: true, look: DEFAULT_LIGHT_LOOK };
    const { dialog } = openFullscreen(gmView({ grid, lighting: "dark", lights: [light] }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Світло" }));
    fireEvent.keyDown(window, { code: "Delete", key: "Delete" });
    expect(mocks.removeSceneLightsAction).not.toHaveBeenCalled();
    tap(within(dialog).getByRole("button", { name: /Джерело світла 20\/20 фт/ }));
    await act(async () => fireEvent.keyDown(window, { code: "Delete", key: "Delete" }));
    expect(mocks.removeSceneLightsAction).toHaveBeenCalledWith(7, 1, [701]);
  });

  it("майстер підіймає токен: цифра біля нього, дія на сервер і тінь збоку", async () => {
    const { dialog } = openFullscreen(gmView({ grid, creatures: [goblin(5, 1, { x: 0.5, y: 0.5 })] }));
    tap(within(dialog).getByRole("button", { name: /Гоблін 1/ }));
    const field = within(dialog).getByRole("textbox", { name: "Висота, фт" });
    fireEvent.change(field, { target: { value: "30" } });
    await act(async () => fireEvent.blur(field));
    expect(mocks.setMapCreatureElevationAction).toHaveBeenLastCalledWith(7, 5, 30);
    expect(within(dialog).getByRole("img", { name: "Висота +30" }).textContent).toBe("+30");
    await act(async () => fireEvent.click(within(dialog).getByRole("button", { name: "Висота, фт: менше" })));
    expect(mocks.setMapCreatureElevationAction).toHaveBeenLastCalledWith(7, 5, 25);
  });

  it("гравець бачить висоту чужого токена під мапою, але не міняє її", () => {
    const { dialog } = openFullscreen(buildView({ grid, creatures: [{ ...goblin(5, 1, { x: 0.2, y: 0.2 }), elevationFeet: -10 }] }));
    expect(within(dialog).getByRole("img", { name: "Висота −10" })).toBeTruthy();
    expect(within(dialog).queryByRole("textbox", { name: "Висота, фт" })).toBeNull();
  });

  it("перетягування свічки ставить її у точку на мапі й ігнорує падіння за її межами", async () => {
    const { dialog } = openFullscreen(gmView({ grid }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Світло" }));
    const candle = within(dialog).getByRole("button", { name: /^Свічка/ });

    drag(candle, { clientX: 10, clientY: 300 }, { clientX: 10, clientY: 250 });
    expect(mocks.saveSceneLightAction).not.toHaveBeenCalled();

    await act(async () => drag(candle, { clientX: 10, clientY: 300 }, { clientX: 100, clientY: 150 }));
    expect(mocks.saveSceneLightAction).toHaveBeenCalledTimes(1);
    expect(mocks.saveSceneLightAction).toHaveBeenCalledWith(7, 1, null, { at: { x: 0.25, y: 0.75 }, brightFeet: 5, dimFeet: 5, isOn: true, look: DEFAULT_LIGHT_LOOK });
  });
});

describe("поворот і розмір токена на мапі", () => {
  const dragHandle = (handle: HTMLElement, from: { clientX: number; clientY: number }, to: { clientX: number; clientY: number }) => {
    fireEvent.pointerDown(handle, { button: 0, ...from, pointerId: 2 });
    fireEvent.pointerMove(handle, { ...to, pointerId: 2 });
    fireEvent.pointerUp(handle, { ...to, pointerId: 2 });
  };

  it("майстер вибирає істоту дотиком, тягне ручки й крутить кнопками, а другий дотик відкриває статблок, як і кнопка в панелі", () => {
    render(<GameRoomMap view={gmView({ id: 9, creatures: [goblin(61, 1, { x: 0.5, y: 0.5 })] })} />);
    const map = placeMap();
    const token = within(map).getByRole("button", { name: /«Гоблін 1»/ });
    tap(token);
    expect(screen.queryByRole("dialog", { name: "Гоблін 1" })).toBeNull();
    const panel = screen.getByRole("region", { name: "Гоблін 1" });
    expect((within(panel).getByRole("button", { name: "Скинути" }) as HTMLButtonElement).disabled).toBe(true);

    dragHandle(within(map).getByRole("button", { name: /^Повернути: тягніть/ }), { clientX: 0, clientY: -40 }, { clientX: 40, clientY: 0 });
    expect(mocks.transformMapCreatureAction).toHaveBeenLastCalledWith(9, 61, { rotation: 90, scale: 100 });
    dragHandle(within(map).getByRole("button", { name: /^Розмір: тягніть/ }), { clientX: 30, clientY: 30 }, { clientX: 60, clientY: 60 });
    expect(mocks.transformMapCreatureAction).toHaveBeenLastCalledWith(9, 61, { rotation: 90, scale: 200 });
    expect(token.parentElement!.style.width).toBe("calc(88px)");

    const size = within(panel).getByRole("slider", { name: "Розмір" });
    fireEvent.change(size, { target: { value: "190" } });
    fireEvent.pointerUp(size);
    fireEvent.click(within(panel).getByRole("button", { name: /за годинниковою$/ }));
    expect(mocks.transformMapCreatureAction).toHaveBeenLastCalledWith(9, 61, { rotation: 105, scale: 190 });
    fireEvent.click(within(panel).getByRole("button", { name: "Скинути" }));
    expect(mocks.transformMapCreatureAction).toHaveBeenLastCalledWith(9, 61, { rotation: 0, scale: 100 });

    expect(within(panel).getByText(/Другий дотик по токену відкриває «Статблок і стани»/)).toBeTruthy();
    tap(token);
    expect(screen.getByRole("dialog", { name: "Гоблін 1" })).toBeTruthy();
  });

  it("повернутий і збільшений токен однаково видно всім, а гравець відкриває картку істоти одним дотиком", () => {
    const turned = { ...goblin(62, 2, { x: 0.5, y: 0.5 }), tokenTransform: { rotation: 45, scale: 150 } };
    render(<GameRoomMap view={buildView({ creatures: [turned] })} />);
    const token = within(placeMap()).getByRole("button", { name: /«Гоблін 2»/ });
    expect(token.parentElement!.style.width).toBe("calc(39px)");
    expect(token.parentElement!.querySelector<HTMLElement>("[style*=rotate]")!.style.transform).toBe("rotate(45deg)");
    fireEvent.click(token);
    expect(screen.getByRole("dialog", { name: "Гоблін 2" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Повернути: тягніть/ })).toBeNull();
  });

  it("під пальцем токен лишається повернутим так само, як на мапі", () => {
    const turned = { ...goblin(64, 4, { x: 0.5, y: 0.5 }), tokenTransform: { rotation: 45, scale: 100 } };
    const hero = { ...member(3, "PLAYER", "Торин", { x: 0.2, y: 0.2 }), tokenTransform: { rotation: 90, scale: 100 } };
    render(<GameRoomMap view={gmView({ creatures: [turned], members: [member(1, "GM", null), hero] })} />);
    const map = placeMap();
    const countTurned = (degrees: number) => [...document.querySelectorAll<HTMLElement>("[style*=rotate]")].filter((element) => element.style.transform === `rotate(${degrees}deg)`).length;

    for (const [name, degrees] of [[/«Гоблін 4»/, 45], [/Токен «Торин»/, 90]] as const) {
      const token = within(map).getByRole("button", { name });
      expect(countTurned(degrees)).toBe(1);
      fireEvent.pointerDown(token, { button: 0, clientX: 200, clientY: 100, pointerId: 1 });
      fireEvent.pointerMove(token, { clientX: 260, clientY: 120, pointerId: 1 });
      expect(countTurned(degrees)).toBe(2);
      fireEvent.pointerCancel(token, { pointerId: 1 });
    }
  });

  it("гравець підсвічує свого героя значком на токені, і це одразу видно на мапі без позначки стану", () => {
    render(<GameRoomMap view={buildView({ members: [member(1, "GM", null), { ...member(2, "PLAYER", "Арвен", { x: 0.2, y: 0.2 }), avatarUrl: "https://media.char.holota.family/heroes/arven-96.webp" }] })} />);
    const map = placeMap();
    const portrait = () => map.parentElement!.querySelector("img[src*='arven']")?.getAttribute("src");
    expect(portrait()).toBe("https://media.char.holota.family/heroes/arven-96.webp");
    tap(within(map).getByRole("button", { name: /Токен «Арвен»/ }));
    const handle = within(map).getByRole("button", { name: "Підсвітка" });
    expect(handle.getAttribute("aria-pressed")).toBe("false");
    expect(within(map).queryByText("Підсвічено")).toBeNull();

    fireEvent.click(handle);
    expect(mocks.changeHeroConditionsAction).toHaveBeenCalledWith(7, 2, { kind: "toggle", condition: "spotlit", isActive: true });
    expect(within(map).getByRole("button", { name: "Підсвітка" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(map).getByText("Підсвічено")).toBeTruthy();
    expect(within(map).queryByText(/^Стани:/)).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("майстер міняє вигляд підсвітки істоти й гасить її в панелі, а гравець істоту не підсвічує", () => {
    const light = (id: number, badge: number) => ({ ...goblin(id, badge, { x: 0.5, y: 0.5 }), conditions: { conditions: ["spotlit"], exhaustionLevel: 0 } }) as MapCreatureView;
    const { unmount } = render(<GameRoomMap view={gmView({ id: 9, creatures: [light(63, 3)] })} />);
    tap(within(placeMap()).getByRole("button", { name: /«Гоблін 3»/ }));
    const picker = within(within(screen.getByRole("region", { name: "Гоблін 3" })).getByRole("group", { name: "Підсвітка" }));
    expect(picker.getByRole("button", { name: "Сяйво" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(picker.getByRole("button", { name: "Полумʼя" }));
    expect(mocks.changeMapCreatureConditionsAction).toHaveBeenCalledWith(9, 63, { kind: "toggle", condition: "spotlit-fire", isActive: true });
    expect(picker.getByRole("button", { name: "Полумʼя" }).getAttribute("aria-pressed")).toBe("true");
    expect(picker.getByRole("button", { name: "Сяйво" }).getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(picker.getByRole("button", { name: "Полумʼя" }));
    expect(mocks.changeMapCreatureConditionsAction).toHaveBeenLastCalledWith(9, 63, { kind: "toggle", condition: "spotlit-fire", isActive: false });
    unmount();

    render(<GameRoomMap view={buildView({ creatures: [light(65, 5)] })} />);
    const map = placeMap();
    expect(within(map).getByText("Підсвічено")).toBeTruthy();
    fireEvent.click(within(map).getByRole("button", { name: /«Гоблін 5»/ }));
    expect(screen.queryByRole("button", { name: "Підсвітка" })).toBeNull();
  });

  it("гравець змінює розмір свого героя на поточній сцені, а Escape знімає вибір", () => {
    render(<GameRoomMap view={buildView({ members: [member(1, "GM", null), { ...member(2, "PLAYER", "Арвен", { x: 0.2, y: 0.2 }), avatarUrl: "https://media.char.holota.family/heroes/arven-96.webp" }] })} />);
    const map = placeMap();
    const portrait = () => map.parentElement!.querySelector("img[src*='arven']")?.getAttribute("src");
    expect(portrait()).toBe("https://media.char.holota.family/heroes/arven-96.webp");
    tap(within(map).getByRole("button", { name: /Токен «Арвен»/ }));
    const size = within(screen.getByRole("region", { name: "Арвен" })).getByRole("slider", { name: "Розмір" });
    fireEvent.change(size, { target: { value: "800" } });
    fireEvent.pointerUp(size);
    expect(mocks.transformHeroTokenAction).toHaveBeenCalledWith(7, 1, 2, { rotation: 0, scale: 800 });
    expect(portrait()).toBe("https://media.char.holota.family/heroes/arven.webp");

    fireEvent.keyDown(within(map).getByRole("button", { name: /^Розмір: тягніть/ }), { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Арвен" })).toBeNull();
    expect(within(map).queryByRole("button", { name: /^Розмір: тягніть/ })).toBeNull();
  });

  it("дотик до токена з відкритим інструментом закриває інструмент і показує панель токена, а не картку", () => {
    render(<GameRoomMap view={gmView({ creatures: [goblin(63, 3, { x: 0.5, y: 0.5 })] })} />);
    const map = placeMap();
    tap(within(map).getByRole("button", { name: /«Гоблін 3»/ }));
    openViewTool();
    expect(screen.queryByRole("region", { name: "Гоблін 3" })).toBeNull();
    tap(within(map).getByRole("button", { name: /«Гоблін 3»/ }));
    expect(screen.queryByRole("dialog", { name: "Гоблін 3" })).toBeNull();
    expect(screen.getByRole("region", { name: "Гоблін 3" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Вигляд" })).toBeNull();
  });

  function renderWithSidePanel(view: GameSessionView, heroTokenSlot: HTMLElement | null = null) {
    const slot = document.createElement("div");
    document.body.append(slot);
    render(
      <ToolPanelSlotContext.Provider value={slot}>
        <HeroTokenSlotContext.Provider value={heroTokenSlot}>
          <GameRoomMap view={view} />
        </HeroTokenSlotContext.Provider>
      </ToolPanelSlotContext.Provider>,
    );
    return slot;
  }

  it("на компʼютері гравець відкриває свою істоту в бічній панелі, а не у вікні; чужу — як і раніше, у вікні", () => {
    const familiar = { ...goblin(52, 2, { x: 0.5, y: 0.5 }), controllerHeroId: 2, hitPoints: { current: 4, max: 7 } };
    const slot = renderWithSidePanel(buildView({ creatures: [familiar, { ...goblin(53, 3, { x: 0.25, y: 0.25 }), creatureKey: null }] }));
    const map = placeMap();
    fireEvent.click(within(map).getByRole("button", { name: /Токен «Гоблін 3»/ }));
    expect(screen.getByRole("dialog", { name: "Гоблін 3" })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Гоблін 3" }), { key: "Escape" });

    tap(within(map).getByRole("button", { name: /Токен «Гоблін 2»/ }));
    expect(screen.queryByRole("dialog", { name: "Гоблін 2" })).toBeNull();
    const panel = within(slot).getByRole("region", { name: "Гоблін 2" });
    expect(within(panel).getByLabelText("Лікування")).toBeTruthy();
    expect(within(panel).queryByRole("combobox", { name: "Керує" })).toBeNull();
    fireEvent.click(within(panel).getByRole("button", { name: "Закрити інструмент" }));
    expect(within(slot).queryByRole("region", { name: "Гоблін 2" })).toBeNull();

    tap(within(map).getByRole("button", { name: /Токен «Гоблін 2»/ }));
    act(() => openRoomRoll({ title: "Гоблін 2", actions: [], isCreatureRoll: true }));
    const targeting = useMapTargetingStore.getState().targeting;
    const roll = targeting && "roll" in targeting ? targeting.roll : useDiceUIStore.getState().rollContext;
    expect(roll?.fromCreatureId).toBe(52);
    useMapTargetingStore.setState({ targeting: null });
    useDiceUIStore.setState({ rollContext: null });
  });

  it("рамка цілі завбільшки з токен: збільшені герой та істота не лишають її в центрі", () => {
    const big = { ...goblin(52, 2, { x: 0.5, y: 0.5 }), tokenTransform: { rotation: 0, scale: 500 } };
    const hero = { ...member(1, "PLAYER", "Ірмаель", { x: 0.2, y: 0.2 }), tokenTransform: { rotation: 0, scale: 300 } };
    render(<GameRoomMap view={gmView({ creatures: [goblin(53, 3, { x: 0.52, y: 0.5 }), big], members: [hero] })} />);
    const map = placeMap();
    act(() => useMapTargetingStore.setState({ targeting: { sessionId: 7, roll: { title: "Кинджал", actions: [] }, isHeal: false, maxPicks: 1, picks: [] } }));

    const findFaceWidth = (key: string) => map.querySelector<HTMLElement>(`[data-token-tap="${key}"]`)!.closest<HTMLElement>("[style*='--token-size']")!.style.width;
    const findPick = (name: string) => within(map).getByRole("button", { name: `Обрати ціль «${name}»` });
    expect([findPick("Гоблін 2"), findPick("Ірмаель")].map((pick) => pick.style.width)).toEqual([findFaceWidth("creature-52"), findFaceWidth("hero-1")]);
    expect(findPick("Гоблін 2").className.split(" ")).toEqual(expect.arrayContaining(["outline", "outline-2"]));
    expect(findPick("Гоблін 2").compareDocumentPosition(findPick("Гоблін 3")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("другий дотик відкриває вкладку «Токен», де майстер змінює колір обводки", async () => {
    const slot = renderWithSidePanel(gmView({ id: 9, creatures: [goblin(65, 5, { x: 0.5, y: 0.5 })] }));
    const map = placeMap();
    const token = within(map).getByRole("button", { name: /«Гоблін 5»/ });
    tap(token);
    const panel = within(slot).getByRole("region", { name: "Гоблін 5" });
    expect(within(panel).getByRole("tab", { name: "Статблок", selected: true })).toBeTruthy();
    expect(within(panel).getByRole("region", { name: "Стани" })).toBeTruthy();
    expect(within(panel).getByText("Завантаження статблоку…")).toBeTruthy();
    expect(within(panel).queryByRole("slider", { name: "Розмір" })).toBeNull();
    expect(within(panel).queryByRole("radiogroup")).toBeNull();
    expect(within(panel).getByRole("combobox", { name: "Керує" })).toBeTruthy();

    tap(token);
    expect(screen.queryByRole("dialog", { name: "Гоблін 5" })).toBeNull();
    expect(within(panel).getByRole("tab", { name: "Токен", selected: true })).toBeTruthy();
    const colors = within(within(panel).getByRole("radiogroup", { name: "Колір обводки" }));
    expect(colors.getByRole("radio", { name: "Звичайна", checked: true })).toBeTruthy();
    await act(async () => fireEvent.click(colors.getByRole("radio", { name: "Зелена" })));
    expect(setMapCreatureBorderColorAction).toHaveBeenLastCalledWith(9, 65, "green");
    expect(map.querySelector('[title="Гоблін 5"] .border-emerald-400')).toBeTruthy();
    await act(async () => fireEvent.click(colors.getByRole("radio", { name: "Звичайна" })));
    expect(setMapCreatureBorderColorAction).toHaveBeenLastCalledWith(9, 65, null);
    expect(map.querySelector('[title="Гоблін 5"] .border-slate-500')).toBeTruthy();
    expect(within(panel).getByRole("slider", { name: "Розмір" })).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "Прибрати з мапи" }));
    expect(mocks.removeMapCreaturesAction).toHaveBeenCalledWith(9, 65);
    slot.remove();
  });

  it("на компʼютері дотик до героя відкриває його лист у вкладці «Герой» і лишає токен вибраним, а другий дотик — стани й налаштування токена", () => {
    resetRoomTabs();
    const slot = renderWithSidePanel(gmView({ members: [member(1, "GM", null), member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 })] }));
    const map = placeMap();
    const token = within(map).getByRole("button", { name: /Токен «Торин»/ });
    tap(token);
    expect(useRoomTabStore.getState().sideTab).toBe("hero");
    expect(slot.childElementCount).toBe(0);
    expect(within(map).getByRole("button", { name: /^Повернути: тягніть/ })).toBeTruthy();

    tap(token);
    const panel = within(slot).getByRole("region", { name: "Торин" });
    expect(within(panel).getByRole("tab", { name: "Токен", selected: true })).toBeTruthy();
    expect(within(panel).getByRole("region", { name: "Стани" })).toBeTruthy();
    expect(screen.queryByRole("dialog", { name: "Торин: стани" })).toBeNull();

    fireEvent.click(within(panel).getByRole("tab", { name: "Лист" }));
    expect(slot.childElementCount).toBe(0);
    expect(within(map).getByRole("button", { name: /^Повернути: тягніть/ })).toBeTruthy();
    slot.remove();
  });

  it("на компʼютері шапка листа вибраного героя має кнопку «Токен», що відкриває його налаштування без другого дотику", () => {
    resetRoomTabs();
    const heroTokenSlot = document.createElement("div");
    document.body.append(heroTokenSlot);
    const slot = renderWithSidePanel(gmView({ members: [member(1, "GM", null), member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 })] }), heroTokenSlot);
    expect(heroTokenSlot.childElementCount).toBe(0);
    tap(within(placeMap()).getByRole("button", { name: /Токен «Торин»/ }));

    fireEvent.click(within(heroTokenSlot).getByRole("button", { name: "Токен «Торин»: стани й вигляд" }));
    const panel = within(slot).getByRole("region", { name: "Торин" });
    expect(within(panel).getByRole("tab", { name: "Токен", selected: true })).toBeTruthy();
    expect(heroTokenSlot.childElementCount).toBe(0);
    slot.remove();
    heroTokenSlot.remove();
  });
});

describe("клавіші й підказки мапи", () => {
  function renderWithHints(view: GameSessionView) {
    const hints = document.createElement("div");
    document.body.append(hints);
    render(
      <MapHintSlotContext.Provider value={hints}>
        <GameRoomMap view={view} />
        <ConfirmDialogHost />
      </MapHintSlotContext.Provider>,
    );
    return hints;
  }

  it("Delete прибирає вибраного героя з мапи в ряд, а Esc лише знімає вибір", () => {
    render(<GameRoomMap view={buildView({ members: [member(1, "GM", null), member(2, "PLAYER", "Арвен", { x: 0.2, y: 0.2 })] })} />);
    const token = within(placeMap()).getByRole("button", { name: /Токен «Арвен»/ });
    tap(token);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Арвен" })).toBeNull();
    fireEvent.keyDown(window, { key: "Delete" });
    expect(mocks.moveGameTokenAction).not.toHaveBeenCalled();

    tap(token);
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(mocks.moveGameTokenAction).toHaveBeenCalledWith(7, 1, 2, null, undefined);
  });

  it("Delete на вибраній істоті спершу питає, бо прибрану істоту не повернути, і не спрацьовує, поки відкрито статблок", async () => {
    const hints = renderWithHints(gmView({ creatures: [goblin(65, 5, { x: 0.5, y: 0.5 })] }));
    tap(within(placeMap()).getByRole("button", { name: /«Гоблін 5»/ }));
    fireEvent.click(screen.getByRole("button", { name: "Статблок і стани" }));
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Гоблін 5" }), { key: "Backspace" });
    expect(screen.queryByRole("dialog", { name: "Прибрати «Гоблін 5»?" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("dialog", { name: "Гоблін 5" }), { key: "Escape" });

    fireEvent.keyDown(window, { key: "Delete" });
    const confirm = screen.getByRole("dialog", { name: "Прибрати «Гоблін 5»?" });
    expect(mocks.removeMapCreaturesAction).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(within(confirm).getByRole("button", { name: "Прибрати" })));
    expect(mocks.removeMapCreaturesAction).toHaveBeenCalledWith(7, 65);
    hints.remove();
  });

  it("шапка підказує загальні жести, а вибір токена й інструмент міняють підказки; Esc закриває інструмент", () => {
    const hints = renderWithHints(gmView({ creatures: [goblin(65, 5, { x: 0.5, y: 0.5 })] }));
    expect(hints.textContent).toContain("Тягни по порожньомурамка для кількох");
    expect(hints.textContent).toContain("Ctrl+Zскасувати");

    tap(within(placeMap()).getByRole("button", { name: /«Гоблін 5»/ }));
    expect(hints.textContent).toContain("Клік ще раз«Статблок і стани»");
    expect(hints.textContent).toContain("← ↑ → ↓на клітинку");
    expect(hints.textContent).toContain("Deleteприбрати з мапи");
    expect(hints.textContent).not.toContain("рамка для кількох");

    fireEvent.click(screen.getByRole("button", { name: "Лінійка" }));
    expect(hints.textContent).toContain("Тягнивиміряти відстань");
    expect(hints.textContent).toContain("Escзакрити інструмент");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Лінійка" })).toBeNull();
    expect(hints.textContent).toContain("рамка для кількох");
    hints.remove();
  });

  describe("стрілки клавіатури", () => {
    const grid = { columns: 20, offsetX: 0, offsetY: 0, isVisible: false, opacity: 0.35 };
    const torinView = (overrides: Partial<GameSessionView> = {}) => buildView({ myUserId: 3, myPersId: 30, myPersIds: [30], grid, ...overrides });

    function renderMeasuredMap(view: GameSessionView) {
      render(<GameRoomMap view={view} />);
      const image = screen.getByRole("img", { name: "Мапа сцени" });
      Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 800 }, naturalHeight: { value: 400 } });
      fireEvent.load(image);
      return within(placeMap());
    }

    function clickWithMouse(token: HTMLElement) {
      fireEvent.pointerDown(token, { button: 0, clientX: 200, clientY: 100, pointerId: 1, pointerType: "mouse" });
      fireEvent.pointerUp(token, { clientX: 200, clientY: 100, pointerId: 1, pointerType: "mouse" });
    }

    function pressArrow(token: HTMLElement, key: string) {
      fireEvent.keyDown(token, { key });
      fireEvent.keyUp(token, { key });
    }

    const lastHeroSpot = () => mocks.moveGameTokenAction.mock.lastCall?.[3];
    const spot = (x: number, y: number) => ({ x: expect.closeTo(x, 5), y: expect.closeTo(y, 5) });

    it("клік мишею віддає токену клавіатуру: одне натискання — одна клітинка схованої сітки, а ⌘ зі стрілкою лишається браузеру", () => {
      const token = renderMeasuredMap(torinView()).getByRole("button", { name: /Токен «Торин»/ });
      clickWithMouse(token);
      expect(document.activeElement).toBe(token);

      pressArrow(token, "ArrowRight");
      expect(lastHeroSpot()).toEqual(spot(0.55, 0.5));

      mocks.moveGameTokenAction.mockClear();
      expect(fireEvent.keyDown(token, { key: "ArrowLeft", metaKey: true })).toBe(true);
      fireEvent.keyUp(token, { key: "ArrowLeft", metaKey: true });
      expect(mocks.moveGameTokenAction).not.toHaveBeenCalled();
    });

    it("гравець при світлі не проходить стрілками крізь стіну, а майстер проходить", () => {
      const walls = [asWall([{ x: 0.525, y: 0.2 }, { x: 0.525, y: 0.8 }])];
      const playerToken = renderMeasuredMap(torinView({ lighting: "dim", walls })).getByRole("button", { name: /Токен «Торин»/ });
      pressArrow(playerToken, "ArrowRight");
      expect(lastHeroSpot()).toEqual(spot(0.5, 0.5));
      pressArrow(playerToken, "ArrowUp");
      expect(lastHeroSpot()).toEqual(spot(0.5, 0.4));
      cleanup();
      resetOptimisticValues();

      const gmToken = renderMeasuredMap(gmView({ grid, lighting: "dim", walls })).getByRole("button", { name: /Токен «Торин»/ });
      pressArrow(gmToken, "ArrowRight");
      expect(lastHeroSpot()).toEqual(spot(0.55, 0.5));
    });

    it("на повернутій мапі стрілка веде туди, куди дивиться на екрані", () => {
      window.matchMedia = ((query: string) => ({ matches: query === "(orientation: portrait)" })) as unknown as typeof window.matchMedia;
      render(<GameRoomMap view={torinView()} />);
      fireEvent.click(screen.getByRole("button", { name: "Мапа на весь екран" }));
      const dialog = screen.getByRole("dialog", { name: "Печера" });
      const image = within(dialog).getByRole("img", { name: "Мапа сцени" });
      Object.defineProperties(image, { complete: { value: true }, naturalWidth: { value: 800 }, naturalHeight: { value: 400 } });
      fireEvent.load(image);
      fireEvent.click(within(dialog).getByRole("button", { name: "Повернути мапу горизонтально" }));

      pressArrow(within(image.parentElement!).getByRole("button", { name: /Токен «Торин»/ }), "ArrowRight");
      expect(lastHeroSpot()).toEqual(spot(0.5, 0.4));
    });

    it("істоту після кліку мишею теж ведуть стрілками, а під час вибору цілей клік фокус не забирає", () => {
      const renderGoblin = () => renderMeasuredMap(gmView({ grid, creatures: [goblin(65, 5, { x: 0.5, y: 0.5 })] })).getByRole("button", { name: /Токен «Гоблін 5»/ });
      useMapTargetingStore.setState({ targeting: { sessionId: 99, picks: [] } as never });
      const aimed = renderGoblin();
      clickWithMouse(aimed);
      expect(document.activeElement).not.toBe(aimed);
      useMapTargetingStore.setState({ targeting: null });
      cleanup();

      const token = renderGoblin();
      clickWithMouse(token);
      expect(document.activeElement).toBe(token);
      pressArrow(token, "ArrowDown");
      expect(mocks.moveMapCreatureAction).toHaveBeenLastCalledWith(7, 65, spot(0.5, 0.6), undefined);
    });

    it("непритомний і той, хто лежить, стоять на мапі своїм токеном стану", () => {
      const art = (name: string) => ({ url: `/images/${name}.webp`, isRound: false, lyingUrl: `/images/${name}-lying.webp`, fallenUrl: `/images/${name}-fallen.webp` });
      const torin = { ...member(3, "PLAYER", "Торин", { x: 0.5, y: 0.5 }), tokenArt: art("torin"), lifeState: { kind: "down" as const } };
      const prone = { ...goblin(65, 5, { x: 0.3, y: 0.5 }), imageUrl: "/images/goblin.webp", tokenArt: art("goblin"), conditions: { conditions: ["prone" as const], exhaustionLevel: 0 } };
      const map = renderMeasuredMap(gmView({ grid, members: [member(1, "GM", null), torin], creatures: [prone, { ...goblin(66, 6, { x: 0.7, y: 0.5 }), tokenArt: art("goblin") }] }));
      const shownPicture = (name: RegExp) => map.getByRole("button", { name }).parentElement!.parentElement!.querySelector("img")?.getAttribute("src");

      expect(shownPicture(/Токен «Торин»/)).toContain("torin-fallen");
      expect(shownPicture(/Токен «Гоблін 5»/)).toContain("goblin-lying");
      expect(shownPicture(/Токен «Гоблін 6»/)).not.toMatch(/lying|fallen/);
    });
  });
});
