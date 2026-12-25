import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ touchMemberPresence: vi.fn(), findGameSessionView: vi.fn(), signalGameSession: vi.fn(), readEventPage: vi.fn(), listEventsBefore: vi.fn(), findVisibleEvent: vi.fn(), wake: (_signal: unknown): void => undefined }));
vi.mock("@/server/db/game-sessions", () => db);
vi.mock("@/server/db/game-roll-events", () => db);
vi.mock("@/server/db/game-session-signals", () => ({ subscribeToGameSession: (_id: number, listener: (signal: unknown) => void) => ((db.wake = listener), () => undefined) }));
vi.mock("@/rules/live-token-drag", () => ({ listTokenPositions: () => new Map() }));

import { openGameSessionStream } from "./game-session-stream";

const LOST = new Error("expired transaction");
let abort: AbortController;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  abort = new AbortController();
  db.touchMemberPresence.mockReset().mockResolvedValue(true);
  db.findGameSessionView.mockReset().mockResolvedValue({ myRole: "PLAYER", viewedSceneId: 7 });
  db.signalGameSession.mockReset().mockResolvedValue(undefined);
  db.readEventPage.mockReset().mockResolvedValue({ events: [], lastSeq: 42, isLast: true });
  db.listEventsBefore.mockReset().mockResolvedValue({ events: [{ seq: 41 }, { seq: 42 }], hasOlder: true });
});
afterEach(() => {
  abort.abort();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function listen(afterSeq: number | null = null): string[] {
  const heard: string[] = [];
  const decoder = new TextDecoder();
  void openGameSessionStream({ sessionId: 1, userId: 2, afterSeq, abortSignal: abort.signal }).pipeTo(new WritableStream({
    write(chunk) {
      for (const [, name, data] of decoder.decode(chunk).matchAll(/^event: (.+)\ndata: (.*)$/gmu)) heard.push(name === "roll" ? `roll ${(JSON.parse(data) as { seq: number }).seq}` : name);
    },
  }));
  return heard;
}

it.each([
  ["присутність", db.touchMemberPresence, null],
  ["вигляд кімнати", db.findGameSessionView, null],
  ["перша сторінка журналу", db.listEventsBefore, null],
  ["догін після обриву", db.readEventPage, 40],
])("%s упала на вході: вкладка все одно дістає ready, і лише раз", async (_, step, afterSeq) => {
  step.mockRejectedValueOnce(LOST);
  const heard = listen(afterSeq);
  await vi.advanceTimersByTimeAsync(100);
  expect(heard).not.toContain("ready");
  await vi.advanceTimersByTimeAsync(2000);
  expect(heard).toEqual(["session", ...(afterSeq === null ? ["roll 41", "roll 42"] : []), "ready"]);
  await vi.advanceTimersByTimeAsync(15_000);
  expect(heard.filter((name) => name === "ready")).toHaveLength(1);
});

it("поки вхід не вдався, сигнали кімнати не вивантажують весь журнал від першої події", async () => {
  db.listEventsBefore.mockRejectedValueOnce(LOST);
  const heard = listen();
  await vi.advanceTimersByTimeAsync(100);
  db.wake("roll");
  db.wake("session");
  await vi.advanceTimersByTimeAsync(100);
  expect(db.readEventPage).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2000);
  expect(heard).toEqual(["session", "roll 41", "roll 42", "ready"]);
  db.wake("roll");
  await vi.advanceTimersByTimeAsync(10);
  expect(db.readEventPage).toHaveBeenCalledWith(1, { userId: 2, isGm: false }, 42, 200);
});

it("повернута шкода: змінений кидок приходить лише тому, хто його бачить", async () => {
  const heard = listen();
  await vi.advanceTimersByTimeAsync(100);
  db.findVisibleEvent.mockResolvedValueOnce({ seq: 41 }).mockResolvedValueOnce(null);
  db.wake({ changedSeq: 41 });
  db.wake({ changedSeq: 42 });
  await vi.advanceTimersByTimeAsync(10);
  expect(db.findVisibleEvent).toHaveBeenCalledWith(1, { userId: 2, isGm: false }, 41);
  expect(heard.filter((name) => name === "changed")).toHaveLength(1);
});

it("закрита вкладка вхід не повторює", async () => {
  db.findGameSessionView.mockRejectedValue(LOST);
  listen();
  await vi.advanceTimersByTimeAsync(100);
  abort.abort();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(db.findGameSessionView).toHaveBeenCalledTimes(1);
});

it.each([["рідкі сигнали", 10_000, 6], ["часті сигнали", 700, 16]])("тривалий збій, %s: повторів не більшає, а після одужання вони вщухають", async (_, gapMs, atMost) => {
  const heard = listen();
  await vi.advanceTimersByTimeAsync(100);
  db.findGameSessionView.mockRejectedValue(LOST);
  const counts: number[] = [];
  for (let spentMs = 0; spentMs < 120_000; spentMs += 10_000) {
    db.findGameSessionView.mockClear();
    for (let at = 0; at < 10_000; at += gapMs) {
      db.wake("session");
      await vi.advanceTimersByTimeAsync(Math.min(gapMs, 10_000 - at));
    }
    counts.push(db.findGameSessionView.mock.calls.length);
  }
  /// Крім сигналів і повторів раз на дві секунди, вкладка сама оновлює присутність, і той повтор окремий.
  expect(Math.max(...counts)).toBeLessThanOrEqual(atMost + 6);
  db.findGameSessionView.mockReset().mockResolvedValue({ myRole: "GM", viewedSceneId: 7 });
  await vi.advanceTimersByTimeAsync(2000);
  expect(heard.filter((name) => name === "session")).toHaveLength(2);
  db.findGameSessionView.mockClear();
  await vi.advanceTimersByTimeAsync(9000);
  expect(db.findGameSessionView.mock.calls.length).toBeLessThanOrEqual(1);
});

it("закрита під час збою вкладка більше нічого не повторює", async () => {
  listen();
  await vi.advanceTimersByTimeAsync(100);
  db.findGameSessionView.mockRejectedValue(LOST);
  db.wake("session");
  await vi.advanceTimersByTimeAsync(100);
  abort.abort();
  expect(vi.getTimerCount()).toBe(0);
});

/// Лише свої слухачі: у процесі тестів на SIGTERM чекає ще й сам vitest.
const foreignListeners = process.listeners("SIGTERM");
const listOwnListeners = () => process.listeners("SIGTERM").filter((listener) => !foreignListeners.includes(listener));
const stopProcess = () => listOwnListeners().forEach((listener) => listener("SIGTERM"));
const forgetProcess = () => {
  listOwnListeners().forEach((listener) => process.off("SIGTERM", listener));
  Reflect.deleteProperty(globalThis, "gameSessionStreams");
};
const listLiveStreams = () => (Reflect.get(globalThis, "gameSessionStreams") as { stops: Set<unknown> }).stops;

describe("зупинка процесу", () => {
  beforeEach(forgetProcess);
  afterEach(forgetProcess);

  function open(openStream = openGameSessionStream) {
    const onClose = vi.fn();
    const ended = openStream({ sessionId: 1, userId: 2, afterSeq: null, abortSignal: abort.signal, onClose }).pipeTo(new WritableStream()).then(() => "кінець", (error: Error) => error.name);
    return { ended, onClose };
  }

  it("SIGTERM обриває потоки обох копій модуля одним слухачем і нічого по собі не лишає", async () => {
    vi.resetModules();
    const { openGameSessionStream: openFromCopy } = await import("./game-session-stream");
    expect(openFromCopy).not.toBe(openGameSessionStream);
    const streams = [open(), open(), open(openFromCopy)];
    await vi.advanceTimersByTimeAsync(100);
    expect(listOwnListeners()).toHaveLength(1);
    stopProcess();
    expect(await Promise.all(streams.map(({ ended }) => ended))).toEqual(["AbortError", "AbortError", "AbortError"]);
    for (const { onClose } of streams) expect(onClose).toHaveBeenCalledTimes(1);
    expect(listLiveStreams().size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("потік, відкритий уже після сигналу, обривається одразу й до бази не йде", async () => {
    open();
    await vi.advanceTimersByTimeAsync(100);
    stopProcess();
    db.findGameSessionView.mockClear();
    const late = open();
    expect(await late.ended).toBe("AbortError");
    expect(late.onClose).toHaveBeenCalledTimes(1);
    expect(db.findGameSessionView).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("закрита вкладка не лишає запису про потік", async () => {
    const { ended } = open();
    await vi.advanceTimersByTimeAsync(100);
    expect(listLiveStreams().size).toBe(1);
    abort.abort();
    expect(await ended).toBe("кінець");
    expect(listLiveStreams().size).toBe(0);
  });
});
