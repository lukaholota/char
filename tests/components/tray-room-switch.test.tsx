// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { GameSessionView } from "@/server/db/game-sessions";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});
vi.mock("@/lib/actions/game-area-spells", () => ({ listAreaSpellsAction: vi.fn() }));
vi.mock("@/lib/actions/game-sessions", () => ({}));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));

import { TrayRoomSwitch } from "@/components/games/RoomRollTarget";
import { registerReadyMapBoard } from "@/lib/components/game/area-cast";
import { resetLiveSession, useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { openRoomRoll } from "@/lib/components/game/open-room-roll";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { useDiceUIStore, type DiceRollContext } from "@/lib/stores/diceUIStore";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";

const view = { id: 3, name: "М'ясорубка", isArchived: false, myRole: "GM", myPersId: null, myPersIds: [], members: [], creatures: [{ id: 9, label: "Розбійник" }] } as unknown as GameSessionView;
const scimitar: DiceRollContext = {
  title: "Шабля",
  isCreatureRoll: true,
  actions: [{ key: "attack", label: "Атака", count: 1, sides: 20, bonus: 3, isD20: true }],
  autoRollKey: "attack",
};

function viewRoomWhileRollsGoTo(active: { id: number; name: string } | null) {
  useGameSessionStore.setState({ active, viewedRoomId: view.id, visibilityBySession: {}, targetCreatureBySession: {}, targetHeroBySession: {} });
  resetLiveSession(view.id);
  useGameSessionLiveStore.setState({ view });
  return registerReadyMapBoard(view.id, true);
}

afterEach(() => {
  cleanup();
  useDiceUIStore.getState().close();
  useMapTargetingStore.setState({ targeting: null });
  useGameSessionStore.setState({ active: null, viewedRoomId: null });
  resetLiveSession(null);
});

describe("лоток на мапі кампанії, куди кидки не йдуть", () => {
  it("каже, чому ціль не обирається, і одним дотиком перемикає кидки сюди й вмикає вибір цілі", () => {
    const release = viewRoomWhileRollsGoTo({ id: 4, name: "Інша кампанія" });
    openRoomRoll(scimitar);
    expect(useMapTargetingStore.getState().targeting).toBeNull();
    expect(useDiceUIStore.getState().rollContext?.title).toBe("Шабля");

    render(<TrayRoomSwitch roll={scimitar} />);
    expect(screen.getByText("Кидки йдуть у «Інша кампанія», тож ціль на цій мапі не обрати.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Кидати сюди" }));

    expect(useGameSessionStore.getState().active).toEqual({ id: 3, name: "М'ясорубка" });
    expect(useMapTargetingStore.getState().targeting).toMatchObject({ sessionId: 3, roll: { title: "Шабля" } });
    expect(useDiceUIStore.getState().isOpen).toBe(false);
    release();
  });

  it("мовчить, коли кидки вже йдуть сюди", () => {
    const release = viewRoomWhileRollsGoTo({ id: 3, name: "М'ясорубка" });
    render(<TrayRoomSwitch roll={scimitar} />);
    expect(screen.queryByRole("button", { name: "Кидати сюди" })).toBeNull();
    release();
  });

  it("пояснює й тоді, коли кидки бачить лише гравець", () => {
    const release = viewRoomWhileRollsGoTo(null);
    render(<TrayRoomSwitch roll={scimitar} />);
    expect(screen.getByText("Кидки зараз бачите лише ви, тож ціль на мапі не обрати.")).toBeTruthy();
    release();
  });
});
