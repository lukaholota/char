"use client";

import { Loader2, RotateCcw, UserRound } from "lucide-react";
import { useEffect, useState, type ComponentType } from "react";
import { Button } from "@/components/ui/button";
import { askToConfirm } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { isChunkLoadError, reloadIfOnline } from "@/lib/offline/chunk-load-error";
import { holdWorld } from "../world-hold";
import { useTrialWindow } from "./model-trial";

type LoadWorkshop<Props> = () => Promise<ComponentType<Props>>;
type ShellProps<Props> = { title: string; portraitUrl: string | null; loadWorkshop: LoadWorkshop<Props>; workshop: Props };
type DialogProps<Props> = ShellProps<Props> & { isOpen: boolean; onOpenChange: (isOpen: boolean) => void; /** Що пропаде, якщо закрити зараз; тоді вікно спершу питає. */ unsaved?: string | null };
const FULL_SCREEN = "inset-0 left-0 top-0 flex h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 bg-slate-950 bg-none p-0 pb-[env(safe-area-inset-bottom)] backdrop-blur-none sm:p-0";

/// Легка оболонка: рушій і моделі їдуть до людини лише після відкриття. loadWorkshop має бути сталою.
export function WorkshopDialog<Props extends object>({ isOpen, onOpenChange, unsaved = null, ...shell }: DialogProps<Props>) {
  const { isAsking, change } = useCloseGuard(onOpenChange, unsaved);
  useTrialWindow(isOpen, () => onOpenChange(false));
  useEffect(() => (isOpen ? holdWorld("майстерня") : undefined), [isOpen]);
  return (
    <Dialog open={isOpen} onOpenChange={(next) => void change(next)} enableBackButtonClose={!isAsking} keepUrlOnClose>
      <DialogContent data-safe-dialog={undefined} aria-describedby={undefined} className={FULL_SCREEN} closeLabel="Закрити майстерню" showClose={false}>
        <WorkshopLoader onCancel={() => void change(false)} {...shell} />
      </DialogContent>
    </Dialog>
  );
}

/// Поки вікно питає, «назад» належить запитанню; після «Продовжити» майстерня знову ловить його сама.
function useCloseGuard(onOpenChange: (isOpen: boolean) => void, unsaved: string | null) {
  const [isAsking, setAsking] = useState(false);
  const change = async (next: boolean) => {
    if (next || !unsaved) return onOpenChange(next);
    if (isAsking) return;
    setAsking(true);
    const isSure = await askToConfirm({ title: "Закрити без збереження?", description: unsaved, confirmLabel: "Закрити", cancelLabel: "Продовжити", isDestructive: true });
    setAsking(false);
    if (isSure) onOpenChange(false);
  };
  return { isAsking, change };
}

function WorkshopLoader<Props extends object>({ title, portraitUrl, loadWorkshop, workshop, onCancel }: ShellProps<Props> & { onCancel: () => void }) {
  const [loaded, setLoaded] = useState<{ Workshop: ComponentType<Props> } | { failure: unknown } | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let isCurrent = true;
    setLoaded(null);
    loadWorkshop().then((Workshop) => isCurrent && setLoaded({ Workshop }), (failure: unknown) => isCurrent && setLoaded({ failure }));
    return () => void (isCurrent = false);
  }, [attempt, loadWorkshop]);
  if (loaded && "Workshop" in loaded) return <loaded.Workshop {...workshop} />;
  const retry = () => (isChunkLoadError(loaded?.failure) ? setIsOffline(!reloadIfOnline()) : setAttempt(attempt + 1));
  return (
    <div className="grid flex-1 place-items-center p-4">
      <div className="w-full max-w-xs space-y-4 text-center">
        <span className="mx-auto grid h-40 w-40 place-items-center overflow-hidden rounded-2xl border border-white/10 bg-slate-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {portraitUrl ? <img src={portraitUrl} alt="" width={160} height={160} className="h-full w-full object-cover" /> : <UserRound className="h-14 w-14 text-slate-500" aria-hidden />}
        </span>
        <DialogTitle className="font-rpg-display text-lg text-slate-100">{title}</DialogTitle>
        {loaded ? <p role="alert" className="text-sm text-rose-200">{isOffline ? "Немає звʼязку. Спробуйте ще раз, коли він повернеться." : "Майстерня не завантажилася. Перевірте звʼязок і спробуйте ще раз."}</p> : <p role="status" className="flex items-center justify-center gap-2 text-sm text-slate-200"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden />Відкриваємо майстерню…</p>}
        {loaded ? <Button type="button" onClick={retry} className="h-11 w-full gap-2"><RotateCcw className="h-4 w-4" aria-hidden />Спробувати ще раз</Button> : null}
        <Button type="button" variant="outline" onClick={onCancel} className="h-11 w-full">Закрити</Button>
      </div>
    </div>
  );
}
