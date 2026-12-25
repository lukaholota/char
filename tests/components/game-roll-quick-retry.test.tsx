// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/lib/components/game/play-roll-chime", () => ({ playRollChime: vi.fn() }));

import { toast } from "sonner";
import { flushGameRollOutbox } from "@/lib/components/game/game-roll-publisher";
import { enqueueGameRoll, readOutbox } from "@/lib/components/game/game-roll-outbox";

const draft = { idempotencyKey: "damage-1", visibility: "PUBLIC" as const, source: "FREE" as const, persId: null, label: "Шкода", roll: { groups: [{ sides: 8, values: [5] }], d20Mode: null, modeSources: [], extra: [], bonus: 0, total: 5, check: null }, rolledAt: new Date().toISOString() };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("flushGameRollOutbox", () => {
  it.each([500, 503])("кидок, на який сервер відповів %i, пробує знову за секунду й рівно один раз, а гравець помилки не бачить", async (status) => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status }))
      .mockResolvedValueOnce(Response.json({ event: { seq: 2 } }));
    vi.stubGlobal("fetch", fetch);
    enqueueGameRoll(localStorage, { sessionId: 1, queuedAt: Date.now(), draft });

    await flushGameRollOutbox();
    expect(readOutbox(localStorage)).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(readOutbox(localStorage)).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(new Set(fetch.mock.calls.map(([, init]) => JSON.parse(init.body).idempotencyKey))).toEqual(new Set([draft.idempotencyKey]));
    expect(toast.error).not.toHaveBeenCalled();
  });
});
