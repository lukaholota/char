"use client";

import { ChevronDown, ChevronUp, EyeOff, Focus, Minus, Plus, X } from "lucide-react";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/utils";
import { Segmented } from "../../../MapToolbar";
import { formatExactFeet } from "../editor-names";
import type { EditorPanel } from "../editor-store";
import type { WorldEditor } from "../world-editor";
import { ConflictsPanel } from "./ConflictsPanel";
import { EditorTopBar } from "./EditorTopBar";
import { IconButton, PanelButton } from "./fields";
import { countUnpublished, PublishPanel } from "./PublishPanel";
import { RemovalDialog } from "./RemovalDialog";
import { SceneTree } from "./SceneTree";
import { SelectionPanel } from "./SelectionPanel";
import { ToolButtons } from "./ToolButtons";
import { ToolHint, ToolOptionsPanel } from "./ToolOptionsPanel";
import { EditorContext, useEditor, useEditorState, useToolOptions } from "./use-editor";
import { ViewReport } from "./ViewModes";
import { WallBar } from "./WallBar";
import { WorldSettingsPanel } from "./WorldSettingsPanel";

type Props = { editor: WorldEditor; isFullscreen: boolean; onFullscreen: (isOpen: boolean) => void; onClose: () => void };

const FRAME = "pointer-events-none absolute inset-0 grid select-none [&_input]:select-text [&_textarea]:select-text grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_fit-content(49%)_auto] gap-2 p-2 [&_[role=radio]]:min-h-11 [@container(min-width:40rem)]:grid-cols-[auto_minmax(0,1fr)_clamp(16rem,26cqw,20rem)] [@container(min-width:40rem)]:grid-rows-[auto_minmax(0,1fr)]";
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
    if (isOneColumn(frame.current)) editor.store.setState({ panel: null });
    const frameId = requestAnimationFrame(() => { if (workArea.current) editor.startWork(workArea.current); });
    return () => cancelAnimationFrame(frameId);
  }, [editor, isRehearsing]);
  /// На телефоні нижня панель разом із поясненням режиму закрили б усю сцену, а дивитись треба саме на неї.
  const viewMode = useEditorState((state) => state.viewMode);
  useEffect(() => {
    if (viewMode && frame.current && isOneColumn(frame.current)) editor.store.setState({ panel: null });
  }, [editor, viewMode]);
  /// Після миші чи дотику клавіші знову належать полотну: вимкнена кнопка або список інакше ковтають Ctrl+Z. Список відпускаємо лише після вибору, бо клік по ньому саме його й відкриває.
  const releaseFocus = ({ target, type }: { target: EventTarget; type: string }) => {
    if (isPointer.current && target instanceof Element) target.closest<HTMLElement>(type === "change" ? "button, select" : "button")?.blur();
  };
  const confirmUnpublished = async () => {
    if (!countUnpublished(editor) || await askToConfirm({ title: "Гравці ще не бачать ваших змін", description: "Чернетка збережена. Щоб зміни зʼявилися в грі, опублікуйте їх.", confirmLabel: "Вийти", cancelLabel: "До публікації" })) return true;
    editor.store.setState({ panel: "publish" });
    return false;
  };
  const exit = async () => {
    const isSafe = await editor.sync.flush() ? await confirmUnpublished() : await askToConfirm({ title: "Вийти з незбереженими правками?", description: editor.sync.isKept ? "Сервер їх ще не прийняв. Вони лишаться в цьому браузері й повернуться, коли ви знову натиснете «Будувати»." : "Сервер їх ще не прийняв, а сховище браузера повне: якщо вийти, ці правки пропадуть.", confirmLabel: "Вийти" });
    if (isSafe) onClose();
  };
  if (isRehearsing) return <Rehearsal />;
  return (
    <div ref={frame} data-world-editor className={FRAME} onPointerDownCapture={() => { isPointer.current = true; }} onKeyDownCapture={() => { isPointer.current = false; }} onClick={releaseFocus} onChange={releaseFocus}>
      <div className="[@container(min-width:40rem)]:col-span-3"><EditorTopBar isFullscreen={isFullscreen} onFullscreen={onFullscreen} onExit={() => void exit()} /></div>
      <ToolButtons className={PLATE} />
      <Messages workArea={workArea} />
      <WallBar className={PLATE} />
      <SidePanel />
      <RemovalDialog />
    </div>
  );
}

const isOneColumn = (frame: HTMLElement) => frame.clientWidth > 0 && getComputedStyle(frame).gridTemplateColumns.split(" ").length === 1;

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
      {panel ? <div key={panel === "tool" ? `${panel} ${tool} ${selected > 0}` : panel} className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-3 [scrollbar-width:thin]"><PanelBody panel={panel} hasSelection={selected > 0} /></div> : <div className="px-3 pb-1.5 empty:hidden [@container(min-width:40rem)]:hidden"><ToolHint className="line-clamp-2" /></div>}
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
  const trouble = useEditorState((state) => state.saveTrouble);
  const isolation = useEditorState((state) => state.isolation);
  const text = notice?.text ?? trouble;
  return (
    <div ref={workArea} className="flex min-h-0 min-w-0 flex-col items-center justify-end gap-2">
      <div className="mb-auto flex min-h-0 w-full flex-col items-center gap-2">
        {isolation ? (
          <div className={cn(PLATE, "flex max-w-full shrink-0 items-center gap-2 p-1 pl-3")}>
            <Focus className="h-4 w-4 shrink-0 text-gold-200" aria-hidden />
            <p role="status" className="min-w-0 truncate text-sm text-slate-200">Показано лише: {isolation.name}</p>
            <PanelButton onClick={() => editor.changeShown({ isolation: null })}>Показати все</PanelButton>
          </div>
        ) : null}
        <ViewReport className={PLATE} />
      </div>
      <div role="status" aria-live="polite" className="contents">
        {text ? <p className={cn(PLATE, "max-w-md px-3 py-2 text-center text-sm", notice && !notice.isError ? "text-slate-100" : "text-rose-200")}>{text}</p> : null}
        {reading ? <p className={cn(PLATE, "max-w-md px-3 py-2 text-center text-sm tabular-nums text-slate-100")}>{reading}</p> : null}
      </div>
      <DrawingBar />
    </div>
  );
}

const HEIGHT_STEP_MM = 1524;

function DrawingBar() {
  const editor = useEditor();
  const canFinish = useEditorState((state) => state.canFinish);
  const hasWalls = useEditorState((state) => state.tool === "wall" || state.tool === "room");
  if (!canFinish && !hasWalls) return null;
  return (
    <div className={cn(PLATE, "flex items-center gap-1 p-1")}>
      {hasWalls ? <WallHeight /> : null}
      {canFinish ? (
        <>
          <PanelButton tone="main" onClick={() => editor.tool.finish?.()}>Готово</PanelButton>
          <PanelButton onClick={() => { editor.tool.cancel?.(); editor.wake(); }}>Скасувати</PanelButton>
        </>
      ) : null}
    </div>
  );
}

/// Висота нових стін під рукою: намальований контур одразу показує, якою буде стіна.
function WallHeight() {
  const [{ height }, setWall] = useToolOptions("wall");
  const change = (by: number) => setWall({ height: Math.min(40_000, Math.max(HEIGHT_STEP_MM, height + by)) });
  return (
    <div className="flex items-center" role="group" aria-label="Висота нових стін">
      <span className="pl-2 pr-1 text-sm text-slate-300" aria-hidden>Висота стін</span>
      <IconButton icon={Minus} label="Нижчі стіни" isDisabled={height <= HEIGHT_STEP_MM} onClick={() => change(-HEIGHT_STEP_MM)} />
      <output className="min-w-16 text-center text-sm tabular-nums text-slate-100">{formatExactFeet(height)}</output>
      <IconButton icon={Plus} label="Вищі стіни" isDisabled={height >= 40_000} onClick={() => change(HEIGHT_STEP_MM)} />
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
