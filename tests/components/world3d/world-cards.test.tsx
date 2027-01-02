// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createWorldHudStore, TABLE_BUSY, type PlanCard } from "@/components/games/world3d/session/world-hud-store";
import type { WorldSession } from "@/components/games/world3d/session/world-session";
import { WorldCards } from "@/components/games/world3d/WorldCards";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import type { GameSessionView } from "@/server/db/game-sessions";

const shareMapPick = vi.fn();
vi.mock("@/components/games/CombatTracker", () => ({ useShareMapPick: (pick: unknown) => shareMapPick(pick) }));
vi.mock("@/components/games/world3d/MechanismCards", () => ({ MechanismCards: () => null }));
vi.mock("@/components/games/world3d/ZoneCards", () => ({ ZoneCards: () => null }));
vi.mock("@/components/games/world3d/loot/LootRequests", () => ({ LootRequests: () => null }));
vi.mock("@/components/games/world3d/loot/LootCard", () => ({ LootCard: () => null }));
vi.mock("@/components/games/world3d/PersonCard", () => ({ PersonCard: () => null }));
vi.mock("@/components/games/world3d/WorldStatblock", () => ({ WorldStatblock: () => null }));
vi.mock("@/components/games/world3d/BudgetButtons", () => ({ BudgetButtons: () => null }));

const session = { hands: { press: vi.fn() }, wake: () => {} } as unknown as WorldSession;
let isLowScreen = false;
const SHEET = { isWide: false, canOpen: () => false, open: vi.fn(), openPicked: vi.fn() };
vi.stubGlobal("matchMedia", () => ({ matches: isLowScreen, addEventListener: () => {}, removeEventListener: () => {} }));

afterEach(() => {
  cleanup();
  isLowScreen = false;
});

const CLIMB = "Лазіння: майстер може попросити перевірку Атлетики";
const PROVOKED = "Спровокує атаку, якщо без «Відступу»: Вовк, Гоблін";
const showPlan = (change: Partial<PlanCard> = {}) => {
  const hud = createWorldHudStore();
  hud.setState({ plan: { costMm: 4572, riseMm: 0, heightMm: null, slowdowns: [], pins: 0, leftMm: 9144, turns: 1, isBeyond: false, canStop: true, risks: [CLIMB, PROVOKED], ...change } as unknown as PlanCard });
  render(<WorldCards view={{ myRole: "PLAYER", creatures: [], participants: [] } as unknown as GameSessionView} session={session} hud={hud} sheet={SHEET} />);
};

it("попередження ходу на звичайному екрані — повним текстом", () => {
  showPlan();
  expect(screen.getByText(CLIMB)).toBeTruthy();
  expect(screen.getByText(PROVOKED)).toBeTruthy();
});

it("на телефоні боком попередження — один рядок, повний текст за дотиком", () => {
  isLowScreen = true;
  showPlan();
  const notes = screen.getByRole("button", { name: /Лазіння · спровокує: Вовк, Гоблін/ });
  expect(notes.getAttribute("aria-expanded")).toBe("false");
  expect(screen.queryByText(CLIMB)).toBeNull();
  fireEvent.click(notes);
  expect(notes.getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByText(CLIMB)).toBeTruthy();
  expect(screen.getByText(PROVOKED)).toBeTruthy();
});

it.each([
  [{ reason: "swim", factor: 2 }, "плавання — удвічі дорожче"],
  [{ reason: "terrain", factor: 2 }, "важка місцевість — удвічі дорожче"],
  [{ reason: "terrain", factor: 3 }, "важка місцевість — утричі дорожче"],
] as const)("сповільнення %o: картка називає причину й справжній множник", (slowdown, text) => {
  showPlan({ slowdowns: [slowdown] });
  expect(screen.getByText(new RegExp(`(^|· )${text}( ·|$)`))).toBeTruthy();
});

it("літун міняє висоту цілі кнопками й може сісти", () => {
  const hands = { liftGoal: vi.fn(), land: vi.fn() };
  const hud = createWorldHudStore();
  const plan: PlanCard = { costMm: 9144, leftMm: null, riseMm: 3048, heightMm: 3048, slowdowns: [], isBeyond: false, canStop: true, turns: 1, flight: "held" };
  hud.setState({ plan });
  render(<WorldCards view={{ myRole: "PLAYER", creatures: [], participants: [] } as unknown as GameSessionView} session={{ ...session, hands } as unknown as WorldSession} hud={hud} sheet={SHEET} />);
  fireEvent.click(screen.getByRole("button", { name: "Висота: більше" }));
  fireEvent.click(screen.getByRole("button", { name: "Сісти" }));
  expect(hands.liftGoal).toHaveBeenCalledWith(1);
  expect(hands.land).toHaveBeenCalledOnce();
});

it.each([
  ["door", "closed", "таємне: гравці побачать, щойно відчините"],
  ["hatch", "barred", "таємне: гравці побачать, щойно відчините"],
  ["light", "on", "таємне, гравці не бачать"],
] as const)("таємне — %s: майстер знає, коли його побачать", (kind, state, warning) => {
  const hud = createWorldHudStore();
  const thing = { key: "cellar", nodeId: "cellar", kind, name: "Тайник", at: [0, 0, 0], yaw: 0, width: 900, height: 2000, depth: 100, state, isSecret: true } as const;
  const show = (isSecret: boolean) => hud.setState({ thing: { thing: { ...thing, at: [0, 0, 0], isSecret }, reach: "near" } });
  show(true);
  render(<WorldCards view={{ myRole: "GM", creatures: [], participants: [] } as unknown as GameSessionView} session={{ ...session, hands: {} } as unknown as WorldSession} hud={hud} sheet={SHEET} />);
  expect(screen.getByText(new RegExp(`· ${warning}$`))).toBeTruthy();
  expect(screen.getByRole("button", { name: "Відкрити гравцям" })).toBeTruthy();
  act(() => show(false));
  expect(screen.queryByText(/таємне/)).toBeNull();
});

it("висока картка прокручується, а не вилазить угору під «Будувати»", () => {
  showPlan();
  const card = screen.getByRole("button", { name: "Іти" }).parentElement!;
  expect(card.className).toContain("min-h-0");
  expect(card.className).toContain("overflow-y-auto");
  expect(card.closest("[data-hud]")!.className).toContain("[&>:is(ul,section)]:shrink");
});

it("без звʼязку «Повторити» чекає й вертається зі звʼязком, а інші відмови видно одразу", () => {
  const hud = createWorldHudStore();
  const offline = "Звʼязок зі столом перервався. Відновлюємо";
  hud.setState({ trouble: offline, problem: TABLE_BUSY, retry: vi.fn() });
  render(<WorldCards view={{ myRole: "PLAYER", creatures: [], participants: [] } as unknown as GameSessionView} session={session} hud={hud} sheet={SHEET} />);
  expect(screen.getByText(offline)).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  act(() => hud.setState({ trouble: null }));
  expect(screen.getByRole("alert").textContent).toBe(TABLE_BUSY);
  expect(screen.getByRole("button", { name: "Повторити" })).toBeTruthy();
  act(() => hud.setState({ trouble: offline, problem: "Туди не пройти" }));
  expect(screen.getByRole("alert").textContent).toBe("Туди не пройти");
});

it("вибір цілі закриває відкритий приціл зони: дотик має діставатися цілі", () => {
  const cancel = vi.fn();
  render(<WorldCards view={{ myRole: "PLAYER", myUserId: 1, creatures: [], members: [], participants: [] } as unknown as GameSessionView} session={{ ...session, aim: { cancel } } as unknown as WorldSession} hud={createWorldHudStore()} sheet={SHEET} />);
  expect(cancel).not.toHaveBeenCalled();
  act(() => useMapTargetingStore.setState({ targeting: { sessionId: 1, roll: { title: "Вогняна стріла", actions: [] }, isHeal: false, maxPicks: 1, picks: [] } }));
  expect(cancel).toHaveBeenCalledOnce();
  act(() => useMapTargetingStore.setState({ targeting: null }));
  expect(cancel).toHaveBeenCalledOnce();
});

const showThing = (thing: object, myRole = "PLAYER") => {
  const hud = createWorldHudStore();
  const send = vi.fn(async () => true);
  hud.setState({ thing: { thing: { key: "lever", nodeId: "lever", kind: "lever", name: "Важіль", state: "ready", isSecret: false, ...thing }, reach: "near" } as never });
  render(<WorldCards view={{ myRole, creatures: [], participants: [], scenes: [] } as unknown as GameSessionView} session={{ ...session, hands: { press: vi.fn(), send } } as unknown as WorldSession} hud={hud} sheet={SHEET} />);
  return send;
};

it.each(["PLAYER", "GM"])("важіль тягнуть однією кнопкою, без засуву (%s)", (role) => {
  const send = showThing({}, role);
  fireEvent.click(screen.getByRole("button", { name: "Потягнути" }));
  expect(send).toHaveBeenCalledWith({ kind: "pull", nodeId: "lever" });
  expect(screen.queryByRole("button", { name: /Замкнути|Відчинити|Зачинити/ })).toBeNull();
});

it("вікно зі шторою заслоняють і розслоняють, без штори кнопки немає", () => {
  const glass = { key: "w:glass", nodeId: "w", kind: "window", name: "Вікно", state: "closed" };
  const send = showThing({ ...glass, isCurtained: false });
  fireEvent.click(screen.getByRole("button", { name: "Заслонити" }));
  expect(send).toHaveBeenCalledWith({ kind: "curtain", key: "w:glass", state: "drawn" });
  cleanup();
  showThing({ ...glass, isCurtained: true });
  expect(screen.getByRole("button", { name: "Розслонити" })).toBeTruthy();
  cleanup();
  showThing(glass);
  expect(screen.queryByRole("button", { name: /аслонити/ })).toBeNull();
});

const HOLD = "Стійте: майстер вирішує, що сталося";
const showHold = (myRole: "PLAYER" | "GM") => {
  const hud = createWorldHudStore();
  render(<WorldCards view={{ myRole, creatures: [], members: [], participants: [] } as unknown as GameSessionView} session={session} hud={hud} sheet={SHEET} />);
  const see = (change: { problem?: string | null; isHeld?: boolean }) => act(() => hud.setState({
    ...("problem" in change ? { problem: change.problem } : {}),
    ...("isHeld" in change ? { actors: [{ key: "hero:1", canMove: true, ...(change.isHeld ? { isHeld: true } : {}) }] as never } : {}),
  }));
  return { see, read: () => screen.queryByRole("alert")?.textContent ?? null };
};

it("«Стійте…» стоїть, доки герой чекає майстра, і зникає з його рішенням", () => {
  const { see, read } = showHold("PLAYER");
  see({ problem: `Двері відчинено. ${HOLD}`, isHeld: true });
  expect(read()).toBe(`Двері відчинено. ${HOLD}`);
  see({ problem: null });
  expect(read()).toBe(HOLD);
  see({ problem: HOLD, isHeld: false });
  expect(read()).toBeNull();
  see({ problem: "Замкнено" });
  expect(read()).toBe("Замкнено");
});

it("майстрові «Стійте…» — лише відповідь на його власну дію", () => {
  const { see, read } = showHold("GM");
  see({ isHeld: true });
  expect(read()).toBeNull();
  see({ problem: HOLD });
  expect(read()).toBe(HOLD);
  see({ isHeld: false });
  expect(read()).toBeNull();
});

it("картка постановки каже, хто в руці, чому сюди не стати, і дає скасувати", () => {
  const hud = createWorldHudStore();
  const druid = { heroId: 7, userId: 20, role: "PLAYER", persId: 3, name: "Гравець", persName: "Панас", beastForm: { name: "Мавпа", imageUrl: null }, avatarUrl: null, lifeState: { kind: "up" }, conditions: { conditions: [], exhaustionLevel: 0 } };
  hud.setState({ placingKey: "hero:7", placingProblem: "Тут затісно" });
  render(<WorldCards view={{ myRole: "GM", myUserId: 10, members: [druid], creatures: [], participants: [] } as unknown as GameSessionView} session={session} hud={hud} sheet={SHEET} />);
  expect(screen.getByText("«Панас»")).toBeTruthy();
  expect(screen.getByText("у подобі: Мавпа")).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe("Тут затісно");
  expect(screen.queryByText(/фігурка з портретом/)).toBeNull();
  act(() => hud.setState({ isPlacingBodiless: true, isPlacingDropped: true }));
  expect(screen.getByText(/стане фігурка з портретом/)).toBeTruthy();
  expect(screen.getByText(/Ставимо/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Скасувати" })).toBeTruthy();
});

it("вибраних разом у 3D-світі отримує кнопка «Почати бій»", () => {
  const hud = createWorldHudStore();
  const members = [{ key: "hero:3", name: "Арвен", persId: 20, creatureId: null }, { key: "creature:5", name: "Гнат", persId: null, creatureId: 5 }];
  hud.setState({ group: { members, others: [], hasGoal: false, canGo: false } });
  render(<WorldCards view={{ myRole: "GM", creatures: [], participants: [] } as unknown as GameSessionView} session={{ ...session, hands: { group: {} } } as unknown as WorldSession} hud={hud} sheet={SHEET} />);
  expect(shareMapPick).toHaveBeenLastCalledWith({ persIds: [20], creatureIds: [5] });
});
