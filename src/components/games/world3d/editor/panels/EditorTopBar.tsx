"use client";

import { AlertTriangle, Check, CloudOff, Eye, Layers, Loader2, LogOut, Map as MapIcon, Maximize2, Minimize2, PencilLine, Redo2, Undo2, Upload } from "lucide-react";
import { useStore } from "zustand";
import { cn } from "@/lib/utils";
import { countWords } from "../editor-names";
import { ACTIVE, IconButton } from "./fields";
import { useEditor, useEditorState } from "./use-editor";

const BAR = "pointer-events-auto flex items-center rounded-2xl bg-slate-950/90 p-0.5 shadow-xl shadow-black/50 ring-1 ring-white/10";

export function EditorTopBar({ isFullscreen, onFullscreen, onExit }: { isFullscreen: boolean; onFullscreen: (isOpen: boolean) => void; onExit: () => void }) {
  const editor = useEditor();
  const undo = useEditorState((state) => state.undo), redo = useEditorState((state) => state.redo);
  const isPublishing = useEditorState((state) => state.panel === "publish");
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div role="toolbar" aria-label="Чернетка" className={cn(BAR, "w-full min-w-0 [@container(min-width:40rem)]:w-auto")}>
        <button type="button" onClick={onExit} title="Повернутися до гри" className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl px-3 text-sm text-slate-200 hover:bg-white/10"><LogOut className="h-5 w-5 rotate-180" aria-hidden /><span className="sr-only [@container(min-width:64rem)]:not-sr-only">До гри</span></button>
        <IconButton icon={Undo2} label={undo ? `Скасувати: ${undo}` : "Скасувати"} isDisabled={!undo} onClick={editor.undo} />
        <IconButton icon={Redo2} label={redo ? `Повторити: ${redo}` : "Повторити"} isDisabled={!redo} onClick={editor.redo} />
        <SaveMark />
        <button type="button" aria-pressed={isPublishing} onClick={() => editor.store.setState({ panel: isPublishing ? "tool" : "publish" })} className={cn("ml-auto flex h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm", ACTIVE)}>
          <Upload className="h-4 w-4 shrink-0" aria-hidden />Публікація
        </button>
      </div>
      <div role="toolbar" aria-label="Вигляд сцени" className={cn(BAR, "ml-auto")}>
        <LevelPick />
        <TopViewButton />
        <IconButton icon={Eye} label="Спробувати як гравець" onClick={() => editor.rehearse(true)} />
        <IconButton icon={isFullscreen ? Minimize2 : Maximize2} label={isFullscreen ? "Згорнути" : "На весь екран"} onClick={() => onFullscreen(!isFullscreen)} />
      </div>
    </div>
  );
}

function TopViewButton() {
  const { session } = useEditor();
  const isTop = useStore(session.context.hud, (state) => state.cameraMode === "top");
  return <IconButton icon={MapIcon} label="Огляд зверху" isOn={isTop} onClick={() => { session.navigator.setMode(isTop ? "free" : "top", null); session.wake(); }} />;
}

/// Обраний поверх — це і зріз будівлі, і підлога, на яку стає нове.
function LevelPick() {
  const editor = useEditor();
  const levels = useEditorState((state) => state.document.settings.levels);
  const chosen = useEditorState((state) => state.workLevel);
  const value = levels.some(({ id }) => id === chosen) ? chosen : "auto";
  return (
    <label title="Поверх, на якому будуємо" className={cn("relative flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-xl text-sm text-slate-300 focus-within:ring-2 focus-within:ring-arcane-300/60 hover:bg-white/10 [@container(min-width:40rem)]:w-auto [@container(min-width:40rem)]:px-3", value !== "auto" && ACTIVE)}>
      <Layers className="h-5 w-5 shrink-0" aria-hidden />
      <span aria-hidden className="hidden max-w-36 truncate [@container(min-width:40rem)]:block">{levels.find(({ id }) => id === value)?.name ?? "Усі поверхи"}</span>
      <select aria-label="Поверх, на якому будуємо" value={value} onChange={(event) => editor.chooseLevel(event.target.value)} className="absolute inset-0 cursor-pointer text-base opacity-0">
        <option value="auto" className="bg-slate-900">Усі поверхи</option>
        {[...levels].reverse().map(({ id, name }) => <option key={id} value={id} className="bg-slate-900">{name}</option>)}
      </select>
    </label>
  );
}

const SAVE_LOOKS = {
  saved: { icon: Check, text: "Збережено", tone: "text-slate-400" }, waiting: { icon: PencilLine, text: "Змінено", tone: "text-slate-300" },
  saving: { icon: Loader2, text: "Зберігаю…", tone: "text-slate-300" }, failed: { icon: CloudOff, text: "Не збережено", tone: "text-rose-200" }, closed: { icon: CloudOff, text: "Чернетку закрито", tone: "text-rose-200" },
} as const;

function SaveMark() {
  const editor = useEditor();
  const save = useEditorState((state) => state.save);
  const trouble = useEditorState((state) => state.saveTrouble);
  const count = useEditorState((state) => state.conflicts.length + (state.settingsConflict ? 1 : 0));
  if (count) {
    return (
      <button type="button" onClick={() => editor.store.setState({ panel: "conflicts" })} className="flex h-11 min-w-0 items-center gap-2 rounded-xl px-3 text-sm text-gold-200 hover:bg-white/10">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /><span className="truncate">{countWords(count, "конфлікт", "конфлікти", "конфліктів")}</span>
      </button>
    );
  }
  const { icon: Icon, text, tone } = SAVE_LOOKS[save];
  return (
    <p role="status" title={trouble ?? undefined} className={cn("flex h-11 min-w-0 items-center gap-2 px-2 text-sm", tone)}>
      <Icon className={cn("h-4 w-4 shrink-0", save === "saving" && "motion-safe:animate-spin")} aria-hidden /><span className="truncate">{text}</span>
    </p>
  );
}
