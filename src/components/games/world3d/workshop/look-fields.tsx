"use client";

import { Check, ChevronDown, Palette, type LucideIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { isLightColor } from "@/rules/map-colors";
import { FABRICS } from "@/rules/world3d/workshop/look-categories";
import { Segmented } from "../../MapToolbar";
import { ACTIVE } from "../editor/panels/fields";

export function FieldGroup({ title, icon: Icon, note, children }: { title: string; icon?: LucideIcon; note?: string | null; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-1.5">
      <h4 id={id} className="flex items-center gap-2 text-sm text-slate-300">{Icon ? <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden /> : null}{title}</h4>
      {children}
      {note ? <p className="text-sm text-slate-400">{note}</p> : null}
    </section>
  );
}

/// Рідше потрібне згорнуте в рядок, де видно назву й те, що зараз вибрано.
export function FoldGroup({ title, icon: Icon, value, children }: { title: string; icon?: LucideIcon; value?: string | null; children: ReactNode }) {
  return (
    <details className="group border-t border-white/10">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 text-sm text-slate-200 hover:text-white [&::-webkit-details-marker]:hidden">
        {Icon ? <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden /> : null}
        <span className="shrink-0">{title}</span>
        <span className="min-w-0 flex-1 truncate text-right text-slate-400">{value}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-2 pb-3 pt-1">{children}</div>
    </details>
  );
}

type Section<Value> = { value: Value; label: string; icon: LucideIcon; content: ReactNode };

/// Довга вкладка ділиться на частини: перемикач лишається під рукою, і жодна не ховається під згином.
export function Sections<Value extends string>({ label, sections }: { label: string; sections: readonly Section<Value>[] }) {
  const [picked, setPicked] = useState<Value>(sections[0].value);
  const open = sections.find(({ value }) => value === picked) ?? sections[0];
  /// Вміст завжди другий: поява перемикача не перезбирає його.
  return (
    <>
      {sections.length > 1 ? <div className="sticky top-0 z-10 bg-slate-950"><Segmented label={label} value={open.value} options={sections} onChange={setPicked} /></div> : null}
      {open.content}
    </>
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

type Option<Value> = { value: Value; label: string; icon?: LucideIcon; color?: string; isDisabled?: boolean };

export function OptionGrid<Value extends string | null>({ label, value, options, onChange }: { label: string; value: Value; options: readonly Option<Value>[]; onChange: (value: Value) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1.5">
      {options.map(({ value: each, label: name, icon: Icon, color, isDisabled }) => (
        <button key={each ?? "none"} type="button" role="radio" aria-checked={each === value} disabled={isDisabled} onClick={() => onChange(each)} className={cn("flex min-h-11 items-center gap-2 rounded-xl px-3 py-1.5 text-left text-sm text-slate-200 ring-1 ring-inset ring-white/10 hover:bg-white/10 disabled:opacity-40", each === value && ACTIVE)}>
          {Icon ? <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden /> : null}
          {color ? <span aria-hidden className="h-5 w-5 shrink-0 rounded-md ring-1 ring-inset ring-white/25" style={{ backgroundColor: color }} /> : null}
          <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
        </button>
      ))}
    </div>
  );
}

type SwatchProps = { label: string; value: string | null; colors: readonly { color: string; name: string }[]; onChange: (color: string) => void; onSettle: () => void; onClear?: () => void };

export function Swatches({ label, value, colors, onChange, onSettle, onClear }: SwatchProps) {
  const extras = FABRICS.filter((fabric) => !colors.some(({ color }) => color === fabric.color));
  const isCustom = value !== null && ![...colors, ...extras].some(({ color }) => color === value);
  const renderSwatch = ({ color, name }: SwatchProps["colors"][number]) => (
    <button key={color} type="button" aria-pressed={color === value} aria-label={name} title={name} onClick={() => (onChange(color), onSettle())} className={cn("grid h-11 w-11 place-items-center rounded-xl hover:bg-white/10", color === value && ACTIVE)}>
      <span aria-hidden className="grid h-7 w-7 place-items-center rounded-md ring-1 ring-inset ring-white/20" style={{ backgroundColor: color }}>
        {color === value ? <Check className={cn("h-4 w-4", isLightColor(color) ? "text-slate-950" : "text-white")} /> : null}
      </span>
    </button>
  );
  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <div className="flex flex-wrap gap-1">
        {onClear ? <button type="button" aria-pressed={value === null} onClick={onClear} className={cn("h-11 rounded-xl px-3 text-sm text-slate-300 hover:bg-white/10", value === null && ACTIVE)}>Звичайний</button> : null}
        {colors.map(renderSwatch)}
      </div>
      {extras.length ? <div role="group" aria-label={`${label}: інші кольори`} className="flex flex-wrap gap-1 border-t border-white/10 pt-1.5">{extras.map(renderSwatch)}</div> : null}
      <label className={cn("relative flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 text-sm text-slate-200 ring-1 ring-inset ring-white/15 focus-within:ring-2 focus-within:ring-arcane-300 hover:bg-white/10", isCustom && ACTIVE)}>
        <Palette className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        <span className="min-w-0 flex-1">Свій колір: відкрити палітру</span>
        {isCustom ? <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-md ring-1 ring-inset ring-white/20" style={{ backgroundColor: value }}><Check className={cn("h-4 w-4", isLightColor(value) ? "text-slate-950" : "text-white")} /></span> : null}
        <input type="color" aria-label={`${label}: свій колір`} value={value ?? colors[0].color} onChange={(event) => onChange(event.target.value)} onBlur={onSettle} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

export const nameShades = (colors: readonly string[], noun: string) => colors.map((color, index) => ({ color, name: `${noun} ${index + 1}` }));
