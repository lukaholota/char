import { Stamp } from "lucide-react";
import type { ReactNode } from "react";

type RowProps = { name: string; note: string; picture?: string | null; isDisabled?: boolean; onTake: () => void; children?: ReactNode };

export function PresetRow({ name, note, picture, isDisabled, onTake, children }: RowProps) {
  return (
    <li className="flex flex-wrap items-center">
      <button type="button" disabled={isDisabled} onClick={onTake} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1 text-left text-sm text-slate-200 enabled:hover:bg-white/10 disabled:opacity-50">
        <span className="grid h-14 w-[5.25rem] shrink-0 place-items-center overflow-hidden rounded-lg bg-white/5">
          {/* eslint-disable-next-line @next/next/no-img-element -- мініатюра вже стиснута або намальована тут */}
          {picture ? <img src={picture} alt="" loading="lazy" decoding="async" width={84} height={56} draggable={false} className="h-full w-full object-cover" /> : <Stamp className="h-4 w-4 text-slate-500" aria-hidden />}
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="line-clamp-2 break-words">{name}</span>
          <span className="line-clamp-3 text-xs text-slate-400">{note}</span>
        </span>
      </button>
      {children}
    </li>
  );
}
