"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { AMMO_LABELS, type AmmoKind } from "@/rules/ammunition";
import type { PersAmmo } from "./usePersAmmo";

type Props = { kind: AmmoKind | null; ammo: PersAmmo; isReadOnly?: boolean };

export function WeaponAmmoCounter({ kind, ...props }: Props) {
  return kind ? <AmmoCounter kind={kind} {...props} /> : null;
}

function AmmoCounter({ kind, ammo, isReadOnly }: Props & { kind: AmmoKind }) {
  const [draft, setDraft] = useState<string | null>(null);
  const count = ammo.counts[kind] ?? null;
  const label = AMMO_LABELS[kind];

  const startEditing = () => !isReadOnly && setDraft(count === null ? "" : String(count));
  const saveDraft = () => {
    if (draft !== null && draft.trim() !== "") ammo.change(kind, "set", Number(draft));
    setDraft(null);
  };

  if (draft !== null) {
    return (
      <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
        <span>{label}</span>
        <Input
          autoFocus
          aria-label={`Кількість: ${label}`}
          inputMode="numeric"
          value={draft}
          onChange={(event) => /^\d{0,4}$/.test(event.target.value) && setDraft(event.target.value)}
          onBlur={saveDraft}
          onKeyDown={(event) => event.key === "Enter" && saveDraft()}
          className="h-10 w-20 border-white/10 bg-white/5 text-center text-sm md:h-8"
        />
      </div>
    );
  }

  if (count === null) {
    if (isReadOnly) return null;
    return (
      <Button variant="ghost" size="sm" className="mt-1 h-10 px-0 text-xs text-slate-400 hover:bg-transparent hover:text-indigo-300 md:h-8" onClick={startEditing}>
        {label}: вказати кількість
      </Button>
    );
  }

  const isEmpty = count === 0;
  return (
    <div className="mt-1 flex items-center gap-0.5 text-xs">
      <span className={isEmpty ? "mr-1 text-rose-300" : "mr-1 text-slate-400"}>{isEmpty ? `${label} скінчилися` : label}</span>
      {!isReadOnly && (
        <Button variant="ghost" size="icon" className="h-10 w-10 md:h-7 md:w-7" aria-label={`Мінус один: ${label}`} disabled={isEmpty} onClick={() => ammo.change(kind, "step", -1)}>
          <Minus className="h-3.5 w-3.5" />
        </Button>
      )}
      <button
        type="button"
        disabled={isReadOnly}
        onClick={startEditing}
        aria-label={`${label}: ${count}${isReadOnly ? "" : ", змінити кількість"}`}
        className={`min-w-[2.5rem] rounded px-1 py-1 text-sm font-bold tabular-nums hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-arcane-300 disabled:hover:bg-transparent ${isEmpty ? "text-rose-300" : "text-slate-100"}`}
      >
        {count}
      </button>
      {!isReadOnly && (
        <Button variant="ghost" size="icon" className="h-10 w-10 md:h-7 md:w-7" aria-label={`Плюс один: ${label}`} onClick={() => ammo.change(kind, "step", 1)}>
          <Plus className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
}

export function AmmoAutoSpendToggle({ ammo }: { ammo: PersAmmo }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm text-slate-300">
      <span>
        Автоматично віднімати боєприпаси
        <span className="block text-xs text-slate-500">Кожен кидок атаки з листа знімає один</span>
      </span>
      <Switch checked={ammo.isAutoSpent} onCheckedChange={ammo.setAutoSpent} />
    </label>
  );
}
