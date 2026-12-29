"use client";

import { Redo2, Undo2, X, type LucideIcon } from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { ACTIVE, IconButton } from "../editor/panels/fields";

export type WorkshopTab = { name: string; icon: LucideIcon; /** Чим категорія відрізняється від попереднього вигляду, скидає ця дія; немає — різниці немає. */ reset?: () => void; onOpen?: () => void; panel: ReactNode };
type Steps = { canUndo: boolean; canRedo: boolean; undo: () => void; redo: () => void };
type Props = Steps & { title: string; status: string; apply: { label: string; isDisabled: boolean; run: () => void }; notice: ReactNode; stage: ReactNode; tabs: readonly WorkshopTab[] };

/// Каркас майстерні: шапка, велике превʼю і панель однієї категорії — збоку, а на телефоні знизу.
export function WorkshopFrame({ title, status, apply, notice, stage, tabs, ...steps }: Props) {
  const [openName, setOpenName] = useState<string | null>(tabs[0]?.name ?? null);
  const open = tabs.find(({ name }) => name === openName);
  return (
    <div onKeyDown={(event) => stepByKey(event, steps)} className="flex min-h-0 flex-1 flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-x-1 border-b border-white/10 px-2 py-1.5">
        <DialogClose asChild><button type="button" aria-label="Закрити майстерню" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white"><X className="h-5 w-5" aria-hidden /></button></DialogClose>
        <div className="min-w-0 flex-1 max-md:portrait:contents">
          <DialogTitle className="min-w-0 flex-1 truncate font-rpg-display text-base text-slate-100"><span className="sr-only">Зовнішність: </span>{title}</DialogTitle>
          <p role="status" className="text-xs leading-tight text-slate-400 max-md:portrait:order-last max-md:portrait:basis-full max-md:portrait:px-2">{status}</p>
        </div>
        <IconButton icon={Undo2} label="Скасувати зміну" isDisabled={!steps.canUndo} onClick={steps.undo} />
        <IconButton icon={Redo2} label="Повернути зміну" isDisabled={!steps.canRedo} onClick={steps.redo} />
        <Button type="button" disabled={apply.isDisabled} onClick={apply.run} className="h-11 shrink-0">{apply.label}</Button>
      </header>
      {notice}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row landscape:flex-row">
        {stage}
        {tabs.length ? (
          <div className="flex min-h-0 shrink-0 flex-col border-white/10 max-md:portrait:max-h-[48dvh] max-md:portrait:border-t md:w-[24rem] md:border-l landscape:w-[min(24rem,48vw)] landscape:border-l">
            <TabBar tabs={tabs} openName={openName} onOpen={(tab) => (setOpenName(tab?.name ?? null), tab?.onOpen?.())} />
            {open ? (
              <section key={open.name} id="look-panel" aria-label={open.name} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 pb-4">
                <div className="flex min-h-11 items-center justify-between gap-2">
                  <h3 className="font-rpg-display text-lg text-slate-100">{open.name}</h3>
                  {open.reset ? <Button type="button" variant="ghost" onClick={open.reset} className="h-11 gap-2"><Undo2 className="h-4 w-4" aria-hidden />Як було</Button> : null}
                </div>
                {open.panel}
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

const isTyping = (target: EventTarget) => target instanceof HTMLInputElement && target.type !== "range" && target.type !== "color";

function stepByKey(event: KeyboardEvent, steps: Steps) {
  if (!(event.ctrlKey || event.metaKey) || isTyping(event.target)) return;
  const isUndo = event.code === "KeyZ" && !event.shiftKey;
  if (!isUndo && event.code !== "KeyZ" && event.code !== "KeyY") return;
  event.preventDefault();
  event.stopPropagation();
  if (isUndo) steps.undo();
  else steps.redo();
}

/// Знизу, бо вгорі повідомлення накрило б «Закрити» й «Застосувати».
export const showProblem = (text: string) => toast.error(text, { position: "bottom-center" });

export const Notice = ({ text, children }: { text: string; children: ReactNode }) => (
  <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 border-b border-amber-300/20 bg-amber-300/10 px-3 py-2 text-sm text-amber-100"><p className="min-w-0 flex-1 basis-60">{text}</p>{children}</div>
);

type TabBarProps = { tabs: readonly WorkshopTab[]; openName: string | null; onOpen: (tab: WorkshopTab | null) => void };

/// На телефоні повторний дотик згортає панель, і модель займає весь екран.
function TabBar({ tabs, openName, onOpen }: TabBarProps) {
  return (
    <nav aria-label="Що змінюємо" className="flex shrink-0 overflow-x-auto p-1 [scrollbar-width:none] md:grid md:grid-cols-4">
      {tabs.map((tab) => (
        <button key={tab.name} type="button" aria-expanded={tab.name === openName} aria-controls="look-panel" onClick={() => onOpen(tab.name === openName ? null : tab)} className={cn("flex h-14 min-w-fit flex-auto flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs text-slate-300 hover:bg-white/10", tab.name === openName && ACTIVE)}>
          <tab.icon className="h-5 w-5" aria-hidden />{tab.name}
        </button>
      ))}
    </nav>
  );
}
