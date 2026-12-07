"use client";

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RichTextEditor } from "@/components/ui/rich-text/RichTextEditor";
import { cn } from "@/lib/utils";

const CONTROL = "w-full rounded-lg border border-white/10 bg-slate-950/50 px-3 py-2 text-base text-slate-100 outline-none focus:ring-1 focus:ring-amber-400/40 sm:text-sm";

type FieldShell = { name: string; label: string; error?: string; hint?: string; className?: string };

export function FormField({ name, label, error, hint, className, children }: FieldShell & { children: ReactNode }) {
  return (
    <div className={cn("space-y-1", className)}>
      <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400" htmlFor={`homebrew-${name}`}>
        {label}
      </label>
      {children}
      {error ? (
        <p id={describedBy(name)} className="text-xs text-rose-300">{error}</p>
      ) : hint ? (
        <p id={describedBy(name)} className="text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function describedBy(name: string): string {
  return `homebrew-${name}-note`;
}

export function TextField(props: FieldShell & { value: string; onChange: (value: string) => void; maxLength: number; placeholder?: string; list?: string; inputMode?: "numeric"; rows?: number }) {
  return (
    <FormField {...props}>
      {props.rows ? (
        <textarea id={`homebrew-${props.name}`} rows={props.rows} aria-describedby={describedBy(props.name)} aria-invalid={Boolean(props.error)} value={props.value} maxLength={props.maxLength} placeholder={props.placeholder} onChange={(event) => props.onChange(event.target.value)} className={cn(CONTROL, "resize-y", props.error && "border-rose-400/60")} />
      ) : <input id={`homebrew-${props.name}`} inputMode={props.inputMode} aria-describedby={describedBy(props.name)} aria-invalid={Boolean(props.error)} value={props.value} maxLength={props.maxLength} placeholder={props.placeholder} list={props.list} onChange={(event) => props.onChange(event.target.value)} className={cn(CONTROL, "h-11 sm:h-10", props.error && "border-rose-400/60")} />}
    </FormField>
  );
}

export function SourceNameField(props: { value: string; onChange: (value: string) => void; sourceNames: readonly string[]; error?: string; className?: string }) {
  return (
    <>
      <TextField name="sourceName" label="Джерело" value={props.value} onChange={props.onChange} maxLength={120} list="homebrew-source-names" placeholder="Підземелля Драккенхейму" error={props.error} hint="Кампанія чи книга, необовʼязково. За нею фільтрують каталог" className={props.className} />
      <datalist id="homebrew-source-names">
        {props.sourceNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  );
}

export function RichTextField(props: FieldShell & { value: string; onChange: (value: string) => void; isTall?: boolean; placeholder?: string; snippets?: ReadonlyArray<{ label: string; markdown: string }> }) {
  return (
    <FormField {...props}>
      <RichTextEditor id={`homebrew-${props.name}`} ariaDescribedBy={describedBy(props.name)} isInvalid={Boolean(props.error)} value={props.value} onChange={props.onChange} placeholder={props.placeholder} contentClassName={props.isTall ? "min-h-48" : undefined} snippets={props.snippets} />
    </FormField>
  );
}

export function SelectField(props: FieldShell & { value: string; onChange: (value: string) => void; options: ReadonlyArray<{ value: string; label: string }> }) {
  return (
    <FormField {...props}>
      <select id={`homebrew-${props.name}`} aria-describedby={describedBy(props.name)} aria-invalid={Boolean(props.error)} value={props.value} onChange={(event) => props.onChange(event.target.value)} className={cn(CONTROL, "h-11 sm:h-10", props.error && "border-rose-400/60")}>
        {props.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FormField>
  );
}

export function ToggleChip({ label, isOn, onToggle }: { label: string; isOn: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onToggle}
      className={cn("min-h-10 rounded-full border px-3 text-sm transition", isOn ? "border-amber-400/60 bg-amber-500/20 text-amber-100" : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10")}
    >
      {label}
    </button>
  );
}

export function SubmitBar({ isSaving, isEditing }: { isSaving: boolean; isEditing: boolean }) {
  return (
    <Button type="submit" data-hides-room-dock className="h-12 w-full sm:h-10 sm:w-auto" disabled={isSaving}>
      {isSaving ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Зберігаємо" /> : isEditing ? "Зберегти зміни" : "Опублікувати"}
    </Button>
  );
}

export const RULESET_OPTIONS = [
  { value: "RULES_2014", label: "Редакція 2014" },
  { value: "RULES_2024", label: "Редакція 2024" },
  { value: "ANY", label: "Обидві редакції" },
] as const;
