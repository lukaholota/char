import { Stamp } from "lucide-react";
import type { ReactNode } from "react";

export function PresetRow({ name, note, isDisabled, onTake, children }: { name: string; note: string; isDisabled?: boolean; onTake: () => void; children?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center">
      <button type="button" disabled={isDisabled} onClick={onTake} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 text-left text-sm text-slate-200 enabled:hover:bg-white/10 disabled:opacity-50">
        <Stamp className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        <span className="min-w-0 flex-1 truncate">{name}</span>
        <span className="shrink-0 text-xs text-slate-400">{note}</span>
      </button>
      {children}
    </li>
  );
}
