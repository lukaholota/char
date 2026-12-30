"use client";

import { ChevronDown, type LucideIcon } from "lucide-react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { WORLD_MATERIALS, type WorldMaterial } from "@/rules/world3d/nodes";
import { MM_PER_FOOT } from "@/rules/world3d/units";
import { MATERIAL_NAMES } from "../editor-names";
import { buildSwatch, toCssColor } from "../surface-look";

export const ACTIVE = "bg-arcane-300/20 text-arcane-100 ring-1 ring-inset ring-arcane-300/60";
const INPUT = "h-11 w-full min-w-0 rounded-xl border border-white/10 bg-slate-950/60 px-3 text-base text-slate-100 outline-none focus-visible:border-arcane-300/60 focus-visible:ring-1 focus-visible:ring-arcane-300/60 disabled:opacity-50 [@container(min-width:40rem)]:text-sm";

/// «12,5», «12.5» чи «−3» — інакше null.
export function parseNumber(text: string): number | null {
  const cleaned = text.trim().replace(",", ".").replace("−", "-");
  return /^-?\d+(\.\d*)?$/.test(cleaned) ? Number(cleaned) : null;
}

/// null — у вибраних речей числа різні: поле порожнє, а введене стає спільним.
type NumberProps = { label: string; value: number | null; onCommit: (value: number) => void; unit?: string; min?: number; max?: number; step?: number; isDisabled?: boolean; isCompact?: boolean };

/// Число застосовується, коли поле лишають: посеред набору «12» світ не має стати на 1 фут. Enter теж лишає поле, тож наступне Ctrl+Z скасовує крок у світі.
export function NumberField({ label, value, onCommit, unit, min = -Infinity, max = Infinity, step = 1, isDisabled, isCompact }: NumberProps) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? (value === null ? "" : (value || 0).toLocaleString("uk-UA", { maximumFractionDigits: 2, useGrouping: false }));
  const commit = (next: number | null) => {
    setDraft(null);
    if (next === null) return;
    const fitted = Math.min(max, Math.max(min, next));
    if (value === null || Math.abs(fitted - value) > 1e-6) onCommit(fitted);
  };
  const press = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") event.currentTarget.blur();
    else if (event.key === "Escape") setDraft(null);
    else if (event.key === "ArrowUp" || event.key === "ArrowDown") commit((parseNumber(shown) ?? value ?? 0) + (event.key === "ArrowUp" ? step : -step));
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div className={cn("min-w-0", isCompact ? "" : "grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-2")}>
      <label htmlFor={id} className={cn("block truncate text-slate-300", isCompact ? "pb-1 text-xs" : "text-sm")}>{label}</label>
      <span className="relative block">
        <input id={id} type="text" inputMode="decimal" autoComplete="off" disabled={isDisabled} placeholder={value === null ? "Різні" : undefined} value={shown} onFocus={(event) => event.target.select()} onChange={(event) => setDraft(event.target.value)} onBlur={() => draft !== null && commit(parseNumber(draft))} onKeyDown={press} className={cn(INPUT, "tabular-nums", unit && "pr-8", isCompact && "pl-2 pr-6")} />
        {unit ? <span aria-hidden className="pointer-events-none absolute inset-y-0 right-1.5 grid place-items-center text-xs text-slate-400">{unit}</span> : null}
      </span>
    </div>
  );
}

type FeetProps = Omit<NumberProps, "unit" | "step">;
/// Світ рахує в міліметрах, майстер — у футах.
export const FeetField = ({ value, onCommit, min, max, ...rest }: FeetProps) => (
  <NumberField {...rest} unit="фт" step={0.5} value={value === null ? null : Math.round((value / MM_PER_FOOT) * 100) / 100} min={min === undefined ? undefined : min / MM_PER_FOOT} max={max === undefined ? undefined : max / MM_PER_FOOT} onCommit={(feet) => onCommit(Math.round(feet * MM_PER_FOOT))} />
);

export function TextField({ label, value, onCommit, placeholder, isLabelHidden }: { label: string; value: string; onCommit: (value: string) => void; placeholder?: string; isLabelHidden?: boolean }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== value) onCommit(draft.trim());
    setDraft(null);
  };
  return (
    <div>
      <label htmlFor={id} className={isLabelHidden ? "sr-only" : "block pb-1 text-sm text-slate-300"}>{label}</label>
      <input
        id={id} type="text" maxLength={80} autoComplete="off" placeholder={placeholder} value={draft ?? value} onChange={(event) => setDraft(event.target.value)} onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Escape") setDraft(null);
          else if (event.key !== "Enter") return;
          event.preventDefault();
          event.stopPropagation();
          if (event.key === "Enter") event.currentTarget.blur();
        }}
        className={INPUT}
      />
    </div>
  );
}

export function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <input type="search" aria-label={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)} className={INPUT} />;
}

export function PickField<Value extends string>({ label, value, options, onChange, isCompact }: { label: string; value: Value; options: readonly { value: Value; label: string }[]; onChange: (value: Value) => void; isCompact?: boolean }) {
  const id = useId();
  return (
    <div className={cn("min-w-0", !isCompact && "grid grid-cols-[minmax(4rem,auto)_minmax(0,1fr)] items-center gap-2")}>
      <label htmlFor={id} className={cn("block truncate text-slate-300", isCompact ? "pb-1 text-xs" : "text-sm")}>{label}</label>
      <span className="relative block">
        <select id={id} value={value} onChange={(event) => onChange(event.target.value as Value)} className={cn(INPUT, "appearance-none truncate pr-8")}>
          {options.map((option) => <option key={option.value} value={option.value} className="bg-slate-900">{option.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-3.5 h-4 w-4 text-slate-400" aria-hidden />
      </span>
    </div>
  );
}

export const listOptions = <Value extends string>(names: Record<Value, string>, values = Object.keys(names) as Value[]) => values.map((value) => ({ value, label: names[value] }));

/// Матеріал вибирають оком: квадратики з тими самими фото, що лягають на стіни.
export function MaterialField<Material extends WorldMaterial>({ label, value, onChange, materials = WORLD_MATERIALS as unknown as readonly Material[] }: { label: string; value: Material | null; onChange: (material: Material) => void; materials?: readonly Material[] }) {
  const [isOpen, setIsOpen] = useState(false);
  const listId = useId();
  return (
    <div>
      <button type="button" aria-expanded={isOpen} aria-controls={listId} onClick={() => setIsOpen(!isOpen)} className="flex min-h-11 w-full items-center gap-2 rounded-xl text-left text-sm text-slate-300 hover:text-slate-100">
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="max-w-32 truncate text-slate-100">{value ? MATERIAL_NAMES[value] : "Різні"}</span>
        {value ? <span aria-hidden className="h-7 w-7 shrink-0 rounded-lg ring-1 ring-inset ring-white/15" style={buildSwatch(value)} /> : null}
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-400", isOpen && "rotate-180")} aria-hidden />
      </button>
      {isOpen ? <SwatchGrid id={listId} label={label} value={value} materials={materials} onChange={onChange} /> : null}
    </div>
  );
}

export function SwatchGrid<Material extends WorldMaterial>({ id, label, value, materials, onChange }: { id?: string; label: string; value: Material | null; materials: readonly Material[]; onChange: (material: Material) => void }) {
  return (
    <div id={id} role="radiogroup" aria-label={label} className="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-1.5 pt-1">
      {materials.map((material) => (
        <button key={material} type="button" role="radio" aria-checked={material === value} onClick={() => onChange(material)} className={cn("flex min-w-0 flex-col items-center gap-1 rounded-xl p-1 text-xs text-slate-300 hover:bg-white/10", material === value && ACTIVE)}>
          <span aria-hidden className="h-9 w-full rounded-lg ring-1 ring-inset ring-white/10" style={buildSwatch(material)} />
          <span className="w-full truncate text-center">{MATERIAL_NAMES[material]}</span>
        </button>
      ))}
    </div>
  );
}

export function ColorField({ label, value, colors, onChange, emptyLabel }: { label: string; value: number | null; colors: readonly { name: string; color: number }[]; onChange: (color: number | null) => void; emptyLabel?: string }) {
  return (
    <div>
      <p className="pb-1 text-sm text-slate-300">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
        {emptyLabel ? <button type="button" role="radio" aria-checked={value === null} onClick={() => onChange(null)} className={cn("h-11 rounded-xl px-3 text-sm text-slate-300 hover:bg-white/10", value === null && ACTIVE)}>{emptyLabel}</button> : null}
        {colors.map(({ name, color }) => (
          <button key={color} type="button" role="radio" aria-checked={color === value} aria-label={name} title={name} onClick={() => onChange(color)} className={cn("grid h-11 w-11 place-items-center rounded-xl hover:bg-white/10", color === value && ACTIVE)}>
            <span aria-hidden className="h-6 w-6 rounded-md ring-1 ring-inset ring-white/20" style={{ backgroundColor: toCssColor(color) }} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function RangeField({ label, value, format, min, max, step, marks, onChange }: { label: string; value: number; format: (value: number) => string; min: number; max: number; step: number; marks?: readonly number[]; onChange: (value: number) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<number | null>(null);
  const settle = () => {
    if (draft !== null && draft !== value) onChange(draft);
    setDraft(null);
  };
  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-sm text-slate-300"><label htmlFor={id}>{label}</label><output htmlFor={id} className="tabular-nums text-slate-100">{format(draft ?? value)}</output></div>
      <input id={id} type="range" min={min} max={max} step={step} value={draft ?? value} onChange={(event) => setDraft(Number(event.target.value))} onPointerUp={settle} onKeyUp={settle} onBlur={settle} className="h-11 w-full cursor-pointer accent-arcane-300" />
      {marks ? <ScaleMarks marks={marks} min={min} max={max} format={format} /> : null}
    </div>
  );
}

/// Бігунець не доходить до країв доріжки на половину своєї ширини (8 пікселів), тож і підписи теж.
function ScaleMarks({ marks, min, max, format }: { marks: readonly number[]; min: number; max: number; format: (value: number) => string }) {
  return (
    <div aria-hidden className="relative -mt-2 h-4 text-[0.6875rem] tabular-nums leading-4 text-slate-400">
      {marks.map((mark) => <span key={mark} className="absolute -translate-x-1/2" style={{ left: `calc(${((mark - min) / (max - min)) * 100}% + ${8 - ((mark - min) / (max - min)) * 16}px)` }}>{format(mark)}</span>)}
    </div>
  );
}

/// Натискається весь рядок, а не лише бігунець: пальцем у 20 пікселів не влучити.
export function SwitchField({ label, isChecked, onChange }: { label: string; isChecked: boolean; onChange: (isChecked: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={isChecked} onClick={() => onChange(!isChecked)} className="flex min-h-11 w-full items-center justify-between gap-3 text-left text-sm text-slate-300 hover:text-slate-100">
      {label}
      <span aria-hidden className={cn("flex h-5 w-9 shrink-0 items-center rounded-full p-0.5", isChecked ? "justify-end bg-arcane-300" : "bg-white/20")}><span className="h-4 w-4 rounded-full bg-slate-950" /></span>
    </button>
  );
}

export const CAPTIONED = "flex w-auto min-w-11 flex-col items-center justify-center gap-0.5 px-1 text-[0.625rem] leading-3";

export function IconButton({ icon: Icon, label, onClick, isOn, isDisabled, className, title = label, hasCaption }: { icon: LucideIcon; label: string; onClick: () => void; isOn?: boolean; isDisabled?: boolean; className?: string; title?: string; hasCaption?: boolean }) {
  return (
    <button type="button" aria-label={label} title={title} aria-pressed={isOn} disabled={isDisabled} onClick={onClick} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40", hasCaption && CAPTIONED, isOn && ACTIVE, className)}>
      <Icon className="h-5 w-5" aria-hidden />
      {hasCaption ? <span className="whitespace-nowrap">{label}</span> : null}
    </button>
  );
}

export function PanelButton({ icon: Icon, children, onClick, isDisabled, isOn, tone }: { icon?: LucideIcon; children: ReactNode; onClick: () => void; isDisabled?: boolean; isOn?: boolean; tone?: "main" | "danger" }) {
  return (
    <button type="button" disabled={isDisabled} aria-pressed={isOn} onClick={onClick} className={cn("flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-xl px-3 text-sm ring-1 ring-inset ring-white/10 hover:bg-white/10 disabled:opacity-40", tone === "main" || isOn ? ACTIVE : tone === "danger" ? "text-rose-200" : "text-slate-200")}>
      {Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden /> : null}
      <span className="min-w-0 py-1.5 [overflow-wrap:anywhere]">{children}</span>
    </button>
  );
}

export function PanelPart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2 border-t border-white/10 pt-3">
      <h4 className="font-rpg-display text-sm text-slate-200">{title}</h4>
      {children}
    </section>
  );
}

const openFolds = new Set<string>();

/// Те, що міняють зрідка. Розгорнуте лишається розгорнутим і в наступної речі.
export function FoldPart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details open={openFolds.has(title)} onToggle={({ currentTarget }) => (currentTarget.open ? openFolds.add(title) : openFolds.delete(title))} className="group/fold border-t border-white/10">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl text-sm text-slate-300 hover:text-slate-100 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 group-open/fold:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-2 pb-1">{children}</div>
    </details>
  );
}
