import { create } from "zustand";
import { readRollTargetCreatureId, useGameSessionStore } from "@/lib/stores/gameSessionStore";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import { collectAppliedHeroDamage, requestHeroDamage } from "@/lib/components/game/hero-damage";
import type { TokenPosition } from "@/rules/game-map";
import { EMPTY_GAME_ROLL } from "@/rules/game-roll";
import { listSheetPersIds } from "@/rules/game-room-heroes";
import type { CampaignHouseRules } from "@/rules/house-rules";
import type { GameSessionView } from "@/server/db/game-sessions";

export type GameConnectionStatus = "idle" | "connecting" | "live" | "reconnecting" | "paused" | "offline" | "signed_out" | "lost";

type LiveState = {
  sessionId: number | null;
  status: GameConnectionStatus;
  view: GameSessionView | null;
  events: GameRollEventView[];
  hasOlder: boolean;
  isLoadingOlder: boolean;
  rollingUserIds: number[];
  mapPings: MapPing[];
  liveFromSeq: number | null;
  pendingRolls: PendingGameRoll[];
  rollKeys: Record<number, string>;
  /// Росте з кожним сигналом «світ сцени змінився»; сам світ читає лише той, хто в нього увійшов.
  worldTick: number;
};

export type MapPing = { userId: number; at: TokenPosition };
export type PendingGameRoll = { key: string; event: GameRollEventView };

const ROLLING_TIMEOUT_MS = 8000;
const MAP_PING_MS = 3000;
const EMPTY: Omit<LiveState, "sessionId"> = { status: "idle", view: null, events: [], hasOlder: false, isLoadingOlder: false, rollingUserIds: [], mapPings: [], liveFromSeq: null, pendingRolls: [], rollKeys: {}, worldTick: 0 };
const rollingTimers = new Map<number, ReturnType<typeof setTimeout>>();
const mapPingTimers = new Map<number, ReturnType<typeof setTimeout>>();

export const useGameSessionLiveStore = create<LiveState>(() => ({ sessionId: null, ...EMPTY }));

export function resetLiveSession(sessionId: number | null) {
  rollingTimers.forEach(clearTimeout);
  rollingTimers.clear();
  mapPingTimers.forEach(clearTimeout);
  mapPingTimers.clear();
  useGameSessionLiveStore.setState({ sessionId, ...EMPTY });
}

/// Результат міг загубитися (кубики скинули, вкладку закрили) — тоді «кидає…» саме згасає.
export function markMemberRolling(sessionId: number, userId: number) {
  const state = useGameSessionLiveStore.getState();
  if (state.sessionId !== sessionId) return;
  clearTimeout(rollingTimers.get(userId));
  rollingTimers.set(userId, setTimeout(() => stopMembersRolling([userId]), ROLLING_TIMEOUT_MS));
  if (!state.rollingUserIds.includes(userId)) useGameSessionLiveStore.setState({ rollingUserIds: [...state.rollingUserIds, userId] });
}

/// Один пінг на учасника: новий замінює попередній, а відлуння власного з потоку лише продовжує його.
export function showMapPing(sessionId: number, ping: MapPing) {
  const state = useGameSessionLiveStore.getState();
  if (state.sessionId !== sessionId) return;
  const dropPing = (pings: MapPing[]) => pings.filter((shown) => shown.userId !== ping.userId);
  clearTimeout(mapPingTimers.get(ping.userId));
  mapPingTimers.set(ping.userId, setTimeout(() => useGameSessionLiveStore.setState((current) => ({ mapPings: dropPing(current.mapPings) })), MAP_PING_MS));
  useGameSessionLiveStore.setState({ mapPings: [...dropPing(state.mapPings), ping] });
}

export function markMeRolling(sessionId: number) {
  const myUserId = useGameSessionLiveStore.getState().view?.myUserId;
  if (myUserId) markMemberRolling(sessionId, myUserId);
}

export function stopMeRolling(sessionId: number) {
  const state = useGameSessionLiveStore.getState();
  if (state.sessionId === sessionId && state.view) stopMembersRolling([state.view.myUserId]);
}

/// Свій кидок видно в журналі одразу, як осіли кубики; відповідь сервера лише замінює його справжнім.
export function addPendingRoll(sessionId: number, pending: PendingGameRoll) {
  const state = useGameSessionLiveStore.getState();
  if (state.sessionId !== sessionId) return;
  useGameSessionLiveStore.setState({ pendingRolls: [...state.pendingRolls, pending] });
  stopMeRolling(sessionId);
}

/// Своє повідомлення видно одразу; справжнє приходить потоком і стає на його місце за тим самим ключем.
export function addPendingMessage(sessionId: number, pending: { key: string; text: string; isForGm: boolean }) {
  const { view } = useGameSessionLiveStore.getState();
  const me = view?.members.find((member) => member.userId === view.myUserId);
  if (!me) return;
  const now = new Date().toISOString();
  const event: GameRollEventView = { seq: 0, authorUserId: me.userId, authorName: me.name, persName: me.persName, avatarUrl: me.avatarUrl, source: "MESSAGE", visibility: pending.isForGm ? "GM" : "PUBLIC", label: pending.text, roll: EMPTY_GAME_ROLL, total: EMPTY_GAME_ROLL.total, rolledAt: now, createdAt: now, target: null, saves: null, heroTarget: null };
  addPendingRoll(sessionId, { key: pending.key, event });
}

export function dropPendingRoll(key: string) {
  const { pendingRolls } = useGameSessionLiveStore.getState();
  if (pendingRolls.some((pending) => pending.key === key)) useGameSessionLiveStore.setState({ pendingRolls: pendingRolls.filter((pending) => pending.key !== key) });
}

function stopMembersRolling(userIds: readonly number[]) {
  for (const userId of userIds) {
    clearTimeout(rollingTimers.get(userId));
    rollingTimers.delete(userId);
  }
  const { rollingUserIds } = useGameSessionLiveStore.getState();
  const left = rollingUserIds.filter((userId) => !userIds.includes(userId));
  if (left.length !== rollingUserIds.length) useGameSessionLiveStore.setState({ rollingUserIds: left });
}

export function setConnectionStatus(sessionId: number, status: GameConnectionStatus) {
  const state = useGameSessionLiveStore.getState();
  if (state.sessionId !== sessionId) return;
  const liveFromSeq = state.liveFromSeq ?? (status === "live" ? (state.events.at(-1)?.seq ?? 0) : null);
  useGameSessionLiveStore.setState({ status, liveFromSeq });
}

export function setSessionView(view: GameSessionView) {
  if (useGameSessionLiveStore.getState().sessionId !== view.id) return;
  useGameSessionLiveStore.setState({ view });
  dropFinishedRollTarget(view);
}

/// Живий стан переважає оновлену сторінку, тож без цього майстер до наступної події потоку грав би за старими правилами.
export function showSavedHouseRules(sessionId: number, houseRules: CampaignHouseRules) {
  const { view } = useGameSessionLiveStore.getState();
  if (view?.id === sessionId) useGameSessionLiveStore.setState({ view: { ...view, houseRules } });
}

/// Повалений ворог лишався б ціллю наступних кидків, і гравець бив би вже мертвого.
function dropFinishedRollTarget(view: GameSessionView) {
  const targetId = readRollTargetCreatureId(view.id);
  if (targetId === null) return;
  const target = view.creatures.find((creature) => creature.id === targetId);
  if (!target || target.isDown) useGameSessionStore.getState().setRollTarget(view.id, null);
}

export function markWorldChanged(sessionId: number) {
  const state = useGameSessionLiveStore.getState();
  if (state.sessionId === sessionId) useGameSessionLiveStore.setState({ worldTick: state.worldTick + 1 });
}

export function setHasOlder(sessionId: number, hasOlder: boolean) {
  if (useGameSessionLiveStore.getState().sessionId === sessionId) useGameSessionLiveStore.setState({ hasOlder });
}

export function addGameEvents(sessionId: number, incoming: readonly GameRollEventView[]) {
  const state = useGameSessionLiveStore.getState();
  if (state.sessionId !== sessionId || !incoming.length) return;
  useGameSessionLiveStore.setState({ events: markCancelledRolls(mergeBySeq(state.events, incoming), incoming), ...matchPendingRolls(state, incoming) });
  stopMembersRolling(incoming.flatMap((event) => event.authorUserId ?? []));
  syncSheetHeroDamage(state, sessionId, incoming);
}

/// Змінений кидок лише замінює вже показаний: старіший за завантажену сторінку лишив би в журналі діру.
export function replaceGameEvent(sessionId: number, changed: GameRollEventView) {
  const { sessionId: openId, events } = useGameSessionLiveStore.getState();
  if (openId === sessionId) useGameSessionLiveStore.setState({ events: events.map((event) => (event.seq === changed.seq ? changed : event)) });
}

/// Лише події після підключення: старі удари лист уже отримав з сервера разом зі сторінкою.
/// Майстер відкриває в кімнаті й листи гравців — їхні хіти теж мають оновлюватися наживо.
function syncSheetHeroDamage(state: LiveState, sessionId: number, incoming: readonly GameRollEventView[]) {
  const { view, liveFromSeq } = state;
  if (!view || liveFromSeq === null) return;
  const liveEvents = incoming.filter((event) => event.seq > liveFromSeq);
  listSheetPersIds(view)
    .flatMap((persId) => collectAppliedHeroDamage(sessionId, persId, liveEvents).map((request) => (view.myPersIds.includes(persId) ? request : { ...request, isOthersHero: true })))
    .forEach(requestHeroDamage);
}

/// Потік може принести свій кидок раніше за відповідь на POST, тож справжній кидок шукаємо за міткою й сумою, а не за ключем.
function matchPendingRolls(state: LiveState, incoming: readonly GameRollEventView[]): Pick<LiveState, "pendingRolls" | "rollKeys"> {
  let pendingRolls = state.pendingRolls;
  const rollKeys = { ...state.rollKeys };
  for (const event of incoming) {
    if (event.authorUserId !== state.view?.myUserId || rollKeys[event.seq]) continue;
    const match = pendingRolls.find((pending) => pending.event.label === event.label && pending.event.total === event.total);
    if (!match) continue;
    rollKeys[event.seq] = match.key;
    pendingRolls = pendingRolls.filter((pending) => pending !== match);
  }
  return { pendingRolls, rollKeys };
}

/// Потік приносить лише нову подію скасування — сам скасований кидок позначаємо тут.
function markCancelledRolls(events: GameRollEventView[], incoming: readonly GameRollEventView[]): GameRollEventView[] {
  const cancelledSeqs = new Set(incoming.flatMap((event) => event.cancelsSeq ?? []));
  const confirmedSeqs = new Set(incoming.flatMap((event) => event.confirmsSeq ?? []));
  if (!cancelledSeqs.size && !confirmedSeqs.size) return events;
  return events.map((event) => {
    if (cancelledSeqs.has(event.seq) && !event.isCancelled) return { ...event, isCancelled: true };
    if (confirmedSeqs.has(event.seq) && event.damageReview?.isPending) return { ...event, damageReview: { ...event.damageReview, isPending: false } };
    return event;
  });
}

/// Події приходять і з потоку, і з відповіді на власний кидок, і зі старших сторінок — порядок тримає лише seq.
export function mergeBySeq(current: readonly GameRollEventView[], incoming: readonly GameRollEventView[]): GameRollEventView[] {
  const bySeq = new Map(current.map((event) => [event.seq, event]));
  for (const event of incoming) bySeq.set(event.seq, event);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

export async function loadOlderGameEvents(sessionId: number) {
  const state = useGameSessionLiveStore.getState();
  if (state.sessionId !== sessionId || state.isLoadingOlder || !state.hasOlder) return;
  useGameSessionLiveStore.setState({ isLoadingOlder: true });
  try {
    const before = state.events[0]?.seq;
    const response = await fetch(`/api/game-sessions/${sessionId}/events${before ? `?before=${before}` : ""}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`older events ${response.status}`);
    const page = (await response.json()) as { events: GameRollEventView[]; hasOlder: boolean };
    addGameEvents(sessionId, page.events);
    setHasOlder(sessionId, page.hasOlder);
  } finally {
    if (useGameSessionLiveStore.getState().sessionId === sessionId) useGameSessionLiveStore.setState({ isLoadingOlder: false });
  }
}
