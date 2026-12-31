"use client";

import { useRef } from "react";

type SizeSliderProps = { label?: string; size: number; min: number; max: number; step?: number; onPreview: (size: number) => void; onCommit?: (size: number) => void };

export function DrawingSizeSlider({ label = "Розмір", size, min, max, step = 1, onPreview, onCommit }: SizeSliderProps) {
  const pending = useRef<number | null>(null);
  const commit = () => {
    if (pending.current !== null) onCommit?.(pending.current);
    pending.current = null;
  };
  return (
    <label className="flex items-center gap-3 text-sm text-slate-300">
      <span className="shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={size}
        onChange={(event) => {
          pending.current = Number(event.target.value);
          onPreview(pending.current);
        }}
        onPointerUp={commit}
        onPointerCancel={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="h-11 min-w-0 flex-1 accent-arcane-300"
      />
      <output aria-hidden className="min-w-10 text-right text-base tabular-nums text-slate-100">{size}</output>
    </label>
  );
}
