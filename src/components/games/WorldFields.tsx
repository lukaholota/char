"use client";

import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { WORLD_TEMPLATES, WORLD_TEMPLATE_NAMES, type WorldTemplate } from "@/rules/world3d/template-names";
import { hasDemoCast } from "@/rules/world3d/templates/demo-cast";

export type WorldChoice = { kind: "world"; template: WorldTemplate; isPopulated: boolean; isFighting: boolean };

const WORLD_TEMPLATE_HINTS: Record<WorldTemplate, string> = {
  mill: "Готова місцина: двір, зала, галерея, підвал і вежа. Її можна перебудувати.",
  salt: "Готова місцина: печерні зали, озеро, прірва з мостом і верхній ярус. Її можна перебудувати.",
  empty: "Рівна галявина, де ви все збудуєте самі.",
};

/// Без прокрутки перемикачі демо лишаються під краєм вікна, і їх не знаходять.
const revealWorldFields = (fields: HTMLElement | null) => fields?.scrollIntoView?.({ block: "start" });

export function WorldFields({ choice, onChange, onClear }: { choice: WorldChoice; onChange: (choice: WorldChoice) => void; onClear: () => void }) {
  const { template, isPopulated, isFighting } = choice;
  return (
    <fieldset ref={revealWorldFields} className="space-y-2 rounded-lg border border-arcane-300/40 bg-arcane-500/10 p-3">
      <legend className="sr-only">З чого почати 3D-світ</legend>
      <div className="flex items-start gap-2">
        <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
          {WORLD_TEMPLATES.map((name) => (
            <Button key={name} type="button" variant="outline" aria-pressed={template === name} onClick={() => onChange({ ...choice, template: name })} className={cn("h-11 text-base", template === name && "border-amber-300 bg-amber-300/10")}>
              {WORLD_TEMPLATE_NAMES[name]}
            </Button>
          ))}
        </div>
        <Button type="button" variant="ghost" onClick={onClear} aria-label="Прибрати 3D-світ" title="Прибрати 3D-світ" className="h-11 w-11 shrink-0 p-0 text-slate-300">
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      <p className="text-sm text-slate-300">{WORLD_TEMPLATE_HINTS[template]}</p>
      {hasDemoCast(template) ? (
        <>
          <WorldOption id="scene-world-populated" title="Населити істотами" hint="Кілька десятків істот із 3D-моделями, союзники й вороги. Зайвих можна прибрати." isOn={isPopulated} onChange={(isOn) => onChange({ ...choice, isPopulated: isOn })} />
          <WorldOption id="scene-world-fighting" title="Одразу в бою" hint="Ініціативу кинуто, ходи вже йдуть. Якщо в кампанії триває бій, новий не почнеться." isOn={isPopulated && isFighting} disabled={!isPopulated} onChange={(isOn) => onChange({ ...choice, isFighting: isOn })} />
        </>
      ) : null}
    </fieldset>
  );
}

function WorldOption({ id, title, hint, isOn, disabled, onChange }: { id: string; title: string; hint: string; isOn: boolean; disabled?: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <div className="flex items-start gap-3">
      <Checkbox id={id} checked={isOn} disabled={disabled} onCheckedChange={(value) => onChange(value === true)} className="mt-0.5 h-5 w-5" aria-describedby={`${id}-hint`} />
      <label htmlFor={id} className="grid gap-0.5 text-sm text-slate-200">
        {title}
        <span id={`${id}-hint`} className="text-slate-400">{hint}</span>
      </label>
    </div>
  );
}
