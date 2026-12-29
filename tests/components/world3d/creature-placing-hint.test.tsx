// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAP_CREATURES_ADDED_MESSAGE } from "@/components/bestiary/RoomCreatureAddPanel";
import { AddMapCreaturesDialog } from "@/components/games/AddMapCreaturesDialog";
import { QuickNpcDialog } from "@/components/games/QuickNpcDialog";
import { readWorldQuality, readWorldTuning } from "@/components/games/world-client";
import { createWorldHudStore } from "@/components/games/world3d/session/world-hud-store";
import type { WorldSession } from "@/components/games/world3d/session/world-session";
import { WorldRail } from "@/components/games/world3d/WorldRail";
import type { GameSessionView } from "@/server/db/game-sessions";

const mocks = vi.hoisted(() => ({ addCreatures: vi.fn(), toastSuccess: vi.fn() }));
vi.mock("@/lib/actions/game-sessions", () => ({ addMapCreaturesAction: mocks.addCreatures, listOwnPersAction: () => Promise.resolve({ ok: true, value: [] }) }));
vi.mock("@/lib/actions/game-token-images", () => ({}));
vi.mock("@/lib/actions/game-image-library", () => ({}));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: vi.fn() }), useNoAiMode: () => ({ enabled: false }) }));
vi.mock("@/components/no-ai/ContentImage", () => ({ ContentImage: () => null }));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: mocks.toastSuccess } }));
vi.mock("@/components/games/world3d/sound/SoundPanel", () => ({ SoundPanel: () => null }));

const view = { id: 5, myRole: "GM", isArchived: false, members: [], creatures: [], combat: null } as unknown as GameSessionView;
const session = { hands: { findMover: () => null }, wake: () => {} } as unknown as WorldSession;

async function showPartyPanel(hud = createWorldHudStore(), shown = view) {
  render(<WorldRail view={shown} session={session} hud={hud} choice={{ quality: readWorldQuality(), tuning: readWorldTuning() }} onChoice={vi.fn()} isFullscreen={false} onFullscreen={vi.fn()} onExit={vi.fn()} onPerson={vi.fn()} isTight={false} isUnderStrip={false} />);
  fireEvent.click(screen.getByRole("button", { name: "Додати" }));
  await screen.findByRole("heading", { name: "Додати" });
}

function addTwoGoblins() {
  fireEvent.click(screen.getByRole("button", { name: "Додати істот" }));
  act(() => void window.dispatchEvent(new MessageEvent("message", { origin: window.location.origin, data: { type: MAP_CREATURES_ADDED_MESSAGE, name: "Гоблін", count: 2 } })));
}

function addNpc() {
  fireEvent.click(screen.getByRole("button", { name: "НІП" }));
  fireEvent.click(screen.getByRole("button", { name: "Додати НІПа" }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  mocks.addCreatures.mockResolvedValue({ ok: true, value: { name: "Корчмар" } });
});
afterEach(cleanup);

describe("підказка, куди поставити додану істоту", () => {
  it("у 3D веде до кнопки «Поставити»", async () => {
    await showPartyPanel();
    addTwoGoblins();
    expect(mocks.toastSuccess).toHaveBeenLastCalledWith("Гоблін × 2 — натисніть «Поставити» і торкніться місця");
    addNpc();
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenLastCalledWith("Корчмар — натисніть «Поставити» і торкніться місця"));
  });

  it("на 2D-мапі лишається «Розмістити»", async () => {
    render(<><AddMapCreaturesDialog sessionId={5} /><QuickNpcDialog sessionId={5} /></>);
    addTwoGoblins();
    expect(mocks.toastSuccess).toHaveBeenLastCalledWith("Гоблін × 2 — у «Розмістити», перетягніть на мапу");
    addNpc();
    await waitFor(() => expect(mocks.toastSuccess).toHaveBeenLastCalledWith("Корчмар — у «Розмістити», перетягніть на мапу"));
  });
});

it("поки майстер вибирає місце, список на вузькому екрані не закриває мапи, а потім вертається", async () => {
  const hud = createWorldHudStore();
  await showPartyPanel(hud);
  const isHiddenOnNarrow = () => /(^| )hidden /.test(screen.getByRole("heading", { name: "Додати" }).closest("[data-rail-panel]")!.className);
  expect(isHiddenOnNarrow()).toBe(false);
  act(() => hud.setState({ placingKey: "creature:4" }));
  expect(isHiddenOnNarrow()).toBe(true);
  act(() => hud.setState({ placingKey: null }));
  expect(isHiddenOnNarrow()).toBe(false);
});

it("причину відмови видно й на відкритій панелі, бо на телефоні вона закриває картку", async () => {
  const hud = createWorldHudStore();
  await showPartyPanel(hud);
  const findNotice = () => document.querySelector("[data-rail-panel] [data-covered-notice]")?.textContent;
  expect(findNotice()).toBeUndefined();
  act(() => hud.setState({ trouble: "Немає звʼязку" }));
  expect(findNotice()).toBe("Немає звʼязку");
  act(() => hud.setState({ problem: "Каель стоїть на цій групі" }));
  expect(findNotice()).toBe("Каель стоїть на цій групі");
});
