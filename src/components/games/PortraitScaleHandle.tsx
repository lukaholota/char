"use client";

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { MoveDiagonal2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { PORTRAIT_SCALE_RANGE, useGameSessionStore } from "@/lib/stores/gameSessionStore";

const PX_PER_STEP = 12;

export function clampPortraitScale(scale: number) {
  const { min, max, step } = PORTRAIT_SCALE_RANGE;
  return Math.min(max, Math.max(min, Math.round(scale / step) * step));
}

/// Видно при наведенні на ряд портретів (клас group/portraits у батька): тягни вправо-вниз — більші, вліво-вгору — менші.
export function PortraitScaleHandle({ className }: { className?: string }) {
  const scale = useGameSessionStore((state) => state.portraitScale);
  const drag = useRef<{ x: number; y: number; scale: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const setScale = (next: number) => useGameSessionStore.getState().setViewPreferences({ portraitScale: clampPortraitScale(next) });
  const start = (event: PointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, scale };
    setIsDragging(true);
  };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return;
    const pulled = (event.clientX - drag.current.x + event.clientY - drag.current.y) / 2;
    setScale(drag.current.scale + (pulled / PX_PER_STEP) * PORTRAIT_SCALE_RANGE.step);
  };
  const end = () => {
    drag.current = null;
    setIsDragging(false);
  };
  const step = (event: KeyboardEvent<HTMLButtonElement>) => {
    const direction = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
    if (!direction) return;
    event.preventDefault();
    setScale(scale + direction * PORTRAIT_SCALE_RANGE.step);
  };
  return (
    <button
      type="button"
      role="slider"
      aria-label="Розмір портретів"
      aria-valuemin={PORTRAIT_SCALE_RANGE.min}
      aria-valuemax={PORTRAIT_SCALE_RANGE.max}
      aria-valuenow={scale}
      aria-valuetext={`${scale}%`}
      title={`Розмір портретів: ${scale}%. Тягніть, щоб змінити`}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={step}
      className={cn(
        "grid h-11 w-11 shrink-0 cursor-nwse-resize touch-none place-items-center rounded-md text-slate-300 opacity-0 hover:text-slate-50 focus-visible:opacity-100 group-hover/portraits:opacity-100 [@media(hover:none)]:hidden",
        isDragging && "opacity-100",
        className,
      )}
    >
      <MoveDiagonal2 className="h-4 w-4" aria-hidden />
    </button>
  );
}
