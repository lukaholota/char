"use client";

import { useState } from "react";
import { ChevronDown, Folder, Layers, Pencil, Plus } from "lucide-react";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { activateGameSceneAction, openGameSceneAction } from "@/lib/actions/game-sessions";
import { captureGameEvent } from "@/lib/monitoring/game-analytics";
import { cn } from "@/lib/utils";
import { GAME_SCENE_LIMITS, groupScenesByFolder, listSceneFolders, type GameSceneListItem } from "@/rules/game-scenes";
import type { GameSessionView } from "@/server/db/game-sessions";
import { SceneFormDialog } from "./SceneFormDialog";
import { useBusyAction } from "./use-busy-action";

const SCENES_WITHOUT_SEARCH = 5;

type FormTarget = { scene: GameSceneListItem | null } | null;

/// Сцени перемикають посеред гри, тож вони в шапці мапи, а не в кінці сторінки.
export function ScenesButton({ view }: { view: GameSessionView }) {
  const [isOpen, setIsOpen] = useState(false);
  const opened = view.scenes.find((scene) => scene.id === view.viewedSceneId);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setIsOpen(true)} aria-haspopup="dialog" className="h-11 min-w-0 max-w-[min(60vw,18rem)] gap-2 px-3">
        <Layers className="h-4 w-4 shrink-0" aria-hidden />
        <span className="truncate">{opened?.name ?? "Сцени"}</span>
        <ChevronDown className="h-4 w-4 shrink-0" aria-hidden />
      </Button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto">
          <DialogTitle className="sr-only">Сцени</DialogTitle>
          <GameScenesCard view={view} onSceneOpened={() => setIsOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/// Порожній стіл пропонує дію одразу, а не відсилає до меню сцен.
export function AddSceneButton({ view }: { view: GameSessionView }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" className="h-12 gap-2 px-5 text-base">
        <Plus className="h-4 w-4" aria-hidden />
        Додати сцену
      </Button>
      <SceneFormDialog sessionId={view.id} scene={null} folders={listSceneFolders(view.scenes).filter(Boolean)} canBuildWorlds={view.canBuildWorlds} isFightRunning={view.combat !== null} open={isOpen} onOpenChange={setIsOpen} />
    </>
  );
}

export function GameScenesCard({ view, onSceneOpened }: { view: GameSessionView; onSceneOpened?: () => void }) {
  const [formTarget, setFormTarget] = useState<FormTarget>(null);
  const isFull = view.scenes.length >= GAME_SCENE_LIMITS.perRoom;
  return (
    <section aria-labelledby="game-room-scenes" className="space-y-3">
      <div className="flex items-center gap-2 pr-7">
        <h2 id="game-room-scenes" className="flex-1 font-rpg-display text-lg text-slate-100">Сцени · {view.scenes.length}</h2>
        {view.scenes.length > 0 ? (
          <Button type="button" variant="outline" onClick={() => setFormTarget({ scene: null })} disabled={isFull} className="h-11 gap-1.5 px-3">
            <Plus className="h-4 w-4" aria-hidden />
            Додати сцену
          </Button>
        ) : null}
      </div>
      {view.scenes.length === 0 ? <EmptyScenes onAdd={() => setFormTarget({ scene: null })} /> : (
        <SceneFolders view={view} onEdit={(scene) => setFormTarget({ scene })} onOpened={onSceneOpened} />
      )}
      <SceneFormDialog sessionId={view.id} scene={formTarget?.scene ?? null} folders={listSceneFolders(view.scenes).filter(Boolean)} canBuildWorlds={view.canBuildWorlds} isFightRunning={view.combat !== null} open={formTarget !== null} onOpenChange={(isOpen) => !isOpen && setFormTarget(null)} onSceneOpened={onSceneOpened} />
    </section>
  );
}

function SceneFolders({ view, onEdit, onOpened }: { view: GameSessionView; onEdit: (scene: GameSceneListItem) => void; onOpened?: () => void }) {
  const [query, setQuery] = useState("");
  const isSearching = query.trim() !== "";
  const folders = groupScenesByFolder(view.scenes, query);
  const listScenes = (scenes: GameSceneListItem[]) => (
    <ul className="space-y-2">
      {scenes.map((scene) => (
        <SceneRow key={scene.id} sessionId={view.id} scene={scene} players={describeScenePlayers(view, scene)} isOpen={scene.id === view.viewedSceneId} onEdit={() => onEdit(scene)} onOpened={onOpened} />
      ))}
    </ul>
  );
  return (
    <>
      {view.scenes.length > SCENES_WITHOUT_SEARCH ? (
        <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Пошук сцени" placeholder="Назва сцени або папки" className="h-11 text-base" />
      ) : null}
      {folders.length === 0 ? <p role="status" className="text-sm text-slate-300">Такої сцени немає.</p> : null}
      {folders.map(({ name, scenes }) =>
        name ? (
          <details key={`${name}-${isSearching}`} open={isSearching || scenes.some((scene) => scene.id === view.viewedSceneId)} className="group rounded-xl border border-white/10">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-semibold text-slate-200 [&::-webkit-details-marker]:hidden">
              <Folder className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
              <span className="min-w-0 flex-1 truncate">{name} · {scenes.length}</span>
              <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 group-open:rotate-180" aria-hidden />
            </summary>
            <div className="px-2 pb-2">{listScenes(scenes)}</div>
          </details>
        ) : <div key="no-folder">{listScenes(scenes)}</div>,
      )}
    </>
  );
}

type ScenePlayers = { label: string | null; isEveryoneHere: boolean };

/// Партія може розділитися по сценах, тож підпис називає героїв, щойно хтось із них не там, де решта.
function describeScenePlayers(view: GameSessionView, scene: GameSceneListItem): ScenePlayers {
  const heroes = view.members.filter((member) => member.role === "PLAYER");
  const here = heroes.filter((hero) => hero.sceneId === scene.id);
  if (here.length === heroes.length) return { label: scene.isActive || here.length ? "Гравці бачать" : null, isEveryoneHere: scene.isActive };
  return { label: here.length ? `Тут: ${here.map((hero) => hero.persName ?? hero.name).join(", ")}` : null, isEveryoneHere: false };
}

function EmptyScenes({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">Сцена — це мапа з істотами й токенами героїв. Гравці бачать ту, яку ви їм покажете.</p>
      <Button type="button" onClick={onAdd} className="h-12 w-full gap-2 text-base">
        <Plus className="h-4 w-4" aria-hidden />
        Додайте першу сцену
      </Button>
    </div>
  );
}

function SceneRow({ sessionId, scene, players, isOpen, onEdit, onOpened }: { sessionId: number; scene: GameSceneListItem; players: ScenePlayers; isOpen: boolean; onEdit: () => void; onOpened?: () => void }) {
  const router = useModeRouter();
  const { isBusy, run } = useBusyAction(() => router.refresh());
  const open = () =>
    run(() => openGameSceneAction(sessionId, scene.id), () => {
      onOpened?.();
      router.refresh();
    });
  const show = () =>
    run(async () => {
      const result = await activateGameSceneAction(sessionId, scene.id);
      if (result.ok) captureGameEvent("game_scene_shown", {});
      return result;
    });
  return (
    <li className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border p-1", scene.isActive ? "border-arcane-400/50 bg-arcane-500/10" : "border-white/10")}>
      <button
        type="button"
        onClick={open}
        disabled={isBusy || isOpen}
        aria-current={isOpen ? "true" : undefined}
        className={cn("min-h-11 min-w-0 flex-1 basis-32 rounded-lg px-3 py-1 text-left", isOpen ? "bg-white/10" : "hover:bg-white/5")}
      >
        <span className="block truncate text-base text-slate-100">{scene.name}</span>
        <span className="block text-xs text-slate-300">
          {[isOpen ? "Відкрита" : null, players.label, scene.isWorld ? "3D-світ" : scene.hasMap ? null : "Без мапи"].filter(Boolean).join(" · ") || " "}
        </span>
      </button>
      {players.isEveryoneHere ? null : (
        <Button type="button" variant="outline" onClick={show} disabled={isBusy} className="h-11 px-3 text-sm">
          Показати гравцям
        </Button>
      )}
      <Button type="button" variant="ghost" onClick={onEdit} aria-label={`Налаштування сцени «${scene.name}»`} className="h-11 w-11 p-0 text-slate-300">
        <Pencil className="h-4 w-4" aria-hidden />
      </Button>
    </li>
  );
}
