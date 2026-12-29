"use client";

import { findRoomPeople } from "@/rules/game-room-heroes";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronLeft, Crown } from "lucide-react";
import { ModeLink as Link } from "@/components/no-ai/ModeLink";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { useGameSessionStore } from "@/lib/stores/gameSessionStore";
import { cn } from "@/lib/utils";
import type { BindablePers, GameSessionView } from "@/server/db/game-sessions";
import { CombatTracker, useShownCombat } from "./CombatTracker";
import { CombatTurnProvider } from "./combat-turn";
import { GameRoomMap, SceneSwitch } from "./GameRoomMap";
import { useUnseenSinceClosed } from "./GameSessionDock";
import { HeroPanelContent, JournalPanelContent, RoomPanel, RoomPanelContent, RoomTabBar, type RoomTabBarProps } from "./RoomPanels";
import { RollTargetSwitch } from "./RoomRollTarget";
import { DOCKED_JOURNAL_SIZE, PanelResizeHandle, SIDE_PANEL_SIZE } from "./PanelResizeHandle";
import { findSideTab, HeroTokenSlotContext, MapHintSlotContext, resetRoomTabs, showRoomTab, ToolPanelSlotContext, useRoomTabStore, type RoomSideTab, type RoomTab } from "./room-tabs";
import { useGamesHref } from "./use-games-href";
import { useLowScreen } from "./use-low-screen";
import { SceneAmbience } from "./use-scene-ambience";

type GameRoomPageProps = { initialView: GameSessionView; bindablePers: Promise<BindablePers[]>; heroSheet: ReactNode; shownHeroPersId: number | null };

export function GameRoomPage({ initialView, bindablePers, heroSheet, shownHeroPersId }: GameRoomPageProps) {
  const view = useRoomView(initialView);
  const combat = useShownCombat(view);
  const isLow = useLowScreen();
  const hasHeroTab = view.myRole === "PLAYER" || view.myPersId !== null || shownHeroPersId !== null;
  const shown = useShownTabs(hasHeroTab);
  const tabBar = { tabs: hasHeroTab ? ["map", "hero", "journal", "room"] : ["map", "journal", "room"], current: shown.tab, label: "Розділи кампанії" } satisfies Partial<RoomTabBarProps>;
  const sideTabs: RoomSideTab[] = [...(hasHeroTab ? ["hero" as const] : []), "journal", "room"];
  const unseen = useUnseenSinceClosed(shown.isJournalShown);
  const [toolPanelSlot, setToolPanelSlot] = useState<HTMLElement | null>(null);
  const [heroTokenSlot, setHeroTokenSlot] = useState<HTMLElement | null>(null);
  const [mapHintSlot, setMapHintSlot] = useState<HTMLElement | null>(null);
  const sidePanelWidth = useGameSessionStore((state) => state.sidePanelWidth);
  const dockedJournalHeight = useGameSessionStore((state) => state.dockedJournalHeight);
  useViewedRoom(view.id);
  useRoomViewedEvent(view);
  useRoomTabsReset(view);

  return (
    <div className={cn("min-h-0 w-full flex-1 overflow-hidden", isLow ? LOW_ROOM : "flex flex-col")}>
      {isLow ? <RoomSideColumn view={view}><RoomTabBar {...tabBar} unseen={unseen} isColumn /></RoomSideColumn> : <GameRoomHeader view={view} hintSlotRef={setMapHintSlot} isMapShown={shown.isLarge || shown.tab === "map"} />}
      <LostRoomAlert sessionId={view.id} />
      <SceneAmbience view={view} />
      {isLow ? <RoomTitle view={view} className={shown.tab === "room" ? "col-start-2 row-start-2 px-3 pt-2" : "sr-only"} /> : <RoomTabBar {...tabBar} unseen={unseen} className="lg:hidden" />}
      <div
        data-room-grid
        style={{ [SIDE_PANEL_SIZE.cssVar]: `${sidePanelWidth}px`, [DOCKED_JOURNAL_SIZE.cssVar]: `${dockedJournalHeight}px` } as CSSProperties}
        className={cn("min-h-0 flex-1", isLow && "col-start-2 row-start-3", "lg:grid lg:grid-rows-[auto_minmax(0,1fr)_auto]", BESIDE_FULL_WORLD, shown.isSideFolded ? "lg:grid-cols-[minmax(0,1fr)_3.75rem]" : "lg:grid-cols-[minmax(0,1fr)_clamp(22rem,var(--side-panel-width),100%_-_30rem)]")}
      >
        <RoomPanel tab="map" className={cn(shown.tab === "map" ? "flex" : "hidden", "h-full lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:flex")}>
          <CombatTurnProvider combat={combat}>
            <ToolPanelSlotContext.Provider value={shown.isLarge && !shown.isSideFolded ? toolPanelSlot : null}>
              <HeroTokenSlotContext.Provider value={heroTokenSlot}>
                <MapHintSlotContext.Provider value={mapHintSlot}>
                  <GameRoomMap view={view} />
                </MapHintSlotContext.Provider>
              </HeroTokenSlotContext.Provider>
            </ToolPanelSlotContext.Provider>
          </CombatTurnProvider>
        </RoomPanel>
        <RoomTabBar
          tabs={sideTabs}
          current={shown.sideTab}
          unseen={unseen}
          label="Бічна панель"
          isFolded={shown.isSideFolded}
          canFold
          className={cn("hidden border-l lg:col-start-2 lg:row-start-1 lg:flex", shown.isSideFolded && "lg:row-span-3")}
        />
        <RoomPanel tab="journal" className={shown.isJournalDocked ? findDockedJournalClasses(shown) : cn(SIDE_PANEL, findSideClasses("journal", shown))}>
          <JournalPanelContent view={view} isDocked={shown.isJournalDocked} />
        </RoomPanel>
        {hasHeroTab ? (
          <RoomPanel tab="hero" className={cn(SIDE_PANEL, findSideClasses("hero", shown))}>
            <HeroPanelContent view={view} heroSheet={heroSheet} shownHeroPersId={shownHeroPersId} bindablePers={bindablePers} isShown={shown.isHeroShown} tokenSlotRef={setHeroTokenSlot} />
          </RoomPanel>
        ) : null}
        <RoomPanel tab="room" className={cn(SIDE_PANEL, findSideClasses("room", shown))}>
          <RoomPanelContent view={view} bindablePers={bindablePers} />
        </RoomPanel>
        {shown.isSideFolded ? null : <PanelResizeHandle panel={SIDE_PANEL_SIZE} size={sidePanelWidth} onSave={useGameSessionStore.getState().resizeSidePanel} className="hidden lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:block" />}
        {shown.isJournalDocked && !shown.isSideFolded ? <PanelResizeHandle panel={DOCKED_JOURNAL_SIZE} size={dockedJournalHeight} onSave={useGameSessionStore.getState().resizeDockedJournal} className="hidden lg:col-start-2 lg:row-start-3 lg:block" /> : null}
        <div ref={setToolPanelSlot} data-map-statblock-scroll className="relative z-20 hidden h-full min-h-0 overflow-y-auto overscroll-contain border-l border-white/10 bg-slate-950 p-2 lg:col-start-2 lg:row-start-2 lg:[&:not(:empty)]:block" />
      </div>
    </div>
  );
}

/// Телефон боком: назад, кидки й вкладки стоять стовпцем ліворуч, під великим пальцем, тож мапа має всю висоту. Мапа при повороті лишається на своєму місці в дереві, інакше світ відкривався б наново.
const LOW_ROOM = "group/room grid grid-cols-[4rem_minmax(0,1fr)] grid-rows-[auto_auto_minmax(0,1fr)] md:pb-[var(--safe-bottom)]";
/// Світ на весь екран накриває меню сайту, а стовпець лишається поруч: вкладки й вихід видно завжди.
/// На компʼютері поруч зі світом на весь екран може лишатися бічна колонка: тоді сторінку накриває вся сітка, а не сам світ.
const BESIDE_FULL_WORLD = "lg:has-[[data-full-world=beside]]:fixed lg:has-[[data-full-world=beside]]:inset-0 lg:has-[[data-full-world=beside]]:z-[75] lg:has-[[data-full-world=beside]]:bg-slate-950";
const ABOVE_FULL_WORLD = "group-has-[[data-full-world]]/room:fixed group-has-[[data-full-world]]/room:inset-y-0 group-has-[[data-full-world]]/room:left-0 group-has-[[data-full-world]]/room:z-[75] group-has-[[data-full-world]]/room:w-[calc(4rem+var(--safe-left))] group-has-[[data-full-world]]/room:pb-[calc(0.125rem+var(--safe-bottom))] group-has-[[data-full-world]]/room:pl-[calc(0.125rem+var(--safe-left))] group-has-[[data-full-world]]/room:pt-[calc(0.125rem+var(--safe-top))]";

function RoomSideColumn({ view, children }: { view: GameSessionView; children: ReactNode }) {
  const gamesHref = useGamesHref();
  return (
    <div data-room-column className={cn("row-span-3 flex min-h-0 flex-col gap-0.5 overflow-y-auto overscroll-contain border-r border-white/10 bg-slate-950 p-0.5 [scrollbar-width:none]", ABOVE_FULL_WORLD)}>
      <Link href={gamesHref("/games")} aria-label="До списку кампаній" className="grid h-11 shrink-0 place-items-center rounded-lg text-slate-300 hover:bg-white/10">
        <ChevronLeft className="h-5 w-5" aria-hidden />
      </Link>
      <RollTargetSwitch view={view} isColumn />
      {children}
    </div>
  );
}

const SIDE_PANEL = "h-full lg:col-start-2 lg:row-start-2 lg:border-l lg:border-white/10";

type ShownTabs = { isLarge: boolean; tab: RoomTab; sideTab: RoomSideTab; isSideFolded: boolean; isJournalDocked: boolean; isJournalShown: boolean; isHeroShown: boolean };

/// isLarge стає true лише після монтування, тож збережене закріплення журналу не розходиться з серверною розміткою.
function useShownTabs(hasHeroTab: boolean): ShownTabs {
  const { tab: storedTab, sideTab: storedSideTab, isSideFolded } = useRoomTabStore();
  const isLarge = useMediaQuery("lg");
  const isJournalDocked = useGameSessionStore((state) => isLarge && state.isJournalDocked);
  const tab = storedTab === "hero" && !hasHeroTab ? "map" : storedTab;
  const sideTab = findSideTab(storedSideTab, hasHeroTab, isJournalDocked);
  const isShown = (panel: RoomSideTab) => (isLarge ? !isSideFolded && (sideTab === panel || (panel === "journal" && isJournalDocked)) : tab === panel);
  return { isLarge, tab, sideTab, isSideFolded, isJournalDocked, isJournalShown: isShown("journal"), isHeroShown: isShown("hero") };
}

/// Закріплений журнал — нижній рядок бічної колонки: панелі інструментів мапи стають над ним і його не ховають.
function findDockedJournalClasses(shown: ShownTabs): string {
  return cn(shown.tab === "journal" ? "flex" : "hidden", shown.isSideFolded ? "lg:hidden" : "lg:flex", "h-full lg:col-start-2 lg:row-start-3 lg:h-[min(var(--docked-journal-height),70vh)] lg:border-l lg:border-t lg:border-white/10");
}

function findSideClasses(panel: RoomSideTab, shown: ShownTabs): string {
  return cn(shown.tab === panel ? "flex" : "hidden", !shown.isSideFolded && shown.sideTab === panel ? "lg:flex" : "lg:hidden");
}

function useRoomView(initialView: GameSessionView): GameSessionView {
  const liveView = useGameSessionLiveStore((state) => (state.view?.id === initialView.id ? state.view : null));
  return liveView ?? initialView;
}

/// Майстер сам у кімнаті насамперед кличе гравців, тож бачить запрошення одразу.
function useRoomTabsReset(view: GameSessionView) {
  const isGmAlone = view.myRole === "GM" && !view.isArchived && findRoomPeople(view.members).length === 1;
  useEffect(() => {
    if (isGmAlone) showRoomTab("room");
    return resetRoomTabs;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- вкладка за замовчуванням обирається раз на відкриття кімнати
  }, [view.id]);
}

/// Поки сторінка відкрита, вкладка слухає саме цю кімнату — навіть архівну, куди кидки вже не йдуть.
function useViewedRoom(sessionId: number) {
  const viewRoom = useGameSessionStore((state) => state.viewRoom);
  useEffect(() => {
    viewRoom(sessionId);
    return () => viewRoom(null);
  }, [sessionId, viewRoom]);
}

function useRoomViewedEvent(view: GameSessionView) {
  const { id, myRole, members, isArchived, myPersId } = view;
  useEffect(() => {
    captureGameEvent("game_room_viewed", { role: myRole, member_count: findRoomPeople(members).length, is_archived: isArchived, has_pers: myPersId !== null });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- одна подія на відкриття кімнати, а не на кожне оновлення складу
  }, [id]);
}

function LostRoomAlert({ sessionId }: { sessionId: number }) {
  const isLost = useGameSessionLiveStore((state) => state.sessionId === sessionId && state.status === "lost");
  const gamesHref = useGamesHref();
  if (!isLost) return null;
  return (
    <p role="alert" className="shrink-0 border-b border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
      Вас більше немає в цій кампанії. <Link href={gamesHref("/games")} className="underline">До списку кампаній</Link>
    </p>
  );
}

type GameRoomHeaderProps = { view: GameSessionView; hintSlotRef: (slot: HTMLElement | null) => void; isMapShown: boolean };

/// Підказки мапи — лише з мишею й клавіатурою: на планшеті жести інші, а на телефоні шапці бракує місця.
function GameRoomHeader({ view, hintSlotRef, isMapShown }: GameRoomHeaderProps) {
  const gamesHref = useGamesHref();
  return (
    <header className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-slate-950/60 px-2 py-1.5 sm:gap-3 sm:px-3">
      <Link href={gamesHref("/games")} aria-label="До списку кампаній" className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-sm text-slate-300 hover:bg-white/10">
        <ChevronLeft className="h-5 w-5" aria-hidden />
        <span className="hidden sm:inline">Кампанії</span>
      </Link>
      <RoomTitle view={view} className={cn("min-w-0 flex-1", isMapShown && "md:[@media(pointer:fine)]:max-w-56 md:[@media(pointer:fine)]:flex-none")} />
      <div ref={hintSlotRef} aria-label="Підказки мапи" className={cn("hidden max-h-[2.625rem] min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 overflow-hidden text-xs text-slate-400", isMapShown && "md:[@media(pointer:fine)]:flex")} />
      <div className="hidden min-w-0 items-center gap-2 lg:flex">
        <SceneSwitch view={view} />
        {view.combat ? null : <CombatTracker view={view} />}
      </div>
      <RollTargetSwitch view={view} />
    </header>
  );
}

function RoomTitle({ view, className }: { view: GameSessionView; className: string }) {
  return (
    <div className={className}>
      <h1 className="truncate font-rpg-display text-lg leading-tight text-slate-50 sm:text-xl">{view.name}</h1>
      <div className="flex items-center gap-1.5 text-xs text-slate-400">
        {view.myRole === "GM" ? <Crown className="h-3.5 w-3.5 text-arcane-300" aria-hidden /> : null}
        {view.myRole === "GM" ? "Ви майстер" : "Ви гравець"}
        {view.isArchived ? " · в архіві" : ""}
      </div>
    </div>
  );
}
