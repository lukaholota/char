import { Box, Loader2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogTitle } from "@/components/ui/dialog";
import { LookStage } from "../LookStage";
import type { LookViewer, LookViews, OpenStudio } from "../look-viewer";
import type { ActorModel } from "../../actors/model-figure";
import { ModelStudio, type ModelLook } from "./model-studio";
import type { Progress } from "./use-upload";

type FrameProps = { title: string; status: string; heading: string; stage: ReactNode; footer: ReactNode; children: ReactNode };

export function WizardFrame({ title, status, heading, stage, footer, children }: FrameProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 items-center gap-1 border-b border-white/10 px-2 py-1.5">
        <DialogClose asChild><button type="button" aria-label="Закрити" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white"><X className="h-5 w-5" aria-hidden /></button></DialogClose>
        <div className="min-w-0 flex-1">
          <DialogTitle className="truncate font-rpg-display text-base text-slate-100">{title}</DialogTitle>
          <p role="status" className="truncate text-xs text-slate-400">{status}</p>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row landscape:flex-row">
        {stage}
        <div className="flex min-h-0 shrink-0 flex-col border-white/10 max-md:portrait:h-[56dvh] max-md:portrait:border-t md:w-[24rem] md:border-l landscape:w-[min(24rem,48vw)] landscape:border-l">
          <section aria-label={heading} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-3">
            <h3 className="font-rpg-display text-lg text-slate-100">{heading}</h3>
            {children}
          </section>
          <div className="flex shrink-0 flex-wrap gap-2 border-t border-white/10 p-3">{footer}</div>
        </div>
      </div>
    </div>
  );
}

const VIEWS: LookViews = {
  front: { label: "Спереду", shot: { height: 0.5, yaw: 0.45, pitch: 0.12, distance: 6.4 } }, profile: { label: "Профіль", shot: { height: 0.5, yaw: Math.PI / 2, pitch: 0.08, distance: 6.4 } },
  back: { label: "Ззаду", shot: { height: 0.5, yaw: Math.PI + 0.4, pitch: 0.16, distance: 6.4 } }, field: { label: "Як на полі", shot: { height: 0.5, yaw: 0.6, pitch: 0.82, distance: 24 } },
};
const ignore = () => undefined;

type StageProps = { look: ModelLook | null; name: string; isReading?: boolean; onViewer?: (viewer: LookViewer<ModelLook> | null) => void };

export function ModelStage({ look, name, isReading, onViewer = ignore }: StageProps) {
  const [lost, setLost] = useState<ActorModel | null>(null);
  const [openStudio] = useState<OpenStudio<ModelLook>>(() => (canvas, quality) => new ModelStudio(canvas, quality, setLost));
  const isLost = look?.kind === "saved" && look.asset.assetId === lost?.assetId && look.asset.version === lost.version;
  if (look && !isLost) return <LookStage look={look} name={name || "Модель"} views={VIEWS} openStudio={openStudio} isBefore={false} onViewer={onViewer} />;
  return (
    <div className="grid min-h-0 min-w-0 flex-1 place-items-center bg-slate-900 p-4 text-center text-sm text-slate-400">
      {isReading ? <p role="status" className="flex items-center gap-2 text-slate-200"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />Читаємо файл…</p> : isLost ? <p role="alert" className="max-w-xs text-slate-200">Файла цієї моделі вже немає. Закрийте вікно й виберіть «Замінити файл» у меню моделі.</p> : <div className="space-y-2"><Box className="mx-auto h-10 w-10" aria-hidden /><p>Тут зʼявиться модель</p></div>}
    </div>
  );
}

export const UploadProgress = ({ share, label, isStopping, onCancel }: Progress & { onCancel: () => void }) => (
  <div className="flex w-full items-center gap-3">
    <div className="min-w-0 flex-1 space-y-1">
      <p role="status" className="truncate text-sm text-slate-200">{label}…</p>
      <progress aria-label="Завантаження моделі" value={isStopping ? undefined : share} max={1} className="h-2 w-full accent-arcane-300" />
    </div>
    {isStopping ? null : <Button type="button" variant="outline" onClick={onCancel} className="h-11">Скасувати</Button>}
  </div>
);
