// @vitest-environment jsdom
import { Component, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { CombatView } from "@/rules/game-combat";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.hoisted(() => {
  const storage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});
const mocks = vi.hoisted(() => ({
  startCombatAction: vi.fn(),
  activateGameSceneAction: vi.fn(),
  endCombatAction: vi.fn(),
  advanceCombatTurnAction: vi.fn(),
  endOwnCombatTurnAction: vi.fn(),
  setCombatantInitiativeAction: vi.fn(),
  addCombatantsAction: vi.fn(),
  removeCombatantAction: vi.fn(),
  refresh: vi.fn(),
  toastError: vi.fn(),
  captureGameEvent: vi.fn(),
}));
vi.mock("@/lib/actions/game-token-images", () => ({}));
vi.mock("@/lib/actions/game-image-library", () => ({}));
vi.mock("@/lib/actions/game-creature-border-color", () => ({}));
vi.mock("@/lib/actions/game-sessions", () => ({
  startCombatAction: mocks.startCombatAction,
  activateGameSceneAction: mocks.activateGameSceneAction,
  endCombatAction: mocks.endCombatAction,
  advanceCombatTurnAction: mocks.advanceCombatTurnAction,
  endOwnCombatTurnAction: mocks.endOwnCombatTurnAction,
  setCombatantInitiativeAction: mocks.setCombatantInitiativeAction,
  addCombatantsAction: mocks.addCombatantsAction,
  removeCombatantAction: mocks.removeCombatantAction,
}));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: mocks.refresh }), useNoAiMode: () => ({ enabled: false }) }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError, info: vi.fn() } }));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: mocks.captureGameEvent }));

import { CombatTracker, CompactCombatContext, FoldedQueueContext, useShareMapPick } from "@/components/games/CombatTracker";
import { ConfirmDialogHost } from "@/components/ui/confirm-dialog";
import { resetOptimisticValues } from "@/components/games/optimistic-values";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { DEFAULT_ATMOSPHERE } from "@/rules/game-atmosphere";

function MapPick({ pick }: { pick: { persIds: number[]; creatureIds: number[] } }) {
  useShareMapPick(pick);
  return null;
}

beforeEach(() => {
  vi.clearAllMocks();
  resetOptimisticValues();
  useGameSessionStore.setState({ active: null, isHydrated: true });
  mocks.advanceCombatTurnAction.mockResolvedValue({ ok: true, value: null });
  mocks.endOwnCombatTurnAction.mockResolvedValue({ ok: true, value: null });
  mocks.setCombatantInitiativeAction.mockResolvedValue({ ok: true, value: null });
  mocks.startCombatAction.mockResolvedValue({ ok: true, value: { combatantCount: 3 } });
  mocks.activateGameSceneAction.mockResolvedValue({ ok: true, value: null });
  mocks.endCombatAction.mockResolvedValue({ ok: true, value: { rounds: 2 } });
  mocks.removeCombatantAction.mockResolvedValue({ ok: true, value: null });
  mocks.addCombatantsAction.mockResolvedValue({ ok: true, value: { addedCount: 1 } });
});
afterEach(cleanup);

const combat: CombatView = {
  round: 2,
  currentId: 12,
  sceneId: 1,
  combatants: [
    { id: 11, initiative: 18, hero: { persId: 20, userId: 2, name: "Арвен", avatarUrl: null }, creature: null },
    { id: 12, initiative: 14, hero: null, creature: { id: 5, creatureKey: null, ruleset: "RULES_2014", label: "Тінь", statblockName: null, customName: null, badge: null, borderColor: null, imageUrl: null, isRoundImage: false, tokenSize: "medium", token: { x: 0.5, y: 0.5 }, hitPoints: null, isDown: false, conditions: { conditions: [], exhaustionLevel: 0 } } },
    { id: 13, initiative: 7, hero: { persId: 30, userId: 3, name: "Торин", avatarUrl: null }, creature: null },
  ],
};

const buildView = (overrides: Partial<GameSessionView> = {}): GameSessionView => ({
  id: 7, name: "Печера", isArchived: false, myUserId: 2, myRole: "PLAYER", myPersId: 20, myPersIds: [20], inviteToken: null, mapImageUrl: null, members: [], creatures: [], creatureNameMode: "short", combat: null, grid: null, fog: null, areas: [], drawings: [], objects: [], mapGroups: [], walls: [], lighting: "off", lights: [], atmosphere: DEFAULT_ATMOSPHERE, ambience: [], floors: [], shownFloor: null, viewedSceneId: null, activeSceneId: null, scenes: [], ...overrides,
});
const gmView = (overrides: Partial<GameSessionView> = {}) => buildView({ myUserId: 1, myRole: "GM", myPersId: null, myPersIds: [], ...overrides });
const listItems = () => within(screen.getByRole("list", { name: "Черга ходів" })).getAllByRole("listitem");

class ErrorScreen extends Component<{ children: ReactNode }> {
  state = { hasFailed: false };
  static getDerivedStateFromError = () => ({ hasFailed: true });
  render = () => (this.state.hasFailed ? <p>Помилка 500</p> : this.props.children);
}

describe("трекер бою", () => {
  it("BUG-095: зірваний запит — повідомлення, черга на місці, повтор доходить", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.startCombatAction.mockRejectedValueOnce(new Error("An unexpected response was received from the server."));
    render(<ErrorScreen><CombatTracker view={gmView()} /></ErrorScreen>);
    fireEvent.click(screen.getByRole("button", { name: "Почати бій" }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Помилка 500")).toBeNull();
    expect(mocks.refresh).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Почати бій" })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("button", { name: "Почати бій" }));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.startCombatAction).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });

  it("без бою гравець нічого не бачить, а майстер бачить «Почати бій»", async () => {
    const { container } = render(<CombatTracker view={buildView()} />);
    expect(container.firstChild).toBeNull();
    cleanup();

    render(<CombatTracker view={gmView()} />);
    fireEvent.click(screen.getByRole("button", { name: "Почати бій" }));
    await waitFor(() => expect(mocks.startCombatAction).toHaveBeenCalledWith(7, null));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.captureGameEvent).toHaveBeenCalledWith("game_combat_started", { combatant_count: 3 });
  });

  it("токени, виділені рамкою, головна кнопка бере в бій лише їх; без виділення — знову всіх", async () => {
    const pick = { persIds: [20], creatureIds: [5] };
    const { rerender } = render(<><CombatTracker view={gmView()} /><MapPick pick={pick} /></>);
    fireEvent.click(screen.getAllByRole("button", { name: "Почати бій з вибраними: 2" })[0]);
    await waitFor(() => expect(mocks.startCombatAction).toHaveBeenCalledWith(7, pick));
    rerender(<CombatTracker view={gmView()} />);
    expect(screen.getByRole("button", { name: "Почати бій" })).toBeTruthy();
  });

  it("зі сцени «лише для вас» бій починається одразу: гравців на неї не переносить", async () => {
    const scenes = [{ id: 1, name: "Табір", isActive: true, hasMap: true }, { id: 2, name: "Засідка", isActive: false, hasMap: true }] as GameSessionView["scenes"];
    render(<CombatTracker view={gmView({ scenes, activeSceneId: 1, viewedSceneId: 2 })} />);
    fireEvent.click(screen.getByRole("button", { name: "Почати бій" }));
    await waitFor(() => expect(mocks.startCombatAction).toHaveBeenCalledWith(7, null));
    expect(mocks.activateGameSceneAction).not.toHaveBeenCalled();
  });

  it("на іншій сцені смуга бою каже, де він триває", () => {
    const scenes = [{ id: 1, name: "Табір", isActive: true, hasMap: true }, { id: 2, name: "Засідка", isActive: false, hasMap: true }] as GameSessionView["scenes"];
    const { rerender } = render(<CombatTracker view={gmView({ combat, scenes, viewedSceneId: 2 })} />);
    expect(screen.getByText(/бій на сцені «Табір»/)).toBeTruthy();
    rerender(<CombatTracker view={gmView({ combat, scenes, viewedSceneId: 1 })} />);
    expect(screen.queryByText(/бій на сцені/)).toBeNull();
  });

  it("в архівній кімнаті майстер не бачить кнопок початку й керування", () => {
    render(<CombatTracker view={gmView({ isArchived: true })} />);
    expect(screen.queryByRole("button", { name: "Почати бій" })).toBeNull();
    cleanup();
    render(<CombatTracker view={gmView({ isArchived: true, combat })} />);
    expect(screen.queryByRole("button", { name: /Наступний хід/ })).toBeNull();
  });

  it("гравець бачить раунд, чергу та поточний хід, але не кнопки керування й не редагує ініціативу", () => {
    render(<CombatTracker view={buildView({ combat })} />);
    expect(screen.getByRole("heading", { name: "Бій · раунд 2" })).toBeTruthy();
    const items = listItems();
    expect(items).toHaveLength(3);
    expect(within(items[0]).getByText("Арвен")).toBeTruthy();
    expect(within(items[1]).getByLabelText("Ініціатива 14")).toBeTruthy();
    expect(items[1].getAttribute("aria-current")).toBe("true");
    expect(items[0].getAttribute("aria-current")).toBeNull();
    expect(screen.getByText("Зараз ходить: Тінь · ваш хід через 2")).toBeTruthy();
    expect(screen.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Згорнути чергу"]);
  });

  it("повалена істота лишається в черзі, але закреслена й озвучена як повалена", () => {
    const shade = combat.combatants[1];
    const downed = { ...shade, creature: { ...shade.creature!, hitPoints: { current: 0, max: 12 }, isDown: true } };
    render(<CombatTracker view={buildView({ combat: { ...combat, combatants: [combat.combatants[0], downed, combat.combatants[2]] } })} />);
    const name = within(listItems()[1]).getByText("Тінь", { exact: false });
    expect(name.textContent).toBe("Тінь, повалений");
    expect(name.className).toContain("line-through");
    expect(within(listItems()[0]).getByText("Арвен").className).not.toContain("line-through");
  });

  it("згорнута черга ховає учасників, але лишає раунд і поточний хід", () => {
    render(<CombatTracker view={buildView({ combat })} />);
    fireEvent.click(screen.getByRole("button", { name: "Згорнути чергу" }));
    expect(screen.queryByRole("list", { name: "Черга ходів" })).toBeNull();
    expect(screen.getByText("Зараз ходить: Тінь · ваш хід через 2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Показати чергу" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("стрілка біля заголовка бою перемикає, де стоїть черга: поверх мапи чи рядом над нею", () => {
    const onChange = vi.fn();
    const { rerender } = render(<CombatTracker view={buildView({ combat })} placement={{ isOverMap: true, onChange }} />);
    fireEvent.click(screen.getByRole("button", { name: "Винести портрети в ряд над мапою" }));
    expect(onChange).toHaveBeenCalledWith(false);
    rerender(<CombatTracker view={buildView({ combat })} placement={{ isOverMap: false, onChange }} />);
    fireEvent.click(screen.getByRole("button", { name: "Покласти портрети на мапу" }));
    expect(onChange).toHaveBeenLastCalledWith(true);
  });

  it("майстер переходить уперед і назад, додає нових і завершує бій лише після підтвердження", async () => {
    const borin = { heroId: 4, heroSlot: 0, isCutout: false, userId: 4, name: "Оля", role: "PLAYER" as const, persId: 40, persName: "Борін", avatarUrl: null, isOnline: true, token: null, tokenTransform: { rotation: 0, scale: 100 }, conditions: { conditions: [], exhaustionLevel: 0 }, lifeState: { kind: "up" as const } };
    render(<><CombatTracker view={gmView({ combat, members: [borin] })} /><MapPick pick={{ persIds: [20, 40], creatureIds: [5] }} /><ConfirmDialogHost /></>);
    fireEvent.click(screen.getByRole("button", { name: /Наступний хід/ }));
    await waitFor(() => expect(mocks.advanceCombatTurnAction).toHaveBeenCalledWith(7, 1));
    fireEvent.click(screen.getByRole("button", { name: /Назад/ }));
    await waitFor(() => expect(mocks.advanceCombatTurnAction).toHaveBeenCalledWith(7, -1));
    fireEvent.click(screen.getByRole("button", { name: "Додати в бій" }));
    await waitFor(() => expect(mocks.addCombatantsAction).toHaveBeenCalledWith(7, { persIds: [40], creatureIds: [] }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Завершити бій" })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("button", { name: "Завершити бій" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Завершити бій?" })).getByRole("button", { name: "Скасувати" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Завершити бій?" })).toBeNull());
    expect(mocks.endCombatAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Завершити бій" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Завершити бій?" })).getByRole("button", { name: "Завершити бій" }));
    await waitFor(() => expect(mocks.endCombatAction).toHaveBeenCalledWith(7));
    expect(mocks.captureGameEvent).toHaveBeenCalledWith("game_combat_ended", { rounds: 2 });
  });

  it("пояснює, коли вибрані токени вже в бою або на іншій сцені", () => {
    const { rerender } = render(<CombatTracker view={gmView({ combat })} />);
    expect(screen.queryByRole("button", { name: /Додати в бій/ })).toBeNull();
    rerender(<><CombatTracker view={gmView({ combat })} /><MapPick pick={{ persIds: [20], creatureIds: [5] }} /></>);
    expect(screen.queryByRole("button", { name: /Додати в бій/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Вибрані вже в черзі ходів");
    rerender(<><CombatTracker view={gmView({ combat, viewedSceneId: 2, activeSceneId: 1 })} /><MapPick pick={{ persIds: [], creatureIds: [99] }} /></>);
    expect(screen.queryByRole("button", { name: /Додати в бій/ })).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Істот можна додати зі сцени, де йде бій");
    rerender(<><CombatTracker view={gmView({ combat, viewedSceneId: 1, activeSceneId: 2 })} /><MapPick pick={{ persIds: [], creatureIds: [99] }} /></>);
    expect(screen.getByRole("button", { name: "Додати в бій" })).toBeTruthy();
  });

  it("майстер може прибрати одного учасника з черги", async () => {
    render(<CombatTracker view={gmView({ combat })} />);
    fireEvent.click(screen.getByRole("button", { name: "Прибрати з бою: Тінь" }));
    await waitFor(() => expect(mocks.removeCombatantAction).toHaveBeenCalledWith(7, 12));
  });

  it("майстер правит ініціативу: Enter зберігає, Escape скасовує, те саме число нічого не шле, помилка показується", async () => {
    render(<CombatTracker view={gmView({ combat })} />);
    fireEvent.click(screen.getByRole("button", { name: "Ініціатива Торин: 7. Змінити" }));
    const input = screen.getByRole("spinbutton", { name: "Ініціатива: Торин" });
    fireEvent.change(input, { target: { value: "25" } });
    fireEvent.submit(input.closest("form")!);
    await waitFor(() => expect(mocks.setCombatantInitiativeAction).toHaveBeenCalledWith(7, 13, 25));

    fireEvent.click(screen.getByRole("button", { name: "Ініціатива Арвен: 18. Змінити" }));
    fireEvent.keyDown(screen.getByRole("spinbutton", { name: "Ініціатива: Арвен" }), { key: "Escape" });
    expect(screen.queryByRole("spinbutton")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Ініціатива Арвен: 18. Змінити" }));
    fireEvent.blur(screen.getByRole("spinbutton", { name: "Ініціатива: Арвен" }));
    expect(mocks.setCombatantInitiativeAction).toHaveBeenCalledTimes(1);

    mocks.advanceCombatTurnAction.mockResolvedValueOnce({ ok: false, error: "Бій уже завершено" });
    fireEvent.click(screen.getByRole("button", { name: /Наступний хід/ }));
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Бій уже завершено"));
  });

  it("стрічка портретів: той, хто ходить, — більший і в кільці; істота без зображення показує ініціали, герой — першу літеру", () => {
    render(<CombatTracker view={buildView({ combat })} />);
    const items = listItems();
    expect(items[1].className).toContain("w-[calc(4.25rem*var(--portrait-scale,1))]");
    expect(items[1].querySelector(".ring-arcane-300")).not.toBeNull();
    expect(items[0].className).toContain("w-[calc(3.5rem*var(--portrait-scale,1))]");
    expect(items[0].querySelector(".ring-arcane-300")).toBeNull();
    expect(items[1].textContent).toContain("ТІ");
    expect(items[0].textContent).toContain("А");
  });

  it("обрана аура на портреті того, хто ходить, замінює кільце ходу рамкою свого кольору", () => {
    const fiery = { ...combat, combatants: combat.combatants.map((combatant) => (combatant.creature ? { ...combatant, creature: { ...combatant.creature, conditions: { conditions: ["spotlit-fire"], exhaustionLevel: 0 } } } : combatant)) } as typeof combat;
    render(<CombatTracker view={buildView({ combat: fiery })} />);
    const current = listItems()[1];
    expect(current.querySelector(".ring-arcane-300")).toBeNull();
    expect(current.querySelector(".token-frame-aura-fire")).not.toBeNull();
  });

  it("гравець у свій хід бачить «Ваш хід» і сам завершує його: хід одразу переходить до наступного", async () => {
    render(<CombatTracker view={buildView({ combat: { ...combat, currentId: 11 } })} />);
    expect(screen.getByText("Ваш хід")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Наступний хід" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Завершити хід" }));
    await waitFor(() => expect(mocks.endOwnCombatTurnAction).toHaveBeenCalledWith(7, 11));
    expect(screen.getByText("Зараз ходить: Тінь · ваш хід через 2")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Завершити хід" })).toBeNull();
  });

  it("BUG-117: ходить той, кого гравець не бачить, — «Хід майстра» без кнопки, імені й лічби, у кожному вигляді смуги", () => {
    const hidden = { ...combat, currentId: null };
    const build = (isCompact: boolean, isFolded: boolean) => <CompactCombatContext.Provider value={isCompact}><FoldedQueueContext.Provider value={isFolded}><CombatTracker view={buildView({ combat: hidden })} /></FoldedQueueContext.Provider></CompactCombatContext.Provider>;
    for (const [isCompact, isFolded] of [[false, false], [true, false], [false, true]]) {
      render(build(isCompact, isFolded));
      expect(screen.getByText("Хід майстра")).toBeTruthy();
      expect(screen.queryByText(/ваш хід/i)).toBeNull();
      expect(screen.queryByRole("button", { name: "Завершити хід" })).toBeNull();
      cleanup();
    }
    const waiting = { ...hidden, combatants: combat.combatants.map((entry) => (entry.id === 11 ? { ...entry, initiative: null } : entry)) };
    render(<CombatTracker view={buildView({ combat: waiting })} />);
    expect(screen.queryByText("Хід майстра")).toBeNull();
    cleanup();
    render(<CombatTracker view={buildView({ combat: { ...hidden, combatants: [] } })} />);
    expect(screen.getByText("У черзі нікого немає")).toBeTruthy();
  });

  it("BUG-117: гравець бачить у черзі лише себе — після «Завершити хід» кнопка не вертається, доки хід не відомий", async () => {
    render(<CombatTracker view={buildView({ combat: { ...combat, currentId: 11, combatants: combat.combatants.slice(0, 1) } })} />);
    fireEvent.click(screen.getByRole("button", { name: "Завершити хід" }));
    await waitFor(() => expect(mocks.endOwnCombatTurnAction).toHaveBeenCalledWith(7, 11));
    expect(screen.getByText("Хід майстра")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Завершити хід" })).toBeNull();
  });

  it("поки на мапі відкрита панель чи лоток, бій стиснутий у рядок: раунд, хто ходить і «Завершити хід», без черги", () => {
    render(<CompactCombatContext.Provider value><CombatTracker view={buildView({ combat: { ...combat, currentId: 11 } })} /></CompactCombatContext.Provider>);
    expect(screen.getByRole("heading", { name: "Раунд 2" })).toBeTruthy();
    expect(screen.getByText("Ваш хід")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Черга ходів" })).toBeNull();
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Завершити хід"]);
  });

  it("у 3D на телефоні черга спершу згорнута, а розгорнута вручну лишається розгорнутою", () => {
    const build = (isFolded: boolean) => <FoldedQueueContext.Provider value={isFolded}><CombatTracker view={buildView({ combat })} /></FoldedQueueContext.Provider>;
    const { rerender } = render(build(false));
    expect(screen.getByRole("list", { name: "Черга ходів" })).toBeTruthy();
    rerender(build(true));
    expect(screen.queryByRole("list", { name: "Черга ходів" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Показати чергу" }));
    expect(screen.getByRole("list", { name: "Черга ходів" })).toBeTruthy();
  });

  it("над 3D-світом згорнута смуга — раунд, хто ходить і кнопка ходу; у 2D заголовок лишається повним", () => {
    const build = (isFolded: boolean) => <FoldedQueueContext.Provider value={isFolded}><CombatTracker view={gmView({ combat: { ...combat, currentId: 11 } })} /></FoldedQueueContext.Provider>;
    const { rerender } = render(build(true));
    expect(screen.getByRole("heading", { name: "Раунд 2" })).toBeTruthy();
    expect(screen.getByTitle("Зараз ходить: Арвен").textContent).toBe("Зараз ходить: Арвен");
    expect(screen.getByRole("button", { name: "Наступний хід" })).toBeTruthy();
    rerender(build(false));
    fireEvent.click(screen.getByRole("button", { name: "Згорнути чергу" }));
    expect(screen.getByRole("heading", { name: "Бій · раунд 2" })).toBeTruthy();
  });

  describe("гравець ще не кинув ініціативу", () => {
    const waiting: CombatView = { ...combat, combatants: combat.combatants.map((entry) => (entry.id === 11 ? { ...entry, initiative: null } : entry)) };
    const ASK = "Киньте ініціативу з листа — вона стане в чергу сама";
    const ELSEWHERE = "Ініціативи не видно: кидки йдуть не сюди";

    it("кидки йдуть у цю кімнату — просить кинути з листа", () => {
      useGameSessionStore.setState({ active: { id: 7, name: "Печера" } });
      render(<CombatTracker view={buildView({ combat: waiting })} />);
      expect(screen.getByText(ASK)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Кидати сюди" })).toBeNull();
    });

    it.each([null, { id: 8, name: "Інша кампанія" }])("кидки йдуть не сюди (%o) — «Кидати сюди» поруч перемикає їх, навіть у згорнутій смузі", (active) => {
      useGameSessionStore.setState({ active });
      render(<CompactCombatContext.Provider value><CombatTracker view={buildView({ combat: waiting })} /></CompactCombatContext.Provider>);
      expect(screen.getByText(ELSEWHERE)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Кидати сюди" }));
      expect(useGameSessionStore.getState().active).toEqual({ id: 7, name: "Печера" });
      expect(screen.getByText(ASK)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Кидати сюди" })).toBeNull();
    });

    it("хто вже кинув, майстер і архів кнопки не мають", () => {
      const { rerender } = render(<CombatTracker view={buildView({ combat })} />);
      expect(screen.queryByRole("button", { name: "Кидати сюди" })).toBeNull();
      rerender(<CombatTracker view={gmView({ combat: waiting, myUserId: 2 })} />);
      expect(screen.queryByRole("button", { name: "Кидати сюди" })).toBeNull();
      rerender(<CombatTracker view={buildView({ combat: waiting, isArchived: true })} />);
      expect(screen.queryByRole("button", { name: "Кидати сюди" })).toBeNull();
    });
  });

  it("чужий хід, хід наступного героя й архівна кімната — без кнопки завершення", () => {
    const { rerender } = render(<CombatTracker view={buildView({ combat, myUserId: 3, myPersId: 30, myPersIds: [30] })} />);
    expect(screen.getByText("Зараз ходить: Тінь · ваш хід наступний")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Завершити хід" })).toBeNull();
    rerender(<CombatTracker view={buildView({ combat: { ...combat, currentId: 11 }, isArchived: true })} />);
    expect(screen.queryByRole("button", { name: "Завершити хід" })).toBeNull();
    rerender(<CombatTracker view={gmView({ combat: { ...combat, currentId: 11 } })} />);
    expect(screen.getByText("Зараз ходить: Арвен")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Завершити хід" })).toBeNull();
  });
});
