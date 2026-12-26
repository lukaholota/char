// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WorldEntry } from "@/components/games/WorldEntry";
import { readWorldSnapshot } from "@/components/games/world-client";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.mock("@/components/games/world-client", async (load) => ({ ...(await load<typeof import("@/components/games/world-client")>()), readWorldSnapshot: vi.fn(), canEnterAtOnce: () => false }));
vi.mock("@/lib/actions/game-sessions", () => ({}));
vi.mock("@/lib/actions/game-token-images", () => ({}));
vi.mock("@/lib/actions/game-image-library", () => ({}));
vi.mock("@/lib/actions/game-creature-border-color", () => ({}));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: vi.fn() }), useNoAiMode: () => ({ enabled: false }) }));
vi.mock("@/components/games/world3d/WorldRoom", () => ({
  WorldRoom: ({ onExit, onFail }: { onExit: () => void; onFail: (message: string) => void }) => <><p>живий світ</p><button onClick={onExit}>Вийти</button><button onClick={() => onFail("Відеокарта зупинилась")}>Втратити GPU</button></>,
}));

const read = vi.mocked(readWorldSnapshot);
let navigation: EventTarget;

function Room({ sessionId = 7 }: { sessionId?: number }) {
  const insideRef = useRef(false);
  const view = { id: sessionId, scenes: [{ id: 3, name: "Млин" }], world: { isOpen: true, hasFullEffects: true } } as unknown as GameSessionView;
  return <WorldEntry view={view} sceneId={3} stageTop={null} combat={null} insideRef={insideRef} />;
}

const enterWorld = async () => {
  cleanup();
  const listen = vi.spyOn(navigation, "addEventListener").mockClear();
  render(<Room />);
  fireEvent.click(screen.getByRole("button", { name: "Увійти в 3D" }));
  await screen.findByText("живий світ");
  if ("navigation" in window && window.navigation) await waitFor(() => expect(listen).toHaveBeenCalled());
};
const leavePage = (change: { navigationType?: string; userInitiated?: boolean; url?: string; sameDocument?: boolean } = {}) => {
  const { navigationType = "replace", userInitiated = false, url = window.location.href, sameDocument = false } = change;
  navigation.dispatchEvent(Object.assign(new Event("navigate"), { navigationType, userInitiated, destination: { url, sameDocument } }));
};
const loadPage = async (type = "navigate", sessionId = 7) => {
  cleanup();
  read.mockClear();
  vi.spyOn(performance, "getEntriesByType").mockReturnValue([{ type }] as unknown as PerformanceEntryList);
  render(<Room sessionId={sessionId} />);
  await act(async () => undefined);
};
const expectOutside = () => {
  expect(read).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Увійти в 3D" })).toBeTruthy();
};

beforeEach(() => {
  navigation = new EventTarget();
  vi.stubGlobal("navigation", navigation);
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  Element.prototype.scrollIntoView = vi.fn();
  sessionStorage.clear();
  read.mockReset().mockResolvedValue({} as WorldSnapshot);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("повернення у світ після перезавантаження, яке зробив роутер", () => {
  it.each([["та сама адреса", ""], ["та сама кімната з іншим героєм", "?hero=5"]])("%s: світ відкривається сам, але лише раз", async (_name, query) => {
    await enterWorld();
    leavePage({ url: window.location.href + query });
    await loadPage();
    expect(await screen.findByText("живий світ")).toBeTruthy();

    await loadPage();
    expectOutside();
  });

  it.each([
    ["F5", { navigationType: "reload" }, "reload"],
    ["перехід на іншу сторінку", { url: "http://localhost/char/1" }, "navigate"],
    ["посилання на ту саму сторінку, яке відкрив код", { navigationType: "push" }, "navigate"],
    ["дотик до посилання", { userInitiated: true }, "navigate"],
    ["зміна адреси без завантаження", { sameDocument: true }, "navigate"],
  ])("%s у світ не заводить", async (_name, leave, type) => {
    await enterWorld();
    leavePage(leave);
    await loadPage(type);
    expectOutside();
  });

  it("F5 одразу після перезавантаження роутером теж у світ не заводить", async () => {
    await enterWorld();
    leavePage();
    await loadPage("reload");
    expectOutside();
  });

  it("падіння вкладки не лишає мітки, а нова вкладка її не бачить", async () => {
    await enterWorld();
    await loadPage("navigate");
    expectOutside();

    await enterWorld();
    leavePage();
    sessionStorage.clear();
    await loadPage("navigate");
    expectOutside();
  });

  it("світ, який упав після повернення, вдруге сам не відкривається", async () => {
    await enterWorld();
    leavePage();
    await loadPage();
    expect(await screen.findByText("живий світ")).toBeTruthy();
    await loadPage("navigate");
    expectOutside();
  });

  it.each(["Втратити GPU", "Вийти"])("«%s», а тоді перезавантаження роутером: світ не відкривається", async (button) => {
    await enterWorld();
    fireEvent.click(screen.getByRole("button", { name: button }));
    leavePage();
    await loadPage();
    expectOutside();
  });

  it("мітка живе хвилину й лише для своєї кімнати", async () => {
    await enterWorld();
    leavePage();
    const leftAt = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(leftAt + 59_000);
    await loadPage();
    expect(await screen.findByText("живий світ")).toBeTruthy();

    clock.mockReturnValue(leftAt);
    leavePage();
    clock.mockReturnValue(leftAt + 60_001);
    await loadPage();
    expectOutside();

    clock.mockRestore();
    await enterWorld();
    leavePage();
    await loadPage("navigate", 8);
    expectOutside();
  });

  it("браузер без Navigation API просто лишає кнопку входу", async () => {
    vi.stubGlobal("navigation", undefined);
    await enterWorld();
    await loadPage();
    expectOutside();
  });
});
