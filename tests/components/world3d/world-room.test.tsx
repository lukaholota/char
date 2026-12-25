// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { toast } from "sonner";
import { afterEach, expect, it, vi } from "vitest";
import { showRoomTab } from "@/components/games/room-tabs";
import { WorldRoom, type WorldRoomProps } from "@/components/games/world3d/WorldRoom";

const { open } = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("@/components/games/world3d/session/world-session", () => ({ WorldSession: { open } }));
vi.mock("@/components/games/world3d/WorldCards", () => ({ WorldCards: () => null }));
vi.mock("@/components/games/world3d/WorldRail", () => ({ WorldRail: () => null }));
const screenShape = { isLow: false, turns: new Set<() => void>() };
vi.stubGlobal("matchMedia", () => ({ get matches() { return screenShape.isLow; }, addEventListener: (_: string, turn: () => void) => screenShape.turns.add(turn), removeEventListener: (_: string, turn: () => void) => screenShape.turns.delete(turn) }));
const turnPhone = (isLow: boolean) => act(() => { screenShape.isLow = isLow; screenShape.turns.forEach((turn) => turn()); });

const editor = vi.hoisted(() => ({ failure: null as Error | null }));
vi.mock("@/components/games/world3d/editor", () => ({ EditorPanels: () => null, WorldEditor: { open: async () => { throw editor.failure; } } }));
vi.mock("@/components/games/world3d/actors/actor-label", () => ({ watchLabelSight: () => undefined }));

/// Голос для читача екрана за пів секунди читає людей кімнати, тож вони мають бути й у вигаданій.
const roomView = { id: 1, members: [], creatures: [], combat: null };

afterEach(() => { cleanup(); vi.useRealTimers(); });

it("поки сцена складається, з неї можна вийти, а сесію, що відкрилася запізно, прибирають", async () => {
  let finish: (session: { dispose: () => void }) => void = () => {};
  open.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
  const onExit = vi.fn();
  const props = { view: roomView, world: {}, snapshot: {}, isFullscreen: false, onFullscreen: vi.fn(), onFail: vi.fn(), onCardOpener: vi.fn(), onExit } as unknown as WorldRoomProps;
  const room = render(<WorldRoom {...props} />);
  expect(screen.getByText("Збираємо сцену…").getAttribute("role")).toBe("status");
  fireEvent.click(screen.getByRole("button", { name: "Скасувати" }));
  expect(onExit).toHaveBeenCalledOnce();

  room.unmount();
  const dispose = vi.fn();
  finish({ dispose });
  await vi.waitFor(() => expect(dispose).toHaveBeenCalledOnce());
});

function PhoneRoom({ onFullscreen }: { onFullscreen: (isOpen: boolean) => void }) {
  const [isFullscreen, setFullscreen] = useState(false);
  const change = (isOpen: boolean) => { onFullscreen(isOpen); setFullscreen(isOpen); };
  return <><WorldRoom {...{ view: roomView, world: {}, snapshot: {}, onFail: vi.fn(), onCardOpener: vi.fn(), onExit: vi.fn() } as unknown as WorldRoomProps} isFullscreen={isFullscreen} onFullscreen={change} /><button onClick={() => change(false)}>Згорнути</button></>;
}

it("голос для читача екрана спрацьовує й у порожній кімнаті", () => {
  vi.useFakeTimers();
  open.mockReturnValue(new Promise(() => {}));
  render(<PhoneRoom onFullscreen={vi.fn()} />);
  expect(vi.getTimerCount()).toBe(1);
  act(() => { vi.advanceTimersByTime(600); });
  expect(vi.getTimerCount()).toBe(0);
});

it("телефон боком розгортає світ, портретом повертає; згорнутий рукою лишається згорнутим", () => {
  open.mockReturnValue(new Promise(() => {}));
  const onFullscreen = vi.fn();
  render(<PhoneRoom onFullscreen={onFullscreen} />);
  expect(onFullscreen).not.toHaveBeenCalled();
  turnPhone(true);
  expect(onFullscreen.mock.calls).toEqual([[true]]);
  turnPhone(false);
  expect(onFullscreen.mock.calls).toEqual([[true], [false]]);
  turnPhone(true);
  onFullscreen.mockClear();
  fireEvent.click(screen.getByRole("button", { name: "Згорнути" }));
  expect(onFullscreen.mock.calls).toEqual([[false]]);
  act(() => showRoomTab("journal"));
  expect(onFullscreen).toHaveBeenCalledTimes(1);
  act(() => showRoomTab("map"));
  expect(onFullscreen).toHaveBeenLastCalledWith(true);
});

it.each([
  ["обірваний код", "Failed to load chunk /_next/static/chunks/a.js from module 1", "Частина сайту не завантажилася."],
  ["обрив чернетки", "Failed to fetch", "Не вдалося відкрити редактор. Перевірте звʼязок і спробуйте ще раз."],
])("редактор, %s: кімната лишається, сторінка сама не перезавантажується", async (_name, message, shown) => {
  editor.failure = new Error(message);
  const [reload, tell] = [vi.fn(), vi.spyOn(toast, "error").mockReturnValue(1)];
  vi.stubGlobal("location", { ...window.location, reload });
  open.mockResolvedValue({ dispose: vi.fn(), refresh: vi.fn(), showPeople: vi.fn(), context: {} });
  const props = { view: { ...roomView, canBuildWorlds: true, myRole: "GM" }, world: {}, snapshot: {}, isFullscreen: false, onFullscreen: vi.fn(), onFail: vi.fn(), onCardOpener: vi.fn(), onExit: vi.fn() } as unknown as WorldRoomProps;
  render(<WorldRoom {...props} />);
  fireEvent.click(await screen.findByRole("button", { name: "Будувати" }));
  await vi.waitFor(() => expect(tell.mock.calls.map(([text]) => text)).toEqual([shown]));
  expect(reload).not.toHaveBeenCalled();
  expect(await screen.findByRole("button", { name: "Будувати" })).toHaveProperty("disabled", false);
  tell.mockRestore();
});
