"use client";

import { ChevronDown, ChevronUp, EyeOff, X } from "lucide-react";
import { Fragment, useEffect, useRef, type ReactNode, type RefObject } from "react";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { Segmented } from "../../../MapToolbar";
import type { EditorPanel } from "../editor-store";
import type { WorldEditor } from "../world-editor";
import { ConflictsPanel } from "./ConflictsPanel";
import { EditorTopBar } from "./EditorTopBar";
import { ACTIVE, IconButton, PanelButton } from "./fields";
import { PublishPanel } from "./PublishPanel";
import { SceneTree } from "./SceneTree";
import { SelectionPanel } from "./SelectionPanel";
import { TOOLS } from "./tool-list";
import { ToolOptionsPanel } from "./ToolOptionsPanel";
import { EditorContext, useEditor, useEditorState } from "./use-editor";
import { WorldSettingsPanel } from "./WorldSettingsPanel";

type Props = { editor: WorldEditor; isFullscreen: boolean; onFullscreen: (isOpen: boolean) => void; onClose: () => void };

const FRAME = "pointer-events-none absolute inset-0 grid select-none [&_input]:select-text [&_textarea]:select-text grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_fit-content(46%)_auto] gap-2 p-2 [&_[role=radio]]:min-h-11 [@container(min-width:40rem)]:grid-cols-[auto_minmax(0,1fr)_clamp(16rem,26cqw,20rem)] [@container(min-width:40rem)]:grid-rows-[auto_minmax(0,1fr)]";
const PLATE = "pointer-events-auto rounded-2xl bg-slate-950/90 shadow-xl shadow-black/50 ring-1 ring-white/10";
const TITLES: Partial<Record<EditorPanel, string>> = { publish: "Перевірка й публікація", conflicts: "Розбіжності чернетки" };

export function EditorPanels({ editor, ...rest }: Props) {
  return <EditorContext.Provider value={editor}><Panels {...rest} /></EditorContext.Provider>;
}

function Panels({ isFullscreen, onFullscreen, onClose }: Omit<Props, "editor">) {
  const editor = useEditor();
  const isRehearsing = useEditorState((state) => state.isRehearsing);
  const hasConflicts = useEditorState((state) => state.conflicts.length > 0 || state.settingsConflict !== null);
  useEffect(() => {
    if (hasConflicts) editor.store.setState({ panel: "conflicts" });
  }, [editor, hasConflicts]);
  const isPointer = useRef(false);
  const frame = useRef<HTMLDivElement>(null);
  const workArea = useRef<HTMLDivElement>(null);
  /// На вузькому екрані панель спершу згорнута, а просвіт міряємо в наступному кадрі, коли вона вже згорнулася.
  useEffect(() => {
    if (isRehearsing || !frame.current?.clientWidth) return;
    if (getComputedStyle(frame.current).gridTemplateColumns.split(" ").length === 1) editor.store.setState({ panel: null });
    const frameId = requestAnimationFrame(() => { if (workArea.current) editor.startWork(workArea.current); });
    return () => cancelAnimationFrame(frameId);
  }, [editor, isRehearsing]);
  /// Після миші чи дотику клавіші знову належать полотну: вимкнена кнопка або список інакше ковтають Ctrl+Z.
  const releaseFocus = ({ target }: { target: EventTarget }) => {
    if (isPointer.current && target instanceof Element) target.closest<HTMLElement>("button, select")?.blur();
  };
  const exit = async () => {
    const isSafe = await editor.sync.flush() || await askToConfirm({ title: "Вийти з незбереженими правками?", description: editor.sync.isKept ? "Сервер їх ще не прийняв. Вони лишаться в цьому браузері й повернуться, коли ви знову натиснете «Будувати»." : "Сервер їх ще не прийняв, а сховище браузера повне: якщо вийти, ці правки пропадуть.", confirmLabel: "Вийти" });
    if (isSafe) onClose();
  };
  if (isRehearsing) return <Rehearsal />;
  return (
    <div ref={frame} className={FRAME} onPointerDownCapture={() => { isPointer.current = true; }} onKeyDownCapture={() => { isPointer.current = false; }} onClick={releaseFocus} onChange={releaseFocus}>
      <div className="[@container(min-width:40rem)]:col-span-3"><EditorTopBar isFullscreen={isFullscreen} onFullscreen={onFullscreen} onExit={() => void exit()} /></div>
      <ToolButtons />
      <Messages workArea={workArea} />
      <SidePanel />
    </div>
  );
}

function ToolButtons() {
  const editor = useEditor();
  const chosen = useEditorState((state) => state.tool);
  return (
    <div role="toolbar" aria-label="Інструменти" className={cn(PLATE, "order-4 flex gap-0.5 overflow-x-auto overscroll-contain p-0.5 [scrollbar-width:none] [@container(min-width:40rem)]:order-none [@container(min-width:40rem)]:grid [@container(min-width:40rem)]:max-h-full [@container(min-width:40rem)]:w-[8.75rem] [@container(min-width:40rem)]:grid-cols-2 [@container(min-width:40rem)]:self-start [@container(min-width:40rem)]:overflow-y-auto")}>
      {TOOLS.map(({ id, label, icon: Icon, startsGroup }) => (
        <Fragment key={id}>
        {startsGroup ? <span aria-hidden className="w-px shrink-0 self-stretch bg-white/10 [@container(min-width:40rem)]:col-span-2 [@container(min-width:40rem)]:my-1 [@container(min-width:40rem)]:h-px [@container(min-width:40rem)]:w-auto" /> : null}
        <button
          type="button" aria-pressed={chosen === id} onClick={() => editor.chooseTool(id)}
          className={cn("flex h-[3.25rem] w-[4.25rem] shrink-0 flex-col items-center justify-center gap-1 rounded-xl text-xs text-slate-300 hover:bg-white/10 hover:text-white [@container(min-width:40rem)]:h-12 [@container(min-width:40rem)]:w-full", id === "select" && "[@container(min-width:40rem)]:col-span-2", chosen === id && ACTIVE)}
        >
          <Icon className="h-5 w-5" aria-hidden />
          <span className="max-w-full truncate">{label}</span>
        </button>
        </Fragment>
      ))}
    </div>
  );
}

function SidePanel() {
  const editor = useEditor();
  const panel = useEditorState((state) => state.panel);
  const selected = useEditorState((state) => state.selection.length);
  const tool = useEditorState((state) => state.tool);
  const open = (next: EditorPanel | null) => editor.store.setState({ panel: next });
  const title = panel && TITLES[panel];
  return (
    <aside aria-label="Панель редактора" className={cn(PLATE, "order-3 flex min-h-0 flex-col [@container(min-width:40rem)]:order-none [@container(min-width:40rem)]:max-h-full [@container(min-width:40rem)]:self-start")}>
      <div className="flex items-center gap-1 p-1.5">
        {title ? <h2 className="min-w-0 flex-1 truncate px-2 font-rpg-display text-base text-slate-100">{title}</h2> : (
          <div className="min-w-0 flex-1"><Segmented label="Панель" value={panel ?? ""} options={[{ value: "tool", label: selected ? "Вибране" : "Інструмент" }, { value: "tree", label: "Сцена" }, { value: "world", label: "Світ" }]} onChange={(next) => open(next as EditorPanel)} /></div>
        )}
        {title ? <IconButton icon={X} label="Закрити" onClick={() => open("tool")} /> : <IconButton icon={panel ? ChevronDown : ChevronUp} label={panel ? "Згорнути панель" : "Розгорнути панель"} onClick={() => open(panel ? null : "tool")} />}
      </div>
      {panel ? <div key={`${panel} ${tool} ${selected > 0}`} className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-3 [scrollbar-width:thin]"><PanelBody panel={panel} hasSelection={selected > 0} /></div> : null}
    </aside>
  );
}

function PanelBody({ panel, hasSelection }: { panel: EditorPanel; hasSelection: boolean }): ReactNode {
  switch (panel) {
    case "tree": return <SceneTree />;
    case "world": return <WorldSettingsPanel />;
    case "publish": return <PublishPanel />;
    case "conflicts": return <ConflictsPanel />;
    default: return hasSelection ? <SelectionPanel /> : <ToolOptionsPanel />;
  }
}

/// Коротке над полотном: що щойно сталося, що показує лінійка й чим завершити ланцюг без подвійного кліку.
function Messages({ workArea }: { workArea: RefObject<HTMLDivElement | null> }) {
  const editor = useEditor();
  const notice = useEditorState((state) => state.notice);
  const reading = useEditorState((state) => state.reading);
  const canFinish = useEditorState((state) => state.canFinish);
  const trouble = useEditorState((state) => state.saveTrouble);
  const text = notice?.text ?? trouble;
  return (
    <div ref={workArea} className="flex min-w-0 flex-col items-center justify-end gap-2">
      <div role="status" aria-live="polite" className="contents">
        {text ? <p className={cn(PLATE, "max-w-md px-3 py-2 text-center text-sm", notice && !notice.isError ? "text-slate-100" : "text-rose-200")}>{text}</p> : null}
        {reading ? <p className={cn(PLATE, "max-w-md px-3 py-2 text-center text-sm tabular-nums text-slate-100")}>{reading}</p> : null}
      </div>
      {canFinish ? (
        <div className={cn(PLATE, "flex gap-1 p-1")}>
          <PanelButton tone="main" onClick={() => editor.tool.finish?.()}>Готово</PanelButton>
          <PanelButton onClick={() => { editor.tool.cancel?.(); editor.wake(); }}>Скасувати</PanelButton>
        </div>
      ) : null}
    </div>
  );
}

function Rehearsal() {
  const editor = useEditor();
  const hint = useEditorState((state) => state.hint);
  const reading = useEditorState((state) => state.reading);
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between p-2">
      <div className={cn(PLATE, "flex max-w-xl items-center gap-3 p-2 pl-3")}>
        <EyeOff className="h-5 w-5 shrink-0 text-gold-200" aria-hidden />
        <p className="min-w-0 flex-1 text-sm text-slate-200">{hint}</p>
        <PanelButton tone="main" onClick={() => editor.rehearse(false)}>До редактора</PanelButton>
      </div>
      {reading ? <p role="status" className={cn(PLATE, "max-w-md px-3 py-2 text-center text-sm text-slate-100")}>{reading}</p> : null}
    </div>
  );
}
