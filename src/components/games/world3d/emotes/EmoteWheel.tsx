"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { EMOTES, type EmoteId } from "@/rules/world3d/emotes";
import { cn } from "@/lib/utils";
import { useFocusReturn } from "../keep-focus";
import { useRovingFocus } from "../roving-focus";
import { EmoteFigure } from "./EmoteFigure";

type Props = { onPick(id: EmoteId): void; onClose(): void };

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-arcane-300";
/// Відстань від середини кола до середини кнопки, частка його ширини.
const REACH = 0.345;
const findPlace = (index: number) => {
  const angle = (index / EMOTES.length) * Math.PI * 2;
  return { left: `${50 + Math.sin(angle) * REACH * 100}%`, top: `${50 - Math.cos(angle) * REACH * 100}%` };
};

/// Коло емоцій поверх світу. Вибір закриває його сам: onPick, потім onClose.
export function EmoteWheel({ onPick, onClose }: Props) {
  const ring = useRovingFocus();
  useFocusReturn(true, () => document.body);
  useEffect(() => {
    ring.focusStop();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", closeOnEscape, true);
    return () => window.removeEventListener("keydown", closeOnEscape, true);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- фокус забираємо раз, у мить відкриття
  }, []);
  const pick = (id: EmoteId) => {
    onPick(id);
    onClose();
  };
  return (
    <div data-hud className="absolute inset-0 z-30 grid place-items-center overflow-hidden bg-slate-950/40" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div {...ring.props} role="dialog" aria-label="Емоції" className="relative aspect-square w-[min(20rem,calc(100%-1rem))] rounded-full bg-slate-950/90 shadow-xl shadow-black/50 ring-1 ring-white/10">
        {EMOTES.map(({ id, name }, index) => (
          <button key={id} type="button" style={findPlace(index)} onClick={() => pick(id)}
            className={cn("absolute flex h-[5.75rem] w-[5.75rem] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center rounded-full text-slate-200 hover:bg-white/10 hover:text-white", FOCUS)}>
            <EmoteFigure id={id} />
            <span className="text-sm">{name}</span>
          </button>
        ))}
        <button type="button" aria-label="Закрити" onClick={onClose} className={cn("absolute left-1/2 top-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-slate-400 ring-1 ring-inset ring-white/10 hover:bg-white/10 hover:text-white", FOCUS)}>
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
