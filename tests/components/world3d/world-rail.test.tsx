// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useMapTargetingStore, type MapTargeting } from "@/lib/components/game/map-targeting";
import { readQuickMove, readWholeBuildings, readWorldQuality, readWorldTuning } from "@/components/games/world-client";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { WorldSession } from "@/components/games/world3d/session/world-session";
import { WorldRail } from "@/components/games/world3d/WorldRail";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.mock("@/components/games/AddMapCreaturesDialog", () => ({ AddMapCreaturesDialog: () => null }));
vi.mock("@/components/games/QuickNpcDialog", () => ({ QuickNpcDialog: () => null }));
vi.mock("@/components/games/world3d/quick/AddPanel", () => ({ AddPanel: () => null }));
vi.mock("@/components/games/world3d/sound/SoundPanel", () => ({ SoundPanel: () => null }));

const setMode = vi.fn();
const navigator = { setMode, keepsBuildings: false };
const stage = { world: { isUnderground: false } };
const session = { hands: { findMover: () => null }, navigator, stage, wake: () => {} } as unknown as WorldSession;
const showRail = (isTight = false) => render(<WorldRail view={{ myRole: "PLAYER" } as GameSessionView} session={session} hud={createWorldHudStore()} choice={{ quality: readWorldQuality(), tuning: readWorldTuning() }} onChoice={vi.fn()} onPerson={vi.fn()} isFullscreen={false} onFullscreen={vi.fn()} onExit={vi.fn()} isTight={isTight} isUnderStrip={isTight} />);
const listStops = (role: string) => [...screen.getByRole(role).querySelectorAll("button")].filter(({ tabIndex, disabled }) => tabIndex === 0 && !disabled).map(({ textContent }) => textContent);
const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
const focused = () => document.activeElement?.textContent;

/// Node має власний localStorage без файла; тестам потрібен звичайний.
const shelf = new Map<string, string>();
vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
vi.stubGlobal("localStorage", { getItem: (key: string) => shelf.get(key) ?? null, setItem: (key: string, value: string) => void shelf.set(key, value) });

let measure = () => {};
beforeEach(() => vi.stubGlobal("ResizeObserver", class { constructor(run: () => void) { measure = run; } observe() {} disconnect() {} }));
afterEach(() => {
  cleanup();
  shelf.clear();
  vi.restoreAllMocks();
});

it("панель інструментів — одна зупинка Tab, далі стрілки, Home та End", () => {
  showRail();
  expect(listStops("toolbar")).toEqual(["До героя"]);
  screen.getByRole("button", { name: "До героя" }).focus();
  press("ArrowDown");
  expect(focused()).toBe("Камера");
  expect(listStops("toolbar")).toEqual(["Камера"]);
  press("End");
  expect(focused()).toBe("Вийти");
  press("ArrowDown");
  expect(focused()).toBe("До героя");
  press("ArrowUp");
  press("Home");
  expect(focused()).toBe("До героя");
});

it("режим камери вибирають стрілками, а фокус вертається до кнопки «Камера»", () => {
  showRail();
  const opener = screen.getByRole("button", { name: "Камера" });
  opener.focus();
  fireEvent.click(opener);
  expect(listStops("radiogroup")).toEqual([expect.stringContaining("Вільно")]);
  screen.getByRole("radio", { name: /Вільно/ }).focus();
  press("ArrowDown");
  expect(focused()).toContain("Закріпити поверх");
  const chosen = document.activeElement!;
  /// jsdom після штучного click вважає фокус «від миші»; у браузері Enter лишає його видимим.
  vi.spyOn(chosen, "matches").mockImplementation((selector) => selector === ":focus-visible");
  fireEvent.click(chosen);
  expect(setMode).toHaveBeenCalledWith("level", null);
  expect(document.activeElement).toBe(opener);
});

it("телефон боком: рейка у два стовпці значків, кубики під пальцем і без повного екрана, кожна кнопка з назвою", () => {
  showRail(true);
  const rail = screen.getByRole("toolbar");
  expect(rail.getAttribute("aria-orientation")).toBe("horizontal");
  expect(rail.className).toMatch(/\bgrid-cols-2\b/);
  expect([...rail.querySelectorAll("button")].map(({ textContent }) => textContent)).toEqual(["До героя", "Камера", "Вище", "Нижче", "Емоції", "Кубики", "Вигляд", "Звук", "Весь екран", "Вийти"]);
  screen.getByRole("button", { name: "До героя" }).focus();
  press("ArrowRight");
  expect(focused()).toBe("Камера");
  press("ArrowLeft");
  expect(focused()).toBe("До героя");
  expect(screen.getByRole("button", { name: "Вийти" })).toBeTruthy();
});

it("низьке вікно: «Вийти» не гортається разом з рештою, а край тане лише там, де є куди гортати", () => {
  showRail();
  const scroll = screen.getByRole("button", { name: "До героя" }).parentElement!;
  expect(scroll.contains(screen.getByRole("button", { name: "Вийти" }))).toBe(false);
  expect(scroll.contains(screen.getByRole("button", { name: "Весь екран" }))).toBe(true);
  const roll = (scrollTop: number, clientHeight = 200) => {
    Object.entries({ scrollTop, clientHeight, scrollHeight: 400 }).forEach(([key, value]) => Object.defineProperty(scroll, key, { value, configurable: true }));
    act(measure);
    return { isUp: /transparent,black_2rem/.test(scroll.className), isDown: /transparent_calc\(100%-1\.25rem\)/.test(scroll.className), hasArrow: Boolean(document.querySelector("[data-more]")) };
  };
  expect(roll(0)).toEqual({ isUp: false, isDown: true, hasArrow: true });
  expect(roll(100)).toEqual({ isUp: true, isDown: true, hasArrow: true });
  expect(roll(200)).toEqual({ isUp: true, isDown: false, hasArrow: false });
  expect(roll(0, 400)).toEqual({ isUp: false, isDown: false, hasArrow: false });
});

it.each([["підписи вміщаються", 700, false], ["низька сцена", 400, true]])("один стовпець: %s", (_, height, isIcons) => {
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(height);
  showRail();
  const rail = screen.getByRole("toolbar");
  expect([rail.hasAttribute("data-icons"), rail.getAttribute("aria-orientation"), /flex-row|flex-wrap/.test(rail.innerHTML)]).toEqual([isIcons, "vertical", false]);
  for (const button of rail.querySelectorAll("button")) expect([button.getAttribute("aria-label"), button.title]).not.toContain("");
  expect(screen.getByRole("button", { name: "Весь екран" })).toBeTruthy();
});

it("рейку зняли раніше, ніж спрацював спостерігач розміру, — помилки немає", () => {
  const { unmount } = showRail();
  unmount();
  expect(measure).not.toThrow();
});

const listQualities = () => {
  fireEvent.click(screen.getByRole("button", { name: "Вигляд" }));
  return within(screen.getByRole("radiogroup", { name: "Якість картинки" })).getAllByRole("radio");
};
const findChosen = () => listQualities().filter((radio) => radio.getAttribute("aria-checked") === "true").map(({ textContent }) => textContent);

it("пʼять виборів якості, від найлегшого; вибраний лишається в браузері", () => {
  showRail();
  const [auto, economy, ...rest] = listQualities();
  expect([auto, economy, ...rest].map(({ textContent }) => textContent)).toEqual(["Авто", "Економний", "Збалансований", "Високий", "Ultra"]);
  expect(auto.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(economy);
  cleanup();
  showRail();
  expect(findChosen()).toEqual(["Економний"]);
});

it.each([["light", "Збалансований"], ["high", "Високий"]])("давно збережене «%s» лишається вибраним", (stored, label) => {
  shelf.set("world3d:quality", stored);
  showRail();
  expect(findChosen()).toEqual([label]);
});

it("«Додати» й «Сцена» є лише в майстра чинної кампанії", () => {
  showRail();
  expect(screen.queryByRole("button", { name: /Додати|Сцена/ })).toBeNull();
});

it("«Іти з одного дотику» увімкнено, доки його не вимкнули самі", () => {
  expect(readQuickMove()).toBe(true);
  shelf.set("world3d:quick-move", "off");
  expect(readQuickMove()).toBe(false);
});

it("«Не прибирати дахи й стіни» діє одразу, памʼятається, а під землею його немає", () => {
  showRail();
  const openSettings = () => fireEvent.click(screen.getByRole("button", { name: "Вигляд" }));
  openSettings();
  fireEvent.click(screen.getByRole("switch", { name: "Не прибирати дахи й стіни" }));
  expect(navigator.keepsBuildings).toBe(true);
  expect(readWholeBuildings()).toBe(true);
  cleanup();
  stage.world.isUnderground = true;
  showRail();
  openSettings();
  expect(screen.queryByRole("switch", { name: "Не прибирати дахи й стіни" })).toBeNull();
  stage.world.isUnderground = false;
});

it.each([
  ["телефон, герой став", null, true, false],
  ["телефон, відпустили без кидка", null, false, true],
  ["широкий екран, герой став", document.body, true, true],
])("«Додати» після руки: %s", (_, offsetParent, isPlacingDropped, isOpen) => {
  vi.spyOn(HTMLElement.prototype, "offsetParent", "get").mockReturnValue(offsetParent);
  const hud = createWorldHudStore();
  render(<WorldRail view={{ myRole: "GM" } as GameSessionView} session={session} hud={hud} choice={{ quality: readWorldQuality(), tuning: readWorldTuning() }} onChoice={vi.fn()} onPerson={vi.fn()} isFullscreen={false} onFullscreen={vi.fn()} onExit={vi.fn()} isTight={false} isUnderStrip={false} />);
  const add = screen.getByRole("button", { name: "Додати" });
  fireEvent.click(add);
  act(() => hud.setState({ placingKey: "hero:1" }));
  act(() => hud.setState({ isPlacingDropped }));
  expect(add.getAttribute("aria-pressed")).toBe("true");
  act(() => hud.setState({ placingKey: null }));
  expect(add.getAttribute("aria-pressed")).toBe(String(isOpen));
});

it("почали цілитися — відкрита панель відходить, щоб не перекривати поле", async () => {
  showRail();
  fireEvent.click(screen.getByRole("button", { name: "Вигляд" }));
  expect(screen.getByRole("button", { name: "Вигляд" }).getAttribute("aria-pressed")).toBe("true");
  act(() => useMapTargetingStore.setState({ targeting: {} as MapTargeting }));
  expect(screen.getByRole("button", { name: "Вигляд" }).getAttribute("aria-pressed")).not.toBe("true");
  act(() => useMapTargetingStore.setState({ targeting: null }));
});
