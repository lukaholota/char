import { findGameSessionView, touchMemberPresence, signalGameSession, type GameSessionView } from "@/server/db/game-sessions";
import { findVisibleEvent, listEventsBefore, readEventPage, type GameRollViewer } from "@/server/db/game-roll-events";
import { runOutsideRequestTrace } from "@/lib/monitoring/run-outside-request-trace";
import { canSeeGameRoll } from "@/rules/game-roll";
import { listTokenPositions } from "@/rules/live-token-drag";
import { canSeeActor } from "@/server/db/game-world-emote";
import { subscribeToGameSession, type GameActorEmote, type GameSessionWake } from "@/server/db/game-session-signals";

const FIRST_PAGE_SIZE = 50;
const CATCH_UP_BATCH = 200;
const PING_MS = 10_000;
const HEARTBEAT_MS = 20_000;
const RETRY_MS = 2_000;
const MAX_STREAM_MS = 10 * 60_000;

/// Next на SIGTERM чекає кінця всіх відповідей, а потік живе до MAX_STREAM_MS. Збірка має кілька копій модуля, тому перелік один на процес.
type LiveStreams = { stops: Set<() => void>; isStopping: boolean };
const globalForStreams = globalThis as unknown as { gameSessionStreams?: LiveStreams };

type WakeKind = "rolls" | "session" | "presence";
/// onClose — рівно один раз, хоч би чим потік скінчився: обривом, скасуванням, вилученням учасника чи віком.
type StreamInput = { sessionId: number; userId: number; afterSeq: number | null; abortSignal: AbortSignal; onClose?: () => void };

/// Живий потік і догін після реконекту — один шлях: будь-яке пробудження перечитує події від курсора з фільтром видимості.
export function openGameSessionStream(input: StreamInput): ReadableStream<Uint8Array> {
  let cleanup = () => {};
  return new ReadableStream<Uint8Array>({
    start(controller) {
      cleanup = runOutsideRequestTrace(() => runStream(input, controller));
    },
    cancel() {
      cleanup();
    },
  });
}

function stopStreamsOnShutdown(): LiveStreams {
  const streams: LiveStreams = { stops: new Set(), isStopping: false };
  process.once("SIGTERM", () => {
    streams.isStopping = true;
    streams.stops.forEach((stop) => stop());
  });
  return streams;
}

function runStream({ sessionId, userId, afterSeq, abortSignal, onClose }: StreamInput, controller: ReadableStreamDefaultController<Uint8Array>): () => void {
  const live = (globalForStreams.gameSessionStreams ??= stopStreamsOnShutdown());
  const encoder = new TextEncoder();
  const state = { cursor: afterSeq ?? 0, viewer: { userId, isGm: false } as GameRollViewer, viewedSceneId: null as number | null, visibleTokenKeys: new Set<string>(), sessionJson: "", isReady: false, isClosed: false };
  let queue = Promise.resolve();
  const pending = new Set<WakeKind>();
  const retries = new Map<WakeKind | "enter", NodeJS.Timeout>();

  const send = (chunk: string) => {
    if (state.isClosed) return;
    try {
      controller.enqueue(encoder.encode(chunk));
    } catch {
      close();
    }
  };
  const sendJson = (event: string, json: string, id?: number) => send(`${id !== undefined ? `id: ${id}\n` : ""}event: ${event}\ndata: ${json}\n\n`);
  const sendEvent = (event: string, data: unknown, id?: number) => sendJson(event, JSON.stringify(data), id);

  const refreshSession = async (): Promise<boolean> => {
    const view = await findGameSessionView(sessionId, userId);
    if (!view) {
      sendEvent("removed", {});
      close();
      return false;
    }
    state.viewer = { userId, isGm: view.myRole === "GM" };
    state.viewedSceneId = view.viewedSceneId;
    const json = JSON.stringify(view satisfies GameSessionView);
    if (json !== state.sessionJson) {
      state.sessionJson = json;
      state.visibleTokenKeys = new Set(listTokenPositions(view).keys());
      sendJson("session", json);
    }
    return true;
  };

  const catchUp = async () => {
    for (;;) {
      const { events, lastSeq, isLast } = await readEventPage(sessionId, state.viewer, state.cursor, CATCH_UP_BATCH);
      for (const event of events) sendEvent("roll", event, event.seq);
      state.cursor = lastSeq;
      if (isLast || state.isClosed) return;
    }
  };

  const sendFirstPage = async () => {
    const { events, hasOlder } = await listEventsBefore(sessionId, state.viewer, null, FIRST_PAGE_SIZE);
    for (const event of events) sendEvent("roll", event, event.seq);
    state.cursor = events.at(-1)?.seq ?? 0;
    sendEvent("ready", { hasOlder, isFresh: true });
  };

  const sendChangedEvent = async (seq: number) => {
    const event = state.isReady && (await findVisibleEvent(sessionId, state.viewer, seq));
    if (event) sendEvent("changed", event);
  };

  const sendSeenEmote = async ({ actorKey, sceneId, emote }: GameActorEmote) => {
    if (sceneId === state.viewedSceneId && (await canSeeActor(sessionId, userId, sceneId, actorKey))) sendEvent("emote", { key: actorKey, emote });
  };

  const runTask = (task: () => Promise<unknown>) => {
    queue = queue.then(async () => {
      if (state.isClosed) return;
      try {
        await task();
      } catch (error) {
        console.warn("game session stream task failed", error instanceof Error ? error.name : "unknown");
      }
    });
  };

  /// Один таймер на вид: спроба скасовує повтор, що на неї чекав, інакше довга відмова бази множить запити.
  const retryLater = (kind: WakeKind | "enter", retry: () => void) => {
    if (!state.isClosed) retries.set(kind, setTimeout(retry, RETRY_MS));
  };

  const wake = (kind: WakeKind) => {
    if (pending.has(kind)) return;
    pending.add(kind);
    runTask(async () => {
      pending.delete(kind);
      clearTimeout(retries.get(kind));
      if (!state.isReady) return;
      if (kind === "presence" && !(await touchMemberPresence(sessionId, userId))) {
        sendEvent("removed", {});
        return close();
      }
      try {
        if (kind !== "rolls" && !(await refreshSession())) return;
        await catchUp();
      } catch (error) {
        retryLater(kind, () => wake(kind));
        throw error;
      }
    });
  };

  const onSignal = (signal: GameSessionWake) => {
    if (typeof signal === "object" && "soundUserId" in signal) {
      if (signal.sceneId === state.viewedSceneId && signal.soundUserId !== userId) sendEvent("sound", { key: signal.key });
      return;
    }
    if (typeof signal === "object" && "draggerUserId" in signal) {
      const drags = signal.sceneId === state.viewedSceneId && signal.draggerUserId !== userId ? signal.drags.filter((drag) => state.visibleTokenKeys.has(drag.key)) : [];
      if (drags.length) sendEvent("drag", drags);
      return;
    }
    if (typeof signal === "object" && "rulerUserId" in signal) {
      if (signal.sceneId === state.viewedSceneId && signal.rulerUserId !== userId) sendEvent("ruler", { userId: signal.rulerUserId, ruler: signal.ruler });
      return;
    }
    if (typeof signal === "object" && "worldSceneId" in signal) {
      if (signal.worldSceneId === state.viewedSceneId && (state.viewer.isGm || !signal.isGmOnly || signal.ownerUserIds.includes(userId))) sendEvent("world", {});
      return;
    }
    if (typeof signal === "object" && "pingerUserId" in signal) {
      if (signal.sceneId === state.viewedSceneId) sendEvent("ping", { userId: signal.pingerUserId, at: signal.at });
      return;
    }
    if (typeof signal === "object" && "actorKey" in signal) return runTask(() => sendSeenEmote(signal));
    if (typeof signal === "object" && "changedSeq" in signal) return runTask(() => sendChangedEvent(signal.changedSeq));
    if (typeof signal === "object") {
      if (signal.rollerUserId !== userId && canSeeGameRoll(signal.visibility, { isAuthor: false, isGm: state.viewer.isGm })) sendEvent("rolling", { userId: signal.rollerUserId });
      return;
    }
    if (signal === "roll") return wake("rolls");
    if (signal === "resync") sendEvent("world", {});
    wake("session");
  };

  /// Без `ready` вкладка лишається «підключаюся», тому вхід повторюється, доки не вдасться; до того сигнали нічого не читають.
  const enter = async () => {
    try {
      await touchMemberPresence(sessionId, userId);
      if (!(await refreshSession())) return;
      if (afterSeq === null) await sendFirstPage();
      else {
        await catchUp();
        sendEvent("ready", { hasOlder: null, isFresh: false });
      }
    } catch (error) {
      retryLater("enter", () => runTask(enter));
      throw error;
    }
    state.isReady = true;
    void signalGameSession(sessionId, "members").catch(() => undefined);
  };
  runTask(enter);

  const unsubscribe = subscribeToGameSession(sessionId, onSignal);
  const ping = setInterval(() => send(": ping\n\n"), PING_MS);
  /// Усі потоки кімнати нагадують про себе в одну мить, тож кімнату для них читаємо раз; різні кімнати — урізнобій.
  let heartbeat = setTimeout(() => {
    wake("presence");
    heartbeat = setInterval(() => wake("presence"), HEARTBEAT_MS);
  }, HEARTBEAT_MS - ((Date.now() + sessionId * 1_237) % HEARTBEAT_MS));
  const lifetime = setTimeout(() => runTask(async () => close()), MAX_STREAM_MS);

  function close() {
    if (state.isClosed) return;
    state.isClosed = true;
    live.stops.delete(stop);
    unsubscribe();
    clearInterval(ping);
    clearInterval(heartbeat);
    clearTimeout(lifetime);
    retries.forEach((retry) => clearTimeout(retry));
    abortSignal.removeEventListener("abort", close);
    try {
      controller.close();
    } catch {}
    onClose?.();
  }

  /// Обрив, а не звичайний кінець: після кінця вкладка вертається одразу тим самим зʼєднанням і не дає процесу вийти. AbortError Next не пише як помилку.
  function stop() {
    try {
      controller.error(new DOMException("server is stopping", "AbortError"));
    } catch {}
    close();
  }

  live.stops.add(stop);
  /// Вкладку могли закрити, доки перевіряли доступ: тоді події abort уже не буде.
  if (abortSignal.aborted) close();
  else abortSignal.addEventListener("abort", close);
  if (live.isStopping) stop();
  return close;
}
