import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const room = vi.hoisted(() => ({ userId: 0, access: Promise.resolve(), listeners: 0, touchMemberPresence: vi.fn(), findGameSessionView: vi.fn(), signalGameSession: vi.fn(), readEventPage: vi.fn(), listEventsBefore: vi.fn() }));
vi.mock("@/server/db/game-sessions", () => room);
vi.mock("@/server/db/game-roll-events", () => room);
vi.mock("@/server/db/game-session-signals", () => ({ subscribeToGameSession: () => { room.listeners += 1; return () => { room.listeners -= 1; }; } }));
vi.mock("@/rules/live-token-drag", () => ({ listTokenPositions: () => new Map() }));
vi.mock("@/server/game-sessions/game-session-request", () => ({
  findMemberRequest: async () => { await room.access; return { userId: room.userId, sessionId: 1 }; },
  parseSeq: () => null,
  respondWithError: (status: number, error: string) => Response.json({ error }, { status }),
}));

import { GET } from "@/app/api/game-sessions/[id]/stream/route";

const SLOTS = 8;
const open = (signal: AbortSignal) => GET(new NextRequest("http://room.test/stream", { signal }), { params: Promise.resolve({ id: "1" }) });

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  /// Місця рахує памʼять процесу: кожен тест має власного гравця.
  Object.assign(room, { userId: room.userId + 1, access: Promise.resolve(), listeners: 0 });
  room.touchMemberPresence.mockReset().mockResolvedValue(true);
  room.findGameSessionView.mockReset().mockResolvedValue({ myRole: "PLAYER", viewedSceneId: 7 });
  room.signalGameSession.mockReset().mockResolvedValue(undefined);
  room.readEventPage.mockReset().mockResolvedValue({ events: [], lastSeq: 42, isLast: true });
  room.listEventsBefore.mockReset().mockResolvedValue({ events: [], hasOlder: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const WAYS_TO_CLOSE: Record<string, () => Promise<void>> = {
  "вкладку закрито, доки перевіряли доступ": async () => {
    const [tab, access] = [new AbortController(), Promise.withResolvers<void>()];
    room.access = access.promise;
    const reply = open(tab.signal);
    tab.abort();
    access.resolve();
    await reply;
  },
  "вкладку закрито посеред потоку": async () => {
    const tab = new AbortController();
    await open(tab.signal);
    await vi.advanceTimersByTimeAsync(10);
    tab.abort();
  },
  "сервер скасував тіло відповіді": async () => {
    const reply = await open(new AbortController().signal);
    await vi.advanceTimersByTimeAsync(10);
    await reply.body!.cancel();
  },
  "учасника вилучено": async () => {
    room.findGameSessionView.mockResolvedValueOnce(null);
    await (await open(new AbortController().signal)).text();
  },
  "учасника вилучено, відповіді ніхто не читає": async () => {
    room.findGameSessionView.mockResolvedValueOnce(null);
    await open(new AbortController().signal);
    await vi.advanceTimersByTimeAsync(10);
  },
};

it.each(Object.entries(WAYS_TO_CLOSE))("%s: місце, підписка й присутність не лишаються", async (_, close) => {
  for (let tab = 0; tab <= SLOTS; tab += 1) await close();
  await vi.advanceTimersByTimeAsync(10);
  expect(room.listeners).toBe(0);
  room.touchMemberPresence.mockClear();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(room.touchMemberPresence).not.toHaveBeenCalled();
  /// Місць знову рівно вісім: жодне не загублено й жодне не звільнено двічі.
  room.access = Promise.resolve();
  const tabs = Array.from({ length: SLOTS + 1 }, () => new AbortController());
  const statuses: number[] = [];
  for (const { signal } of tabs) statuses.push((await open(signal)).status);
  expect(statuses).toEqual([...Array<number>(SLOTS).fill(200), 429]);
  tabs[0].abort();
  tabs[0].abort();
  expect([(await open(new AbortController().signal)).status, (await open(new AbortController().signal)).status]).toEqual([200, 429]);
});
