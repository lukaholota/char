"use client";

import { useEffect, useRef, useState } from "react";
import { Hammer, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useStore } from "zustand";
import { placeAreaCast, registerReadyMapBoard, useAreaCastStore } from "@/lib/components/game/area-cast";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { Button } from "@/components/ui/button";
import { isChunkLoadError } from "@/lib/offline/chunk-load-error";
import { offerReopening } from "@/lib/offline/offer-reopening";
import { cn } from "@/lib/utils";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { GameSessionView } from "@/server/db/game-sessions";
import { pickWorldProfile, readWorldQuality, type WorldRef } from "../world-client";
import { createWorldHudStore } from "./session/world-hud-store";
import { WorldSession } from "./session/world-session";
import type { WorldEditor } from "./editor";
import { watchLabelSight } from "./actors/actor-label";
import { HudVoice } from "./HudVoice";
import { useFocusAboveCover } from "./keep-focus";
import { useFullscreenOnLowScreen, useLowScreen } from "./low-screen";
import { WorldCards } from "./WorldCards";
import { WorldRail } from "./WorldRail";
import { useModelTrial } from "../hero-workshop/model-trial";
import { ModelTrialCard } from "./workshop/import/ModelTrialCard";

export type WorldRoomProps = {
  view: GameSessionView; world: WorldRef; snapshot: WorldSnapshot; isFullscreen: boolean;
  onFullscreen: (isOpen: boolean) => void; onExit: () => void; onFail: (message: string) => void;
  onCardOpener: (open: ((creatureId: number) => void) | null) => void;
};

type EditorModule = typeof import("./editor");
type Building = { editor: WorldEditor; Panels: EditorModule["EditorPanels"] };

/// React тримає лише рамку й картки; саме полотно живе поза його рендерами, тож розгортання на весь екран його не перестворює.
export function WorldRoom({ view, world, snapshot, isFullscreen, onFullscreen, onExit, onFail, onCardOpener }: WorldRoomProps) {
  const [hud] = useState(createWorldHudStore);
  const [session, setSession] = useState<WorldSession | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const first = useRef({ view, world, snapshot, onFail });
  const phase = useStore(hud, (state) => state.phase);
  const [quality, setQuality] = useState(readWorldQuality);
  const isLow = useLowScreen();
  useFullscreenOnLowScreen(isLow, isFullscreen, onFullscreen);
  useFocusAboveCover(isFullscreen, hostRef);

  useEffect(() => {
    let opened: WorldSession | null = null;
    let isCurrent = true;
    hud.setState({ phase: "loading" });
    void WorldSession.open({ ...first.current, host: hostRef.current!, overlay: overlayRef.current!, hud, profile: pickWorldProfile(quality), isAuto: quality === "auto", onFail: (message) => isCurrent && first.current.onFail(message) }, () => isCurrent).then((next) => {
      if (!isCurrent) return next?.dispose();
      opened = next;
      setSession(next);
      if (process.env.NODE_ENV !== "production") Object.assign(window, { worldSession: next });
    });
    return () => {
      isCurrent = false;
      opened?.dispose();
      setSession(null);
    };
  }, [hud, quality]);

  useEffect(() => {
    first.current = { ...first.current, view };
    session?.showPeople(view);
  }, [session, view]);
  useEffect(() => (session ? watchLabelSight(overlayRef.current!, session.context.stage) : undefined), [session]);
  const worldTick = useGameSessionLiveStore((state) => state.worldTick);
  const { building, isOpening, startBuilding, stopBuilding } = useWorldEditor(session);
  useEffect(() => {
    session?.refresh();
    building?.editor.sync.noticeRemote();
  }, [session, building, worldTick]);
  useAreaCasting(session, view.id);
  const isTrying = useModelTrial((state) => state.trial !== null);
  const cardPlace = cn("absolute bottom-2 left-2 right-16 max-w-md [@container(min-width:40rem)]:right-auto [@container(min-width:40rem)]:w-96 [@media(max-height:30rem)]:w-auto [@media(max-height:30rem)]:max-w-[34rem]", isLow && !isFullscreen ? "!right-[15.5rem]" : "[@media(max-height:30rem)]:!right-16");
  useEffect(() => {
    if (!session) return;
    onCardOpener((creatureId) => hud.setState({ openCardId: creatureId }));
    return () => onCardOpener(null);
  }, [session, hud, onCardOpener]);

  return (
    <div className={cn("relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-2xl bg-slate-950", !isLow && "[@container(min-width:40rem)]:m-2", building && "z-20")}>
      <div
        ref={hostRef}
        tabIndex={0}
        role="application"
        aria-label="3D-світ. Стрілки ведуть ціль, Enter підтверджує, Пробіл закріплює точку шляху, Tab під час прицілювання перебирає цілі, Escape скасовує, W A S D рухають камеру, Q та E повертають, H — до героя."
        className="absolute inset-0 touch-none select-none overflow-hidden outline-none [-webkit-touch-callout:none] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300/60"
      />
      <div ref={overlayRef} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" />
      {phase === "loading" ? (
        <div className="absolute inset-0 grid place-content-center gap-2 bg-slate-950 text-sm text-slate-200">
          <p role="status" className="flex min-h-12 items-center justify-center gap-2"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />Збираємо сцену…</p>
          <Button type="button" variant="outline" onClick={onExit} className="h-11 w-64 max-w-full">Скасувати</Button>
        </div>
      ) : null}
      <HudVoice view={view} hud={hud} />
      {building ? <building.Panels editor={building.editor} isFullscreen={isFullscreen} onFullscreen={onFullscreen} onClose={stopBuilding} /> : session ? (
        <>
          <WorldRail view={view} session={session} hud={hud} quality={quality} onQuality={setQuality} isFullscreen={isFullscreen} onFullscreen={onFullscreen} onExit={onExit} isTight={isLow && !isFullscreen} />
          {isTrying ? null : <WorldCards view={view} session={session} hud={hud} isFullscreen={isFullscreen} className={cardPlace} />}
          {!isTrying && view.canBuildWorlds && view.myRole === "GM" && !view.isArchived ? (
            <button data-hud type="button" disabled={isOpening} onClick={() => void startBuilding()} className={cn("absolute left-2 flex h-11 items-center gap-2 rounded-2xl bg-slate-950/85 px-3 text-sm text-slate-200 shadow-xl shadow-black/50 ring-1 ring-white/10 hover:bg-slate-900 hover:text-white", isFullscreen ? "top-[calc(var(--world-strip,0px)+0.5rem)]" : "top-2")}>
              {isOpening ? <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> : <Hammer className="h-4 w-4" aria-hidden />}{isOpening ? "Відкриваємо…" : "Будувати"}
            </button>
          ) : null}
        </>
      ) : null}
      {building ? null : <div data-hud className={cn(cardPlace, "flex max-h-[60%] flex-col justify-end empty:hidden [@container(min-width:40rem)]:w-[calc(100%-6.5rem)] [@container(min-width:40rem)]:max-w-[34rem]")}><ModelTrialCard session={session} quality={quality} onQuality={setQuality} /></div>}
    </div>
  );
}

/// Редактор вантажиться лише тому, хто будує, і завжди закривається раніше за сесію, на полотні якої живе.
function useWorldEditor(session: WorldSession | null) {
  const [building, setBuilding] = useState<Building | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const current = useRef<WorldSession | null>(null);
  useEffect(() => {
    current.current = session;
    return () => { current.current = null; };
  }, [session]);
  useEffect(() => () => building?.editor.dispose(), [building]);
  const startBuilding = async () => {
    if (!session || isOpening) return;
    setIsOpening(true);
    try {
      const { EditorPanels, WorldEditor } = await import("./editor");
      const editor = await WorldEditor.open(session);
      if (current.current !== session) return editor.dispose();
      setBuilding({ editor, Panels: EditorPanels });
      if (process.env.NODE_ENV !== "production") Object.assign(window, { worldEditor: editor });
    } catch (error) {
      if (isChunkLoadError(error)) offerReopening("Щоб потрапити в редактор, відкрийте сторінку наново.");
      else toast.error("Не вдалося відкрити редактор. Перевірте звʼязок і спробуйте ще раз.");
    } finally {
      setIsOpening(false);
    }
  };
  return { building: building?.editor.session === session ? building : null, isOpening, startBuilding, stopBuilding: () => setBuilding(null) };
}

/// Доки світ відкритий, закляття з області ставлять у ньому, а не на пласкій мапі.
function useAreaCasting(session: WorldSession | null, sessionId: number) {
  const cast = useAreaCastStore((state) => state.cast);
  useEffect(() => (session ? registerReadyMapBoard(sessionId, true) : undefined), [session, sessionId]);
  useEffect(() => {
    const placed = session && cast && !cast.isPlaced ? placeAreaCast(sessionId) : null;
    if (placed) session?.startCast(placed);
  }, [session, cast, sessionId]);
}
