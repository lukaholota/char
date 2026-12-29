"use client";

import { useCallback, useContext, useEffect, useRef, useState, type ComponentType, type ReactNode, type RefObject } from "react";
import { preload } from "react-dom";
import { Box, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { findAudioContext } from "@/lib/components/game/play-roll-chime";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { isChunkLoadError, reloadIfOnline } from "@/lib/offline/chunk-load-error";
import { cn } from "@/lib/utils";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { GameSessionView } from "@/server/db/game-sessions";
import { FoldedQueueContext } from "./CombatTracker";
import { ToolPanelSlotContext, useRoomTabStore } from "./room-tabs";
import { useLowScreen } from "./use-low-screen";
import type { WorldRef } from "./world-client";
import { WorldPortraitsContext, type WorldPortraits } from "./world-portraits";
import { canEnterAtOnce, findDevice, isAutoEntryChosen, listSheetUrls, pickSheetSet, saveAutoEntry, WORLDS_CLOSED } from "./world-profile";
import { takeForcedReload } from "./world-return";
import type { WorldRoomProps } from "./world3d/WorldRoom";

type Opened = { Room: ComponentType<WorldRoomProps>; snapshot: WorldSnapshot };
type WorldOpening = typeof import("./world-opening");
/// opening є лише в того, хто вже був у світі: з ним іде й порада взяти легшу графіку.
type Entry = { phase: "closed" } | { phase: "loading" } | { phase: "open"; opened: Opened } | { phase: "failed"; message: string; opening?: WorldOpening | null };
/// insideRef живе, доки відкрита кімната: сцена монтує вхід наново, а хто вже був у 3D, не натискає «Увійти» вдруге.
const AWAY_WHILE_BUILDING = "[@container(max-width:40rem)]:group-has-[[data-world-editor]]/world:hidden";

type Props = { view: GameSessionView; sceneId: number; stageTop: ReactNode; combat: ReactNode; insideRef: RefObject<boolean> };

/// Вище за меню сайту (70) і нижче за перевірку шкоди (80) та діалоги.
/// Рамка, а не відступ: смуга над світом стоїть абсолютно, і відступ її не зсунув би з-під вирізу.
const FULLSCREEN = "fixed inset-0 z-[75] border-solid border-slate-950 bg-slate-950 [border-width:var(--safe-top)_var(--safe-right)_var(--safe-bottom)_var(--safe-left)]";
/// Картка вибраного стоїть поруч зі світом на весь екран: колонка та сама, що й на сторінці.
const FULLSCREEN_BESIDE = "lg:right-[clamp(22rem,var(--side-panel-width),100%_-_30rem)] lg:![border-right-width:0]";
const OVER_WORLD = "pointer-events-none absolute inset-x-0 top-0 z-10 pr-16 [@container(min-width:40rem)]:pr-24 [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_section]:bg-slate-950/85";

/// Телефон боком: ліворуч лишається стовпець вкладок кімнати, праворуч рейка світу має два стовпці.
const FULLSCREEN_LOW = "!left-[calc(4rem+var(--safe-left))] ![border-left-width:0]";
const OVER_WORLD_LOW = "pr-[7.25rem] [@container(min-width:40rem)]:pr-[7.25rem]";

/// Легкий екран сцени-світу: рушій завантажується лише після «Увійти в 3D», а вихід прибирає його цілком.
export function WorldEntry({ view, sceneId, stageTop, combat, insideRef }: Props) {
  const isAllowed = view.world?.isOpen ?? false;
  const { entry, enter, retry, leave, fail } = useWorldLease({ sessionId: view.id, sceneId }, isAllowed, insideRef);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isBesideChosen, setIsBeside] = useState(false);
  const isSideFolded = useRoomTabStore((state) => state.isSideFolded);
  const sideSlot = useContext(ToolPanelSlotContext);
  const isBeside = isFullscreen && isBesideChosen && !isSideFolded;
  const [portraits, setPortraits] = useState<WorldPortraits | null>(null);
  const changeFullscreen = useCallback((isFull: boolean) => {
    setIsFullscreen(isFull);
    setIsBeside(false);
  }, []);
  const isOpen = entry.phase === "open";
  const isLow = useLowScreen();
  const isFailed = isAllowed && entry.phase === "failed";
  const { frameRef, stripRef } = useStripHeight();
  useEffect(() => useRoomTabStore.subscribe((state, previous) => state.tab !== previous.tab && state.tab !== "map" && !window.matchMedia("(min-width: 1024px)").matches && changeFullscreen(false)), [changeFullscreen]);
  useEffect(() => {
    if (!isFullscreen) return;
    /// Панелі й прицілювання слухають Escape пізніше за нас, тож вирішуємо, коли подія вже всіх обійшла.
    const collapse = (event: KeyboardEvent) => event.key === "Escape" && setTimeout(() => !event.defaultPrevented && changeFullscreen(false));
    window.addEventListener("keydown", collapse);
    return () => window.removeEventListener("keydown", collapse);
  }, [isFullscreen, changeFullscreen]);
  const close = () => {
    changeFullscreen(false);
    leave();
  };
  return (
    <div ref={frameRef} data-full-world={isOpen && isFullscreen ? (isBeside ? "beside" : "whole") : undefined} className={cn("group/world flex min-h-0 min-w-0 flex-1 flex-col [container-type:inline-size]", isLow && "relative", isOpen && isFullscreen && cn(FULLSCREEN, isLow && FULLSCREEN_LOW, isBeside && FULLSCREEN_BESIDE))}>
      {isFailed ? <FailedScreen message={entry.message} opening={entry.opening} onRetry={retry} /> : null}
      <div ref={stripRef} className={cn("shrink-0", AWAY_WHILE_BUILDING, isLow && "group-has-[[data-world-editor]]/world:hidden", isOpen && (isFullscreen || isLow) && cn(OVER_WORLD, isLow && OVER_WORLD_LOW))}>
        <div className="flex flex-wrap items-center gap-2 px-2 pt-2 empty:hidden lg:hidden">{stageTop}</div>
        {combat ? <div className="px-2 pt-2 empty:hidden"><FoldedQueueContext.Provider value={isOpen || isFailed}><WorldPortraitsContext.Provider value={portraits}>{combat}</WorldPortraitsContext.Provider></FoldedQueueContext.Provider></div> : null}
      </div>
      {entry.phase === "open" ? (
        <ToolPanelSlotContext.Provider value={isFullscreen && !isBeside ? null : sideSlot}>
        <entry.opened.Room
          view={view}
          world={{ sessionId: view.id, sceneId }}
          snapshot={entry.opened.snapshot}
          isFullscreen={isFullscreen}
          onFullscreen={changeFullscreen}
          isBeside={isBeside}
          onBeside={setIsBeside}
          onExit={close}
          onFail={fail}
          onPortraits={setPortraits}
        />
        </ToolPanelSlotContext.Provider>
      ) : isFailed ? null : (
        <EntryScreen entry={entry} isAllowed={isAllowed} sceneName={view.scenes.find((scene) => scene.id === sceneId)?.name ?? null} onEnter={enter} onCancel={leave} />
      )}
    </div>
  );
}

/// На весь екран і на телефоні боком смуга лежить поверх світу: її висоту знають кнопки, які інакше опинились би під нею.
function useStripHeight() {
  const frameRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const observer = new ResizeObserver(() => frameRef.current?.style.setProperty("--world-strip", `${strip.offsetHeight}px`));
    observer.observe(strip);
    return () => observer.disconnect();
  }, []);
  return { frameRef, stripRef };
}

/// Одна жива спроба входу на сцену: пізня відповідь скасованої спроби нічого не відкриває. Вимкнений доступ закриває й відкритий світ.
function useWorldLease({ sessionId, sceneId }: WorldRef, isAllowed: boolean, insideRef: RefObject<boolean>) {
  const [entry, setEntry] = useState<Entry>({ phase: "closed" });
  const lease = useRef<AbortController | null>(null);
  const isChunkLost = useRef(false);
  const openedWith = useRef<WorldOpening | null>(null);
  const enter = useCallback(async () => {
    lease.current?.abort();
    const current = new AbortController();
    lease.current = current;
    setEntry({ phase: "loading" });
    const startedAt = performance.now();
    listSheetUrls(pickSheetSet()).forEach((url) => preload(url, { as: "fetch", crossOrigin: "anonymous" }));
    // Створення звуку надовго займає потік: краще під час завантаження, ніж перед першим кадром.
    setTimeout(findAudioContext);
    const loading = keepChunkLoss(import("./world-opening"), isChunkLost);
    try {
      const [{ WorldRoom }, snapshot, opening] = await Promise.all([keepChunkLoss(import("./world3d/WorldRoom"), isChunkLost), loading.then(({ readFirstSnapshot }) => readFirstSnapshot({ sessionId, sceneId }, startedAt, current.signal)), loading]);
      if (current.signal.aborted) return;
      insideRef.current = true;
      openedWith.current = opening;
      setEntry({ phase: "open", opened: { Room: WorldRoom, snapshot } });
    } catch (error) {
      if (current.signal.aborted) return;
      const outage = navigator.onLine ? "server" : "offline";
      const refusal = await loading.then(({ noteRefusal }) => noteRefusal(error, outage), () => captureGameEvent("game_world_failed", { reason: outage, device: findDevice() }));
      if (!current.signal.aborted) setEntry({ phase: "failed", message: refusal ?? FAILURES[outage] });
    }
  }, [sessionId, sceneId, insideRef]);
  const retry = useCallback(() => {
    if (!isChunkLost.current) void enter();
    else if (!reloadIfOnline()) setEntry({ phase: "failed", message: FAILURES.offline });
  }, [enter]);
  const leave = useCallback(() => {
    insideRef.current = false;
    lease.current?.abort();
    setEntry({ phase: "closed" });
  }, [insideRef]);
  const fail = useCallback((message: string) => setEntry({ phase: "failed", message, opening: openedWith.current }), []);
  useEffect(() => {
    if (!isAllowed) return leave();
    if (takeForcedReload(sessionId)) insideRef.current = true;
    if (canEnterAtOnce() || insideRef.current) void enter();
    return () => lease.current?.abort();
  }, [enter, leave, isAllowed, insideRef, sessionId]);
  const isOpen = entry.phase === "open";
  useEffect(() => (isOpen ? openedWith.current?.rememberForcedReload(sessionId) : undefined), [isOpen, sessionId]);
  return { entry, enter, retry, leave, fail };
}

/// Без звʼязку знімок світу може відмовити раніше за чанк, тож про обрив чанка памʼятаємо окремо від показаної помилки.
const keepChunkLoss = <Part,>(part: Promise<Part>, isChunkLost: RefObject<boolean>) =>
  part.catch((error: unknown) => {
    isChunkLost.current ||= isChunkLoadError(error);
    throw error;
  });

const FAILURES = {
  offline: "Немає звʼязку. Аркуш, черга й журнал працюють далі, а світ відкриється, щойно звʼязок повернеться.",
  server: "Світ не завантажився. Перевірте звʼязок і спробуйте ще раз.",
};

type ScreenProps = { entry: Exclude<Entry, { phase: "open" }>; isAllowed: boolean; sceneName: string | null; onEnter: () => void; onCancel: () => void };

function EntryScreen({ entry, isAllowed, sceneName, onEnter, onCancel }: ScreenProps) {
  return (
    <div className="grid min-h-40 flex-1 place-items-center p-2">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-white/10 bg-slate-900/60 p-5 text-center">
        <Box className="mx-auto h-8 w-8 text-arcane-200" aria-hidden />
        <div className="space-y-1">
          <h3 className="font-rpg-display text-lg text-slate-100">{sceneName ?? "3D-світ"}</h3>
          <p className="text-sm text-slate-300">{isAllowed ? "Тривимірна сцена. Завантажиться, лише коли ви ввійдете." : WORLDS_CLOSED}</p>
        </div>
        {!isAllowed ? null : entry.phase === "loading" ? (
          <div className="space-y-2">
            <p role="status" className="flex min-h-12 items-center justify-center gap-2 text-sm text-slate-200">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Завантажуємо світ…
            </p>
            <Button type="button" variant="outline" onClick={onCancel} className="h-11 w-full">Скасувати</Button>
          </div>
        ) : (
          <>
            <Button type="button" onClick={onEnter} className="h-12 w-full">Увійти в 3D</Button>
            <AutoEntryChoice />
          </>
        )}
      </div>
    </div>
  );
}

/// Стоїть перед чергою ходів: інакше в бою на низькому екрані кнопка лишалась би за краєм. Хто грав у світі, втратив і місце на сторінці, і фокус: обидва вертаємо до кнопки. Хто ще не ввійшов, лишається там, де був.
function FailedScreen({ message, opening, onRetry }: { message: string; opening?: WorldOpening | null; onRetry: () => void }) {
  const card = useRef<HTMLDivElement>(null);
  const wasInside = Boolean(opening);
  const [isHeavy] = useState(() => opening?.canLightenGraphics());
  const enterLighter = () => {
    opening?.lightenGraphics();
    onRetry();
  };
  useEffect(() => {
    if (wasInside) card.current?.querySelector("button")?.focus({ preventScroll: true });
    card.current?.scrollIntoView({ block: "nearest" });
  }, [wasInside]);
  return (
    <div className="grid flex-1 shrink-0 place-items-center p-2">
      <div ref={card} className="w-full max-w-sm scroll-my-2 space-y-3 rounded-2xl border border-white/10 bg-slate-900/60 p-4 text-center">
        <p role="alert" className="rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-200">{message}</p>
        <Button type="button" onClick={onRetry} className="h-12 w-full gap-2"><RotateCcw className="h-4 w-4" aria-hidden />Спробувати ще раз</Button>
        {isHeavy ? <Button type="button" variant="outline" onClick={enterLighter} className="h-11 w-full">Увійти з легшою графікою</Button> : null}
        <AutoEntryChoice />
      </div>
    </div>
  );
}

function AutoEntryChoice() {
  const [isOn, setIsOn] = useState(false);
  useEffect(() => setIsOn(isAutoEntryChosen()), []);
  const change = (next: boolean) => {
    setIsOn(next);
    saveAutoEntry(next);
  };
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 text-sm text-slate-300">
      <input type="checkbox" checked={isOn} onChange={(event) => change(event.target.checked)} className="h-5 w-5 accent-arcane-300" />
      Відкривати одразу на цьому пристрої
    </label>
  );
}
