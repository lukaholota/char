// @vitest-environment node
import { AsyncLocalStorage } from "node:async_hooks";
import * as Sentry from "@sentry/nextjs";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const postgres = vi.hoisted(() => ({ notify: (_message: { payload: string }): void => undefined }));
const db = vi.hoisted(() => ({ touchMemberPresence: vi.fn(), findGameSessionView: vi.fn(), signalGameSession: vi.fn(), readEventPage: vi.fn(), listEventsBefore: vi.fn(), GAME_SESSION_SIGNAL_CHANNEL: "game_session" }));
vi.mock("pg", () => ({
  Client: class {
    runWhereOpened = AsyncLocalStorage.snapshot();
    on(event: string, listener: typeof postgres.notify) {
      if (event === "notification") postgres.notify = (message) => this.runWhereOpened(() => listener(message));
    }
    async connect() {}
    async query() {}
    async end() {}
  },
}));
vi.mock("@/server/db/game-sessions", () => db);
vi.mock("@/server/db/game-roll-events", () => db);
vi.mock("@/server/db/game-world-emote", () => ({ canSeeActor: vi.fn() }));

import { runOutsideRequestTrace } from "@/lib/monitoring/run-outside-request-trace";
import { subscribeToGameSession } from "@/server/db/game-session-signals";
import { openGameSessionStream } from "./game-session-stream";

const SIGNALS = 600;
const sentEnvelopes: string[] = [];
const queryDatabase = <Row>(row: Row) => async () => Sentry.startSpan({ name: "db query" }, () => row);

beforeAll(() => {
  Sentry.init({ dsn: "http://key@127.0.0.1:1/1", tracesSampleRate: 1, transport: () => ({ send: async (envelope) => (sentEnvelopes.push(JSON.stringify(envelope)), {}), flush: async () => true }) });
});
beforeEach(async () => {
  await Sentry.flush(1000);
  sentEnvelopes.length = 0;
  (globalThis as { gameSessionHub?: { client: unknown; listeners: Map<number, unknown> } }).gameSessionHub!.client = null;
  db.touchMemberPresence.mockImplementation(queryDatabase(true));
  db.findGameSessionView.mockImplementation(queryDatabase({ myRole: "PLAYER", viewedSceneId: null, tokens: [], heroTokens: [], creatures: [], members: [], scenes: [] }));
  db.signalGameSession.mockImplementation(queryDatabase(undefined));
  db.readEventPage.mockImplementation(queryDatabase({ events: [], lastSeq: 0, isLast: true }));
  db.listEventsBefore.mockImplementation(queryDatabase({ events: [], hasOlder: false }));
});
afterAll(() => Sentry.close(0));

async function openRequest<Result>(handle: () => Result): Promise<{ result: Result; countChildSpans: () => number }> {
  let request: Sentry.Span | undefined;
  const result = Sentry.startSpan({ name: "GET /api/game-sessions/1/stream" }, (span) => ((request = span), handle()));
  await waitForTurn();
  return { result, countChildSpans: () => Sentry.getSpanDescendants(request!).length - 1 };
}

const waitForTurn = () => new Promise((resolve) => setTimeout(resolve, 2));

async function sendSignals() {
  for (let sent = 0; sent < SIGNALS; sent++) {
    postgres.notify({ payload: JSON.stringify({ s: 1, k: "session" }) });
    if (sent % 100 === 0) await waitForTurn();
  }
  await waitForTurn();
}

it("сигнали кімнат не чіпляють запитів до запиту, який відкрив LISTEN", async () => {
  const heard = vi.fn(() => Sentry.startSpan({ name: "db query" }, () => undefined));
  const { result: unsubscribe, countChildSpans } = await openRequest(() => subscribeToGameSession(1, heard));
  await sendSignals();
  unsubscribe();
  expect(heard.mock.calls.length).toBeGreaterThanOrEqual(SIGNALS);
  expect(countChildSpans()).toBe(0);
});

it("потік кімнати не лишає своїх запитів на запиті, що його відкрив", async () => {
  const abort = new AbortController();
  const { countChildSpans } = await openRequest(() => {
    void openGameSessionStream({ sessionId: 1, userId: 2, afterSeq: null, abortSignal: abort.signal }).pipeTo(new WritableStream());
  });
  await sendSignals();
  abort.abort();
  expect(db.findGameSessionView.mock.calls.length).toBeGreaterThan(1);
  expect(countChildSpans()).toBe(0);
});

it("робота поза запитом не бачить спана запиту", () => {
  const seen = Sentry.startSpan({ name: "GET" }, (request) => ({ request, active: runOutsideRequestTrace(() => Sentry.getActiveSpan()) }));
  expect(seen.active === seen.request).toBe(false);
});

it("помилка поза запитом доходить до Sentry, а окремих трас робота не шле", async () => {
  await runOutsideRequestTrace(async () => {
    await waitForTurn();
    Sentry.startSpan({ name: "db query" }, () => undefined);
    Sentry.captureException(new Error("room read failed"));
  });
  await Sentry.flush(1000);
  expect(sentEnvelopes.filter((envelope) => envelope.includes("room read failed"))).toHaveLength(1);
  expect(sentEnvelopes.filter((envelope) => envelope.includes('"type":"transaction"'))).toHaveLength(0);
});
