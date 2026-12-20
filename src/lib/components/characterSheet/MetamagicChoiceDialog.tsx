"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import clsx from "clsx";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormattedDescription } from "@/components/ui/FormattedDescription";
import { loadMetamagicChoice, saveMetamagicChoice } from "@/lib/actions/metamagic-choice";
import type { MetamagicChoiceOffer } from "@/server/db/metamagic-choice";

type Props = {
  persId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
};

export function MetamagicChoiceDialog({ persId, open, onOpenChange, onSaved }: Props) {
  const router = useRouter();
  const [offer, setOffer] = useState<MetamagicChoiceOffer | null>(null);
  const [chosenIds, setChosenIds] = useState<number[]>([]);
  const [isSaving, startSaving] = useTransition();

  useEffect(() => {
    if (!open) return;
    setOffer(null);
    loadMetamagicChoice(persId).then((result) => {
      if (!result.ok) {
        toast.error(result.error);
        onOpenChange(false);
        return;
      }
      setOffer(result.offer);
      setChosenIds(result.offer.chosenIds);
    });
  }, [open, persId, onOpenChange]);

  const toggle = (id: number) => setChosenIds((ids) => (ids.includes(id) ? ids.filter((chosen) => chosen !== id) : [...ids, id]));
  const isUnchanged = offer !== null && chosenIds.length === offer.chosenIds.length && chosenIds.every((id) => offer.chosenIds.includes(id));

  const save = () => {
    if (!offer) return;
    startSaving(async () => {
      const result = await saveMetamagicChoice(persId, chosenIds);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.changed ? "Метамагію оновлено" : "Метамагія без змін");
      onOpenChange(false);
      if (result.changed) {
        onSaved();
        router.refresh();
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] w-[calc(100vw-1.5rem)] max-w-lg overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="pr-6 text-lg font-bold">Метамагія</DialogTitle>
        </DialogHeader>
        {offer ? (
          <>
            <p className="text-sm text-slate-300" aria-live="polite">
              Обрано {chosenIds.length} з {offer.bookCount} за книгою.
              {chosenIds.length > offer.bookCount ? <span className="text-amber-200"> Більше — лише з дозволу майстра.</span> : null}
            </p>
            <div className="space-y-2" role="group" aria-label="Варіанти метамагії">
              {offer.options.map((option) => {
                const isChosen = chosenIds.includes(option.choiceOptionId);
                return (
                  <button
                    key={option.choiceOptionId}
                    type="button"
                    role="checkbox"
                    aria-checked={isChosen}
                    onClick={() => toggle(option.choiceOptionId)}
                    className={clsx(
                      "w-full rounded-xl border p-3 text-left transition",
                      isChosen ? "border-emerald-400/70 bg-emerald-900/30" : "border-slate-700/70 bg-slate-900/40 hover:bg-slate-800/60",
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <span className={clsx("flex h-5 w-5 shrink-0 items-center justify-center rounded border", isChosen ? "border-emerald-300 bg-emerald-500/30" : "border-slate-500")}>
                        {isChosen ? <Check className="h-3.5 w-3.5 text-emerald-100" /> : null}
                      </span>
                      <span className="font-semibold text-slate-100">{option.optionName}</span>
                    </div>
                    <FormattedDescription content={option.description} className="mt-1 text-xs text-slate-300/90" />
                  </button>
                );
              })}
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="secondary" className="h-11 sm:h-9" onClick={() => onOpenChange(false)} disabled={isSaving}>
                Скасувати
              </Button>
              <Button type="button" className="h-11 sm:h-9" onClick={save} disabled={isSaving || isUnchanged}>
                {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Зберегти"}
              </Button>
            </div>
          </>
        ) : (
          <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
        )}
      </DialogContent>
    </Dialog>
  );
}
