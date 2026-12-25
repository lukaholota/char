"use client";

import { Check, Pipette } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { isLightColor } from "@/rules/map-colors";
import { ACTIVE } from "../editor/panels/fields";

export function FieldGroup({ title, note, children }: { title: string; note?: string | null; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <h4 id={id} className="text-sm text-slate-300">{title}</h4>
      {children}
      {note ? <p className="text-sm text-slate-400">{note}</p> : null}
    </section>
  );
}

type SliderProps = { label: string; value: number; text?: string; min?: number; max?: number; step?: number; ends?: readonly [string, string]; onChange: (value: number) => void; onSettle: () => void };

/// Змінює героя під час руху; onSettle завершує крок скасування.
export function LookSlider({ label, value, text = `${Math.round(value * 100)}%`, min = 0, max = 1, step = 0.01, ends, onChange, onSettle }: SliderProps) {
  const id = useId();
  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-sm text-slate-300">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="tabular-nums text-slate-100">{text}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} aria-valuetext={text} onChange={(event) => onChange(Number(event.target.value))} onPointerUp={onSettle} onKeyUp={onSettle} onBlur={onSettle} className="h-11 w-full cursor-pointer accent-arcane-300" />
      {ends ? <div aria-hidden className="-mt-2 flex justify-between text-xs text-slate-400"><span>{ends[0]}</span><span>{ends[1]}</span></div> : null}
    </div>
  );
}

type Option<Value> = { value: Value; label: string; isDisabled?: boolean };

export function OptionGrid<Value extends string | null>({ label, value, options, onChange }: { label: string; value: Value; options: readonly Option<Value>[]; onChange: (value: Value) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1.5">
      {options.map((option) => (
        <button key={option.value ?? "none"} type="button" role="radio" aria-checked={option.value === value} disabled={option.isDisabled} onClick={() => onChange(option.value)} className={cn("min-h-11 rounded-xl px-3 py-1.5 text-left text-sm text-slate-200 ring-1 ring-inset ring-white/10 hover:bg-white/10 disabled:opacity-40", option.value === value && ACTIVE)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}

type SwatchProps = { label: string; value: string | null; colors: readonly { color: string; name: string }[]; onChange: (color: string) => void; onSettle: () => void; onClear?: () => void };

export function Swatches({ label, value, colors, onChange, onSettle, onClear }: SwatchProps) {
  const isCustom = value !== null && !colors.some(({ color }) => color === value);
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {onClear ? <button type="button" aria-pressed={value === null} onClick={onClear} className={cn("h-11 rounded-xl px-3 text-sm text-slate-300 hover:bg-white/10", value === null && ACTIVE)}>Звичайний</button> : null}
      {colors.map(({ color, name }) => (
        <button key={color} type="button" aria-pressed={color === value} aria-label={name} title={name} onClick={() => (onChange(color), onSettle())} className={cn("grid h-11 w-11 place-items-center rounded-xl hover:bg-white/10", color === value && ACTIVE)}>
          <span aria-hidden className="grid h-7 w-7 place-items-center rounded-md ring-1 ring-inset ring-white/20" style={{ backgroundColor: color }}>
            {color === value ? <Check className={cn("h-4 w-4", isLightColor(color) ? "text-slate-950" : "text-white")} /> : null}
          </span>
        </button>
      ))}
      <label title="Свій колір" className={cn("relative grid h-11 w-11 cursor-pointer place-items-center rounded-xl text-slate-200 focus-within:ring-2 focus-within:ring-arcane-300 hover:bg-white/10", isCustom && ACTIVE)}>
        <span aria-hidden className="grid h-7 w-7 place-items-center rounded-md ring-1 ring-inset ring-white/20" style={isCustom ? { backgroundColor: value } : undefined}><Pipette className={cn("h-4 w-4", isCustom && isLightColor(value) && "text-slate-950")} /></span>
        <input type="color" aria-label={`${label}: свій колір`} value={value ?? colors[0].color} onChange={(event) => onChange(event.target.value)} onBlur={onSettle} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

export const nameShades = (colors: readonly string[], noun: string) => colors.map((color, index) => ({ color, name: `${noun} ${index + 1}` }));
