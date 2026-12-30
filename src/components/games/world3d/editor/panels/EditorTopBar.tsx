"use client";

import { AlertTriangle, Check, CloudOff, Eye, House, Layers, Loader2, LogOut, Map as MapIcon, Maximize2, Minimize2, PencilLine, Redo2, Undo2, Upload } from "lucide-react";
import { useStore } from "zustand";
import { cn } from "@/lib/utils";
import { countWords } from "../editor-names";
import { isRoofShown } from "../shown-nodes";
import { ACTIVE, CAPTIONED, IconButton } from "./fields";
import { useUnpublishedCount } from "./PublishPanel";
import { useEditor, useEditorState } from "./use-editor";
import { ViewPick } from "./ViewModes";

const BAR = "pointer-events-auto flex items-center rounded-2xl bg-slate-950/90 p-0.5 shadow-xl shadow-black/50 ring-1 ring-white/10";

export function EditorTopBar({ isFullscreen, onFullscreen, onExit }: { isFullscreen: boolean; onFullscreen: (isOpen: boolean) => void; onExit: () => void }) {
  const editor = useEditor();
  const undo = useEditorState((state) => state.undo), redo = useEditorState((state) => state.redo);
  const isPublishing = useEditorState((state) => state.panel === "publish");
  const unpublished = useUnpublishedCount();
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div role="toolbar" aria-label="Чернетка" className={cn(BAR, "w-full min-w-0 [@container(min-width:40rem)]:w-auto")}>
        <button type="button" onClick={onExit} title="Повернутися до гри" className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-xl px-3 text-sm text-slate-200 hover:bg-white/10"><LogOut className="h-5 w-5 rotate-180" aria-hidden /><span className="sr-only [@container(min-width:64rem)]:not-sr-only">До гри</span></button>
        <IconButton icon={Undo2} label={undo ? `Скасувати: ${undo}` : "Скасувати"} isDisabled={!undo} onClick={editor.undo} />
        <IconButton icon={Redo2} label={redo ? `Повторити: ${redo}` : "Повторити"} isDisabled={!redo} onClick={editor.redo} />
        <SaveMark />
        <button type="button" aria-pressed={isPublishing} title={unpublished ? `Неопублікованих змін: ${unpublished} — гравці їх ще не бачать` : undefined} onClick={() => editor.store.setState({ panel: isPublishing ? "tool" : "publish" })} className={cn("ml-auto flex h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm", ACTIVE)}>
          <Upload className="h-4 w-4 shrink-0" aria-hidden />Публікація
          {unpublished ? <span aria-hidden className="min-w-5 rounded-full bg-gold-200 px-1.5 text-xs font-semibold leading-5 text-slate-950">{unpublished}</span> : null}
        </button>
      </div>
      <div role="toolbar" aria-label="Вигляд сцени" className={cn(BAR, "ml-auto")}>
        <LevelPick />
        <RoofToggle />
        <ViewPick />
        <TopViewButton />
        <IconButton hasCaption icon={Eye} label="Як гравець" title="Спробувати як гравець" onClick={() => editor.rehearse(true)} />
        <IconButton icon={isFullscreen ? Minimize2 : Maximize2} hasCaption label={isFullscreen ? "Згорнути" : "Весь екран"} onClick={() => onFullscreen(!isFullscreen)} />
      </div>
    </div>
  );
}

function TopViewButton() {
  const { session } = useEditor();
  const isTop = useStore(session.context.hud, (state) => state.cameraMode === "top");
  return <IconButton hasCaption icon={MapIcon} label="Згори" title="Огляд зверху" isOn={isTop} onClick={() => { session.navigator.setMode(isTop ? "free" : "top", null); session.wake(); }} />;
}

function RoofToggle() {
  const editor = useEditor();
  const isShown = useEditorState(isRoofShown);
  return <IconButton hasCaption icon={House} label="Дахи" isOn={isShown} onClick={() => editor.changeShown({ roofs: !isShown })} />;
}

/// Обраний поверх — це і зріз будівлі, і підлога, на яку стає нове.
function LevelPick() {
  const editor = useEditor();
  const levels = useEditorState((state) => state.document.settings.levels);
  const chosen = useEditorState((state) => state.workLevel);
  const value = levels.some(({ id }) => id === chosen) ? chosen : "auto";
  return (
    <label title="Поверх, на якому будуємо" className={cn(CAPTIONED, "relative h-11 shrink-0 rounded-xl text-slate-300 focus-within:ring-2 focus-within:ring-arcane-300/60 hover:bg-white/10 [@container(min-width:40rem)]:flex-row [@container(min-width:40rem)]:gap-2 [@container(min-width:40rem)]:px-3 [@container(min-width:40rem)]:text-sm", value !== "auto" && ACTIVE)}>
      <Layers className="h-5 w-5 shrink-0" aria-hidden />
      <span className="[@container(min-width:40rem)]:hidden">Поверх</span>
      <span aria-hidden className="hidden max-w-36 truncate [@container(min-width:40rem)]:block">{levels.find(({ id }) => id === value)?.name ?? "Усі поверхи"}</span>
      <select aria-label="Поверх" value={value} onChange={(event) => editor.chooseLevel(event.target.value)} className="absolute inset-0 cursor-pointer text-base opacity-0">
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
