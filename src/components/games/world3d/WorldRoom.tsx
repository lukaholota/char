"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Hammer, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "zustand";
import { useMapTargetingStore } from "@/lib/components/game/map-targeting";
import { placeAreaCast, registerReadyMapBoard, useAreaCastStore } from "@/lib/components/game/area-cast";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { Button } from "@/components/ui/button";
import { isChunkLoadError } from "@/lib/offline/chunk-load-error";
import { offerReopening } from "@/lib/offline/offer-reopening";
import { cn } from "@/lib/utils";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { GameSessionView } from "@/server/db/game-sessions";
import { HeaderHints } from "../MapHints";
import { pickWorldProfile, readWorldQuality, readWorldTuning, type WorldQuality, type WorldRef } from "../world-client";
import { findGraphics, type Graphics } from "./graphics-presets";
import { rememberPlace, restorePlace, type Place } from "./keep-place";
import type { GraphicsChoice } from "./SettingsPanel";
import { createWorldHudStore, type WorldHudStore } from "./session/world-hud-store";
import { WorldSession } from "./session/world-session";
import type { WorldEditor } from "./editor";
import { watchLabelSight } from "./actors/actor-label";
import { centreInFreeArea } from "./actors/label-walls";
import { listWorldPeople } from "./actors/people";
import { HudVoice } from "./HudVoice";
import { useFocusAboveCover } from "./keep-focus";
import { WorldCards } from "./WorldCards";
import { WorldRail } from "./WorldRail";
import { useSheetItemActions } from "./loot/use-sheet-item-actions";
import { usePersonSheet, type PersonSheet } from "./use-person-sheet";
import type { WorldPortraits } from "../world-portraits";
import { useModelTrial } from "../hero-workshop/model-trial";
import { useLowScreen } from "../use-low-screen";
import { ModelTrialCard } from "./workshop/import/ModelTrialCard";

export type WorldRoomProps = {
  view: GameSessionView; world: WorldRef; snapshot: WorldSnapshot; isFullscreen: boolean;
  onFullscreen: (isOpen: boolean) => void; onExit: () => void; onFail: (message: string) => void;
  /// Бічна колонка поруч зі світом на весь екран.
  isBeside: boolean; onBeside: (isBeside: boolean) => void;
  onPortraits: (portraits: WorldPortraits | null) => void;
};

type EditorModule = typeof import("./editor");
/// Перебираючи списки, людина міняє кілька частин поспіль: світ складаємо раз, для останнього вибору.
const REBUILD_PAUSE_MS = 300;
const LEVEL_HINTS = [{ keys: "Пробіл", action: "камера вище" }, { keys: "Shift", action: "камера нижче" }];
/// Коробка замість самої сесії: замикання, що пережило свій рендер, після закриття знаходить її порожньою, а не цілий старий світ.
type Held = { session: WorldSession | null };
type Building = { editor: WorldEditor; Panels: EditorModule["EditorPanels"] };

/// React тримає лише рамку й картки; саме полотно живе поза його рендерами, тож розгортання на весь екран його не перестворює.
export function WorldRoom({ view, world, snapshot, isFullscreen, onFullscreen, onExit, onFail, isBeside, onBeside, onPortraits }: WorldRoomProps) {
  const [hud] = useState(createWorldHudStore);
  const [held, setHeld] = useState<Held | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const first = useRef({ view, world, snapshot, onFail });
  const phase = useStore(hud, (state) => state.phase);
  const [choice, setChoice] = useState<GraphicsChoice>(() => ({ quality: readWorldQuality(), tuning: readWorldTuning() }));
  const place = useRef<Place | null>(null);
  const [wasInside, setWasInside] = useState(false);
  /// Рядок, а не обʼєкт: вибір, що дає ту саму графіку, світ не перебудовує. Обмеження кадрів міняється на ходу.
  const setup = useMemo(() => JSON.stringify({ graphics: { ...findGraphics(pickWorldProfile(choice.quality), choice.tuning), fps: null }, isAuto: choice.quality === "auto" }), [choice]);
  const fps = choice.tuning.fps ?? null;
  const isLow = useLowScreen();
  /// Боком рядок бою лежить поверх світу й у вікні, а не лише на весь екран.
  const isUnderStrip = isFullscreen || isLow;
  useFocusAboveCover(isFullscreen, hostRef);

  useEffect(() => keepWorldOpen({ first, place, hud, setup, hostRef, overlayRef, setHeld, setWasInside }), [hud, setup]);
  useEffect(() => held?.session?.limitFrames(fps), [held, fps]);

  useEffect(() => {
    first.current = { ...first.current, view };
    held?.session?.showPeople(view);
  }, [held, view]);
  useEffect(() => (held?.session ? watchLabelSight(overlayRef.current!, held.session.context.stage) : undefined), [held]);
  const worldTick = useGameSessionLiveStore((state) => state.worldTick);
  const { building, isOpening, startBuilding, stopBuilding } = useWorldEditor(held);
  useEffect(() => {
    held?.session?.refresh();
    building?.editor.sync.noticeRemote();
  }, [held, building, worldTick]);
  useAreaCasting(held, view.id);
  const isTrying = useModelTrial((state) => state.trial !== null);
  const cardPlace = cn("absolute bottom-2 left-2 right-16 max-w-md [@container(min-width:40rem)]:right-auto [@container(min-width:40rem)]:w-96 [@media(max-height:30rem)]:w-auto [@media(max-height:30rem)]:max-w-[34rem]", isLow ? "!right-[7.25rem]" : "[@media(max-height:30rem)]:!right-16");
  const sheet = usePersonSheet({ view, hud, isFullscreen, isBeside, onBeside });
  useSheetItemActions(view, building ? null : held?.session ?? null, hud);
  const goTo = usePersonVisit({ view, held, hud, sheet });
  usePortraitsAbove({ view, held, hud, goTo, isBuilding: building !== null, onPortraits });

  const changeQuality = (quality: WorldQuality) => setChoice((current) => ({ ...current, quality }));

  return (
    <div className={cn("relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-2xl bg-slate-950", !isLow && "[@container(min-width:40rem)]:m-2", building && "z-20")}>
      <div
        ref={hostRef}
        tabIndex={0}
        role="application"
        aria-label="3D-світ. Стрілки ведуть ціль, Enter підтверджує, Пробіл закріплює точку шляху, а без шляху піднімає камеру, Shift — опускає, Tab під час прицілювання перебирає цілі, Escape скасовує, W A S D рухають камеру, Q та E повертають, H — до героя."
        className="absolute inset-0 touch-none select-none overflow-hidden outline-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300/60"
      />
      <div ref={overlayRef} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" />
      {phase === "loading" ? (
        <div className="absolute inset-0 grid place-content-center gap-2 bg-slate-950 text-sm text-slate-200">
          <p role="status" className="flex min-h-12 items-center justify-center gap-2"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />{wasInside ? "Перебудовуємо світ…" : "Збираємо сцену…"}</p>
          {wasInside ? null : <Button type="button" variant="outline" onClick={onExit} className="h-11 w-64 max-w-full">Скасувати</Button>}
        </div>
      ) : null}
      <HudVoice view={view} hud={hud} />
      {wasInside && !building && !isFullscreen ? <HeaderHints hints={LEVEL_HINTS} /> : null}
      {building ? <building.Panels editor={building.editor} isFullscreen={isFullscreen} onFullscreen={onFullscreen} onClose={stopBuilding} /> : wasInside ? (
        <>
          <WorldRail view={view} session={held?.session ?? null} hud={hud} choice={choice} onChoice={setChoice} isFullscreen={isFullscreen} onFullscreen={onFullscreen} onExit={onExit} onPerson={goTo} isTight={isLow} isUnderStrip={isUnderStrip} />
          {isTrying || !held?.session ? null : <WorldCards view={view} session={held.session} hud={hud} sheet={sheet} isUnderStrip={isUnderStrip} className={cardPlace} />}
          {held?.session && !isTrying && view.canBuildWorlds && view.myRole === "GM" && !view.isArchived ? (
            <button data-hud type="button" disabled={isOpening} onClick={() => void startBuilding()} className={cn("absolute left-2 flex h-11 items-center gap-2 rounded-2xl bg-slate-950/85 px-3 text-sm text-slate-200 shadow-xl shadow-black/50 ring-1 ring-white/10 hover:bg-slate-900 hover:text-white", isUnderStrip ? "top-[calc(var(--world-strip,0px)+0.5rem)]" : "top-2")}>
              {isOpening ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Hammer className="h-4 w-4" aria-hidden />}{isOpening ? "Відкриваємо…" : "Будувати"}
            </button>
          ) : null}
        </>
      ) : null}
      {building ? null : <div data-hud className={cn(cardPlace, "flex max-h-[60%] flex-col justify-end empty:hidden [@container(min-width:40rem)]:w-[calc(100%-6.5rem)] [@container(min-width:40rem)]:max-w-[34rem]")}><ModelTrialCard playerRoomId={view.myRole === "GM" || view.isArchived ? null : view.id} session={held?.session ?? null} quality={choice.quality} onQuality={changeQuality} /></div>}
    </div>
  );
}

type Keeping = {
  first: RefObject<Pick<WorldRoomProps, "view" | "world" | "snapshot" | "onFail">>; place: RefObject<Place | null>; hud: WorldHudStore; setup: string;
  hostRef: RefObject<HTMLDivElement | null>; overlayRef: RefObject<HTMLDivElement | null>;
  setHeld: (held: Held | null) => void; setWasInside: (wasInside: boolean) => void;
};

function keepWorldOpen({ first, place, hud, setup, hostRef, overlayRef, setHeld, setWasInside }: Keeping): () => void {
  const held: Held = { session: null };
  let isCurrent = true;
  const kept = place.current;
  const { actors, selectedKey, cameraMode, levelMm } = hud.getState();
  hud.setState({ ...hud.getInitialState(), actors, selectedKey, cameraMode, levelMm });
  const start = async () => {
    const next = await WorldSession.open({ ...first.current, ...(JSON.parse(setup) as { graphics: Graphics; isAuto: boolean }), snapshot: kept?.snapshot ?? first.current.snapshot, isReturning: kept !== null, host: hostRef.current!, overlay: overlayRef.current!, hud, onFail: (message) => isCurrent && first.current.onFail(message) }, () => isCurrent);
    if (!isCurrent) return next?.dispose();
    if (!next) return;
    held.session = next;
    if (kept) restorePlace(kept, next);
    setHeld(held);
    setWasInside(true);
    if (process.env.NODE_ENV !== "production") Object.assign(window, { worldSession: next });
  };
  const pause = kept ? setTimeout(start, REBUILD_PAUSE_MS) : void start();
  return () => {
    isCurrent = false;
    clearTimeout(pause);
    if (held.session) place.current = rememberPlace(held.session, hud);
    held.session?.dispose();
    held.session = null;
    setHeld(null);
  };
}

/// Редактор вантажиться лише тому, хто будує, і завжди закривається раніше за сесію, на полотні якої живе.
function useWorldEditor(held: Held | null) {
  const [building, setBuilding] = useState<Building | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  useEffect(() => () => setBuilding(null), [held]);
  useEffect(() => () => building?.editor.dispose(), [building]);
  const startBuilding = async () => {
    const session = held?.session;
    if (!session || isOpening) return;
    setIsOpening(true);
    try {
      const { EditorPanels, WorldEditor } = await import("./editor");
      const editor = await WorldEditor.open(session);
      if (held.session !== session) return editor.dispose();
      setBuilding({ editor, Panels: EditorPanels });
      if (process.env.NODE_ENV !== "production") Object.assign(window, { worldEditor: editor });
    } catch (error) {
      if (isChunkLoadError(error)) offerReopening("Щоб потрапити в редактор, відкрийте сторінку наново.");
      else toast.error("Не вдалося відкрити редактор. Перевірте звʼязок і спробуйте ще раз.");
    } finally {
      setIsOpening(false);
    }
  };
  return { building: building && building.editor.session === held?.session ? building : null, isOpening, startBuilding, stopBuilding: () => setBuilding(null) };
}

type Visiting = { view: GameSessionView; held: Held | null; hud: WorldHudStore; sheet: PersonSheet };

/// Портрет чи рядок списку веде до учасника: вибирає, підводить камеру, показує картку. Під час прицілювання лише камера: вибір ціль збив би.
function usePersonVisit({ view, held, hud, sheet }: Visiting): (key: string) => void {
  const latest = useRef(sheet);
  latest.current = sheet;
  useEffect(() => hud.subscribe(({ picked }, previous) => {
    if (picked && picked !== previous.picked) latest.current.openPicked(picked.key);
  }), [hud]);
  return (key) => {
    const session = held?.session;
    if (!session) return;
    const { actors, aim, placingKey } = hud.getState();
    if (!actors.some((actor) => actor.key === key)) {
      if (canPlacePeople(view)) session.hands.startPlacing(placingKey === key ? null : key);
      else toast.info(`«${listWorldPeople(view).get(key)?.name ?? "Учасник"}» зараз не на сцені`);
      return session.wake();
    }
    const isAiming = aim !== null || useMapTargetingStore.getState().targeting !== null;
    if (!isAiming) session.hands.select(key);
    session.navigator.goToActor(key);
    if (!isAiming && sheet.isWide && sheet.canOpen(key)) sheet.open(key);
    // Картка вибраного зʼявиться лише з наступним кадром: вільне поле міряємо вже з нею.
    requestAnimationFrame(() => { centreInFreeArea(session.context); session.wake(); });
    session.wake();
  };
}

const canPlacePeople = (view: GameSessionView) => view.myRole === "GM" && !view.isArchived;

type Above = { view: GameSessionView; held: Held | null; hud: WorldHudStore; goTo: (key: string) => void; isBuilding: boolean; onPortraits: WorldRoomProps["onPortraits"] };

/// Портрети над світом ведуть у нього, доки він відкритий; під час будування вибирати нікого.
function usePortraitsAbove({ view, held, hud, goTo, isBuilding, onPortraits }: Above) {
  const latest = useRef({ view, goTo });
  latest.current = { view, goTo };
  const canPlace = canPlacePeople(view);
  useEffect(() => {
    if (!held?.session || isBuilding) return;
    const findHeroKey = (persId: number) => `hero:${latest.current.view.members.find((member) => member.persId === persId)?.heroId}`;
    onPortraits({ hud, canPlace, findHeroKey, open: (key) => latest.current.goTo(key) });
    return () => onPortraits(null);
  }, [held, hud, canPlace, isBuilding, onPortraits]);
}

/// Доки світ відкритий, закляття з області ставлять у ньому, а не на пласкій мапі.
function useAreaCasting(held: Held | null, sessionId: number) {
  const cast = useAreaCastStore((state) => state.cast);
  useEffect(() => (held?.session ? registerReadyMapBoard(sessionId, true) : undefined), [held, sessionId]);
  useEffect(() => {
    const placed = held?.session && cast && !cast.isPlaced ? placeAreaCast(sessionId) : null;
    if (placed) held?.session?.startCast(placed);
  }, [held, cast, sessionId]);
}
