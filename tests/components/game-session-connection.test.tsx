// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useGameSessionConnection } from "@/lib/components/game/useGameSessionConnection";

const openStreams: ReadableStreamDefaultController<Uint8Array>[] = [];
const fetchStream = vi.fn(async () => new Response(new ReadableStream<Uint8Array>({ start: (controller) => void openStreams.push(controller) })));

beforeEach(() => {
  vi.useFakeTimers();
  openStreams.length = 0;
  fetchStream.mockClear();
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
