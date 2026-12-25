"use client";

import { Loader2, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { PAGE_PART_LOST, REOPEN_LABEL, reopenPage } from "@/lib/offline/offer-reopening";
import { cn } from "@/lib/utils";
import { pickStageQuality, readWorldQuality } from "../../world-client";
import { ACTIVE } from "../editor/panels/fields";
import { LookViewer, type LookViews, type OpenStudio, type StudioLight, type ViewerPhase } from "./look-viewer";

const LIGHTS: Record<StudioLight, string> = { studio: "Студія", day: "День", night: "Ніч" };
const FAILED = "Не вдалося показати модель. Перевірте звʼязок і спробуйте ще раз: ваші зміни на місці.";
const LOST = `${PAGE_PART_LOST} Збережіть зміни, а тоді відкрийте сторінку наново.`;
const TURN = Math.PI / 12;

/// views і openStudio мають бути сталими: нова студія — це нове полотно.
type Props<Look> = { look: Look; name: string; views: LookViews; openStudio: OpenStudio<Look>; isBefore: boolean; /** Немає — порівнювати ще ні з чим. */ onBefore?: (isBefore: boolean) => void; onViewer: (viewer: LookViewer<Look> | null) => void };

export function LookStage<Look>(props: Props<Look>) {
  const { name: subject, views, isBefore, onBefore } = props;
  const { hostRef, viewer, phase, view, setView, light, setLight, retry } = useLookViewer(props);
  const steer = (event: KeyboardEvent) => {
    const act = viewer && KEYS[event.key];
    if (!act) return;
    act(viewer);
    event.preventDefault();
  };
  return (
    <section aria-label={`Перегляд: ${subject}`} className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-slate-900">
      <div ref={hostRef} role="application" tabIndex={0} aria-label={`${subject}. Стрілки повертають і рухають погляд, плюс і мінус змінюють відстань.`} onKeyDown={steer} className="min-h-0 flex-1 cursor-grab touch-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300 active:cursor-grabbing" />
      <p role="status" className="pointer-events-none absolute left-3 top-3 text-sm text-slate-100">
        {phase === "loading" || phase === "dressing" ? <span className="flex items-center gap-2 rounded-xl bg-slate-950/85 px-3 py-2"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />{phase === "loading" ? "Готуємо модель…" : "Змінюємо…"}</span> : isBefore ? <span className="rounded-xl bg-slate-950/85 px-3 py-2">Було</span> : null}
      </p>
      {phase === "failed" ? <StageFailure text={FAILED} label="Спробувати ще раз" onRetry={retry} /> : phase === "lost" ? <StageFailure text={LOST} label={REOPEN_LABEL} onRetry={reopenPage} /> : null}
      <div className="flex shrink-0 gap-1 overflow-x-auto border-t border-white/10 bg-slate-950/85 p-1 [scrollbar-width:none]">
        <div role="group" aria-label="Ракурс" className="flex gap-1">
          {Object.entries(views).map(([name, { label }]) => <StageButton key={name} label={label} isOn={name === view} onClick={() => setView(name)} />)}
        </div>
        <div role="group" aria-label="Світло" className="flex gap-1 border-l border-white/10 pl-1">
          {(Object.keys(LIGHTS) as StudioLight[]).map((name) => <StageButton key={name} label={LIGHTS[name]} isOn={name === light} onClick={() => setLight(name)} />)}
        </div>
      </div>
      {onBefore ? <button type="button" aria-pressed={isBefore} onClick={() => onBefore(!isBefore)} className={cn("absolute right-2 top-2 h-11 rounded-xl bg-slate-950/85 px-3 text-sm text-slate-200 hover:text-white", isBefore && ACTIVE)}>{isBefore ? "Показати нове" : "Показати, як було"}</button> : null}
    </section>
  );
}

const KEYS: Record<string, (viewer: Pick<LookViewer<unknown>, "turn" | "zoom">) => void> = {
  ArrowLeft: (viewer) => viewer.turn(-TURN), ArrowRight: (viewer) => viewer.turn(TURN), ArrowUp: (viewer) => viewer.turn(0, 0.06), ArrowDown: (viewer) => viewer.turn(0, -0.06),
  "+": (viewer) => viewer.zoom(0.85), "=": (viewer) => viewer.zoom(0.85), "-": (viewer) => viewer.zoom(1.18),
};

/// Полотно живе довше за рядок стану: повтор після збою збирає його наново, з новим контекстом малювання.
function useLookViewer<Look>({ look, views, openStudio, onViewer }: Props<Look>) {
  const [firstView] = Object.keys(views);
  const hostRef = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<LookViewer<Look> | null>(null);
  const [phase, setPhase] = useState<ViewerPhase>("loading");
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<string | null>(firstView);
  const [light, setLight] = useState<StudioLight>("studio");
  useEffect(() => {
    let next: LookViewer<Look> | null = null;
    setPhase("loading");
    try {
      next = new LookViewer(hostRef.current!, { openStudio, shot: views[firstView].shot, quality: pickStageQuality(readWorldQuality()), isStill: matchMedia("(prefers-reduced-motion: reduce)").matches, onPhase: setPhase, onMove: () => setView(null) });
    } catch {
      setPhase("failed");
    }
    setViewer(next);
    onViewer(next);
    return () => {
      onViewer(null);
      next?.dispose();
    };
  }, [attempt, onViewer, openStudio, views, firstView]);
  useEffect(() => viewer?.show(look), [viewer, look]);
  useEffect(() => void (view && viewer?.aim(views[view].shot)), [viewer, view, views]);
  useEffect(() => viewer?.setLight(light), [viewer, light]);
  return { hostRef, viewer, phase, view, setView, light, setLight, retry: () => setAttempt(attempt + 1) };
}

const StageButton = ({ label, isOn, onClick }: { label: string; isOn: boolean; onClick: () => void }) => (
  <button type="button" aria-pressed={isOn} onClick={onClick} className={cn("h-11 shrink-0 whitespace-nowrap rounded-xl px-3 text-sm text-slate-300 hover:bg-white/10 hover:text-white", isOn && ACTIVE)}>{label}</button>
);

function StageFailure({ text, label, onRetry }: { text: string; label: string; onRetry: () => void }) {
  return (
    <div role="alert" className="absolute inset-0 grid place-items-center bg-slate-950/90 p-4 text-center">
      <div className="max-w-xs space-y-3">
        <p className="text-sm text-slate-200">{text}</p>
        <Button type="button" onClick={onRetry} className="h-11 gap-2"><RotateCcw className="h-4 w-4" aria-hidden />{label}</Button>
      </div>
    </div>
  );
}
