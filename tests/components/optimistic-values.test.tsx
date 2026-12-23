// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { readOptimistic, resetOptimisticValues, sendOptimistic } from "@/components/games/optimistic-values";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  resetOptimisticValues();
  vi.useRealTimers();
});

const showRoom = () => useGameSessionLiveStore.setState({ view: {} as never });

it("хіти не застигають на показаному, коли вигляд кімнати прийшов до відповіді на запит", async () => {
  await sendOptimistic("hp", 5, async () => {
    showRoom();
    return { ok: true as const };
  });
  expect(readOptimistic("hp", 9)).toBe(5);
  vi.advanceTimersByTime(3000);
  expect(readOptimistic("hp", 9)).toBe(9);
});

it("без нового вигляду кімнати показане лишається, а не блимає старим", async () => {
  await sendOptimistic("hp", 5, async () => ({ ok: true as const }));
  vi.advanceTimersByTime(10_000);
  expect(readOptimistic("hp", 9)).toBe(5);
  showRoom();
  expect(readOptimistic("hp", 9)).toBe(9);
});
