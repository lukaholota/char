"use client";

import { useState, type FormEvent } from "react";
import { CreatureStatblockFields } from "@/components/homebrew/CreatureStatblockFields";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { editCreatureStatblockAction } from "@/lib/actions/game-sessions";
import type { CreatureData } from "@/lib/bestiaryData";
import { findChangedValues, readCreatureEditValues } from "@/lib/logic/creature-edit";
import type { MapCreatureView } from "@/rules/game-map-creatures";
import { useBusyAction } from "./use-busy-action";

type Props = { sessionId: number; creature: MapCreatureView; statblock: CreatureData; onClose: () => void };

export function CreatureStatblockEditor({ sessionId, creature, statblock, onClose }: Props) {
  const router = useModeRouter();
  const [initial] = useState(() => readCreatureEditValues(statblock));
  const [values, setValues] = useState(initial);
  const { isBusy, run } = useBusyAction(() => {
    router.refresh();
    onClose();
  });
  const changes = findChangedValues(initial, values);
  const isChanged = Object.keys(changes).length > 0;
  const save = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    run(() => editCreatureStatblockAction(sessionId, creature.id, changes));
  };
  return (
    <Dialog open onOpenChange={(isOpen) => (isOpen ? undefined : onClose())}>
      <DialogContent onInteractOutside={(event) => isChanged && event.preventDefault()} onEscapeKeyDown={(event) => isChanged && event.preventDefault()} className="max-h-[90dvh] overflow-y-auto bg-slate-950 sm:max-w-2xl">
        <div className="space-y-1 pr-10">
          <DialogTitle className="normal-case tracking-normal">Статблок: {creature.label}</DialogTitle>
          <DialogDescription className="text-sm text-slate-400">Зміняться ця істота та її однойменні копії на цій сцені. Бестіарій лишиться як був.</DialogDescription>
        </div>
        <form onSubmit={save} className="space-y-5">
          <CreatureStatblockFields values={values} errors={{}} set={(key) => (value) => setValues((current) => ({ ...current, [key]: value }))} />
          <Button type="submit" disabled={isBusy || !isChanged} className="h-12 w-full text-base">{isBusy ? "Зберігаю…" : "Зберегти"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
