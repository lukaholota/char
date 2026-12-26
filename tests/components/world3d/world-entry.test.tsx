// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useContext, useRef } from "react";
import { FoldedQueueContext } from "@/components/games/CombatTracker";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorldEntry } from "@/components/games/WorldEntry";
import { readWorldSnapshot } from "@/components/games/world-client";
import { canEnterAtOnce, listSheetUrls } from "@/components/games/world-profile";
import { DiceTray } from "@/lib/components/dice/DiceTray";
import { useDiceUIStore } from "@/lib/stores/diceUIStore";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { GameSessionView } from "@/server/db/game-sessions";

const { disposed, preload } = vi.hoisted(() => ({ disposed: vi.fn(), preload: vi.fn() }));
vi.mock("react-dom", async (load) => ({ ...(await load<typeof import("react-dom")>()), preload }));
vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<typeof import("@/components/games/world-client")>()), readWorldSnapshot: vi.fn() }));
vi.mock("@/components/games/world-profile", async (load) => ({ ...(await load<typeof import("@/components/games/world-profile")>()), canEnterAtOnce: vi.fn() }));
vi.mock("@/lib/actions/game-sessions", () => ({}));
vi.mock("@/lib/actions/game-token-images", () => ({}));
vi.mock("@/lib/actions/game-image-library", () => ({}));
vi.mock("@/lib/actions/game-creature-border-color", () => ({}));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: vi.fn() }), useNoAiMode: () => ({ enabled: false }) }));
vi.mock("@/components/games/world3d/WorldRoom", async () => {
  const { useEffect } = await import("react");
  return { WorldRoom: ({ isFullscreen, onFullscreen, onExit, onFail }: { isFullscreen: boolean; onFullscreen: (isOpen: boolean) => void; onExit: () => void; onFail: (message: string) => void }) => (useEffect(() => disposed, []), <><p>живий світ</p><button onClick={() => onFullscreen(true)}>{isFullscreen ? "Розгорнуто" : "Весь екран"}</button><button onClick={onExit}>Вийти</button><button onClick={() => onFail("Майстер змінив сцену")}>Сцени немає</button></>) };
});

const read = vi.mocked(readWorldSnapshot);
const viewOf = (isOpen: boolean) => ({ id: 7, scenes: [{ id: 3, name: "Млин" }], world: { isOpen, hasFullEffects: true } }) as unknown as GameSessionView;
const Queue = () => <p data-folded={useContext(FoldedQueueContext)}>черга</p>;
/// Кімната без 3D-сцени (sceneId null) — звичайна мапа.
function Room({ isOpen = true, sceneId }: { isOpen?: boolean; sceneId: number | null }) {
  const insideRef = useRef(false);
  return sceneId === null ? null : <WorldEntry key={sceneId} view={viewOf(isOpen)} sceneId={sceneId} stageTop={null} combat={<Queue />} insideRef={insideRef} />;
}
const show = (isOpen: boolean) => <Room isOpen={isOpen} sceneId={3} />;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
  disposed.mockReset();
  preload.mockReset();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  read.mockReset().mockResolvedValue({} as WorldSnapshot);
  vi.mocked(canEnterAtOnce).mockReturnValue(false);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("вхід у світ", () => {
  it.each([[false, false], [true, true]])("телефон боком (%s): рядок бою лежить поверх світу у вікні (%s)", async (isLow, isOver) => {
    vi.stubGlobal("matchMedia", () => ({ matches: isLow, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    render(show(true));
    const strip = screen.getByText("черга").parentElement!.parentElement!;
    expect(strip.className).not.toContain("absolute");
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    await screen.findByText("живий світ");
    expect(strip.className.includes("absolute")).toBe(isOver);
    expect(strip.parentElement!.className.includes("fixed")).toBe(false);
  });

  it.each([["high", "high"], ["light", "light"], ["economy", "light"]] as const)("профіль %s просить один аркуш висот, лише з теки %s", (quality, folder) => {
    vi.stubGlobal("localStorage", { getItem: (key: string) => (key === "world3d:quality" ? quality : null) });
    render(show(true));
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    const heights = preload.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("height"));
    expect(heights).toEqual([`/world3d/environment/${folder}/height.webp`]);
  });

  it("вимкнений посеред гри доступ прибирає світ, а черга лишається; після повернення можна ввійти знову", async () => {
    const { rerender } = render(show(true));
    expect(read).not.toHaveBeenCalled();
    expect(preload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    expect(preload.mock.calls.map(([url]) => url)).toEqual(listSheetUrls("high"));
    expect(await screen.findByText("живий світ")).toBeTruthy();

    rerender(show(false));
    expect(screen.queryByText("живий світ")).toBeNull();
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/Сцену збережено/)).toBeTruthy();
    expect(screen.getByText("черга")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Увійти в 3D" })).toBeNull();

    rerender(show(true));
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    expect(await screen.findByText("живий світ")).toBeTruthy();
  });

  it("автоматичний вхід нічого не вантажить, поки доступу немає", async () => {
    vi.mocked(canEnterAtOnce).mockReturnValue(true);
    const { rerender } = render(show(false));
    await act(async () => undefined);
    expect(read).not.toHaveBeenCalled();
    rerender(show(true));
    expect(await screen.findByText("живий світ")).toBeTruthy();
  });

  it("відповідь, що запізнилася після вимкнення, світу не відкриває", async () => {
    let answer = (_snapshot: WorldSnapshot) => undefined as void;
    read.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const { rerender } = render(show(true));
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    rerender(show(false));
    await act(async () => answer({} as WorldSnapshot));
    expect(screen.queryByText("живий світ")).toBeNull();
  });

  it("зміна сцени лишає в 3D того, хто вже був усередині, а явний вихід — ні", async () => {
    const { rerender } = render(<Room sceneId={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    await screen.findByText("живий світ");
    rerender(<Room sceneId={null} />);
    rerender(<Room sceneId={4} />);
    expect(await screen.findByText("живий світ")).toBeTruthy();
    expect(read.mock.calls.map(([world]) => world.sceneId)).toEqual([3, 4]);

    fireEvent.click(screen.getByRole("button", { name: "Вийти" }));
    rerender(<Room sceneId={3} />);
    await act(async () => undefined);
    expect(read).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Увійти в 3D" })).toBeTruthy();
  });

  it("переведеного героя відмова старої сцени не викидає з 3D: нова відкривається сама", async () => {
    const { rerender } = render(<Room sceneId={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    fireEvent.click(await screen.findByRole("button", { name: "Сцени немає" }));
    expect(screen.getByRole("alert").textContent).toBe("Майстер змінив сцену");
    rerender(<Room sceneId={4} />);
    expect(await screen.findByText("живий світ")).toBeTruthy();
    expect(read.mock.calls.map(([world]) => world.sceneId)).toEqual([3, 4]);
  });

  it("після збою першими йдуть пояснення й кнопка; фокус переходить до неї, лише коли людина вже була у світі", async () => {
    const reveal = vi.fn();
    Element.prototype.scrollIntoView = reveal;
    read.mockRejectedValueOnce(new Error("збій"));
    render(show(true));
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    const reason = await screen.findByRole("alert");
    const retry = screen.getByRole("button", { name: "Спробувати ще раз" });
    expect(reason.nextElementSibling).toBe(retry);
    expect(reason.previousElementSibling).toBeNull();
    const queue = screen.getByText("черга");
    expect(retry.compareDocumentPosition(queue) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(queue.dataset.folded).toBe("true");
    expect(screen.queryByText(/Завантажиться, лише коли/)).toBeNull();
    expect(document.activeElement).not.toBe(retry);
    await vi.waitFor(() => expect(reveal).toHaveBeenCalledTimes(1));

    fireEvent.click(retry);
    fireEvent.click(await screen.findByRole("button", { name: "Сцени немає" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Спробувати ще раз" }));
    expect(reveal).toHaveBeenCalledTimes(2);
  });

  it("повернення до кімнати рушія не вантажить", async () => {
    const { unmount } = render(<Room sceneId={3} />);
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    await screen.findByText("живий світ");
    unmount();
    read.mockClear();
    preload.mockClear();
    render(<Room sceneId={3} />);
    await act(async () => undefined);
    expect(read).not.toHaveBeenCalled();
    expect(preload).not.toHaveBeenCalled();
  });

  it("Escape, який забрала панель, повного екрана не згортає; наступний — згортає", async () => {
    render(show(true));
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    fireEvent.click(await screen.findByRole("button", { name: "Весь екран" }));
    const settle = () => act(() => new Promise<void>((resolve) => { setTimeout(resolve, 5); }));
    window.addEventListener("keydown", (event) => event.preventDefault(), { once: true });
    fireEvent.keyDown(document.body, { key: "Escape" });
    await settle();
    expect(screen.getByRole("button", { name: "Розгорнуто" })).toBeTruthy();

    fireEvent.keyDown(document.body, { key: "Escape" });
    await settle();
    expect(screen.getByRole("button", { name: "Весь екран" })).toBeTruthy();
  });

  it("Escape у лотку кубиків закриває лише лоток, а світ лишається на весь екран", async () => {
    render(<>{show(true)}<DiceTray /></>);
    fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
    fireEvent.click(await screen.findByRole("button", { name: "Весь екран" }));
    act(() => useDiceUIStore.getState().open());
    const pressEscape = () => act(async () => {
      fireEvent.keyDown(document.body, { key: "Escape" });
      await new Promise((resolve) => { setTimeout(resolve, 5); });
    });
    await pressEscape();
    expect(useDiceUIStore.getState().isOpen).toBe(false);
    expect(screen.getByRole("button", { name: "Розгорнуто" })).toBeTruthy();
    await pressEscape();
    expect(screen.getByRole("button", { name: "Весь екран" })).toBeTruthy();
  });
});
