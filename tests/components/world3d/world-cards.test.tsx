// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createWorldHudStore, TABLE_BUSY, type PlanCard } from "@/components/games/world3d/session/world-hud-store";
import type { WorldSession } from "@/components/games/world3d/session/world-session";
import { WorldCards } from "@/components/games/world3d/WorldCards";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.mock("@/components/games/world3d/ZoneCards", () => ({ ZoneCards: () => null }));
vi.mock("@/components/games/world3d/loot/LootRequests", () => ({ LootRequests: () => null }));
vi.mock("@/components/games/world3d/loot/LootCard", () => ({ LootCard: () => null }));
vi.mock("@/components/games/world3d/PersonCard", () => ({ PersonCard: () => null }));
vi.mock("@/components/games/world3d/WorldStatblock", () => ({ WorldStatblock: () => null }));
vi.mock("@/components/games/world3d/BudgetButtons", () => ({ BudgetButtons: () => null }));

const session = { hands: { press: vi.fn() }, wake: () => {} } as unknown as WorldSession;
let isLowScreen = false;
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
  render(<WorldCards view={{ myRole: "PLAYER", creatures: [], participants: [] } as unknown as GameSessionView} session={session} hud={hud} />);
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
  render(<WorldCards view={{ myRole: "PLAYER", creatures: [], participants: [] } as unknown as GameSessionView} session={{ ...session, hands } as unknown as WorldSession} hud={hud} />);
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
  render(<WorldCards view={{ myRole: "GM", creatures: [], participants: [] } as unknown as GameSessionView} session={{ ...session, hands: {} } as unknown as WorldSession} hud={hud} />);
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
  render(<WorldCards view={{ myRole: "PLAYER", creatures: [], participants: [] } as unknown as GameSessionView} session={session} hud={hud} />);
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
  render(<WorldCards view={{ myRole: "PLAYER", myUserId: 1, creatures: [], members: [], participants: [] } as unknown as GameSessionView} session={{ ...session, aim: { cancel } } as unknown as WorldSession} hud={createWorldHudStore()} />);
  expect(cancel).not.toHaveBeenCalled();
  act(() => useMapTargetingStore.setState({ targeting: { sessionId: 1, roll: { title: "Вогняна стріла", actions: [] }, isHeal: false, maxPicks: 1, picks: [] } }));
  expect(cancel).toHaveBeenCalledOnce();
  act(() => useMapTargetingStore.setState({ targeting: null }));
  expect(cancel).toHaveBeenCalledOnce();
});
