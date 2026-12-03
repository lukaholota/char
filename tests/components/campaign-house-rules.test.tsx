// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => {
  const storage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  return { save: vi.fn() };
});
vi.mock("@/lib/actions/game-sessions", () => ({ saveGameSessionHouseRulesAction: mocks.save }));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: vi.fn() }), useNoAiMode: () => ({ enabled: false }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { CampaignHouseRulesEditor } from "@/components/games/CampaignHouseRules";
import { readRollPreferences } from "@/lib/components/dice/useRollPreferences";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { parseCampaignHouseRules } from "@/rules/house-rules";

function LiveEditor() {
  const view = useGameSessionLiveStore((state) => state.view);
  return view ? <CampaignHouseRulesEditor view={view} /> : null;
}

const openRules = () => fireEvent.click(screen.getByRole("button", { name: "Правила кампанії" }));
const findTraySwitch = () => screen.getByRole("switch", { name: "Закривати лоток за секунду після результату" });

beforeEach(() => {
  useGameSessionStore.setState({ active: { id: 1, name: "Кімната" }, rollChoices: {} });
  useGameSessionLiveStore.setState({ sessionId: 1, view: { id: 1, myRole: "GM", houseRules: parseCampaignHouseRules({ isTrayClosedAfterRoll: true }) } as never });
  render(<LiveEditor />);
  openRules();
  fireEvent.click(findTraySwitch());
});
afterEach(cleanup);

it("збережені правила діють одразу, не чекаючи події з потоку", async () => {
  mocks.save.mockResolvedValue({ ok: true, value: null });
  fireEvent.click(screen.getByRole("button", { name: "Зберегти" }));
  await screen.findByRole("button", { name: "Правила кампанії" });
  expect(readRollPreferences().isTrayClosedAfterRoll).toBe(false);
  openRules();
  expect(findTraySwitch().getAttribute("aria-checked")).toBe("false");
});

it("якщо зберегти не вдалося, діють попередні правила", async () => {
  mocks.save.mockResolvedValue({ ok: false, error: "Ні" });
  fireEvent.click(screen.getByRole("button", { name: "Зберегти" }));
  await vi.waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Зберегти" }).disabled).toBe(false));
  expect(readRollPreferences().isTrayClosedAfterRoll).toBe(true);
});
