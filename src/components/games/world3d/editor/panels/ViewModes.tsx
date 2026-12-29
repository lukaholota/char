import { Boxes, CircleCheck, Crosshair, Gauge, Lightbulb, ScanEye, ScanSearch, TriangleAlert, Unplug, X, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useStore } from "zustand";
import { cn } from "@/lib/utils";
import { lookThrough, VIEW_MODES, VIEW_TONES, type ViewMode } from "../scene-view";
import { findMissingFiles, listViewRows, type ViewRow } from "../view-rows";
import { ACTIVE, CAPTIONED, IconButton, PanelButton, PickField } from "./fields";
import { useEditor, useEditorState } from "./use-editor";

type Look = { name: string; icon: LucideIcon; legend: readonly (readonly [tone: string, text: string])[]; note?: string; calm?: string };
const LOOKS: Record<ViewMode, Look> = {
  light: { name: "Світло", icon: Lightbulb, legend: [[VIEW_TONES.lampBright, "яскраво від світильника"], [VIEW_TONES.lampDim, "тьмяно від світильника"], [VIEW_TONES.skyDim, "тьмяно від неба"], [VIEW_TONES.dark, "темрява"]], note: "Без позначки — денне світло.", calm: "Світильників у сцені немає." },
  solids: { name: "Тверді тіла", icon: Boxes, legend: [[VIEW_TONES.whole, "не пройти й не побачити крізь"], [VIEW_TONES.seeThrough, "не пройти, але видно крізь"], [VIEW_TONES.veil, "пройти можна, крізь не видно"]], calm: "Зауважень до проходів і опор немає." },
  sight: { name: "Видимість", icon: ScanEye, legend: [[VIEW_TONES.seen, "видно добре"], [VIEW_TONES.dimlySeen, "видно тьмяно"], [VIEW_TONES.dark, "не видно"]] },
  load: { name: "Навантаження", icon: Gauge, legend: [], note: "Кадр міряємо таким, як він зараз на екрані." },
  missing: { name: "Відсутні файли", icon: Unplug, legend: [], calm: "Усі моделі й картинки на місці." },
};
const SIZES = [{ value: "SMALL", label: "Мала" }, { value: "MEDIUM", label: "Середня" }, { value: "LARGE", label: "Велика" }, { value: "HUGE", label: "Величезна" }] as const;
const DARKVISIONS = [{ value: "0", label: "Немає" }, { value: "60", label: "60 фт" }, { value: "120", label: "120 фт" }] as const;
const MEASURE_MS = 1000;
const ACTOR_DISTANCE = 9;

export function ViewPick() {
  const editor = useEditor();
  const mode = useEditorState((state) => state.viewMode);
  const Icon = mode ? LOOKS[mode].icon : ScanSearch;
  return (
    <label title="Що показати поверх сцени" className={cn(CAPTIONED, "relative h-11 shrink-0 rounded-xl text-slate-300 focus-within:ring-2 focus-within:ring-arcane-300/60 hover:bg-white/10", mode && ACTIVE)}>
      <Icon className="h-5 w-5" aria-hidden />
      <span>Показ</span>
      <select aria-label="Показ" value={mode ?? ""} onChange={(event) => lookThrough(editor, VIEW_MODES.find((id) => id === event.target.value) ?? null)} className="absolute inset-0 cursor-pointer text-base opacity-0">
        <option value="" className="bg-slate-900">Звичайний вигляд</option>
        {VIEW_MODES.map((id) => <option key={id} value={id} className="bg-slate-900">{LOOKS[id].name}</option>)}
      </select>
    </label>
  );
}

export function ViewReport({ className }: { className: string }) {
  const mode = useEditorState((state) => state.viewMode);
  return mode ? <Report key={mode} mode={mode} className={className} /> : null;
}

function Report({ mode, className }: { mode: ViewMode; className: string }) {
  const editor = useEditor();
  const { rows, isReady } = useViewRows(mode);
  const isLooking = useEditorState((state) => state.isLooking);
  const { name, icon: Icon, legend, note, calm } = LOOKS[mode];
  return (
    <section aria-label={name} className={cn(className, "flex max-h-[min(100%,20rem)] min-h-0 w-full max-w-md flex-col p-1")}>
      <div className="flex items-center gap-2 pl-2">
        <Icon className="h-4 w-4 shrink-0 text-gold-200" aria-hidden />
        <h2 className="min-w-0 flex-1 truncate text-sm text-slate-100">{name}</h2>
        <IconButton icon={X} label="Звичайний вигляд" onClick={() => lookThrough(editor, null)} />
      </div>
      <div className="min-h-0 space-y-2 overflow-y-auto overscroll-contain px-2 pb-2 [scrollbar-width:thin]">
        {legend.length && !isLooking ? (
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-300">
            {legend.map(([tone, text]) => <li key={text} className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-3 shrink-0 rounded-sm ring-1 ring-white/30" style={{ background: tone }} />{text}</li>)}
          </ul>
        ) : null}
        {note ? <p className="text-xs text-slate-400">{note}</p> : null}
        {mode === "sight" ? <LookoutFields /> : null}
        {!isReady ? <p role="status" className="text-sm text-slate-300">Перевіряю файли…</p> : null}
        {isReady && !rows.length && calm ? <p className="flex items-center gap-2 text-sm text-slate-300"><CircleCheck className="h-4 w-4 shrink-0" aria-hidden />{calm}</p> : null}
        <ul>{rows.map((row, index) => <li key={index}><RowButton row={row} /></li>)}</ul>
      </div>
    </section>
  );
}

function RowButton({ row: { text, isProblem, nodeIds, at } }: { row: ViewRow }) {
  const editor = useEditor();
  const show = () => {
    if (at) return editor.session.navigator.lookAt(at, { distance: ACTOR_DISTANCE });
    if (!nodeIds) return;
    if (editor.state.tool !== "select") editor.chooseTool("select");
    editor.select(nodeIds);
    editor.focusOn(editor.findNodes(nodeIds));
  };
  return (
    <button type="button" disabled={!at && !nodeIds?.length} onClick={show} className="flex min-h-11 w-full items-start gap-2 rounded-xl px-2 py-2.5 text-left text-sm tabular-nums text-slate-200 enabled:hover:bg-white/10">
      {isProblem ? <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-gold-200" aria-label="Зауваження" /> : null}
      <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
    </button>
  );
}

function LookoutFields() {
  const editor = useEditor();
  const lookout = useEditorState((state) => state.lookout);
  const isLooking = useEditorState((state) => state.isLooking);
  const change = (patch: Partial<typeof lookout>) => { editor.store.setState({ lookout: { ...lookout, ...patch } }); editor.wake(); };
  return (
    <div className="space-y-1.5">
      <PanelButton icon={Crosshair} tone={isLooking ? "main" : undefined} onClick={isLooking ? () => editor.returnTool() : editor.startLooking}>{isLooking ? "Не міняти точку" : lookout.at ? "Інша точка" : "Вибрати точку, звідки дивитися"}</PanelButton>
      {isLooking ? null : (
        <>
          <PickField label="Розмір істоти" value={lookout.size} options={SIZES} onChange={(size) => change({ size })} />
          <PickField label="Темнозір" value={`${lookout.darkvision}` as "0" | "60" | "120"} options={DARKVISIONS} onChange={(feet) => change({ darkvision: Number(feet) })} />
        </>
      )}
    </div>
  );
}

function useViewRows(mode: ViewMode): { rows: readonly ViewRow[]; isReady: boolean } {
  const editor = useEditor();
  const document = useEditorState((state) => state.document);
  const lookout = useEditorState((state) => state.lookout);
  /// Кожне прочитання світу дає нових actors, а з ними й стан дверей та світел.
  const actors = useStore(editor.session.context.hud, (state) => state.actors);
  const [tick, setTick] = useState(0);
  const [files, setFiles] = useState<readonly ViewRow[] | null>(null);
  useEffect(() => {
    if (mode !== "load" && mode !== "missing") return;
    const timer = setInterval(() => setTick((count) => count + 1), MEASURE_MS);
    return () => clearInterval(timer);
  }, [mode]);
  useEffect(() => {
    if (mode !== "missing") return;
    let isStale = false;
    void findMissingFiles(editor).then((found) => { if (!isStale) setFiles(found); });
    return () => { isStale = true; };
  }, [editor, mode, document]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rows = useMemo(() => listViewRows(editor, mode), [editor, mode, document, lookout, actors, tick]);
  return { rows: files ? [...rows, ...files] : rows, isReady: mode !== "missing" || files !== null };
}
