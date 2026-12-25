// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { useGameSessionConnection } from "@/lib/components/game/useGameSessionConnection";

const { playRollChime, toast } = vi.hoisted(() => ({ playRollChime: vi.fn(), toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/lib/components/game/play-roll-chime", () => ({ playRollChime, unlockRollChimeOnFirstTap: () => () => undefined }));

const openStreams: ReadableStreamDefaultController<Uint8Array>[] = [];
const fetchStream = vi.fn(async (_path: string) => new Response(new ReadableStream<Uint8Array>({ start: (controller) => void openStreams.push(controller) })));

beforeEach(() => {
  vi.useFakeTimers();
  openStreams.length = 0;
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchStream);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openRoom() {
  const room = renderHook(() => useGameSessionConnection(7));
  await act(async () => vi.advanceTimersByTimeAsync(0));
  return room;
}

it("телефон прокинувся з мертвим потоком — кімната перепідключається одразу", async () => {
  const room = await openRoom();
  expect(fetchStream).toHaveBeenCalledTimes(1);
  vi.setSystemTime(Date.now() + 60_000);
  await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
  expect(fetchStream).toHaveBeenCalledTimes(2);
  room.unmount();
});

it("живий потік після короткого переходу в іншу вкладку не рветься", async () => {
  const room = await openRoom();
  vi.setSystemTime(Date.now() + 5_000);
  await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
  expect(fetchStream).toHaveBeenCalledTimes(1);
  room.unmount();
});

it("перше ж підключення перечитує світ: рухи до підняття потоку не губляться", async () => {
  const room = await openRoom();
  const before = useGameSessionLiveStore.getState().worldTick;
  await act(async () => {
    openStreams[0].enqueue(new TextEncoder().encode('event: ready\ndata: {"hasOlder":false,"isFresh":true}\n\n'));
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(useGameSessionLiveStore.getState().worldTick).toBe(before + 1);
  room.unmount();
});

it("майстер повернув шкоду: показаний кидок міняється на місці й тихо, а незавантажений діри не лишає", async () => {
  const room = await openRoom();
  const hear = (name: string, seq: number, label: string) => act(async () => {
    openStreams[0].enqueue(new TextEncoder().encode(`event: ${name}\ndata: ${JSON.stringify({ seq, label, authorUserId: 9, roll: { groups: [], extra: [] } })}\n\n`));
    await vi.advanceTimersByTimeAsync(0);
  });
  await hear("roll", 5, "Шкода");
  await hear("roll", 6, "Атака");
  await hear("changed", 5, "Шкода, повернуто");
  await hear("changed", 2, "Давній кидок");
  expect(useGameSessionLiveStore.getState().events.map(({ seq, label }) => [seq, label])).toEqual([[5, "Шкода, повернуто"], [6, "Атака"]]);
  expect(playRollChime).not.toHaveBeenCalled();
  room.unmount();
});

it("сервер зупинився посеред гри: вкладка вертається з того самого місця без повторного дзвіночка й тостів", async () => {
  const room = await openRoom();
  const hear = (stream: number, text: string) => act(async () => {
    openStreams[stream].enqueue(new TextEncoder().encode(text));
    await vi.advanceTimersByTimeAsync(0);
  });
  const roll = (seq: number) => `id: ${seq}\nevent: roll\ndata: ${JSON.stringify({ seq, authorUserId: 9, label: "Вогнекуля", roll: { groups: [{ sides: 6, values: [3] }], extra: [] } })}\n\n`;
  await hear(0, 'event: ready\ndata: {"hasOlder":false,"isFresh":true}\n\n');
  await hear(0, roll(5));
  expect(playRollChime).toHaveBeenCalledTimes(1);

  await act(async () => {
    openStreams[0].error(new TypeError("network error"));
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(fetchStream).toHaveBeenCalledTimes(1);
  await act(async () => vi.advanceTimersByTimeAsync(1500));
  expect(fetchStream).toHaveBeenCalledTimes(2);
  expect(fetchStream.mock.calls[1][0]).toBe("/api/game-sessions/7/stream?after=5");

  await hear(1, roll(5) + roll(6) + 'event: ready\ndata: {"hasOlder":null,"isFresh":false}\n\n');
  expect(playRollChime).toHaveBeenCalledTimes(2);
  expect(useGameSessionLiveStore.getState().status).toBe("live");
  expect(toast).not.toHaveBeenCalled();
  expect(toast.error).not.toHaveBeenCalled();
  room.unmount();
});
