// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useEffect } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { GameRoomPage } from "@/components/games/GameRoomPage";
import { resetRoomTabs, useRoomTabStore } from "@/components/games/room-tabs";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.hoisted(() => {
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

const { mapOpened } = vi.hoisted(() => ({ mapOpened: vi.fn() }));
vi.mock("@/components/games/GameRoomMap", () => ({ SceneSwitch: () => null, GameRoomMap: () => (useEffect(() => { mapOpened(); }, []), <p>мапа</p>) }));
vi.mock("@/components/games/CombatTracker", () => ({ CombatTracker: () => null, useShownCombat: () => null }));
vi.mock("@/components/games/combat-turn", () => ({ CombatTurnProvider: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("@/components/games/GameSessionDock", () => ({ PopOutJournalButton: () => null, useUnseenSinceClosed: () => 2 }));
vi.mock("@/components/games/GameJournal", () => ({ GameJournal: () => <input aria-label="Чернетка" />, GameSoundToggle: () => null }));
vi.mock("@/components/games/GameRoomManagement", () => ({ GameRoomManagement: () => null }));
vi.mock("@/components/games/GameRoomPersPicker", () => ({ GameRoomPersPicker: () => null }));
vi.mock("@/components/games/GameRoomSidebar", () => ({ GameRoomInvite: () => null, GameRoomMembers: () => null }));
vi.mock("@/components/games/HeroSheetSwitcher", () => ({ HeroSheetSwitcher: () => null }));
vi.mock("@/components/games/RollTargetControls", () => ({ RollTargetChip: () => null }));
vi.mock("@/components/games/GameRollTargetBar", () => ({ useRollVisibilityChoice: () => ({ value: null, options: [] }), VisibilityPicker: () => null }));
vi.mock("@/components/games/use-scene-ambience", () => ({ SceneAmbience: () => null }));
vi.mock("@/components/games/use-games-href", () => ({ useGamesHref: () => (path: string) => path }));
vi.mock("@/components/no-ai/ModeLink", () => ({ ModeLink: ({ children, ...link }: React.ComponentProps<"a">) => <a {...link}>{children}</a> }));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));

const phone = { width: 390, height: 844, screen: [390, 844], turns: new Set<() => void>() };
const isWithin = (query: string) =>
  [...query.matchAll(/\((min|max)-(device-)?(width|height): ([\d.]+)(rem|px)\)/g)].every(([, side, onDevice, axis, limit, unit]) => {
    const size = onDevice ? phone.screen[axis === "width" ? 0 : 1] : axis === "width" ? phone.width : phone.height;
    const edge = Number(limit) * (unit === "rem" ? 16 : 1);
    return side === "min" ? size >= edge : size <= edge;
  });
vi.stubGlobal("matchMedia", (query: string) => ({ get matches() { return query.split(",").some(isWithin); }, addEventListener: (_: string, turn: () => void) => phone.turns.add(turn), removeEventListener: (_: string, turn: () => void) => phone.turns.delete(turn) }));
const turnTo = (width: number, height: number) => act(() => { Object.assign(phone, { width, height, screen: [width, height] }); phone.turns.forEach((turn) => turn()); });

const view = { id: 7, name: "Соляні печери", myRole: "PLAYER", myUserId: 1, myPersId: 5, members: [], isArchived: false, combat: null } as unknown as GameSessionView;
const bindablePers = Promise.resolve([]);
const buildRoom = (shown = view) => <GameRoomPage initialView={shown} bindablePers={bindablePers} heroSheet={<p>аркуш</p>} shownHeroPersId={5} />;
const showRoom = (shown = view) => render(buildRoom(shown));
const findPhoneTabs = () => screen.getByRole("tablist", { name: "Розділи кампанії" });
const openTab = (name: string) => fireEvent.click(within(findPhoneTabs()).getByRole("tab", { name }));

let hydratedRoom: Root | null = null;
afterEach(() => {
  cleanup();
  act(() => hydratedRoom?.unmount());
  hydratedRoom = null;
  document.body.replaceChildren();
  resetRoomTabs();
  mapOpened.mockReset();
  Object.assign(phone, { width: 390, height: 844, screen: [390, 844] });
});

it("телефон боком: назад, кидки й вкладки стають стовпцем, шапки немає; поворот мапу наново не відкриває", () => {
  showRoom();
  expect(screen.getByRole("banner")).toBeTruthy();
  expect(findPhoneTabs().getAttribute("aria-orientation")).toBe("horizontal");

  turnTo(844, 390);
  expect(screen.queryByRole("banner")).toBeNull();
  const column = findPhoneTabs().closest("[data-room-column]")!;
  expect(findPhoneTabs().getAttribute("aria-orientation")).toBe("vertical");
  expect([...column.querySelectorAll("a, button")].map((target) => target.getAttribute("aria-label") ?? target.textContent)).toEqual(["До списку кампаній", "Кидати сюди", "Мапа", "Герой", "Журнал2 нових", "Кампанія"]);
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Соляні печери");

  openTab("Герой");
  expect(useRoomTabStore.getState().tab).toBe("hero");
  expect(screen.getByText("аркуш")).toBeTruthy();

  turnTo(390, 844);
  expect(screen.getByRole("banner")).toBeTruthy();
  expect(document.querySelector("[data-room-column]")).toBeNull();
  expect(useRoomTabStore.getState().tab).toBe("hero");
  expect(mapOpened).toHaveBeenCalledOnce();
});

it("чернетка в журналі переживає поворот туди й назад", () => {
  showRoom();
  const draft = screen.getByLabelText<HTMLInputElement>("Чернетка");
  fireEvent.change(draft, { target: { value: "Іду до млина" } });
  turnTo(844, 390);
  turnTo(390, 844);
  expect(screen.getByLabelText("Чернетка")).toBe(draft);
  expect(draft.value).toBe("Іду до млина");
});

it("боком назву, роль і архів видно в «Кампанії», а на решті вкладок їх чує читач екрана", () => {
  showRoom({ ...view, isArchived: true });
  turnTo(844, 390);
  const title = screen.getByText("Ви гравець · в архіві").parentElement!;
  expect(title.className).toBe("sr-only");
  openTab("Кампанія");
  expect(title.className).not.toContain("sr-only");
  expect(title.textContent).toBe("Соляні печериВи гравець · в архіві");
});

it.each([["портрет", 390, 844, false], ["телефон боком", 844, 390, true]])("%s: розмітка сервера оживає без розбіжностей, мапа відкривається раз", async (_, width, height, hasColumn) => {
  const page = document.createElement("div");
  document.body.append(page);
  page.innerHTML = renderToString(buildRoom());
  Object.assign(phone, { width, height, screen: [width, height] });
  const sentMarkup = page.innerHTML;
  const onRecoverableError = vi.fn();
  hydratedRoom = await act(async () => hydrateRoot(page, buildRoom(), { onRecoverableError }));
  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(mapOpened).toHaveBeenCalledOnce();
  expect(page.querySelector("[data-room-column]") !== null).toBe(hasColumn);
  if (!hasColumn) expect(page.innerHTML).toBe(sentMarkup);
});

it("портрет: шапка, вкладки й розділ із мапою стоять одне під одним, як і раніше", () => {
  const [room] = showRoom().container.children;
  expect(room.className.split(" ").sort()).toEqual(["flex", "flex-1", "flex-col", "min-h-0", "overflow-hidden", "w-full"]);
  const [header, tabs, content] = room.children;
  expect(room.children).toHaveLength(3);
  expect(header.textContent).toBe("КампаніїСоляні печериВи гравецьКидати сюди");
  expect([...tabs.querySelectorAll("[role=tab]")].map((tab) => tab.textContent)).toEqual(["Мапа", "Герой", "Журнал2 нових", "Кампанія"]);
  expect(content.className).not.toMatch(/col-start-2 row-start-3/);
  expect(content.querySelector("[role=tabpanel]")!.textContent).toBe("мапа");
});

it.each([
  ["телефон у портреті з клавіатурою", 412, 380, [412, 915]],
  ["планшет у портреті з клавіатурою", 768, 430, [768, 1024]],
  ["малий планшет у портреті з клавіатурою", 600, 400, [600, 960]],
  ["компʼютер", 1440, 860, [1440, 900]],
  ["низьке вікно на компʼютері", 900, 460, [1440, 900]],
])("%s лишає звичайну шапку", (_, width, height, device) => {
  Object.assign(phone, { width, height, screen: device });
  showRoom();
  expect(screen.getByRole("banner")).toBeTruthy();
  expect(document.querySelector("[data-room-column]")).toBeNull();
});

it.each([["Android", [740, 360]], ["Safari на iPhone", [360, 740]]])("%s боком дає стовпець, хоч розмір екрана браузери рахують по-різному", (_, device) => {
  Object.assign(phone, { width: 740, height: 360, screen: device });
  showRoom();
  expect(document.querySelector("[data-room-column]")).toBeTruthy();
});
