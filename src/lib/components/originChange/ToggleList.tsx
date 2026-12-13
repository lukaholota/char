"use client";

import { cn } from "@/lib/utils";

type Props = { label: string; note: string; options: readonly { id: string; name: string }[]; selectedIds: readonly string[]; onChange: (selectedIds: string[]) => void };

export function ToggleList({ label, note, options, selectedIds, onChange }: Props) {
  const toggle = (id: string) => onChange(selectedIds.includes(id) ? selectedIds.filter((selected) => selected !== id) : [...selectedIds, id]);
  return (
    <fieldset className="space-y-2">
      <legend className="font-semibold text-slate-100">{label}</legend>
      <p className="text-sm text-slate-400">{note}</p>
      <div className="flex flex-wrap gap-2">
        {options.map(({ id, name }) => {
          const isSelected = selectedIds.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={isSelected}
              onClick={() => toggle(id)}
              className={cn("min-h-11 rounded-lg border px-3 py-2 text-sm", isSelected ? "border-gradient-rpg border-gradient-rpg-active glass-active text-slate-100" : "border-white/15 bg-white/5 text-slate-200")}
            >
              {name}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
