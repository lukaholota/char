import { toast } from "sonner";
import { readHeroTargetPersId, readRollTargetCreatureId, readRollVisibility, useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { useSheetPersStore } from "@/lib/stores/sheetPersStore";
import type { DiceRollContext, TargetSaveRequest } from "@/lib/stores/diceUIStore";
import { buildSecretRollLabel, canSeeGameRollValues, isBareCast, type GameRoll, type GameRollVisibility } from "@/rules/game-roll";
import type { RollTargetRef, RollTargets } from "@/rules/map-target-picks";
import { buildTargetSaveGameRoll, type GameRollPublication } from "./build-game-roll";
import { addGameEvents, addPendingRoll, dropPendingRoll, markMeRolling, stopMeRolling, useGameSessionLiveStore } from "./game-session-live-store";
import { playRollChime } from "./play-roll-chime";
import { clearRollVerdict, settleRollVerdict, watchRollVerdict } from "./roll-verdict";
import { createIdempotencyKey, enqueueGameRoll, flushOutbox, readOutbox, sendQueuedGameRoll, type QueuedGameRoll } from "./game-roll-outbox";
import type { GameRollEventView } from "@/server/db/game-roll-events";
import type { GameSessionMemberView } from "@/server/db/game-sessions";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { releaseZone } from "./zone-orders";

export type GameRollTarget = { sessionId: number; visibility: GameRollVisibility; persId: number | null; creatureId: number | null; heroPersId?: number | null; fromCreatureId?: number };

const RETRY_MS = 15_000;
const QUICK_RETRY_MS = [1_000, 2_000, 4_000, 8_000];
let runningFlush: Promise<void> | null = null;
let quickRetryCount = 0;
let quickRetryTimer: ReturnType<typeof setTimeout> | null = null;

/// Ціль фіксується в момент натискання: поки кубики котяться, кімнату можуть змінити в іншій вкладці.
/// picked — ціль, обрана на мапі для цього кидка, — важить більше за закріплену; null — свідомо без цілі.
/// З листа бʼє гравець (будь-яку істоту чи героя), зі статблоку — майстер або гравець зі статблоку своєї істоти (fromCreatureId).
export function captureGameRollTarget(kind: "sheet" | "free" | "pool", picked?: RollTargetRef | null, fromCreatureId?: number, rollerCreatureId?: number): GameRollTarget | null {
  const active = useGameSessionStore.getState().active;
  if (!active) return null;
  const persId = useSheetPersStore.getState().pers?.persId ?? null;
  if (kind === "sheet" && persId === null) return null;
  const isOwnCreature = kind === "free" && fromCreatureId !== undefined;
  const canTarget = kind === "sheet" || isOwnCreature || (kind === "free" && useGameSessionLiveStore.getState().view?.myRole === "GM");
  const sticky = kind === "sheet" || isOwnCreature ? readStickyCreature(active.id) : readStickyHero(active.id);
  const attackerId = fromCreatureId ?? rollerCreatureId;
  const aim = canTarget ? (picked === undefined ? sticky : picked) : null;
  return {
    sessionId: active.id,
    visibility: findMyRollVisibility(active.id),
    persId: kind === "sheet" ? persId : null,
    creatureId: aim && "creatureId" in aim ? aim.creatureId : null,
    heroPersId: aim && "persId" in aim ? aim.persId : null,
    ...(kind === "free" && attackerId !== undefined ? { fromCreatureId: attackerId } : {}),
  };
}

function readStickyCreature(sessionId: number): RollTargetRef | null {
  const creatureId = readRollTargetCreatureId(sessionId);
  return creatureId === null ? null : { creatureId };
}

function readStickyHero(sessionId: number): RollTargetRef | null {
  const persId = readHeroTargetPersId(sessionId);
  return persId === null ? null : { persId };
}

/// «Лише майстру» для самого майстра — те саме, що «Лише мені»: результат він бачить.
export function findMyRollVisibility(sessionId: number): GameRollVisibility {
  const visibility = readRollVisibility(sessionId);
  return visibility === "SECRET" && useGameSessionLiveStore.getState().view?.myRole === "GM" ? "GM" : visibility;
}

/// Кімната бачить «кидає…», поки кубики ще котяться; загублений сигнал нічого не ламає, тож без черги й повторів.
export function announceGameRollStart(target: GameRollTarget) {
  markMeRolling(target.sessionId);
  if (target.visibility === "SELF" || (typeof navigator !== "undefined" && !navigator.onLine)) return;
  void fetch(`/api/game-sessions/${target.sessionId}/rolling`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ visibility: target.visibility }),
    keepalive: true,
  }).catch(() => undefined);
}

export function settleGameRollStart(target: GameRollTarget) {
  stopMeRolling(target.sessionId);
}

/// Без цілі ряткидка немає: сервер такий запис не прийме, тож кидок навіть не стає в чергу. Площа у світі йде й порожньою: у ній може стояти той, кого гравець не бачить.
export function publishTargetSave(context: DiceRollContext, targetSave: TargetSaveRequest) {
  const target = captureGameRollTarget("free", context.rollTarget, context.fromCreatureId, context.rollerCreatureId);
  const targets = target && (context.areaTargets ?? listSingleTarget(target));
  if (!target || !targets || (isEmpty(targets) && !context.worldCue?.volume)) return void toast.info(`Оберіть ціль ряткидка ${context.worldCue ? "у світі" : "на мапі або в лотку"}`);
  publishGameRoll(target, buildTargetSaveGameRoll(context, targetSave));
}

export function publishGameRoll(target: GameRollTarget, publication: GameRollPublication) {
  const storage = findStorage();
  if (!storage) return settleGameRollStart(target);
  const item = buildQueuedRoll(target, publication, createIdempotencyKey());
  enqueueGameRoll(storage, item);
  showPendingRoll(item);
  if (item.draft.target || item.draft.heroTarget || item.draft.saves) watchRollVerdict(item.draft.idempotencyKey);
  else clearRollVerdict();
  void flushGameRollOutbox();
}

/// Повз чергу: той, хто кинув, чекає, чи стіл прийняв. Повтор із тим самим ключем кімната вдруге не застосує.
export async function sendGameRoll(target: GameRollTarget, publication: GameRollPublication, idempotencyKey: string): Promise<boolean> {
  const item = buildQueuedRoll(target, publication, idempotencyKey);
  const outcome = await sendQueuedGameRoll(item);
  if (outcome.kind !== "sent") return false;
  showSentRoll(item, outcome.event);
  return true;
}

function buildQueuedRoll(target: GameRollTarget, publication: GameRollPublication, idempotencyKey: string): QueuedGameRoll {
  return {
    sessionId: target.sessionId,
    queuedAt: Date.now(),
    draft: {
      idempotencyKey,
      visibility: target.visibility,
      source: publication.isFromSheet ? "CHARACTER" : "FREE",
      persId: publication.isFromSheet ? target.persId : null,
      label: publication.label,
      roll: addRollMood(publication.roll),
      rolledAt: new Date().toISOString(),
      ...(publication.isInitiative ? { isInitiative: true } : {}),
      ...(publication.castTargets ? { castTargets: publication.castTargets } : {}),
      ...(!publication.isFromSheet && target.fromCreatureId ? { fromCreatureId: target.fromCreatureId } : {}),
      ...buildRollTargets(target, publication),
    },
  };
}

function addRollMood(roll: GameRoll): GameRoll {
  const mood = useGameSessionStore.getState().rollMood;
  return mood ? { ...roll, mood } : roll;
}

/// Лікування йде лише героєві: закріплена ціль-ворог його не отримує.
/// Шкода з ряткидком не знімається повністю: цілі (зона або обрана ціль) кидають ряткидок на сервері.
function buildRollTargets(target: GameRollTarget, publication: GameRollPublication): Pick<QueuedGameRoll["draft"], "target" | "saves" | "heroTarget"> {
  const { kind, save, areaTargets } = publication;
  if (save) {
    const targets = areaTargets ?? listSingleTarget(target);
    return !isEmpty(targets) || publication.roll.worldCue?.volume ? { target: null, saves: { ...targets, ...save } } : { target: null };
  }
  if (!kind) return { target: null };
  if (target.heroPersId) return { target: null, heroTarget: { persId: target.heroPersId, kind } };
  if (kind === "heal") return { target: null };
  return { target: target.creatureId !== null ? { creatureId: target.creatureId, kind } : null };
}

const isEmpty = ({ creatureIds, persIds }: RollTargets) => creatureIds.length + persIds.length === 0;

function listSingleTarget(target: GameRollTarget): RollTargets {
  return { creatureIds: target.creatureId !== null ? [target.creatureId] : [], persIds: target.heroPersId ? [target.heroPersId] : [] };
}

function showPendingRoll(item: QueuedGameRoll) {
  const view = useGameSessionLiveStore.getState().view;
  const me = view?.members.find((member) => member.userId === view.myUserId);
  if (!view || view.id !== item.sessionId || !me) return;
  addPendingRoll(item.sessionId, { key: item.draft.idempotencyKey, event: buildPendingEvent(item, me) });
  if (useGameSessionStore.getState().isSoundOn && !isBareCast(item.draft)) playRollChime();
}

/// Підпис той самий, що поставить сервер: персонаж з листа, інакше привʼязаний до кімнати.
function buildPendingEvent({ draft }: QueuedGameRoll, me: GameSessionMemberView): GameRollEventView {
  const hasValues = canSeeGameRollValues(draft.visibility, { isGm: me.role === "GM" });
  const sheetPers = useSheetPersStore.getState().pers;
  const persName = draft.persId !== null && sheetPers?.persId === draft.persId ? sheetPers.name : me.persName;
  return { seq: 0, authorUserId: me.userId, authorName: me.name, persName, avatarUrl: me.avatarUrl, source: draft.source, visibility: draft.visibility, label: hasValues ? draft.label : buildSecretRollLabel(draft.roll), roll: hasValues ? draft.roll : null, total: hasValues ? draft.roll.total : null, rolledAt: draft.rolledAt, createdAt: draft.rolledAt, target: null, saves: null, heroTarget: null };
}

export function flushGameRollOutbox(): Promise<void> {
  const storage = findStorage();
  if (!storage) return Promise.resolve();
  runningFlush ??= flushOutbox(storage, { send: sendQueuedGameRoll, onSent: showSentRoll, onDropped: reportDroppedRoll, now: Date.now })
    .then(scheduleQuickRetry)
    .finally(() => {
      runningFlush = null;
    });
  return runningFlush;
}

/// Кидок, що не дійшов через збій мережі чи сервера, пробує ще за 1–8 с, а не чекає 15-секундного повтору.
function scheduleQuickRetry(queuedCount: number) {
  if (!queuedCount) quickRetryCount = 0;
  if (!queuedCount || quickRetryTimer || quickRetryCount >= QUICK_RETRY_MS.length) return;
  quickRetryTimer = setTimeout(() => {
    quickRetryTimer = null;
    void flushGameRollOutbox();
  }, QUICK_RETRY_MS[quickRetryCount++]);
}

export function retryGameRollOutbox(): () => void {
  const retry = () => {
    const storage = findStorage();
    if (storage && readOutbox(storage).length) void flushGameRollOutbox();
  };
  retry();
  const timer = setInterval(retry, RETRY_MS);
  window.addEventListener("online", retry);
  return () => {
    clearInterval(timer);
    window.removeEventListener("online", retry);
  };
}

function showSentRoll(item: QueuedGameRoll, event: Parameters<typeof addGameEvents>[1][number]) {
  addGameEvents(item.sessionId, [event]);
  settleRollVerdict(item.draft.idempotencyKey, event);
  const volume = item.draft.roll.worldCue?.volume;
  if (volume) releaseZone(volume, item.draft.idempotencyKey);
}

function reportDroppedRoll(item: QueuedGameRoll, reason: "rejected" | "expired") {
  dropPendingRoll(item.draft.idempotencyKey);
  clearRollVerdict(item.draft.idempotencyKey);
  captureGameEvent("game_roll_dropped", { reason });
  toast.error(reason === "expired" ? `Кидок «${item.draft.label}» не дійшов до кампанії — звʼязку не було 10 хвилин` : `Кампанія не прийняла кидок «${item.draft.label}»`);
}

function findStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
