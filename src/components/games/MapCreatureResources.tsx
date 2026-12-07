"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useModeRouter } from "@/components/no-ai/NoAiModeProvider";
import { changeCreatureResourceAction } from "@/lib/actions/game-sessions";
import { CREATURE_RESOURCE_LIMITS, type CreatureResource, type CreatureResourceChange } from "@/rules/game-creature-resources";

export type CreatureResourcesControl = { sessionId: number; creatureId: number; resources: CreatureResource[] };

export function MapCreatureResources({ control }: { control: CreatureResourcesControl }) {
  const router = useModeRouter();
  const [isPending, startTransition] = useTransition();
  const [isAdding, setAdding] = useState(false);
  const send = (change: CreatureResourceChange) => startTransition(async () => {
    const result = await changeCreatureResourceAction(control.sessionId, control.creatureId, change).catch(() => null);
    if (!result?.ok) return void toast.error(result?.error ?? "Не вдалося зберегти ресурс");
    if (change.kind === "add") setAdding(false);
    router.refresh();
  });

  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get("name") ?? "").trim();
    const max = Number(fields.get("max"));
    if (!name || max < 1 || max > CREATURE_RESOURCE_LIMITS.max) return;
    send({ kind: "add", id: crypto.randomUUID(), name, max });
  };
  return (
    <section aria-label="Ресурси токена" className="space-y-2 rounded-xl border border-white/10 p-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="px-1 text-sm font-semibold">Ресурси токена</h3>
        {control.resources.length < CREATURE_RESOURCE_LIMITS.count ? <Button type="button" variant="ghost" className="min-h-11 px-2" onClick={() => setAdding(!isAdding)} aria-expanded={isAdding}>{isAdding ? "Скасувати" : "Додати"}</Button> : null}
      </div>
      {isAdding ? (
        <form onSubmit={add} className="grid grid-cols-[minmax(0,1fr)_5rem] gap-2">
          <Input required name="name" aria-label="Назва ресурсу" placeholder="Назва" maxLength={CREATURE_RESOURCE_LIMITS.name} className="min-h-11 min-w-0" />
          <Input required name="max" type="number" inputMode="numeric" aria-label="Максимум ресурсу" defaultValue={1} min={1} max={CREATURE_RESOURCE_LIMITS.max} className="min-h-11 min-w-0" />
          <Button type="submit" variant="outline" disabled={isPending} className="col-span-2 min-h-11">Зберегти ресурс</Button>
        </form>
      ) : null}
      {control.resources.map((entry) => (
        <div key={entry.id} className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 border-t border-white/10 px-1">
          <span className="min-w-0 break-words text-sm">{entry.name}</span>
          <div className="ml-auto flex items-center">
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Витратити: ${entry.name}`} disabled={isPending || !entry.remaining} onClick={() => send({ kind: "step", id: entry.id, step: -1 })}><Minus aria-hidden className="size-4" /></Button>
            <output aria-label={entry.name} className="text-sm tabular-nums">{entry.remaining}/{entry.max}</output>
            <Button type="button" variant="ghost" size="icon" className="size-11" aria-label={`Повернути: ${entry.name}`} disabled={isPending || entry.remaining === entry.max} onClick={() => send({ kind: "step", id: entry.id, step: 1 })}><Plus aria-hidden className="size-4" /></Button>
            <Button type="button" variant="ghost" size="icon" className="size-11 text-rose-300" aria-label={`Видалити ресурс: ${entry.name}`} disabled={isPending} onClick={() => send({ kind: "remove", id: entry.id })}><Trash2 aria-hidden className="size-4" /></Button>
          </div>
        </div>
      ))}
    </section>
  );
}
