// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readWorldQuality, readWorldTuning, saveWorldTuning } from "@/components/games/world-client";
import type { SessionProps } from "@/components/games/world3d/session/world-session";
import { WorldRoom, type WorldRoomProps } from "@/components/games/world3d/WorldRoom";

const { open, restore } = vi.hoisted(() => ({ open: vi.fn(), restore: vi.fn() }));
vi.mock("@/components/games/world3d/session/world-session", () => ({ WorldSession: { open } }));
vi.mock("@/components/games/world3d/keep-place", () => ({ rememberPlace: () => ({ snapshot: { geometryKey: "останній" } }), restorePlace: restore }));
vi.mock("@/components/games/use-room-hero-sheet", () => ({ useRoomHeroSheetOpener: () => vi.fn() }));
vi.mock("@/components/games/world3d/WorldCards", () => ({ WorldCards: () => null }));
vi.mock("@/components/games/world3d/actors/actor-label", () => ({ watchLabelSight: () => undefined }));
vi.mock("@/components/games/AddMapCreaturesDialog", () => ({ AddMapCreaturesDialog: () => null }));
vi.mock("@/components/games/QuickNpcDialog", () => ({ QuickNpcDialog: () => null }));
vi.mock("@/components/games/world3d/sound/SoundPanel", () => ({ SoundPanel: () => null }));

/// Перший пошук за роллю збирає стилі всієї панелі: на завантаженій машині це довше за типові 5 с.
vi.setConfig({ testTimeout: 30_000 });
const REBUILD_PAUSE_MS = 300;
let isPhone = false;
const listOpened = () => open.mock.calls.map(([props]) => props as SessionProps);
const buildSession = () => ({ dispose: vi.fn(), refresh: vi.fn(), showPeople: vi.fn(), limitFrames: vi.fn(), context: {}, stage: { world: { isUnderground: false } }, hands: { findMover: () => null } });

beforeEach(() => {
  isPhone = false;
  const shelf = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (key: string) => shelf.get(key) ?? null, setItem: (key: string, value: string) => void shelf.set(key, value) });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: isPhone && query === "(pointer: coarse)", addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.useFakeTimers();
  restore.mockReset();
  open.mockReset().mockImplementation(async ({ hud }: SessionProps) => {
    hud.setState({ phase: "ready" });
    return buildSession();
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pass = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
async function openPanel(onExit = vi.fn()) {
  const props = { view: { id: 1, members: [], creatures: [], combat: null }, world: {}, snapshot: { geometryKey: "перший" }, isFullscreen: false, onPortraits: () => {}, onBeside: () => {}, onFullscreen: vi.fn(), onFail: vi.fn(), onExit } as unknown as WorldRoomProps;
  render(<WorldRoom {...props} />);
  await pass();
  fireEvent.click(screen.getByRole("button", { name: "Вигляд" }));
}
const pickProfile = (name: string) => fireEvent.click(within(screen.getByRole("radiogroup", { name: "Якість картинки" })).getByRole("radio", { name }));
const pickPart = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const listOptions = (name: string) => [...(screen.getByLabelText(name) as HTMLSelectElement).options].map(({ text }) => text);

it("новий профіль перебудовує світ із того самого місця; панель і «Вийти» лишаються", async () => {
  const onExit = vi.fn();
  await openPanel(onExit);
  expect(listOpened()[0]).toMatchObject({ isReturning: false, isAuto: true, snapshot: { geometryKey: "перший" } });
  pickProfile("Економний");
  expect(screen.getAllByText("Перебудовуємо світ…").map((line) => line.getAttribute("role"))).toContain("status");
  expect(screen.queryByText("Збираємо сцену…")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Вийти" }));
  expect(onExit).toHaveBeenCalledOnce();
  await pass(REBUILD_PAUSE_MS);
  expect(listOpened()[1]).toMatchObject({ isReturning: true, isAuto: false, snapshot: { geometryKey: "останній" }, graphics: { profile: "economy" } });
  expect(restore).toHaveBeenCalledOnce();
  expect(screen.queryByText("Перебудовуємо світ…")).toBeNull();
  expect(screen.getByRole("radiogroup", { name: "Якість картинки" })).toBeTruthy();
});

it("кілька змін поспіль — одна перебудова", async () => {
  await openPanel();
  pickPart("Тіні", "economy");
  pickPart("Рослинність", "light");
  pickPart("Ефекти", "economy");
  await pass(REBUILD_PAUSE_MS);
  expect(open).toHaveBeenCalledTimes(2);
  expect(listOpened()[1].graphics).toMatchObject({ profile: "high", hasLampShadows: false, grass: 6000, drops: 3200 });
});

it("вибір, що дає ту саму картинку, і обмеження кадрів світ не чіпають", async () => {
  await openPanel();
  const session = await open.mock.results[0].value;
  pickPart("Тіні", "high");
  pickPart("Кадри", "30");
  await pass(REBUILD_PAUSE_MS);
  expect(open).toHaveBeenCalledOnce();
  expect(session.limitFrames).toHaveBeenLastCalledWith(30);
  pickPart("Кадри", "");
  expect(session.limitFrames).toHaveBeenLastCalledWith(null);
});

it("збережене обмеження кадрів діє від входу", async () => {
  saveWorldTuning({ fps: 60 });
  await openPanel();
  expect((await open.mock.results[0].value).limitFrames).toHaveBeenLastCalledWith(60);
});

it("змінені частини видно, вони лишаються в браузері й після зміни профілю, а «Скинути» вертає всі", async () => {
  await openPanel();
  expect(screen.queryByRole("button", { name: "Скинути" })).toBeNull();
  pickPart("Текстури", "light");
  pickPart("Кадри", "60");
  expect(screen.getByText(/змінено: 2/)).toBeTruthy();
  pickProfile("Збалансований");
  expect([readWorldQuality(), readWorldTuning()]).toEqual(["light", { textures: "light", fps: 60 }]);
  pickPart("Кадри", "");
  expect(readWorldTuning()).toEqual({ textures: "light" });
  screen.getByRole("button", { name: "Скинути" }).focus();
  fireEvent.click(screen.getByRole("button", { name: "Скинути" }));
  expect([readWorldTuning(), screen.queryByText(/змінено/), (screen.getByLabelText("Текстури") as HTMLSelectElement).value]).toEqual([{}, null, ""]);
  expect(document.activeElement?.tagName).toBe("SUMMARY");
});

it("Escape закриває панель і тоді, коли фокус на списку", async () => {
  await openPanel();
  const list = screen.getByLabelText("Тіні");
  fireEvent.keyDown(list, { key: "Enter" });
  expect(screen.queryByLabelText("Тіні")).toBeTruthy();
  fireEvent.keyDown(list, { key: "Escape" });
  expect(screen.queryByLabelText("Тіні")).toBeNull();
});

it("Ultra є лише на компʼютері, з поясненням і ніколи не від «Авто»", async () => {
  await openPanel();
  expect(screen.getByText("Для цього пристрою вибрано «Високий». Ultra — для потужного компʼютера.")).toBeTruthy();
  expect(listOptions("Тіні")).toEqual(["Як у профілі", "Економно", "Збалансовано", "Високо", "Ultra"]);
  pickProfile("Ultra");
  await pass(REBUILD_PAUSE_MS);
  expect(listOpened()[1].graphics.profile).toBe("ultra");
});

it("на телефоні рівнів ultra немає ніде", async () => {
  isPhone = true;
  await openPanel();
  expect(screen.queryByRole("radio", { name: "Ultra" })).toBeNull();
  expect(screen.queryByText(/Ultra —/)).toBeNull();
  for (const part of ["Текстури", "Тіні", "Рослинність", "Ефекти", "Роздільність"]) expect(listOptions(part)).toEqual(["Як у профілі", "Економно", "Збалансовано", "Високо"]);
  expect(listOptions("Кадри")).toEqual(["Без обмеження", "До 60 за секунду", "До 30 за секунду"]);
});
