"use client";

import { useEffect, useRef, useState } from "react";
import { UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useAimReturnOnLeave } from "@/lib/components/game/useAimReturnOnLeave";
import { GAME_SCENE_LIMITS } from "@/rules/game-scenes";
import type { GameSessionView } from "@/server/db/game-sessions";
import { CombatTracker, PartyPortraits } from "./CombatTracker";
import { AddSceneButton, ScenesButton } from "./GameScenesCard";
import { SceneToWorldButton } from "./SceneToWorldButton";
import { useTokenMoves } from "./HeroTokens";
import { MapBoard } from "./MapBoard";
import { useMapUndoShortcut } from "./map-history";
import { SharedBoardProvider } from "./shared-board";
import { showRoomTab, useRoomTabStore } from "./room-tabs";
import { WorldEntry } from "./WorldEntry";
import { useCutoutOutline, useHeroNameMode, usePartyPortraits, usePortraitsOverMap, useTokenScale } from "./use-token-scale";

const FULLSCREEN_MAP =
  "inset-0 left-0 top-0 flex h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-slate-950 bg-none p-0 pb-[env(safe-area-inset-bottom)] backdrop-blur-none sm:p-0";

/// Кнопки лежать поверх мапи, тож мають непрозоре тло.
const OVER_MAP = "[&_button]:bg-slate-950/90 [&_button:hover]:bg-slate-900";

const TURNED_MAP = "portrait:left-[100vw] portrait:h-[100vw] portrait:w-[100dvh] portrait:origin-top-left portrait:rotate-90";

export function GameRoomMap({ view }: { view: GameSessionView }) {
  const canEditMap = view.myRole === "GM" && !view.isArchived;
  const moves = useTokenMoves(view);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [tokenScale, changeTokenScale] = useTokenScale(view.id);
  const [heroNameMode, changeHeroNameMode] = useHeroNameMode(view.id);
  const heroNames = { mode: heroNameMode, onChange: changeHeroNameMode };
  const [isCutoutOutlined, changeCutoutOutline] = useCutoutOutline(view.id);
  const [arePartyPortraitsShown, changePartyPortraits] = usePartyPortraits(view.id);
  const [arePortraitsOverMap, changePortraitsOverMap] = usePortraitsOverMap(view.id);
  const placement = view.mapImageUrl ? { isOverMap: arePortraitsOverMap, onChange: changePortraitsOverMap } : undefined;
  const [isTurned, setIsTurned] = useState(false);
  const insideWorldRef = useRef(false);
  useAimReturnOnLeave();
  useMapUndoShortcut(view.world ? null : view.viewedSceneId);
  const changeFullscreen = (isOpen: boolean) => {
    setIsFullscreen(isOpen);
    if (!isOpen) setIsTurned(false);
  };
  useEffect(() => useRoomTabStore.subscribe((state, previous) => state.tab !== previous.tab && state.tab !== "map" && changeFullscreen(false)), []);
  const boardKey = `${view.viewedSceneId}:${view.mapImageUrl}`;
  const combat = view.combat ? <CombatTracker view={view} placement={placement} /> : arePartyPortraitsShown ? <PartyPortraits view={view} placement={placement} /> : null;
  const startCombat = canEditMap && !view.combat ? <CombatTracker view={view} /> : null;
  const shared = view.mapImageUrl ? { view, moves, tokenScale, onTokenScaleChange: changeTokenScale, heroNames, cutoutOutline: { isOn: isCutoutOutlined, onChange: changeCutoutOutline }, partyPortraits: { isOn: arePartyPortraitsShown, onChange: changePartyPortraits }, combat, isCombatOverMap: arePortraitsOverMap, mapImageUrl: view.mapImageUrl } : null;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PickHeroHint view={view} />
      {view.world && view.viewedSceneId !== null ? (
        <WorldEntry
          key={view.viewedSceneId}
          view={view}
          sceneId={view.viewedSceneId}
          combat={combat}
          insideRef={insideWorldRef}
          stageTop={
            <>
              <SceneSwitch view={view} />
              {startCombat}
            </>
          }
        />
      ) : shared ? (
        <SharedBoardProvider key={boardKey} sessionId={view.id}>
          <MapBoard
            {...shared}
            onFullscreen={() => setIsFullscreen(true)}
            stageTop={
              <div className={cn("contents lg:hidden", OVER_MAP)}>
                <SceneSwitch view={view} />
                {startCombat}
              </div>
            }
          />
          <Dialog open={isFullscreen} onOpenChange={changeFullscreen}>
            <DialogContent data-safe-dialog={undefined} aria-describedby={undefined} closeLabel="Згорнути мапу" className={cn(FULLSCREEN_MAP, isTurned && TURNED_MAP)}>
              <DialogTitle className="sr-only">{view.name}</DialogTitle>
              {isFullscreen ? <MapBoard {...shared} isFullscreen stageTop={startCombat ? <span className={OVER_MAP}>{startCombat}</span> : null} turn={{ isTurned, toggle: () => setIsTurned(!isTurned) }} /> : null}
            </DialogContent>
          </Dialog>
        </SharedBoardProvider>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-2 p-2">
          <div className="flex shrink-0 flex-wrap items-center gap-2 empty:hidden lg:hidden">
            <SceneSwitch view={view} />
            {startCombat}
          </div>
          {combat}
          <EmptyMap view={view} canEditMap={canEditMap} />
        </div>
      )}
    </div>
  );
}

/// Майстер перемикає сцену й бачить, чи дивляться її гравці: у 3D-світі партія переходить і без «Показати гравцям».
export function SceneSwitch({ view }: { view: GameSessionView }) {
  if (view.myRole !== "GM" || view.isArchived) return null;
  const audience = describeSceneAudience(view);
  return (
    <>
      <ScenesButton view={view} />
      <SceneToWorldButton view={view} />
      {audience ? <span className="shrink-0 rounded-lg bg-slate-950/85 px-2 py-1 text-xs text-slate-300">{audience}</span> : null}
    </>
  );
}

function describeSceneAudience({ members, viewedSceneId, activeSceneId }: GameSessionView): string | null {
  const players = members.filter(({ role }) => role === "PLAYER");
  const here = players.filter(({ sceneId }) => sceneId === viewedSceneId).length;
  const isActive = viewedSceneId === activeSceneId;
  if (here === players.length && (isActive || here > 0)) return isActive ? null : "Усі гравці тут";
  if (here > 0) return "Тут частина партії";
  return isActive ? "Гравці не тут" : "Лише для вас";
}

function PickHeroHint({ view }: { view: GameSessionView }) {
  const isPickerBeside = useRoomTabStore((state) => !state.isSideFolded && (state.sideTab ?? "hero") === "hero");
  if (view.myRole !== "PLAYER" || view.myPersId !== null || view.isArchived) return null;
  return (
    <div className="m-2 mb-0 flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-slate-900/60 py-1 pl-3 pr-1">
      <p className="min-w-0 flex-1 basis-40 text-sm text-slate-300">Оберіть персонажа — і на мапі зʼявиться ваш герой.</p>
      <Button type="button" variant="outline" onClick={() => showRoomTab("hero")} className={cn("h-11 gap-2 px-3", isPickerBeside && "lg:hidden")}>
        <UserRound className="h-4 w-4" aria-hidden />
        Обрати
      </Button>
    </div>
  );
}

function EmptyMap({ view, canEditMap }: { view: GameSessionView; canEditMap: boolean }) {
  const text = canEditMap
    ? view.viewedSceneId === null ? "Відкрийте або додайте сцену, щоб побачити мапу." : "У цій сцені ще немає мапи. Додайте її в налаштуваннях сцени."
    : view.myRole === "GM" ? "Мапи в цій кампанії немає." : "Майстер ще не показав мапу";
  const canAddScene = canEditMap && view.viewedSceneId === null && view.scenes.length < GAME_SCENE_LIMITS.perRoom;
  return (
    <div className="grid min-h-40 flex-1 place-items-center rounded-2xl border border-dashed border-white/20 p-4">
      <div className="flex flex-col items-center gap-3">
        <p className="max-w-sm text-center text-sm text-slate-300">{text}</p>
        {canAddScene ? <AddSceneButton view={view} /> : null}
      </div>
    </div>
  );
}
